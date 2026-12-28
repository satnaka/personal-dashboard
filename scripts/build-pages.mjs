import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { verifyPagesBundle } from "./pages-bundle.mjs";

const require = createRequire(import.meta.url);
const pkg = require.resolve("wrangler/package.json");
const wrangler = join(dirname(pkg), require(pkg).bin.wrangler);
const output = "artifacts/pages";
mkdirSync(output, { recursive: true });

// Wrangler 4.116 needs BOTH paths to include wrangler.jsonc bindings in the
// multipart bundle. A build without them can succeed but have no env.DB.
execFileSync(process.execPath, [
  wrangler, "pages", "functions", "build", "functions",
  "--project-directory", ".",
  "--build-output-directory", "dist",
  "--build-metadata-path", join(output, "pages-metadata.json"),
  "--output-config-path", join(output, "functions-filepath-routing-config.json"),
  "--outfile", join(output, "_worker.bundle")
], { stdio: "inherit" });

await verifyPagesBundle(
  readFileSync("wrangler.jsonc", "utf8"),
  JSON.parse(readFileSync(join(output, "pages-metadata.json"), "utf8")),
  readFileSync(join(output, "_worker.bundle"))
);
console.log("Verified Pages Functions bundle: DB matches the configured D1 database.");
