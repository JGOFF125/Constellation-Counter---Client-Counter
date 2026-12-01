import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

export function demoDatabase() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error("FIREBASE_PROJECT_ID is required");

  const name = "constellation-demo";
  const app = getApps().find((app) => app.name === name) ?? initializeApp({ projectId }, name);
  return getFirestore(app);
}
