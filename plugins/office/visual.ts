import type { Readable, Writable } from "node:stream";
import { spawn } from "node:child_process";
import { access, mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { Request } from "./contract.ts";

// A fresh sandboxed renderer with a private debugger pipe. No HTTP listener,
// shared profile, navigation tool, document script execution or live browser tab.
let rendering = false;
export async function render(
  html: string,
  format: Request["format"],
  page: number,
  signal?: AbortSignal,
) {
  if (
    rendering ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > 200 ||
    Buffer.byteLength(html) > 4 * 1024 * 1024
  )
    throw Error("Preview unavailable");
  signal?.throwIfAborted();
  rendering = true;
  try {
    return await raster(html, format, page, signal);
  } finally {
    rendering = false;
  }
}
async function raster(
  html: string,
  format: Request["format"],
  page: number,
  signal?: AbortSignal,
) {
  const root = join(homedir(), ".cache", "forge-browser", "chromium-1260");
  const bin = join(root, "chrome-linux64", "chrome"),
    libs = join(root, "runtime-trixie");
  await access(bin);
  const profile = await mkdtemp(join(tmpdir(), "office-view-"));
  const fonts = join(libs, "fonts.conf");
  const env = {
    HOME: profile,
    TMPDIR: profile,
    XDG_CACHE_HOME: profile,
    PATH: "/usr/bin:/bin",
    LANG: "C.UTF-8",
    ...(await access(fonts).then(
      () => ({
        LD_LIBRARY_PATH: join(libs, "usr/lib/x86_64-linux-gnu"),
        FONTCONFIG_FILE: fonts,
        XKB_CONFIG_ROOT: join(libs, "usr/share/X11/xkb"),
      }),
      () => ({}),
    )),
  };
  const child = spawn(
    bin,
    [
      "--headless",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-debugging-pipe",
      "--no-startup-window",
      "--disable-extensions",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--disable-background-networking",
      "--disable-component-update",
      "--disable-sync",
      "--disable-breakpad",
      "--disable-quic",
      "--no-pings",
      "--disable-javascript",
      "--proxy-server=http://127.0.0.1:0",
      "--proxy-bypass-list=<-loopback>",
      "--host-resolver-rules=MAP * ~NOTFOUND",
      "--user-data-dir=" + profile,
    ],
    {
      cwd: profile,
      env,
      detached: true,
      stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
    },
  );
  const tx = child.stdio[3] as Writable,
    rx = child.stdio[4] as Readable;
  let dead = false,
    seq = 0,
    sessionId: string | undefined,
    buf = "";
  let pending: ((answer?: any) => void) | undefined;
  const stop = () => {
    if (dead) return;
    dead = true;
    pending?.();
    if (child.pid)
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        /* exited */
      }
  };
  const timer = setTimeout(stop, 15000);
  signal?.addEventListener("abort", stop, { once: true });
  child.once("error", stop);
  child.once("exit", stop);
  tx.on("error", stop);
  rx.on("error", stop);
  rx.setEncoding("utf8");
  rx.on("data", (part: string) => {
    buf += part;
    if (buf.length > 4500000) return stop();
    while (buf.includes("\0")) {
      const i = buf.indexOf("\0");
      const packet = buf.slice(0, i);
      buf = buf.slice(i + 1);
      try {
        const msg = JSON.parse(packet);
        if (msg.id === seq && pending) {
          const done = pending;
          pending = undefined;
          done(msg.result);
        }
      } catch {
        stop();
      }
    }
  });
  async function call(method: string, params: object = {}) {
    if (dead || signal?.aborted) throw Error("Stopped");
    const result = await new Promise<any>((resolve) => {
      pending = resolve;
      tx.write(JSON.stringify({ id: ++seq, method, params, sessionId }) + "\0");
    });
    if (!result) throw Error("Render failed");
    return result;
  }
  try {
    const { targetId } = await call("Target.createTarget", {
      url: "about:blank",
    });
    sessionId = (
      await call("Target.attachToTarget", { targetId, flatten: true })
    ).sessionId;
    await call("Emulation.setScriptExecutionDisabled", { value: true });
    await call("Network.enable");
    await call("Network.setBlockedURLs", {
      urls: [
        "http://*",
        "https://*",
        "file://*",
        "ftp://*",
        "ws://*",
        "wss://*",
      ],
    });
    await call("Network.emulateNetworkConditions", {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    });
    await call("Emulation.setDeviceMetricsOverride", {
      width: 1920,
      height: 1440,
      deviceScaleFactor: 1,
      mobile: false,
    });
    const { frameTree } = await call("Page.getFrameTree");
    const prefix = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; object-src 'none'; frame-src 'none'"><meta name="referrer" content="no-referrer">`;
    const sheet = page - 1;
    const css = `[style*="Calibri"], [style*="Arial"]{font-family:"Liberation Sans",sans-serif!important}*{animation:none!important;transition:none!important}html,body,.main,.sheet-slider,.table-wrapper{height:auto!important;overflow:visible!important;display:block!important;padding:0!important;margin:0!important} .sidebar,.page-counter,.sidebar-toggle,.toggle-zone,.sheet-tabs,.file-title,.slide-notes,.slide-label{display:none!important} .sheet-content{display:none!important}.sheet-content[data-sheet="${sheet}"]{display:block!important}.slide-container:not([data-slide="${page}"]){display:none!important}.slide-wrapper{display:block!important}.slide-container{align-items:start!important}.page-wrapper{margin:0!important}`;
    const content =
      prefix + html.replace(/^[\s\S]*?<head>/i, "") + `<style>${css}</style>`;
    await call("Page.setDocumentContent", {
      frameId: frameTree.frame.id,
      html: content,
    });
    const { root: doc } = await call("DOM.getDocument", { depth: 0 });
    const selector =
      format === "xlsx"
        ? ".sheet-content"
        : format === "pptx"
          ? ".slide-container .slide"
          : ".page-wrapper .page";
    const { nodeIds } = await call("DOM.querySelectorAll", {
      nodeId: doc.nodeId,
      selector,
    });
    const nodeId = nodeIds[page - 1];
    if (!nodeId) throw Error("Page unavailable");
    const target =
      format === "xlsx"
        ? (
            await call("DOM.querySelector", {
              nodeId,
              selector: ".table-wrapper table",
            })
          ).nodeId
        : nodeId;
    if (!target) throw Error("Missing content");
    const { model } = await call("DOM.getBoxModel", { nodeId: target });
    const [x, y] = model.border;
    if (
      ![x, y, model.width, model.height].every(Number.isFinite) ||
      x < 0 ||
      y < 0 ||
      model.width < 1 ||
      model.height < 1
    )
      throw Error("Layout");
    const width = Math.min(model.width, 1920),
      height = Math.min(model.height, 2400);
    const { data } = await call("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      clip: {
        x,
        y,
        width,
        height,
        scale: Math.min(2, 1600 / width, 2000 / height),
      },
    });
    if (!data.startsWith("iVBORw0KGgo") || data.length > 4000000)
      throw Error("Image too large");
    return {
      image: { type: "image" as const, mimeType: "image/png" as const, data },
      pages: Math.min(nodeIds.length, 200),
      cropped:
        width < model.width || height < model.height || nodeIds.length > 200,
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
    stop();
    tx.destroy();
    rx.destroy();
    await rm(profile, { recursive: true, force: true, maxRetries: 4 }).catch(
      () => {},
    );
  }
}
