import { keygen, pack, verify } from "./kit.ts";
const [action, ...args] = process.argv.slice(2);
try {
  process.umask(0o077);
  if (action === "keygen" && args.length === 1) {
    keygen(args[0]);
    console.log("Key created. Store separately and keep a secure spare.");
  } else if (action === "pack-stopped" && args.length === 3) {
    pack(...args);
    console.log("Encrypted add-on archive created and checked.");
  } else if (action === "verify" && args.length === 2) {
    verify(...args);
    console.log("Archive authentic; structural checks passed.");
  } else if (action === "extract" && args.length === 3) {
    verify(...args);
    console.log(
      "Private staging copy verified. No live data replaced. Review before use.",
    );
  } else throw Error();
} catch {
  console.error(
    "Operation failed. Check the offline instructions, source state, key, permissions and unused destination. Do not trust partial output.",
  );
  process.exitCode = 1;
}
