"""Audit built timetables: day coverage, prayer order and astronomy.

Usage: python3 scripts/mosques/verify.py [DIR]   (default: this folder)
Exit code 1 if any mosque fails.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch import KEYS, ROOT, astro_check, validate  # noqa: E402

out = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT
failed = 0
for f in sorted((out / "data").glob("*.json")):
    rec = json.loads(f.read_text())
    days = {k: dict(zip(KEYS, v.split()[:6])) for k, v in rec["days"].items()}
    errs = validate(days)
    aerrs, med = astro_check(days, rec)
    errs += aerrs
    status = "FAIL" if errs else "ok  "
    failed += bool(errs)
    print(f"{status} {rec['id']:42s} {rec['sourceType']:9s} {rec['coverage']:6s} {med}")
    for e in errs[:2]:
        print(f"       {e[:220]}")
print(f"\n{failed} failed")
sys.exit(1 if failed else 0)
