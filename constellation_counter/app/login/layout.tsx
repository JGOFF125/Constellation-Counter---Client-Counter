import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";

async function DemoOnly({ children }: { children: ReactNode }) {
  await connection();
  if (process.env.CONSTELLATION_MODE === "live") redirect("/dashboard");
  return children;
}

export default function LoginLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={null}><DemoOnly>{children}</DemoOnly></Suspense>;
}
