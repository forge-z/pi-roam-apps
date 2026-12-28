import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { transformSync } from "esbuild";

const root = new URL("../../plugins/", import.meta.url).href;

// Load only repository facets as TSX. Keep React, Elanor and Pi real unless the
// test supplies a stub for a direct import of that one file. Never leak a hook.
export async function facet(file, fixture, replace) {
  const hooks = registerHooks({
    resolve(id, context, next) {
      if (context.parentURL === file.href && replace?.(id))
        return { url: fixture, shortCircuit: true };
      return next(id, context);
    },
    load(url, context, next) {
      if (!url.startsWith(root)) return next(url, context);
      const path = new URL(url);
      if (path.pathname.endsWith(".css"))
        return {
          shortCircuit: true,
          format: "module",
          source: "export default {}",
        };
      if (!path.pathname.endsWith(".tsx")) return next(url, context);
      const { code } = transformSync(readFileSync(path, "utf8"), {
        loader: "tsx",
        jsx: "automatic",
      });
      return { shortCircuit: true, format: "module", source: code };
    },
  });
  try {
    return await import(file.href);
  } finally {
    hooks.deregister();
  }
}
