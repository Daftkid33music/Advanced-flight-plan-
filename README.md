# FLIGHT PROFILE — SimBrief Flight Plan Analyzer

Turns a SimBrief OFP into an aircraft-specific, traceable flight profile: an interactive
climb/cruise/descent graph, a flight-events breakdown, a chronological progression table,
a timeline, PDF / CSV / JSON / print exports, and a **GeoFS flight-plan export**.

> **For flight simulation use only.** Not for real-world flight planning, navigation or aircraft operation.

## Quick start

```bash
npm install
npm run make-sample      # regenerates the synthetic demo OFP (optional)
npm test                 # parser / atmosphere / engine tests (42)
npm run build && FP_ADMIN_TOKEN=change-me-to-a-long-secret npm start
```

Open http://localhost:3000. Without `FP_ADMIN_TOKEN`, the database is read-only. Set it to at least 12 characters to enable the admin editor.

| Env var | Purpose |
|---|---|
| `FP_ADMIN_TOKEN` | Enables admin writes (`x-admin-token` header). No token = editing disabled. |
| `FP_DATA_DIR` | Where the database, history and uploaded documents live (default `./data`). |

## Workflow

1. **Import**: upload a SimBrief JSON OFP, or fetch the latest OFP by SimBrief username or numeric user ID.
2. **Confirm**: review departure, arrival, aircraft, cruise altitude, weights and conditions. Any manual correction is recorded next to the original value.
3. **Aircraft**: manufacturer → family → exact variant → simulator → add-on, pre-selected from the OFP's ICAO type.
4. **Profile**: graph, phase details, flight events, aircraft limits, speed schedules, progression table, timeline, sources, and exports.

## GeoFS export

The **GeoFS** button (import page and profile page) downloads `DEP-ARR.json`, a waypoint array that
GeoFS's flight-plan menu imports: `DPT`, `WPT`, `VOR`, `FIX` (`T_O_C` / `T_O_D`) and `DST` points with
coordinates, navlog altitudes and an automatic **speed per waypoint** (`spd`). GeoFS's autopilot
applies each waypoint's altitude and speed when that waypoint becomes active: knots below the
speed-schedule crossover altitude (navlog IAS), Mach (`"M0.78"`) above it and in cruise. Departure and
arrival get no speed, because take-off and approach speeds depend on weight and configuration. The structure is checked by tests against a GeoFS file known to load
(`samples/geofs-reference-LFPG-OMDB.json`). Runway headings use SimBrief's runway-analysis true course
when the OFP contains it; otherwise they are estimated from the runway number (shown as a warning).
The FLIGHT PROFILE **JSON** export is report data and is not meant to be loaded into a simulator.

## Data reliability model

Every displayed value is a `ReliableValue` (`src/lib/reliability.ts`) with one of three statuses:

| Status | Meaning | Examples |
|---|---|---|
| **VERIFIED** | Taken directly from a cited source | navlog IAS/Mach/TAS/GS/altitudes, SimBrief speed schedules, admin-verified database values |
| **ESTIMATED** | Calculated from verified inputs with a recorded method | segment/phase vertical speeds, ISA IAS↔Mach↔TAS conversions, crossover altitudes, interpolated boundary times |
| **UNAVAILABLE** | Not enough reliable information, so the reason is shown instead of a value | V1/VR/V2, VREF/VAPP, any limit with no verified database entry |

Click any value in the app to see its source, method, inputs, aircraft, conditions and limitations.

What the engine deliberately does **not** do: compute take-off or approach speeds, invent flap or gear schedules, apply one aircraft's procedure to another, or treat IAS, TAS, Mach and GS as interchangeable.

## Aircraft database

`Manufacturer → Variant (real aircraft) → Implementation (simulator + add-on)`. Values can attach to
either level. The engine prefers add-on values and falls back to real-aircraft values **with an explicit
warning**. Only values with `status: "verified"` and a check date are used; unverified values are stored
and listed in the review queue, but they never reach a profile.

**Initial content is identity only:** 10 manufacturers, 54 variants and 35 simulator add-on products. **No
performance values are seeded.** None could be checked against primary documents (type-certificate data
sheets, FCOMs, add-on manuals) while this was built, so none were included. Add them in
**Aircraft database → Administrator editor**, each with a source title, reference and check date. Supporting
documents (PDF/TXT/PNG/JPEG ≤ 15 MB) can be uploaded and linked to values.

Storage is a file-backed repository (`src/lib/aircraft/repository.ts`): `data/aircraft-db.json` plus an
append-only `aircraft-db.history.jsonl` holding before/after snapshots. All callers go through `readDb` /
`mutateDb`, so moving to PostgreSQL means re-implementing those two functions (tables: manufacturers,
variants, implementations, perf_values, documents, history).

## Architecture

```
src/lib/simbrief/      OFP types + defensive parser (zod shape check, 10 MB cap, never evaluates input)
src/lib/atmosphere.ts  ICAO ISA + subsonic compressible-flow conversions
src/lib/aircraft/      database model, seed, validation (zod), resolver, server repository
src/lib/engine/        performance engine → points, phases, events, rows, timeline, sources
src/lib/export/        PDF (jsPDF + autotable), CSV (formula-injection safe), JSON, print
src/components/        UI kit, source inspector, ProfileChart (custom SVG), table, timeline
src/app/               pages: / import aircraft profile database database/admin settings
src/app/api/           simbrief proxy · aircraft read · admin writes · history · documents
```

Phase boundaries are display conventions, stated in the app and the PDF: take-off to 1,500 ft AAL, initial climb to 10,000 ft, climb to SimBrief TOC, cruise to TOD, initial descent to the descent-schedule crossover altitude, descent to 10,000 ft, approach to 3,000 ft AAL, final approach to 1,000 ft AAL, then landing.

## Status and known limitations

| Phase | Status |
|---|---|
| 1 Foundation | Done; tested in the browser (desktop 1440 px and phone 390 px) |
| 2 SimBrief integration | JSON upload done and tested. **Live SimBrief fetch is implemented but untested**: simbrief.com and the Navigraph docs were blocked from the build environment |
| 3 Aircraft database | Done, including the editor, history and document upload; tested end to end. **No performance values seeded** (see above) |
| 4 Performance engine | Done; 42 automated tests |
| 5 Profile graph | Done; tested (hover, click, zoom, pan, phase selection, compact mode) |
| 6 Table & timeline | Done; tested (sort, filter, expand, units, copy) |
| 7 Export | PDF, CSV and JSON produced and checked. Print uses the browser print dialog with print CSS; the printed output has not been checked |
| 8 Testing | Tested with a **synthetic** OFP only (`samples/synthetic-ofp.json`, fictional airports XDEP/XARR). The parser's field names follow SimBrief's JSON format as known when this was built and **must be validated against real OFP files** |

Other notes: IAS is treated as CAS (instrument and position error are not modelled). The chart is drawn by linear interpolation between navlog fixes. The admin auth is one shared token, so put it behind HTTPS and add real user accounts before exposing it publicly.
