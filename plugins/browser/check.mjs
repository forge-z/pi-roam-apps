// Optional smoke test; never downloads a browser.
import { homedir } from "node:os";
import { findChrome } from "./chrome.ts";
import { probe } from "./installer.ts";
const executable = await findChrome(process.argv[2], homedir());
const result = !executable ? "missing" : process.getuid?.() === 0 ? "root" : await probe(executable);
console.log(`Chromium check: ${result}`);
if (result !== "ready") process.exitCode = 1;
