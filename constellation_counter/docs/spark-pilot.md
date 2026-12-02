# Constellation Counter pilot

## What I want to agree on

I want to keep the demo safe to share and give Spark a path to run the app with its own data. The public demo uses synthetic figures. It can run without Firestore or a connection to Spark's systems.

| Option | What Spark would provide | Where it runs |
| --- | --- | --- |
| 1. Agree on the format | Column names and types, or a fake sample with the same shape | Our demo and local development |
| 2. Try an aggregate export | A few approved days of counts, with no transactions or customer fields | Only in an approved Spark environment if the extract is real |
| 3. Run an internal pilot | Access through a read-only SQL Server login limited to approved reporting views, plus the Traf-Sys feed | In Spark's environment, behind Spark-approved sign-in |

I would start with option 1. If Spark is comfortable with option 2, one weekday and one weekend day let us compare the demo against different traffic patterns without needing the underlying records. Spark can also keep the extract internal and share only whether our totals and labels match.

## The smallest data request

| Feed | What I need |
| --- | --- |
| SQL Server reporting view | View definition, sample rows, time zone, interval timestamp meaning, category labels and counts. Brian plans to provide 15-minute intervals with the categories already assigned |
| Traf-Sys counts | Same-day sample if available, with entrance label, timestamp, interval length, entries and exits. Keep the source interval when mapping portal or API data |
| Ticket categories | Confirm which date the categories report against and what each category counts. The demo uses paid admissions, comp admissions and memberships until the sample confirms the labels |
| Admission scans | Date or interval and count, if available. Keep this separate from ticket sales and door crossings |
| Occupancy | Opening count or agreed zero baseline, which entrances to include, and how to identify missing readings. Show missing data separately from a confirmed zero |

A fake sample or column list is enough to design the mapping. The prototype's JSON format is for synthetic fixtures. An approved real extract would need an internal import path and a check that only the intended users can reach it.

## What I would show in the meeting

1. Open the Vercel demo and choose a date.
2. Show the 15-minute visitor flow and explain the difference between door crossings, people inside, tickets sold, and admissions.
3. Play a simulated day and show how the counts build up.
4. Ask which source provides each metric and what Spark would use to check our totals.
5. Agree on who can confirm the data shape, Azure network path, and application access.

## After the December 2 review

Brian plans to share the SQL view definition and a busy weekend sample, hopefully by lunchtime on December 3. He’ll also try to get entry and exit counts for the same day. The Traf-Sys portal export may have a different format from the live API. The credentials are pending paperwork.

1. Show the newest visitor-flow interval first. Show all categories present in the report and keep scans as their own count.
2. Map the SQL sample to the dashboard contract once it arrives. Compare category totals with the view output. For a same-day sensor sample, check timestamps, missing readings, opening occupancy and daily in/out totals separately.
3. Try the synthetic app in a Spark-approved Azure environment. Check staff sign-in, access to data routes, and the approved network path before connecting any live source.
4. Add the read-only SQL Server and Traf-Sys connections once access is approved. Keep credentials on the host and verify that a signed-out request cannot read live reports.

## Microsoft hosting recommendation

| Option | Fit for this app |
| --- | --- |
| Azure Static Web Apps | Worth a synthetic trial if Spark wants to try the free tier. The dashboard calls dynamic Next.js report routes, so it needs hybrid hosting. Microsoft lists hybrid Next.js support as preview. Confirm support for the exact app version and Spark’s SQL network path before choosing it for a pilot. [Next.js support](https://learn.microsoft.com/en-us/azure/static-web-apps/nextjs) |
| Azure App Service for Linux | Start here for the private pilot if Spark has a suitable plan. The existing standalone build has a Linux container recipe. App Service supports Entra sign-in and outbound networking options such as VNet integration or Hybrid Connections. Spark IT can confirm what fits its SQL Server setup. [Authentication](https://learn.microsoft.com/en-us/azure/app-service/app-service-authentication-overview) · [Networking](https://learn.microsoft.com/en-us/azure/app-service/networking-features) |

References are available in [the app README](../README.md).
