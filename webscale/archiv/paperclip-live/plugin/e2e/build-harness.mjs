// Builds e2e/.harness/index.html for the browser test of the Live tab.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "e2e/.harness");
mkdirSync(out, { recursive: true });

const fixtures = Object.fromEntries(
  readdirSync(join(root, "tests/fixtures"))
    .filter((name) => name.endsWith(".ndjson"))
    .map((name) => [name, readFileSync(join(root, "tests/fixtures", name), "utf8")]),
);

const sdkUiShim = {
  name: "sdk-ui-shim",
  setup(build) {
    build.onResolve({ filter: /^@paperclipai\/plugin-sdk\/ui$/ }, () => ({ path: "sdk-ui", namespace: "shim" }));
    build.onLoad({ filter: /.*/, namespace: "shim" }, () => ({
      contents: "export async function copyTextToClipboard(text) { window.__copied = text; }",
      loader: "js",
    }));
  },
};

await esbuild.build({
  entryPoints: [join(root, "e2e/harness.tsx")],
  bundle: true,
  format: "esm",
  outfile: join(out, "harness.js"),
  jsx: "automatic",
  define: { FIXTURES: JSON.stringify(fixtures), "process.env.NODE_ENV": '"production"' },
  plugins: [sdkUiShim],
  logLevel: "warning",
});

// Host variables copied from Paperclip 2026.1207.0 (same block as in docs/design/live-tab.html).
const hostCss = readFileSync(join(root, "docs/design/live-tab.html"), "utf8").match(/:root\{--radius[^}]*\}\s*[\s\S]*?\.dark\{[^}]*\}/)?.[0] ?? "";
writeFileSync(
  join(out, "index.html"),
  `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>${hostCss}
:root{--status-task-icon-done:var(--status-done);--status-task-icon-in_progress:var(--status-progress);--status-task-icon-in_review:var(--status-review);--status-task-icon-backlog:var(--status-backlog)}
body{margin:0;padding:0 16px;background:var(--background);color:var(--foreground);font:14px/1.5 var(--font-sans)}</style>
</head><body><div id="root"></div><script type="module" src="./harness.js"></script></body></html>`,
);
console.log("harness built:", out);
