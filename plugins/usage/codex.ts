import { spawn } from "node:child_process";
import { windows } from "./official.ts";
import type { Window } from "./official.ts";
// Only the official local app-server protocol. No shell, prompt, tool or model requests.
export function codex(
  binary: string,
  home: string,
  timeout = 5000,
): Promise<Window[]> {
  return new Promise((resolve) => {
    const child = spawn(binary, ["app-server"], {
      cwd: home,
      stdio: ["pipe", "pipe", "ignore"],
      env: { HOME: home, PATH: "/usr/local/bin:/usr/bin:/bin" },
    });
    let ended = false,
      phase = 1,
      buffer = "",
      bytes = 0;
    const timer = setTimeout(() => finish(), timeout);
    function finish(rows: Window[] = []) {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      child.stdin.destroy();
      child.stdout.destroy();
      child.kill("SIGKILL");
      resolve(rows);
    }
    function send(method: string, id?: number, params?: object) {
      child.stdin.write(JSON.stringify({ method, id, params }) + "\n");
    }
    child.once("error", () => finish());
    child.once("close", () => finish());
    child.stdin.once("error", () => finish());
    child.stdout.once("error", () => finish());
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      bytes += Buffer.byteLength(chunk);
      if (bytes > 262144) return finish();
      buffer += chunk;
      while (!ended && buffer.includes("\n")) {
        const end = buffer.indexOf("\n");
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        try {
          const msg = JSON.parse(line);
          if (msg.method && msg.id == null) continue;
          if (msg.id !== phase || msg.error || !msg.result || msg.method)
            return finish();
          if (phase === 1) {
            phase++;
            send("initialized");
            send("account/read", phase, { refreshToken: false });
          } else if (phase === 2) {
            if (msg.result.account?.type !== "chatgpt") return finish();
            phase++;
            send("account/rateLimits/read", phase);
          } else return finish(windows("ChatGPT", msg.result));
        } catch {
          return finish();
        }
      }
    });
    send("initialize", 1, {
      clientInfo: { name: "pi_usage", title: "Pi Usage", version: "0.1.1" },
    });
  });
}
