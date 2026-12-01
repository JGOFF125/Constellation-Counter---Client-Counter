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

- Responsive dashboard with TELUS Spark branding
- Overview, Attendance and Ticket sales navigation
- Live Melbourne sensor 3 directional counts, refreshed every 60 seconds
- Five newest available readings in the attendance panel
- Historical date selection under Attendance for sensor 11 at 09:00 Melbourne local time
- Loading, empty and error states for the historical sample

I keep the historical sample separate from the live overview because they use different sensors and reporting windows

I use April 19, 2026 as the starting historical sample date and other dates may have no available records

I display Melbourne directional counts as test data, not Spark occupancy or unique visitors

## Still pending

- Spark database connection
- Persistent storage and repeatable demo fixtures
- Ticket sales component
- Full attendance charts and reporting periods
- Real authentication and authorization where required by the approved use cases

I keep the team tasks and submission requirements in [the Phase 3 work plan](../docs/phase-3-plan.md)

## Checks

```bash
npm run lint
npm run build
```

## Constellation Counter demo data

Use Node 24 and run `npm ci`, then `npm run dev`. The dashboard uses a repeatable, synthetic dataset by default. It includes 28 Calgary-time, 15-minute intervals per day, directional entrance counts, estimated occupancy, ticket totals by type, and admission scans. The default date is the last completed Calgary day.

The model uses the [City of Calgary's reported 405,567 total Spark visits for 2024](https://pub-calgary.escribemeetings.com/filestream.ashx?DocumentId=330045#page=5) as a rough scale and [Spark's public admission types and hours](https://sparkscience.ca/plan-your-visit) as a reference. The daily patterns, team assumptions, ticket mix and reentries are simulated. [Melbourne's public directional counts](https://data.melbourne.vic.gov.au/explore/dataset/pedestrian-counting-system-past-hour-counts-per-minute/) are useful for testing irregular sensor input. They cover street traffic in the past hour and contain no ticket sales.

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

Omit `date` to request the latest completed day available in the selected demo store. The protected route returns only synthetic reports. The separate public dashboard endpoint also serves demo data so that the current prototype can run with its local demo login. Microsoft sign-in, role management, the live vendor integrations, a confirmed capacity and forecasting remain separate work.

### Simulated live view

In the dashboard, choose a report date and select **Play simulated day**. The replay starts at opening and advances five simulated minutes every second. Occupancy, entries, exits, sales and the current 15-minute interval update as it runs. Ticket activity within a day is simulated using the arrival curve. At closing, totals match the completed report exactly. **Back to daily report** restores all historical figures for the chosen date.

The replay runs from the existing report in the browser. It makes no live vendor requests and requires no scheduled server jobs or Firestore writes. Keep the report format stable as we add separate Traf-Sys and SQL Server data providers. The hosting decision can remain separate from those providers.
