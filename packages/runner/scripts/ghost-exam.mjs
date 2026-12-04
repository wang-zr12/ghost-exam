#!/usr/bin/env node
import { register } from "tsx/esm/api";
import { fileURLToPath } from "node:url";

// npm links this tracked launcher before the first TypeScript build. Preserve the
// compiled CLI's direct-invocation check and its normal exit/error handling.
register();
const cli = new URL("../dist/cli.js", import.meta.url);
process.argv[1] = fileURLToPath(cli);
await import(cli.href);
