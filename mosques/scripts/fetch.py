"""
Build mosque prayer timetables from each mosque's own published source.

Usage:
    python3 scripts/mosques/fetch.py [--out DIR] [--only id1,id2]

Reads scripts/mosques/sources.json (curated list) and writes:
    DIR/data/<id>.json   one timetable per mosque
    DIR/index.json       list of mosques (no timetables) + version
    DIR/all.json         every timetable in one file (app download + bundled snapshot)

Each day is stored as one string "fajr sunrise dhuhr asr maghrib isha [asrHanafi]"
(24h local times in the mosque's timezone; Isha may be just after midnight).

Supported source types:
    dpt       WordPress "Daily Prayer Time for Mosques" plugin REST API
              (<site>/wp-json/dpt/v1/prayertime?filter=year). Current year only.
    masjidal  Masjidal public time-range API (supports future years).
    mawaqit   Mosque page on mawaqit.net, which embeds the mosque's yearly
              calendar (no specific year; the mosque's standing timetable).
    static    A JSON file already in the repo in the per-day format, e.g. the
              East London Mosque timetable parsed from its PDF.

Only start ("begins") times are kept, never jamaat times.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
UA = "Mozilla/5.0 (compatible; DhikrullahTimetableBot/1.0)"
TARGET_YEAR = 2027
KEYS = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"]


def http_get(url: str, timeout: int = 30, data: bytes | None = None) -> str:
    """GET (or POST when data is given), retrying transient server errors."""
    last: Exception | None = None
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": UA, "Accept": "*/*"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code < 500:
                raise
            last = e
        except (urllib.error.URLError, ConnectionError, TimeoutError) as e:
            last = e
        time.sleep(3 * (attempt + 1))
    raise last  # type: ignore[misc]


def hhmm(value: str) -> str:
    """Normalise '06:26:00', '6:26', '5:48AM', '5:48 pm' to 'HH:MM' (24h)."""
    s = value.strip().upper().replace(" ", "")
    m = re.match(r"^(\d{1,2}):(\d{2})(?::\d{2})?(AM|PM)?$", s)
    if not m:
        raise ValueError(f"bad time {value!r}")
    h, mi, ap = int(m.group(1)), int(m.group(2)), m.group(3)
    if ap == "PM" and h != 12:
        h += 12
    if ap == "AM" and h == 12:
        h = 0
    return f"{h:02d}:{mi:02d}"


# ---------------------------------------------------------------- fetchers

def fetch_dpt(src: dict) -> tuple[int, dict]:
    raw = json.loads(http_get(src["base"].rstrip("/") + "/wp-json/dpt/v1/prayertime?filter=year"))
    rows = raw[0] if raw and isinstance(raw[0], list) else raw
    days, year = {}, None
    for r in rows:
        d = dt.date.fromisoformat(r["d_date"])
        year = d.year
        a1, a2 = hhmm(r["asr_mithl_1"]), hhmm(r["asr_mithl_2"])
        days[d.strftime("%m-%d")] = {
            "fajr": hhmm(r["fajr_begins"]),
            "sunrise": hhmm(r["sunrise"]),
            "dhuhr": hhmm(r["zuhr_begins"]),
            "asr": a1,
            "asrHanafi": a2,
            "maghrib": hhmm(r["maghrib_begins"]),
            "isha": hhmm(r["isha_begins"]),
        }
    return year, days


def fetch_masjidal(src: dict) -> tuple[int, dict]:
    days = {}
    for month in range(1, 13):
        start = dt.date(TARGET_YEAR, month, 1)
        end = (dt.date(TARGET_YEAR + (month == 12), month % 12 + 1, 1) - dt.timedelta(days=1))
        url = (f"https://masjidal.com/api/v1/time/range?masjid_id={src['masjid_id']}"
               f"&from_date={start}&to_date={end}")
        data = json.loads(http_get(url))["data"]["salah"]
        for r in data:
            d = dt.datetime.strptime(r["date"], "%A, %b %d, %Y").date()
            days[d.strftime("%m-%d")] = {
                "fajr": hhmm(r["fajr"]), "sunrise": hhmm(r["sunrise"]),
                "dhuhr": hhmm(r["zuhr"]), "asr": hhmm(r["asr"]),
                "maghrib": hhmm(r["maghrib"]), "isha": hhmm(r["isha"]),
            }
        time.sleep(0.3)
    return TARGET_YEAR, days


def mawaqit_conf(slug: str) -> dict:
    html = http_get(f"https://mawaqit.net/en/{slug}")
    m = re.search(r"(?:let|var|const)\s+confData\s*=\s*(\{.*?\});\s*\n", html, re.S)
    if not m:
        raise ValueError("confData not found")
    return json.loads(m.group(1))


def fetch_mawaqit(src: dict) -> tuple[None, dict]:
    conf = mawaqit_conf(src["slug"])
    days = {}
    for mi, month in enumerate(conf["calendar"], start=1):
        for day, t in month.items():
            if len(t) < 6:
                continue
            days[f"{mi:02d}-{int(day):02d}"] = dict(zip(KEYS, (hhmm(x) for x in t[:6])))
    return None, days


def fetch_static(src: dict) -> tuple[int, dict]:
    data = json.loads((ROOT / src["file"]).read_text())
    days = {}
    for k, e in data.items():
        days[k] = {
            "fajr": e["fajr"], "sunrise": e["sunrise"], "dhuhr": e["dhuhr"],
            "asr": e.get("asrShafi", e.get("asr")), "asrHanafi": e.get("asrHanafi"),
            "maghrib": e["maghrib"], "isha": e["isha"],
        }
        if days[k]["asrHanafi"] is None:
            del days[k]["asrHanafi"]
    return src["year"], days


def pm12(t: str, kind: str) -> str:
    """Convert a 12h time without am/pm to 24h using the prayer it belongs to."""
    h, m = (int(x) for x in t.strip().split(":"))
    if kind == "dhuhr":
        if h < 10:
            h += 12
    elif kind in ("asr", "asrHanafi", "maghrib", "isha"):
        if h < 12:
            h += 12
    return f"{h:02d}:{m:02d}"


def cells(html: str, row_tag: str = "tr") -> list[list[str]]:
    rows = re.findall(rf"<{row_tag}[^>]*>(.*?)</{row_tag}>", html, re.S)
    return [[re.sub(r"<[^>]+>|\s+", " ", c).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", r, re.S)]
            for r in rows]


def fetch_elm_html(src: dict) -> tuple[int, dict]:
    """East London Mosque: full timetable is a hidden table on the homepage.
    Columns: date, hijri d/m/y, sunrise, fajr, fajr jamaah, zuhr, zuhr jamaah,
    asr mithl 1, asr mithl 2, asr jamaah, maghrib, maghrib jamaah, isha, isha jamaah."""
    html = http_get(src["url"])
    html = html[html.find("Prayerdata"):]
    days = {}
    for r in cells(html):
        if len(r) < 15 or not re.match(r"\d{2}/\d{2}/\d{4}$", r[0]):
            continue
        d = dt.datetime.strptime(r[0], "%d/%m/%Y").date()
        if d.year != TARGET_YEAR:
            continue
        days[d.strftime("%m-%d")] = {
            "fajr": pm12(r[5], "fajr"), "sunrise": pm12(r[4], "sunrise"),
            "dhuhr": pm12(r[7], "dhuhr"), "asr": pm12(r[9], "asr"),
            "asrHanafi": pm12(r[10], "asr"), "maghrib": pm12(r[12], "maghrib"),
            "isha": pm12(r[14], "isha"),
        }
    return TARGET_YEAR, days


MONTHS = ["January", "February", "March", "April", "May", "June", "July",
          "August", "September", "October", "November", "December"]


def fetch_mptt(src: dict) -> tuple[int, dict]:
    """WordPress 'Mosque Prayer Timetable' plugin: month tables via admin-ajax.
    Columns: date, day, fajr, fajr jamat, sunrise, zawal, zuhr, jamat, asr,
    jamat, maghrib, jamat, isha, jamat."""
    days = {}
    for mi, month in enumerate(MONTHS, start=1):
        data = f"action=fulltabledata&year={TARGET_YEAR}&month={month}".encode()
        html = http_get(src["base"].rstrip("/") + "/wp-admin/admin-ajax.php", data=data)
        for c in cells(html):
            if len(c) < 13:
                continue
            day = int(re.match(r"(\d+)", c[0]).group(1))
            days[f"{mi:02d}-{day:02d}"] = {
                "fajr": hhmm(c[2]), "sunrise": hhmm(c[4]), "dhuhr": hhmm(c[6]),
                "asr": hhmm(c[8]), "maghrib": hhmm(c[10]), "isha": hhmm(c[12]),
            }
        time.sleep(0.3)
    return TARGET_YEAR, days


def fetch_pdf_columns(src: dict) -> tuple[int, dict]:
    """A yearly PDF with one page per month where each prayer is a column of
    times (12h, no am/pm). `order` lists the column order on the page."""
    import io
    import pypdf
    req = urllib.request.Request(src["url"], headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        reader = pypdf.PdfReader(io.BytesIO(r.read()))
    order = src.get("order", KEYS)
    year = src["year"]
    days, month = {}, 0
    for page in reader.pages:
        text = page.extract_text() or ""
        times = re.findall(r"\b\d{1,2}:\d{2}\b", text)
        if len(times) < 28 * len(order):
            continue
        month += 1
        n = (dt.date(year + (month == 12), month % 12 + 1, 1) - dt.timedelta(days=1)).day
        if len(times) < n * len(order):
            raise ValueError(f"month {month}: only {len(times)} times")
        for col, key in enumerate(order):
            for day in range(n):
                days.setdefault(f"{month:02d}-{day + 1:02d}", {})[key] = pm12(times[col * n + day], key)
    if month != 12:
        raise ValueError(f"found {month} month pages")
    return year, days


MALAY_MONTHS = {"Jan": 1, "Feb": 2, "Mac": 3, "Apr": 4, "Mei": 5, "Jun": 6, "Jul": 7,
                "Ogo": 8, "Ogos": 8, "Sep": 9, "Okt": 10, "Nov": 11, "Dis": 12}


def fetch_jakim(src: dict) -> tuple[int, dict]:
    """JAKIM e-Solat (Malaysia's official timetable, followed by its mosques).
    Falls back to the previous year if the target year isn't published yet."""
    url = (f"https://www.e-solat.gov.my/index.php?r=esolatApi/takwimsolat&period=duration"
           f"&zone={src['zone']}")
    for year in (TARGET_YEAR, TARGET_YEAR - 1):
        body = f"datestart={year}-01-01&dateend={year}-12-31".encode()
        rows = json.loads(http_get(url, timeout=60, data=body))["prayerTime"]
        if isinstance(rows, list) and rows:
            break
    else:
        raise ValueError("no JAKIM data")
    days = {}
    for e in rows:
        dd, mon, _ = e["date"].split("-")
        key = f"{MALAY_MONTHS[mon]:02d}-{int(dd):02d}"
        days[key] = {
            "fajr": hhmm(e["fajr"]), "sunrise": hhmm(e["syuruk"]), "dhuhr": hhmm(e["dhuhr"]),
            "asr": hhmm(e["asr"]), "maghrib": hhmm(e["maghrib"]), "isha": hhmm(e["isha"]),
        }
    return year, days


FETCHERS = {
    "dpt": fetch_dpt, "masjidal": fetch_masjidal, "mawaqit": fetch_mawaqit,
    "static": fetch_static, "elm_html": fetch_elm_html, "mptt": fetch_mptt,
    "pdf_columns": fetch_pdf_columns, "jakim": fetch_jakim,
}


# ---------------------------------------------------------------- checks

def to_min(t: str) -> int:
    h, m = t.split(":")
    return int(h) * 60 + int(m)


def seq_minutes(e: dict) -> list[int]:
    """Minutes from midnight for each prayer; Isha shortly after midnight
    (high latitudes in summer) counts as the same night."""
    seq = [to_min(e[x]) for x in KEYS]
    if seq[5] < seq[4] and seq[5] < 3 * 60:
        seq[5] += 24 * 60
    return seq


def repair(days: dict) -> list[str]:
    """Fix obvious 12-hour slips in a mosque's own data, e.g. Dhuhr typed
    as 23:50 instead of 11:50, or 01:06 instead of 13:06."""
    fixes = []
    for k, e in days.items():
        for key, lo, hi in (("dhuhr", 10, 15), ("asr", 12, 21), ("asrHanafi", 12, 21),
                            ("maghrib", 15, 23)):
            if key not in e:
                continue
            h, m = (int(x) for x in e[key].split(":"))
            for cand in (h - 12, h + 12):
                if not lo <= h <= hi and lo <= cand <= hi:
                    fixes.append(f"{k} {key} {e[key]} -> {cand:02d}:{m:02d}")
                    e[key] = f"{cand:02d}:{m:02d}"
                    break
    return fixes


def validate(days: dict) -> list[str]:
    errs = []
    need = {f"{d.month:02d}-{d.day:02d}" for d in
            (dt.date(2023, 1, 1) + dt.timedelta(n) for n in range(365))}
    missing = sorted(need - set(days))
    if missing:
        errs.append(f"{len(missing)} days missing (e.g. {missing[:3]})")
    for k, e in days.items():
        seq = seq_minutes(e)
        if seq != sorted(seq) or len(set(seq)) != len(seq):
            errs.append(f"{k}: times out of order {[e[x] for x in KEYS]}")
            if len(errs) > 5:
                break
    return errs


def finalise_asr(days: dict) -> str:
    """Return 'both' if a distinct Hanafi Asr is published, else drop it."""
    distinct = any(e.get("asrHanafi") and e["asrHanafi"] != e["asr"] for e in days.values())
    if not distinct:
        for e in days.values():
            e.pop("asrHanafi", None)
        return "single"
    return "both"


# ---------------------------------------------------------------- main

def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "data" / "mosques"))
    ap.add_argument("--only", default="")
    args = ap.parse_args()
    out = Path(args.out)
    (out / "data").mkdir(parents=True, exist_ok=True)

    sources = json.loads((HERE / "sources.json").read_text())
    only = set(filter(None, args.only.split(",")))
    index, failed = [], []

    for s in sources:
        if only and s["id"] not in only:
            # keep previously built entry in the index
            prev = out / "data" / f"{s['id']}.json"
            if prev.exists():
                p = json.loads(prev.read_text())
                index.append({k: p[k] for k in INDEX_KEYS})
            continue
        try:
            year, days = FETCHERS[s["source"]["type"]](s["source"])
            if year is not None and year not in (TARGET_YEAR - 1, TARGET_YEAR):
                raise ValueError(f"timetable is for {year}, too old to use")
            fixes = repair(days)
            # Some mosques write Dhuhr in 12h all summer (1:06 = 13:06): a
            # consistent format, not typos, so it doesn't count as suspicious.
            odd = [f for f in fixes if not re.search(r" dhuhr 0[0-2]:\d\d -> 1[2-4]:", f)]
            if len(odd) > 15:
                raise ValueError(f"{len(odd)} suspicious times, e.g. {odd[:2]}")
            for f in odd:
                print(f"     fixed {s['id']}: {f}")
            if len(fixes) > len(odd):
                print(f"     fixed {s['id']}: {len(fixes) - len(odd)} Dhuhr times written in 12h")
            errs = validate(days)
            if errs:
                raise ValueError("; ".join(errs[:3]))
            asr_mode = finalise_asr(days)
        except Exception as e:  # noqa: BLE001
            failed.append((s["id"], str(e)[:160]))
            print(f"FAIL {s['id']}: {str(e)[:160]}", file=sys.stderr)
            continue
        coverage = "annual" if year is None else str(year)
        rec = {
            "id": s["id"], "name": s["name"], "city": s["city"],
            "country": s["country"], "countryCode": s["countryCode"],
            "lat": s["lat"], "lon": s["lon"], "timezone": s["timezone"],
            "website": s.get("website"), "sourceUrl": s.get("sourceUrl", s.get("website")),
            "sourceType": s["source"]["type"],
            "coverage": coverage,
            "isProvisional": year is not None and year < TARGET_YEAR,
            "asrMode": asr_mode,
            "updatedAt": dt.date.today().isoformat(),
            # One string per day: "fajr sunrise dhuhr asr maghrib isha [asrHanafi]"
            "days": {k: " ".join([e[x] for x in KEYS] + ([e["asrHanafi"]] if "asrHanafi" in e else []))
                     for k, e in sorted(days.items())},
        }
        (out / "data" / f"{s['id']}.json").write_text(json.dumps(rec, separators=(",", ":")))
        index.append({k: rec[k] for k in INDEX_KEYS})
        print(f"ok   {s['id']:40s} {coverage:7s} asr={asr_mode}")

    index.sort(key=lambda m: (m["country"], m["city"], m["name"]))
    version = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%d%H%M")
    (out / "index.json").write_text(json.dumps(
        {"version": version, "updatedAt": dt.date.today().isoformat(), "mosques": index}, indent=1))
    # Everything in one file: what the app downloads, and bundles as a fallback.
    all_recs = {m["id"]: json.loads((out / "data" / f"{m['id']}.json").read_text()) for m in index}
    (out / "all.json").write_text(json.dumps(
        {"version": version, "mosques": all_recs}, separators=(",", ":"), ensure_ascii=False))
    print(f"\n{len(index)} mosques in index, {len(failed)} failed")
    for fid, err in failed:
        print(f"  - {fid}: {err}")


INDEX_KEYS = ["id", "name", "city", "country", "countryCode", "lat", "lon",
              "timezone", "coverage", "isProvisional", "asrMode", "updatedAt"]

if __name__ == "__main__":
    main()
