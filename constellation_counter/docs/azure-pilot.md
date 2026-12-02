# Azure App Service pilot

## Build from Windows

I keep developing on Windows. The **Build Azure pilot** workflow builds from `tests` on Linux and uploads the `constellation-azure.zip` deployment package. Download the artifact and extract the outer GitHub artifact archive to get the deployment ZIP.

## Set up the test app

Use an existing Spark-approved Azure App Service for Linux with the managed Node.js 24 stack. Set the startup command to `HOSTNAME=0.0.0.0 node server.js`. The server uses the port supplied by App Service.

Set `DEMO_STORE=generated` and `SCM_DO_BUILD_DURING_DEPLOYMENT=false` in the app settings. The ZIP already contains the built server, runtime dependencies, and static assets. Deploy it to the test app using the Azure CLI in Cloud Shell:

```sh
az webapp deploy --resource-group <resource-group> --name <test-app> --src-path constellation-azure.zip --type zip
```

Open `/dashboard` and check the demo's reports, attendance order, ticket categories and replay. The public Vercel production deployment is separate from this pilot.

## Before using Spark data

Have Spark confirm Microsoft Entra access for approved staff and the network path to SQL Server. Verify the dashboard and report routes enforce the intended access. Keep the SQL login read-only and scoped to the view Brian approves. Use the pilot with generated data while those setup details are pending.

[Microsoft's ZIP deployment guide](https://learn.microsoft.com/en-us/azure/app-service/deploy-zip) · [Node.js startup settings](https://learn.microsoft.com/en-us/azure/app-service/configure-language-nodejs)
