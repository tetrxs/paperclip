# Live

Paperclip plugin that shows how an agent works on a task: file diffs, commands with output and exit status, intermediate text, live updates.

Where it shows up:

- **Live panel** at the top of every task thread (slot `taskDetailView`). One line when closed, the runs when open. Opens by itself while an agent works.
- **Live tab** (slot `detailTab`), only visible with Paperclip's classic task interface.
- **Kanban default** for task lists that store their view (slot `appShellOverlay`). See ADR 0003 for where this works.

It also hosts worker features in `src/features/`. The first one, `mention-wake`, wakes agents that are mentioned in a comment so they answer (ADR 0002, `docs/features/mention-wake.md`).

Target: Paperclip 2026.1207.0, `@paperclipai/plugin-sdk` 2026.1207.0. Decisions: `docs/adr/0001-live-datenquelle-slots-kanban.md`. Plan: `docs/plan/`.

## Data access

Live tab: read only. The UI calls `GET /api/issues/:id/runs` and `GET /api/heartbeat-runs/:runId/log` with the viewer's own Paperclip session. These calls are not covered by manifest capabilities (plugin UI runs same-origin). The Live tab needs no worker. Secrets are masked before display (ADR 0001).

Worker features: each feature declares its own capabilities, the manifest merges them. `mention-wake` reads issues, comments and agents and calls `agents.invoke` (ADR 0002).

## Development

```bash
pnpm install
pnpm build          # esbuild: dist/manifest.js, dist/worker.js, dist/ui/
pnpm typecheck
pnpm test           # vitest, including probe tests in tests/probe/
pnpm test:e2e       # Playwright browser test of the Live tab and panel (needs Chrome)
pnpm dev            # watch builds
pnpm dev:ui         # local UI dev server (port 4177)
```

Run long commands with `nice -n 10 timeout ...` on the shared server.

## Scaffold

Generated with `paperclipai plugin init` (template `default`, category `ui`). The npm-installed CLI expects a Paperclip monorepo checkout for `--sdk-path` and builds `packages/shared` there. Without that checkout, `init` fails with `Package package.json not found at .../packages/shared/package.json`. Workaround used here: point `--sdk-path` at a copy of the published `@paperclipai/plugin-sdk` and `@paperclipai/shared` packages (build script replaced by a no-op), then switch the dependency to the published npm version `@paperclipai/plugin-sdk@2026.1207.0`. Details in `docs/handoffs/2026-12-10-konzept-adr-geruest.md`.

## Install

Not installed on the real instance before Vincent's go. A test install only goes to a throwaway instance. Always pass `--api-base` explicitly and check the target first, because the CLI defaults to the real instance:

```bash
paperclipai plugin target --api-base http://127.0.0.1:<test-port>
paperclipai plugin install --local . --api-base http://127.0.0.1:<test-port>
```
