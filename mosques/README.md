# Mosque prayer timetables

Prayer start times published by mosques, used by the app's "Mosque" prayer
times option. The app downloads `index.json` to check `version`, then
`all.json` (every timetable in one file) when there is something new.

- `index.json`: list of mosques and the data version
- `all.json`: every timetable in one file
- `data/<id>.json`: one timetable per mosque

Each day is stored as one string, `"fajr sunrise dhuhr asr maghrib isha [asrHanafi]"`,
in 24h local time for the mosque's `timezone`. Isha can be just after midnight at
high latitudes in summer.

`coverage` is the year the timetable is for (`2027`, or `2026` with
`isProvisional: true` when the mosque hasn't published next year yet), or
`annual` for a mosque's standing yearly timetable.

Times come from each mosque's own published timetable (website or timetable
plugin), or from the official national timetable its mosques follow: JAKIM
(Malaysia), Kemenag (Indonesia), MUIS (Singapore), the Spiritual Administration
of Muslims of Kazakhstan, and ACJU (Sri Lanka). Start times only, no jamaat.

Every timetable is checked against astronomy before it is published: sunrise,
solar noon and sunset are computed for the mosque's coordinates and timezone,
and a timetable that disagrees (wrong year, clock-change slip, wrong location,
typos) is rejected. Sites whose robots.txt opts out of automated or AI
crawlers, or whose timetables reserve republication rights, are not used.

## Rebuilding

```
python3 scripts/fetch.py --out .
python3 scripts/verify.py
```

`scripts/sources.json` lists every mosque and where its timetable comes from.
Run it from this folder with `pypdf` installed. Want a mosque added? Use
"Request a mosque" in the app, or open an issue with its timetable link.
