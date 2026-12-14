# Constellation Counter | Traf-Sys setup

This adds direct Traf-Sys support to the existing Windows collector in the live-integration branch. For the packaged install, independent connection checks and encrypted Windows credential option, start with [START-HERE.md](START-HERE.md).

## How the two sources work

- Traf-Sys returns inbound and outbound counts by site, location and hour
- ReportingPlus returns ticket scans grouped by 15-minute interval
- The collector queries both sources, publishes an aggregate JSON report to private Azure Blob Storage and the authenticated dashboard reads it
- The dashboard shows hourly attendance alongside 15-minute ticket scans, and exports the actual interval length in the attendance CSV

I tested the Traf-Sys service with a read-only request for an existing day. It returned valid hourly records. The collector uses GetCustomerDataDateString over HTTPS with the site credentials Brian supplied. The extra GetLocationData operation returned no rows in the small test window.

## Configure the Windows collector

Use the source checkout, including the shared PowerShell scripts in constellation_counter/scripts. The Azure deployment ZIP contains the web server and static assets. Keep the collector on an approved Windows server that can reach SQL Server, Traf-Sys and Azure Storage.

Add these settings to the environment of the account that runs the scheduled collector or load their values from Spark's approved secret store before each run.

| Variable | Value |
| --- | --- |
| SPARK_TRAFFIC_SOURCE | trafsys |
| TRAFSYS_SITE_CODE | Exact site code as returned by Traf-Sys, preserving leading zeroes |
| TRAFSYS_LOCATIONS | JSON array of the exact door location names approved by Spark, for example `["North Entrance","South Entrance"]` |
| TRAFSYS_USERNAME | Traf-Sys service account username |
| TRAFSYS_PASSWORD | Current Traf-Sys service account password |
| TRAFSYS_OPENING_OCCUPANCY | Optional confirmed count of people inside at 9 am, if the same baseline is valid for each day. Leave unset if unknown |

The endpoint is https://portal.trafnet.com/dataservice/trafsysdata.asmx. The public [WSDL](https://portal.trafnet.com/dataservice/trafsysdata.asmx?WSDL) defines the SOAP messages.

Choose only the building entrance counters Brian confirms. Internal exhibit counters can inflate building occupancy and must be left out unless Spark confirms they represent an actual boundary crossing. If one selected location has no row for an hour, the collector omits that hour instead of treating it as zero. An observed zero is kept. The first complete hour starts at 9 am and ends at 10 am Calgary time. The last starts at 3 pm and ends at 4 pm. Confirm the time zone and hour-ending convention with Spark before operational use.

Before the first hour ends, a ticket report can arrive without a completed entrance reading. Starting at the 10:15 Calgary collection, a response with no complete hours for the chosen doors fails validation and leaves the previous snapshot in place. The scheduled task must alert IT on failure. If only some hours are missing, the dashboard shows the available readings with a warning. Run the read-only TrafSys check in START-HERE.md to identify missing interval start times on a completed day.

The alternative normalized JSON feed stays available with `SPARK_TRAFFIC_SOURCE=json` or the setting omitted.

## Password rotation

1. Rotate the Traf-Sys account password in the normal vendor workflow
2. Update TRAFSYS_PASSWORD for the Windows task account or in the approved secret store used by the task
3. Start a new run from Task Scheduler to check the connection
4. Verify that the latest timestamp on the internal dashboard advances

The next collector process reads the current settings. If it is launched by an already-running service that inherits its environment, reload that service's configuration so it receives the updated value. The dashboard code and Azure deployment package do not require redeployment for a credential change. Keep the password out of Git, the browser, task arguments and logs.

## Keep the existing SQL and Azure configuration

| Component | Required configuration |
| --- | --- |
| Windows collector | SPARK_SQL_SERVER, SPARK_SQL_DATABASE, SPARK_SQL_SCHEMA, SPARK_SQL_VIEW, SPARK_SQL_USER and SPARK_SQL_PASSWORD (or SPARK_SQL_AUTH=integrated for a Windows identity with read-only access) |
| Windows collector | LIVE_BLOB_CONTAINER_URL and LIVE_BLOB_WRITE_SAS |
| Azure App Service | CONSTELLATION_MODE=live, LIVE_BLOB_CONTAINER_URL and LIVE_BLOB_READ_SAS |
| Azure App Service authentication | Spark's Entra tenant with access restricted to approved staff |

Use the SQL view Brian supplied with a read-only account, and a private Blob Storage container with separate scoped read and write permissions. The public deployment continues to use simulated reports.

## Check the collector before scheduling it

In an approved Windows PowerShell session with the settings available, run from constellation_counter:

```powershell
powershell.exe -NoProfile -File .\scripts\publish-live-report.ps1 -Date YYYY-MM-DD
```

Use a completed day approved for testing. Compare the hourly attendance with Traf-Sys, check ticket totals against the reporting view and confirm the selected doors and opening baseline with Brian. The script reports the number of published intervals and ticket rows. It stops on a query or upload error so the previous report remains available. After validation, schedule a run every 15 minutes during the reporting window and confirm the final report after closing. The collector never invents quarter-hour counter readings.

The live app needs its database access, private storage, scheduled collector and staff authentication configured inside Spark before any real report is accessible. The GitHub Actions build packages the updated app for installation; it does not deploy to the client tenant.
