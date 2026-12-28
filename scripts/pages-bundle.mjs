import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import ts from "typescript";

export async function verifyPagesBundle(configText, build, bytes) {
  const { config, error } = ts.parseConfigFileTextToJson("wrangler.jsonc", configText);
  assert(!error, "Invalid wrangler.jsonc");
  const db = config.d1_databases?.find(item => item.binding === "DB");
  assert(db?.database_id, "Missing D1 database ID for DB in wrangler.jsonc");
  assert.equal(build.wrangler_config_hash, createHash("sha256").update(configText).digest("hex"),
    "Stale Pages build metadata: wrangler.jsonc does not match");

  // Read the actual upload, not just the project settings or local dev bindings.
  const firstLine = bytes.indexOf("\r\n");
  assert(firstLine > 2 && bytes.toString("ascii", 0, 2) === "--", "Invalid Pages bundle");
  const boundary = bytes.toString("ascii", 2, firstLine);
  const form = await new Response(bytes, {
    headers: { "Content-Type": "multipart/form-data; boundary=" + boundary }
  }).formData();
  const metadata = JSON.parse(form.get("metadata"));
  assert(metadata?.main_module && form.has(metadata.main_module), "Missing Pages worker module");
  const bindings = metadata.bindings?.filter(binding => binding.name === "DB");
  assert(bindings?.length === 1 && bindings[0].type === "d1" && bindings[0].id === db.database_id,
    "Refusing deployment: Pages bundle is missing the correct D1 binding for DB");
}
