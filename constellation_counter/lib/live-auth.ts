// Solo confio en la identidad cuando Azure tiene su autenticacion integrada activa
export function hasAzureStaffIdentity(headers: Headers, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!env.WEBSITE_INSTANCE_ID || env.WEBSITE_AUTH_ENABLED?.toLowerCase() !== "true") return false;
  const header = headers.get("x-ms-client-principal");
  if (!header) return false;
  try {
    const principal = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
    // Azure filtra los encabezados externos; el acceso del equipo se configura en Entra
    return principal?.auth_typ === "aad" && Array.isArray(principal.claims) && principal.claims.length > 0;
  } catch {
    return false;
  }
}
