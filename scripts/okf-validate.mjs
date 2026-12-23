#!/usr/bin/env node
// Checks an Open Knowledge Format (OKF) bundle with the parser and the rules that
// the app uses. `--help` lists the options.
//
// Usage: node scripts/okf-validate.mjs docs

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const manifest = fileURLToPath(new URL("../Cargo.toml", import.meta.url));
const args = process.argv.slice(2).map((arg) => (arg.startsWith("-") ? arg : resolve(arg)));
const { status, error } = spawnSync(
  "cargo",
  ["run", "--quiet", "--manifest-path", manifest, "-p", "okf-core", "--example", "okf-validate", "--", ...args],
  { stdio: "inherit" },
);
if (error) {
  console.error(`The check needs Rust, because it runs the app's own parser: ${error.message}`);
}
process.exit(status ?? 2);
