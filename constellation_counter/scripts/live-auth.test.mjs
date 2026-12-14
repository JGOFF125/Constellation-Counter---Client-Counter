import assert from "node:assert/strict";
import { test } from "node:test";
import { hasAzureStaffIdentity } from "../lib/live-auth.ts";

const azure = { WEBSITE_INSTANCE_ID: "synthetic", WEBSITE_AUTH_ENABLED: "True" };
const principal = (provider = "aad", claims = [{ typ: "sub", val: "synthetic-identity" }]) =>
  new Headers({ "x-ms-client-principal": Buffer.from(JSON.stringify({ auth_typ: provider, claims })).toString("base64") });

test("never trusts identity headers without Azure App Service authentication", () => {
  assert.equal(hasAzureStaffIdentity(principal(), {}), false);
  assert.equal(hasAzureStaffIdentity(principal(), { WEBSITE_INSTANCE_ID: "synthetic" }), false);
  assert.equal(hasAzureStaffIdentity(principal(), { ...azure, WEBSITE_AUTH_ENABLED: "False" }), false);
  assert.equal(hasAzureStaffIdentity(principal(), { WEBSITE_AUTH_ENABLED: "true" }), false);
});

test("requires a Microsoft principal from the enabled authentication module", () => {
  assert.equal(hasAzureStaffIdentity(new Headers(), azure), false);
  assert.equal(hasAzureStaffIdentity(new Headers({ "x-ms-client-principal": "invalid" }), azure), false);
  assert.equal(hasAzureStaffIdentity(principal("google"), azure), false);
  assert.equal(hasAzureStaffIdentity(principal("aad", []), azure), false);
  assert.equal(hasAzureStaffIdentity(principal(), azure), true);
});
