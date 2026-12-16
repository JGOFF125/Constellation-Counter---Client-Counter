# Constellation Counter — Spark installation

The Azure web app and Windows collector are separate parts of the same product. This package is built from the live-integration branch. The public preview remains simulated. Spark's live reports belong only in its approved environment.

## 1. Download and prepare

The handoff contains:

- **constellation-azure.zip** — prebuilt Linux Node.js web app; deploy this archive as-is to Azure App Service.
- **constellation-windows-collector.zip** — extract this archive on the Windows machine that will collect reports.
- **SHA256SUMS.txt** — checksums for both packages.
- **START-HERE.md** — this guide.

No production data, tenant IDs, passwords, SAS tokens or private server addresses are bundled. Keep the actual configuration and credentials outside Git and outside the web application folder.

Suggested Windows layout (use paths approved by Spark IT):

- `C:\ProgramData\ConstellationCounter\collector\` — extracted collector, read-only to task account
- `C:\ProgramData\ConstellationCounter\private\` — private configuration and, if used, credential files

Restrict access to the private directory to the collector account and approved administrators. All following checks run from the collector directory with the same Windows account that will run the scheduled task.

## 2. Configure the Windows collector

Copy `spark-collector.example.json` to `C:\ProgramData\ConstellationCounter\private\spark-collector.json`. Fill in the server, database, schema, view, site code, approved entrance names and private storage container URL. Use the exact reporting database, schema and view from Brian’s email. Confirm that ScanTime represents the beginning of the local Calgary quarter-hour.

Leave opening occupancy as null until Spark has confirmed a reliable opening baseline. Actual occupancy remains an estimate; missing sensor readings or an unknown baseline are not treated as zero.

For SQL, use `SPARK_SQL_AUTH: "integrated"` if the scheduled Windows identity has read access to the view. Otherwise select `"sql"` for a read-only SQL login. Do not grant write access. Confirm that SQL's TLS certificate is trusted by the collector.

The Traf-Sys credential is a service account for Traf-Sys only. It does not authenticate to Microsoft or SQL Server. The collector keeps the login server-side and gets hourly data using the vendor API.

### Credentials

Use Spark's approved secret store if available. Load the variables described in [Traf-Sys-Setup.md](Traf-Sys-Setup.md) into the scheduled collector process. No passwords should be passed as command arguments.

Alternatively, on Windows only, the included helper can store encrypted credentials for the exact task account on that exact computer. Create the private directory first and secure it with Spark IT's normal permissions. For the optional encrypted files, run:

```powershell
$private = 'C:\ProgramData\ConstellationCounter\private'
powershell.exe -NoProfile -File .\save-spark-secret.ps1 -Source TrafSys -SecretDirectory $private
# Only if using a SQL login rather than Windows integrated authentication:
powershell.exe -NoProfile -File .\save-spark-secret.ps1 -Source Sql -SecretDirectory $private
# After private Azure Storage has been created:
powershell.exe -NoProfile -File .\save-spark-secret.ps1 -Source StorageWrite -SecretDirectory $private
```

Prompts hide passwords. Windows encrypts the passwords for the account that generated the files. If the task account or computer changes, create new encrypted files from that account on the new computer. The helper refuses to create credential files on Linux or macOS. Keep the files private even though their credential values are encrypted.

## 3. Run independent read-only checks

Choose a completed day with known attendance and ticket scans. In these commands replace the example date with that day.

```powershell
$private = 'C:\ProgramData\ConstellationCounter\private'
$config = Join-Path $private 'spark-collector.json'
$date = 'YYYY-MM-DD'
powershell.exe -NoProfile -File .\check-spark-connections.ps1 -Source Locations -Date $date -ConfigPath $config -SecretDirectory $private
powershell.exe -NoProfile -File .\check-spark-connections.ps1 -Source TrafSys -Date $date -ConfigPath $config -SecretDirectory $private
powershell.exe -NoProfile -File .\check-spark-connections.ps1 -Source Sql -Date $date -ConfigPath $config -SecretDirectory $private
powershell.exe -NoProfile -File .\check-spark-connections.ps1 -Source All -Date $date -ConfigPath $config -SecretDirectory $private
powershell.exe -NoProfile -File .\publish-live-report.ps1 -Date $date -ConfigPath $config -SecretDirectory $private -ValidateOnly
```

Omit `-SecretDirectory $private` if the task process receives the secrets from an approved store instead. The Locations check only retrieves site codes and door names for IT to select. The other checks show the number of returned readings or rows, not individual customer records, passwords or SAS links. None uploads a report. A check can report a missing or incomplete reading even though credentials work. Use an open day and confirm the selected doors before continuing.

A completed 9 am–4 pm Calgary day has up to seven complete hourly Traf-Sys readings and 28 ticket scan intervals. Ticket rows can include multiple report groups each quarter-hour; no rows for a group can mean no scans. A missing attendance interval is not a zero count.

## 4. Prepare the Spark Azure web app

Brian or an approved administrator can use an existing Spark subscription. Configure an Azure App Service for Linux using Node.js 24 LTS and select an approved plan appropriate to the internal staff traffic. Create or select approved private Azure Blob Storage. Use separate narrowly scoped, expiring read and write credentials; disable anonymous blob access and do not put storage credentials in public code. The collector requires write access to the report container; the app requires read access.

First configure authentication with an approved Spark tenant and staff assignments. Keep live mode off until access is verified. The app's settings:

| Name | Value |
| --- | --- |
| CONSTELLATION_MODE | live |
| LIVE_BLOB_CONTAINER_URL | Approved private container URL, without a query string |
| LIVE_BLOB_READ_SAS | Read-only SAS |
| SCM_DO_BUILD_DURING_DEPLOYMENT | false |

Use Azure's application settings (or an approved secure secret reference) for the read SAS. Enable HTTPS and configure App Service Authentication with Spark's Microsoft Entra tenant. **Require sign-in on all application routes and restrict access to approved Spark staff.** The live endpoint also checks the platform-provided authentication-enabled flag and Microsoft identity; do not manually set Azure’s read-only WEBSITE_AUTH_ENABLED setting. A tenant-wide login alone isn't sufficient for restricting staff access. Use the approved staff group or individual assignments in Spark's enterprise application, and verify authorization. Do not expose the live application before authentication and network settings have been verified.

Set the startup command to `HOSTNAME=0.0.0.0 node server.js`. Deploy the inner web archive from the Azure CLI in an approved session:

```bash
az webapp deploy --resource-group <resource-group> --name <app-name> --src-path constellation-azure.zip --type zip
```

Do not deploy the GitHub source ZIP or the collector ZIP as the web app. The web app does not need SQL or Traf-Sys credentials. Confirm access from App Service to the approved private storage endpoint; choose network controls based on Spark's infrastructure and selected App Service plan.

## 5. Publish one approved day

After private storage and authentication are in place, repeat the validation command without `-ValidateOnly` to publish a report:

```powershell
powershell.exe -NoProfile -File .\publish-live-report.ps1 -Date $date -ConfigPath $config -SecretDirectory $private
```

The collector writes a daily JSON snapshot containing aggregate readings, not full ticket records. It requires both sources to respond and validates the report before replacing that day's snapshot. If a query or upload fails, the dashboard should show delayed or incomplete data rather than inventing a new count. Check the selected day's report in the authenticated dashboard and compare both sources against Spark's systems.

## 6. Schedule the collector

In Windows Task Scheduler, create an approved task for the collector identity with access to SQL, the Traf-Sys HTTPS service and Azure Storage.

- Use the actual Windows account that has access to the credentials and SQL.
- Program: `powershell.exe`
- Arguments: `-NoProfile -NonInteractive -File "C:\ProgramData\ConstellationCounter\collector\publish-live-report.ps1" -ConfigPath "C:\ProgramData\ConstellationCounter\private\spark-collector.json" -SecretDirectory "C:\ProgramData\ConstellationCounter\private"`
- If using an approved secret store instead, omit SecretDirectory and make sure the task runner loads the process environment before starting the script.
- Configure a daily trigger every 15 minutes from 9:15 am through at least 4:30 pm Calgary time. If the machine uses another time zone, schedule equivalent times or repeat throughout the day; the collector itself uses Calgary time and exits before any complete interval is available.
- Choose the setting that prevents a second instance from starting while a run is still active. Ensure failures are visible to IT; monitor failed task runs and the latest report timestamp.
- Do not pass the report date in the recurring task; it automatically chooses the current Calgary day. A specific completed day can be republished manually.

Ticket rows are refreshed using complete 15-minute windows. Traf-Sys reports completed hourly windows. Querying every 15 minutes does not turn hourly counts into quarter-hour measurements.

## 7. Password rotation

For the encrypted Windows files, run the Traf-Sys save command in step 2 again as the task identity, enter the new credential, then run the independent Traf-Sys check. The next task run reads the replacement credential. If using Spark's secret store, update the password there and verify the task receives the new value. No web redeployment is needed. Use the same process for SQL passwords and write SAS renewal; update the read SAS in the Azure application settings separately.

## 8. Scanned ticket value

Ticket sales → Show scanned ticket value uses only completed scan rows. The existing five-column export and view work as supplied. Older snapshots without fare names still show counts. Republish them with the updated collector to enable estimates. Compare with previous day uses the same source and Calgary cutoff. Imported CSVs compare all available rows and may cover partial days.

- The pilot uses simulated paid scans split across adult, child, student and senior fares. Prices are CAD from [general admission](https://www.sparkscience.ca/plan-your-visit/admission) and [Fair Entry](https://www.sparkscience.ca/fair-entry-program), checked December 16, 2026. Review the mapping in lib/ticket-value.ts when fares change. The same reference prices apply to both days.
- Only known ADM-PAID fares are estimated. Unmatched tickets and other groups such as Connections stay in scan counts. Discounts, bundles, repeat scans and advance purchases can make list prices differ from receipts.
- For recorded values, Spark can supply a ScannedNetCents column in a CSV or add an integer or bigint column to its approved SQL view and set SPARK_SQL_NET_COLUMN in the collector JSON to that column name. Leave the setting out until the view is ready. Each row needs a nonnegative integer total in CAD cents for the scanned tickets in that row, after discounts and excluding taxes. Use zero for confirmed free access. Do not multiply by Qty again. Allocate bundles once and exclude duplicate or refunded value upstream. Validate two dates against the source before use. Never include payment or visitor identifiers.
- Recorded totals replace estimates across all groups. A day with missing values cannot be compared with a priced day. The scan date can differ from the payment date, so this view cannot report daily cash flow.

If every selected entrance is missing after a complete hour, the collector keeps the previous snapshot. Check the task log and rerun the connection test. Before the first hour closes, ticket updates can still arrive.

## 9. Sign-off checklist

- [ ] Traf-Sys selected site and entrance doors confirmed, including local time and hour-ending convention.
- [ ] SQL query results match ReportingPlus totals for the chosen day.
- [ ] Both independent checks and the validation-only run pass with the scheduled identity.
- [ ] Private storage write succeeds and its published aggregate matches the source totals.
- [ ] Approved staff can sign in and see live reports; signed-out and unassigned users cannot access them.
- [ ] Ticket scans sorted descending, newest attendance first, CSV contains correct interval lengths.
- [ ] No live reports or credentials are accessible from the student or public demo.
- [ ] Scheduled runs update the report through closing; missing data is not presented as zero.
- [ ] Password rotation and expiry renewal procedures tested by IT.
- [ ] Saved prior approved build available for rollback; if necessary disable the task and redeploy the prior package without removing authentication.

Do not consider the production installation complete until Spark has verified these checks in its own tenant and network.

References: [App Service ZIP deployment](https://learn.microsoft.com/azure/app-service/deploy-zip), [Microsoft Entra authentication](https://learn.microsoft.com/azure/app-service/configure-authentication-provider-aad), [Windows encrypted credential files](https://learn.microsoft.com/powershell/module/microsoft.powershell.utility/export-clixml).
