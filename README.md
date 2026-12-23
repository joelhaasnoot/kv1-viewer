# KV1 Viewer

A browser-based viewer for BISON KV1 (TMI8 Koppelvlak 1, Dienstregeling) timetable exports. Everything runs client-side: files are read in your browser and nothing is uploaded.

Live: https://joelhaasnoot.github.io/kv1-viewer/

KV1 has been succeeded by NeTEx. For new files the [NeTEx Viewer](https://github.com/joelhaasnoot/netex-viewer) ([live](https://joelhaasnoot.github.io/netex-viewer/)) is probably more useful. For GTFS feeds there is the [GTFS Viewer](https://github.com/joelhaasnoot/gtfs-viewer) ([live](https://joelhaasnoot.github.io/gtfs-viewer/)).

## Running locally

Serve the folder and open http://localhost:8417:

```bash
python3 -m http.server 8417
```

Files you put in `input/` show up as sample buttons (the list is in `js/app.js`, `SAMPLES`). `?src=input/<file>` loads a file straight away. The `input/` folder is not part of the repository.

## Supported input

Drop a `.zip`, `.7z`, a folder, or loose table files. Nested zips are unpacked; when a delivery holds both `Csv.zip` and `Xml.zip`, the XML is skipped.

**File formats**

- **CSV with header** (GVB): one pipe-delimited `<TABLE>.csv` per table with a header row.
- **TMI with header** (AVV, De Lijn): `*.TMI` files with a `[Bracketed]` header row.
- **TMI without header** (AH, RV, CXX): columns are taken in spec order. Tables are recognised by the RECORDTYPE of the first record, or else by file name.

Text is decoded as UTF-8, falling back to Windows-1252. A BOM is stripped. Tables split over several files are merged.

**Planning variants**

- **Passing times**: SCHEDVERS, PUJOPASS, OPERDAY.
- **Time demand groups**: TIVE, PUJO, TIMDEMGRP, TIMDEMRNT, PEGR, PEGRVAL, SPECDAY, EXCOPDAY, ORUNORUN. Passing times are computed from the run times: departure at the end of a link = departure at its start + TotalDriveTime, and arrival = departure − StopWaitTime.

  A TIVE runs on a date when all of these hold:
  - its specific day matches that date (taken from EXCOPDAY, otherwise NORMAL);
  - its period group is valid on that date: either EXCOPDAY names it, or a PEGRVAL period of the ORUN or a parent ORUN (via ORUNORUN) covers the date;
  - the date is within the TIVE's validity;
  - the journey's DayType has that weekday (EXCOPDAY `DayTypeAsOn` overrides the weekday).

  Several period groups can be valid at the same time.

## Views

- **Overview**: format, variant, period, counts, tables, lines by mode.
- **Lines** → **line**:
  - journey patterns and schedule versions
  - a map of the POOL geometry
  - the pattern's stops with JOPATILI/LINK details
  - a timetable grid that shows, by default, all of the line's journeys on the selected date; you can also pick a single schedule version
- **Journey**: passing times, the part of the pattern it covers, operating days. Time-demand data also shows the timetable version, period group and run times.
- **Stops** → **stop**: details, a map with the other stops in its area, passing times on the selected date.
- **Calendar**: journeys per operating day; click a day to set the date.
- **Map**: the whole network.
- **Tables**: raw records with filter, sort and paging. The column headers carry the spec descriptions.
- **Checks**:
  - referential integrity and spec rules
  - per-variant checks, such as combinations that never run, time demand groups that don't match their pattern, and duplicate journey numbers on one date

## Data quirks handled

- **GVB `POINT.csv`**: the header lists 11 columns but the records have 12, because `VALIDFROM` is missing from the header. It is inserted in spec order and marked `VALIDFROM*`.
- **Header names that differ from the spec** (`USERSTOPBEGINCODE`, `DINSTANCESINCESTARTOFLINK`, …) are mapped to the spec names in `js/schema.js`.
- **Journeys that cover only part of their journey pattern**: timetables match passes to pattern stops by stop code.
- **Times past midnight** (up to 30:xx) are kept as they are.

## Code

- `js/schema.js`: table and field reference from the KV1 v8.3.0.2 spec, aliases, enumerations.
- `js/parse.js`: zip/7z handling, decoding, CSV/TMI parsing, header inference and repair.
- `js/model.js`: indexes (lines, patterns, journeys, schedules, calendar, shapes), both planning variants, RD→WGS84, checks.
- `js/app.js`: hash router and views.

## Libraries

- [JSZip](https://stuk.github.io/jszip/) 3.10.1 and [Leaflet](https://leafletjs.com/) 1.9.4, from cdnjs.
- [MapLibre GL JS](https://maplibre.org/) 5.9.0 and maplibre-gl-leaflet 0.1.3, from jsDelivr.
- [7z-wasm](https://github.com/use-strict/7z-wasm) 1.2.0, from jsDelivr. It is loaded only when you open a `.7z` file.

Map tiles are from [OpenFreeMap](https://openfreemap.org/) (Positron and Dark styles), with an OpenStreetMap raster fallback.

## License

MIT, see [LICENSE](LICENSE).
