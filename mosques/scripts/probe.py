"""Probe candidate mosque websites for a machine-readable yearly timetable.

Respects robots.txt: a site that disallows our crawler (or AI crawlers such as
ClaudeBot / anthropic-ai) for the path is skipped.

Usage: python probe.py domains.txt > probe.json
"""
import concurrent.futures as cf
import json
import re
import sys
import urllib.error
import urllib.request
import urllib.robotparser

UA = "Mozilla/5.0 (compatible; DhikrullahTimetableBot/1.0)"
AGENTS = ["DhikrullahTimetableBot", "ClaudeBot", "anthropic-ai", "Claude-Web", "Claude-User"]


def get(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.read(3_000_000).decode("utf-8", "replace"), r.geturl()


def robots(base):
    rp = urllib.robotparser.RobotFileParser()
    try:
        _, txt, _ = get(base + "/robots.txt", 15)
        rp.parse(txt.splitlines())
    except Exception:  # noqa: BLE001 - no robots.txt = allowed
        rp.parse([])
    return rp


def probe(domain):
    base = "https://" + domain.strip().rstrip("/")
    out = {"domain": domain}
    rp = robots(base)
    def allowed(path):
        return all(rp.can_fetch(a, base + path) for a in AGENTS)
    if not allowed("/"):
        out["blocked"] = "robots.txt"
        return out
    # 1. WordPress "Daily Prayer Time" plugin
    path = "/wp-json/dpt/v1/prayertime?filter=year"
    if allowed(path):
        try:
            _, body, _ = get(base + path)
            raw = json.loads(body)
            rows = raw[0] if raw and isinstance(raw[0], list) else raw
            if isinstance(rows, list) and rows and "fajr_begins" in rows[0]:
                out["dpt"] = {"rows": len(rows), "year": rows[0]["d_date"][:4]}
        except Exception:  # noqa: BLE001
            pass
    # 2. Homepage embeds (Masjidal widget id, title)
    try:
        _, html, final = get(base)
        out["final"] = final
        t = re.search(r"<title[^>]*>(.*?)</title>", html, re.S | re.I)
        out["title"] = re.sub(r"\s+", " ", t.group(1)).strip()[:90] if t else ""
        m = re.search(r"masjidal\.com[^\"']*masjid_id=(\w+)", html) or \
            re.search(r"masjid_id[\"']?\s*[:=]\s*[\"'](\w{6,})", html)
        if m:
            out["masjidal"] = m.group(1)
        if "mawaqit.net" in html:
            out["uses_mawaqit"] = True
    except Exception as e:  # noqa: BLE001
        out["error"] = type(e).__name__
    return out


if __name__ == "__main__":
    doms = [d.strip() for d in open(sys.argv[1]) if d.strip() and not d.startswith("#")]
    with cf.ThreadPoolExecutor(16) as ex:
        res = list(ex.map(probe, doms))
    json.dump(res, sys.stdout, indent=1)
