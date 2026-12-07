
import { redirect } from "next/navigation";

// Mando la entrada del sitio al login de demo
export default function HomePage() {
  redirect("/login");
}
