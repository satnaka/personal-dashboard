// @vitest-environment node
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { verifyPagesBundle } from "../scripts/pages-bundle.mjs";

const db = { name: "DB", type: "d1", id: "expected-db" };
const config = JSON.stringify({ d1_databases: [{ binding: "DB", database_id: db.id }] });
const build = { wrangler_config_hash: createHash("sha256").update(config).digest("hex") };

async function bundle(bindings?: typeof db[]) {
  const form = new FormData();
  form.set("metadata", JSON.stringify({ main_module: "worker.js", bindings }));
  form.set("worker.js", new Blob(["export default {}"]), "worker.js");
  return Buffer.from(await new Response(form).arrayBuffer());
}

it("accepts a Pages worker bound to the configured database", async () => {
  await expect(verifyPagesBundle(config, build, await bundle([db]))).resolves.toBeUndefined();
});

it("rejects an unbound worker even when the Pages config hash matches", async () => {
  await expect(verifyPagesBundle(config, build, await bundle())).rejects.toThrow("D1 binding");
});

it("rejects incorrect D1 targets and metadata left over from another build", async () => {
  const wrong = await bundle([{ ...db, id: "other-db" }]);
  await expect(verifyPagesBundle(config, build, wrong)).rejects.toThrow("D1 binding");
  await expect(verifyPagesBundle(config, {}, await bundle([db]))).rejects.toThrow("Stale");
});
