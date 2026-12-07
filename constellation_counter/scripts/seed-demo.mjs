import { parseArgs } from "node:util";
import { addDays, demoCollection, demoDate, isReportDate, makeDemoReport } from "../lib/demo-data.ts";
import { demoDatabase } from "../lib/firestore-demo.ts";
import { toTrafSysHours } from "../lib/trafsys.ts";

const { values } = parseArgs({
  options: { cloud: { type: "boolean" }, "end-date": { type: "string" }, preview: { type: "boolean" } },
});
const endDate = values["end-date"] ?? demoDate();
if (!isReportDate(endDate) || endDate > demoDate()) throw new Error("Choose a valid completed end date");

// Con preview veo un día antes de cargar reportes
if (values.preview) {
  const report = makeDemoReport(endDate);
  console.log(JSON.stringify({ report, trafSysHours: toTrafSysHours(report) }, null, 2));
} else {
  // Reviso que esté usando un proyecto de demo
  const { FIRESTORE_EMULATOR_HOST, FIREBASE_PROJECT_ID } = process.env;
  if (FIRESTORE_EMULATOR_HOST) {
    if (!FIREBASE_PROJECT_ID?.startsWith("demo-")) throw new Error("Use an emulator project ID starting with demo-");
  } else if (!values.cloud || !FIREBASE_PROJECT_ID || FIREBASE_PROJECT_ID.startsWith("demo-")) {
    throw new Error("For a cloud seed, pass --cloud and set FIREBASE_PROJECT_ID to the dedicated demo project");
  }

  const db = demoDatabase();
  // Cargo los 56 días juntos en Firestore
  const batch = db.batch();
  for (let index = 0; index < 56; index++) {
    const date = addDays(endDate, -index);
    batch.set(db.collection(demoCollection).doc(date), makeDemoReport(date));
  }
  await batch.commit();
  console.log("Seeded 56 synthetic daily reports through " + endDate);
}
