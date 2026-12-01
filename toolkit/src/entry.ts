// Process entry point for the bundled CLI and for `node src/entry.ts` during development.
import { main } from "./cli.ts";

process.exitCode = await main(process.argv.slice(2));
