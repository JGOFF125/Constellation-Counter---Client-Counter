# Constellation Counter

I am building this TELUS Spark dashboard prototype while we wait for approved database access

## Run locally

I open a terminal inside the constellation_counter folder

```bash
npm ci
npm run dev
```

On Windows PowerShell I use npm.cmd if npm.ps1 is blocked

```powershell
npm.cmd ci
npm.cmd run dev
```

I open the local address printed in the terminal, usually http://localhost:3000

Demo email: test@example.com

Demo password: password123

I use this account for local testing only and it does not protect the dashboard

## Current features

- Overview, Attendance and Ticket sales use the same daily report
- Historical date selection, 15-minute readings, estimated occupancy and an accelerated live replay
- Synthetic data runs immediately, with optional file and Firestore sources
- Read-only report API with a server-side key

The dashboard and its demo route are for synthetic data. Spark authentication, live data connections and hosting are pending. I keep team tasks in [the Phase 3 work plan](../docs/phase-3-plan.md).

## Checks

```bash
npm run lint
npm run build
```

## Constellation Counter demo data

Use Node 24 and run `npm ci`, then `npm run dev`. The dashboard uses a repeatable, synthetic dataset by default. It includes 28 Calgary-time, 15-minute intervals per day, directional entrance counts, estimated occupancy, ticket totals by type, and admission scans. The default date is the last completed Calgary day.

The model uses the [City of Calgary's reported 405,567 total Spark visits for 2024](https://pub-calgary.escribemeetings.com/filestream.ashx?DocumentId=330045#page=5) as a rough scale and [Spark's public admission types and hours](https://sparkscience.ca/plan-your-visit) as a reference. The arrival pattern now blends measured hourly footfall with a synthetic venue model. Ticket mix, departures and reentries are simulated. [Melbourne's public directional counts](https://data.melbourne.vic.gov.au/explore/dataset/pedestrian-counting-system-past-hour-counts-per-minute/) are useful for testing irregular sensor input. They cover street traffic in the past hour and contain no ticket sales.

To inspect one day plus a vendor-shaped hourly fixture:

```sh
npm run demo:seed -- --preview
```

`trafSysHours` mirrors the fields from the documented `GetCustomerPast31Days` response in JSON for adapter tests. The vendor service is SOAP. Its documented hourly rows cannot provide original 15-minute readings. Confirm whether Spark has a finer-grained feed and ask for a redacted ticketing export/schema before implementing the live adapters.

### Firestore emulator

In one terminal:

```sh
npx -y firebase-tools@latest emulators:start --only firestore --project demo-constellation-counter
```

Copy `.env.example` to `.env.local` and enable `DEMO_STORE`, `FIREBASE_PROJECT_ID` and `FIRESTORE_EMULATOR_HOST`. Then run:

```sh
npm run demo:seed
npm run dev
```

The seed writes 56 daily reports keyed by date. Running it again produces the same records for a given date. With Firestore enabled, the default report is the most recent completed day in the seed. Re-run the seed to add newer days. The web app reads Firestore through the server only. The rules deny direct client access.

For a hosted demo, use a dedicated Firebase project with Cloud Firestore in locked mode, give the app server credentials with read access via Application Default Credentials, and give the seeding identity write access. Set `FIREBASE_PROJECT_ID` and `DEMO_STORE=firestore`, leave `FIRESTORE_EMULATOR_HOST` unset, deploy the Firestore rules to the dedicated project, and run `npm run demo:seed -- --cloud` using the seeding identity.

### Demo API handoff

This implements the reported key requirement as a read-only key for **our demo report API**. Configure a unique `CONSTELLATION_DEMO_API_KEY` of at least 32 characters in the server environment. For example, generate one with `openssl rand -hex 32`, then store it in your hosting provider's secrets and share it privately with the intended recipient. Keep it separate from Firebase credentials and Traf-Sys credentials.

```sh
curl -H "Authorization: Bearer ${CONSTELLATION_DEMO_API_KEY}" \
  "http://localhost:3000/api/v1/report?date=2026-11-29"
```

Omit `date` to request the latest completed day available in the selected demo store. The protected route returns only synthetic reports. The separate public dashboard endpoint serves the same synthetic demo data. The API key demonstrates the handoff interface. It does not make those demo reports private. Microsoft sign-in, role management, the live vendor integrations, a confirmed capacity and forecasting remain separate work.

### Simulated live view

In the dashboard, choose a report date and select **Play simulated day**. The replay starts at opening and advances five simulated minutes every second. Occupancy, entries, exits, and ticket scans update when each 15-minute interval completes. The eleven ticket report groups have their own synthetic scan patterns. Ticket Sales shows the group totals and the interval breakdown without a CSV. At closing, totals match the completed report exactly. **Back to daily report** restores all historical figures for the chosen date.

The replay runs from the existing report in the browser. It makes no live vendor requests and requires no scheduled server jobs or Firestore writes. Keep the report format stable as we add separate Traf-Sys and SQL Server data providers. The hosting decision can remain separate from those providers.

### Handoff with a portable data file

Spark can start the current build without a database or Firebase account. To run the same dashboard against an aggregate export, create a local synthetic example:

```sh
node scripts/export-demo.mjs
```

Set these in the app server environment (or in `.env.local` for local development), restart the app, and open `/dashboard`:

```dotenv
DEMO_STORE=export
DEMO_EXPORT_FILE=/absolute/path/to/demo-export.json
```

Use an absolute path outside the app's public folder. The file is reread on each report request, so replace it atomically if updating it while the app is running. An invalid file returns 503 and a missing requested date returns 404. The app does not substitute simulated results after an import error. Unset both variables to restore generated reports.

| Export field | What it represents |
| --- | --- |
| `version`, `kind` | `1` and `synthetic-demo` |
| `days[].date` | A unique Calgary calendar date in `YYYY-MM-DD` |
| `days[].readings[]` | Consecutive 15-minute rows with Calgary `time`, UTC ISO `startsAt`, nonnegative `entrants` and `exits`. Each day starts with occupancy zero |
| `days[].tickets` | `admissionScans` and `byType`, a list of distinct `{type, sold}` rows. Door passages and ticket counts are separate |

Use synthetic fixtures only. This export mode is for testing the mapping and report contract, and its data is visible through the demo endpoint.

### Check a Spark ticket scan export

Open **Dashboard → Ticket sales → Import ticket scans** and choose the approved Spark export from your computer. The parser uses `ScanTime` as the start of the interval, groups rows by `ReportGroup`, and sums `Qty`. Use the Spark report date picker to see daily totals and open the 15-minute breakdown for the individual intervals. Times are shown as exported. The imported counts are ticket scans and stay separate from the simulated sales and door sensors.

The file is read in browser memory. It does not go to the demo API or Firestore. Keep the export outside the repository and use a synthetic export when testing publicly.

### Live integration handoff

The dashboard and API share their report source in `lib/demo-report-store.ts`. Keep the existing version 1 report response when replacing the source for the internal deployment.

- **People counters.** Get a redacted Traf-Sys response and confirm the reporting grain and timezone. The supplied service describes hourly counts. Preserve hourly counts until a finer-grained source is available. Any estimated 15-minute distribution would need labeling.
- **Ticket scans.** The simulator generates rows with `ScanTime`, `AccessCode`, `AccessCodeName`, `ReportGroup`, and `Qty`. The same grouping function handles CSV rows and produces the `ticketScans` section of the demo report. The existing `tickets` fields stay available to version 1 API callers. For the live pilot, use a server-side, read-only connection. Refresh a shared cache once every 15 minutes so dashboard traffic can read the cached report. Keep connection values in the host configuration.
- **Hosting and access.** The demo uses the normal Node build and start commands. Choose the Microsoft host together based on access to SQL Server and Traf-Sys, operating cost, and maintenance. Before connecting real data, protect the dashboard and its data routes with Spark-approved Microsoft sign-in, roles and network access. The current demo login and API key do not replace that work.

### Microsoft hosting trial

The live demo can run with generated data and no Firebase credentials. The bundled [public footfall snapshot](data/README.md) informs the simulation. If Firestore or a file was previously seeded, regenerate the demo dataset to see the updated model in those modes.

Build the portable Linux container from the app directory:

```sh
docker build -t constellation-counter-demo .
docker run --rm -p 8080:8080 constellation-counter-demo
```

Open `http://localhost:8080/dashboard`. The container runs the Next.js standalone server as a non-root user and listens on port 8080. Azure App Service for Linux can run the same image. For a sidecar-enabled app, set the main container target port to 8080. For a classic custom container, set `WEBSITES_PORT=8080`. Use `/api/demo/report` for health verification in generated demo mode.

[Microsoft's App Service container guide](https://learn.microsoft.com/en-us/azure/app-service/configure-custom-container) covers registry and port setup. Before a private pilot, require Spark-approved Entra ID sign-in, verify the dashboard and data routes reject unauthenticated requests, and agree on roles. Choose network access to SQL Server with Spark IT before adding or opening anything. [App Service Hybrid Connections](https://learn.microsoft.com/en-us/azure/app-service/app-service-hybrid-connections) is an option for a known private TCP host and port where the plan and environment support it. SQL Server authentication is separate from user sign-in. Set any approved read-only database credentials only in the host's secret configuration.

See the [Spark pilot plan](docs/spark-pilot.md) for the data request and meeting walkthrough.
