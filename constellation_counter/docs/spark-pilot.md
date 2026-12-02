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
| People counting | Sensor or entrance label, interval start, time zone, interval length, entries and exits. Confirm if counts are available every 15 minutes. Keep hourly readings hourly until a finer feed is approved |
| Ticket sales | Reporting date or interval, ticket category, and quantity sold. Confirm whether to use purchase date or visit date, and how refunds and family packages count |
| Admission scans | Date or interval and count, if available. Keep this separate from ticket sales and door crossings |
| Occupancy | Opening count or agreed zero baseline, which entrances to include, and how to identify missing readings. Show missing data separately from a confirmed zero |

A fake sample or column list is enough to design the mapping. The prototype's JSON format is for synthetic fixtures. An approved real extract would need an internal import path and a check that only the intended users can reach it.

## What I would show in the meeting

1. Open the Vercel demo and choose a date.
2. Show the 15-minute visitor flow and explain the difference between door crossings, people inside, tickets sold, and admissions.
3. Play a simulated day and show how the counts build up.
4. Ask which source provides each metric and what Spark would use to check our totals.
5. Agree on who can confirm the data shape, Azure network path, and application access.

## What I would build next

1. Map a fake or redacted sample to the dashboard contract and test opening occupancy, missing intervals, refunds, and a known daily total.
2. Try the container in a Spark-approved Azure environment. Confirm if App Service can use an existing plan and approved private network path for SQL Server. Ask whether user access should be restricted through their Microsoft Entra tenant and which groups need access.
3. Add the read-only SQL Server and Traf-Sys connections after Spark approves the query and network path. Keep credentials on the host. Have Spark verify that a signed-out request cannot read live reports.

References are available in [the app README](../README.md).
