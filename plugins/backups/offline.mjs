import { keygen, pack, verify } from "./kit.ts";
const [action, ...args] = process.argv.slice(2);
function report(message, { skills }) {
  console.log(message);
  console.log(
    skills
      ? "Pi Skills drafts (optional): included."
      : "Pi Skills drafts (optional): NOT included. This archive cannot recover them.",
  );
}
try {
  process.umask(0o077);
  if (action === "keygen" && args.length === 1) {
    keygen(args[0]);
    console.log("Key created. Store separately and keep a secure spare.");
  } else if (action === "pack-stopped" && args.length === 3) {
    report("Encrypted add-on archive created and checked.", pack(...args));
  } else if (action === "verify" && args.length === 2) {
    report("Archive authentic; structural checks passed.", verify(...args));
  } else if (action === "extract" && args.length === 3) {
    report(
      "Private staging copy verified. No live data replaced. Review before use.",
      verify(...args),
    );
    console.log(
      "Keep Scheduler offline. Recheck restored approvals and event cursors before use.",
    );
  } else throw Error();
} catch {
  console.error(
    "Operation failed. Check the offline instructions, source state, key, permissions and unused destination. Do not trust partial output.",
  );
  process.exitCode = 1;
}
