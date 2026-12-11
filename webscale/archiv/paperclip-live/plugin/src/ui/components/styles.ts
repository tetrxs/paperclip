// Styles of the Live tab, taken from Lena's prototype (docs/design/live-tab.html).
// Only host variables, scoped to .pl-live. Light and dark come from the host.

export const LIVE_STYLES = `
.pl-live{--text-soft:color-mix(in oklab,var(--foreground) 68%,var(--background));--ok-text:var(--patch-add-fg,#116329);--bad-text:var(--patch-remove-fg,#9a1c1c);
--live-done:var(--status-task-icon-done,#16a34a);--live-progress:var(--status-task-icon-in_progress,oklch(54.6% .245 262.881));--live-backlog:var(--status-task-icon-backlog,#52585d);
--kw:color-mix(in oklab,var(--status-task-icon-in_review,#7c5ad6) 70%,var(--foreground));
max-width:60rem;margin:0 auto;padding:16px 0;font-size:14px;line-height:1.5;color:var(--foreground)}
.pl-live *{box-sizing:border-box}
.pl-live :focus-visible{outline:1px solid var(--ring);box-shadow:0 0 0 3px color-mix(in srgb,var(--ring) 40%,transparent);outline-offset:0}
.pl-live .btn{font:inherit;font-size:12px;color:var(--foreground);background:var(--background);border:1px solid var(--input);border-radius:calc(var(--radius) * .8);min-height:28px;padding:0 10px;cursor:pointer}
.pl-live .btn:hover{background:var(--accent)}
.pl-live .badge{display:inline-flex;align-items:center;gap:6px;font-size:12px;line-height:1;padding:3px 8px;border:1px solid var(--border);border-radius:9999px;color:var(--foreground);white-space:nowrap}
.pl-live .dot{width:8px;height:8px;border-radius:50%;background:var(--live-backlog);flex:none}
.pl-live .dot.done{background:var(--live-done)}.pl-live .dot.err{background:var(--destructive)}.pl-live .dot.live{background:var(--live-progress)}
.pl-live .muted{color:var(--text-soft)}
.pl-live .add{color:var(--ok-text)}.pl-live .rem{color:var(--bad-text)}
.pl-live .bar{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
.pl-live .bar h2{font-size:14px;font-weight:600;margin:0}
.pl-live .run{border:1px solid var(--border);border-radius:var(--radius);background:var(--card);margin-bottom:16px}
.pl-live .run>summary{list-style:none;cursor:pointer;display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;padding:10px 12px;border-radius:var(--radius)}
.pl-live .run>summary::-webkit-details-marker{display:none}
.pl-live .run[open]>summary{border-bottom:1px solid var(--border);border-bottom-left-radius:0;border-bottom-right-radius:0}
.pl-live .caret{width:12px;color:var(--text-soft);font-size:10px}
.pl-live .run[open] .caret::before{content:"▼"}.pl-live .run:not([open]) .caret::before{content:"▶"}
.pl-live .avatar{width:24px;height:24px;border-radius:50%;background:var(--muted);display:grid;place-items:center;font-size:12px;font-weight:600;flex:none}
.pl-live .agent{font-weight:600}
.pl-live .stats{display:flex;flex-wrap:wrap;gap:4px 16px;margin-left:auto;font-size:12px;color:var(--text-soft)}
.pl-live .stats span{white-space:nowrap}.pl-live .stats b{color:var(--foreground);font-weight:500}
.pl-live .run-body{padding:12px;display:flex;flex-direction:column;gap:12px}
.pl-live .say{margin:0;padding-left:12px;border-left:2px solid var(--border);max-width:70ch;white-space:pre-wrap;overflow-wrap:anywhere}
.pl-live .card{overflow:clip;border:1px solid var(--border);border-radius:var(--radius);background:var(--card);min-width:0}
.pl-live .card-h{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;padding:8px 12px;background:var(--muted);border-bottom:1px solid var(--border)}
.pl-live .card-h .path{font-family:var(--font-mono,ui-monospace,monospace);font-size:12px;overflow-wrap:anywhere;min-width:0}
.pl-live .card-h .tool{font-size:12px;color:var(--text-soft)}
.pl-live .card-h .meta{margin-left:auto;font-family:var(--font-mono,ui-monospace,monospace);font-size:12px;display:flex;gap:12px;flex-wrap:wrap}
.pl-live .card.err{border-color:color-mix(in oklab,var(--destructive) 50%,var(--border))}
.pl-live .card.err .card-h{background:color-mix(in oklab,var(--destructive) 6%,var(--background))}
.pl-live .code{font-family:var(--font-mono,ui-monospace,monospace);font-size:12px;line-height:20px;overflow-x:auto;margin:0}
.pl-live .code .l{display:grid;grid-template-columns:4.5ch 4.5ch 2ch 1fr;min-width:max-content}
.pl-live .code .n{color:var(--text-soft);text-align:right;padding-right:6px;user-select:none}
.pl-live .code .s{text-align:center;user-select:none}
.pl-live .code .t{white-space:pre;padding-right:12px}
.pl-live .code .l.a{background:color-mix(in oklab,var(--ok-text) 9%,transparent)}.pl-live .code .l.a .s{color:var(--ok-text)}
.pl-live .code .l.r{background:color-mix(in oklab,var(--bad-text) 9%,transparent)}.pl-live .code .l.r .s{color:var(--bad-text)}
.pl-live .code .hunk{padding:2px 12px;color:var(--text-soft);background:var(--muted);border-block:1px solid var(--border);min-width:max-content}
.pl-live .tk{color:var(--kw)}.pl-live .ts,.pl-live .tn{color:var(--ok-text)}.pl-live .tc{color:var(--text-soft);font-style:italic}
.pl-live .card-f{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:6px 12px;border-top:1px solid var(--border);font-size:12px;color:var(--text-soft)}
.pl-live .cmd{display:flex;gap:8px;align-items:flex-start;padding:8px 12px;font-family:var(--font-mono,ui-monospace,monospace);font-size:12px;overflow-wrap:anywhere;white-space:pre-wrap}
.pl-live .cmd .p{color:var(--text-soft);user-select:none}
.pl-live .tests{display:flex;flex-wrap:wrap;gap:6px 16px;padding:8px 12px;border-top:1px solid var(--border);font-size:13px}
.pl-live .tests .ok{color:var(--ok-text);font-weight:500}.pl-live .tests .bad{color:var(--bad-text);font-weight:500}
.pl-live .tests .ok::before{content:"✓ "}.pl-live .tests .bad::before{content:"✗ "}
.pl-live .out{margin:0;border-top:1px solid var(--border)}
.pl-live .out>summary{cursor:pointer;padding:6px 12px;font-size:12px;color:var(--text-soft);list-style:none;display:flex;gap:8px;align-items:center}
.pl-live .out>summary::-webkit-details-marker{display:none}
.pl-live .out>summary::before{content:"▶";font-size:10px}.pl-live .out[open]>summary::before{content:"▼"}
.pl-live .out pre{margin:0;padding:8px 12px;font:12px/18px var(--font-mono,ui-monospace,monospace);max-height:20rem;overflow:auto;white-space:pre;border-top:1px solid var(--border);background:var(--background)}
.pl-live .running-note{padding:8px 12px;font-size:12px;color:var(--text-soft);border-top:1px solid var(--border)}
.pl-live .note{border:1px solid var(--border);border-radius:var(--radius);padding:8px 12px;font-size:13px;color:var(--text-soft);background:var(--muted)}
.pl-live .state{border:1px dashed var(--border);border-radius:var(--radius);padding:48px 16px;text-align:center}
.pl-live .state h3{margin:0 0 4px;font-size:14px;font-weight:600}
.pl-live .state p{margin:0 auto;max-width:50ch;color:var(--text-soft)}
.pl-live .alert{border:1px solid color-mix(in oklab,var(--destructive) 50%,var(--border));background:color-mix(in oklab,var(--destructive) 5%,var(--background));border-radius:var(--radius);padding:12px;display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
.pl-live .alert strong{color:var(--bad-text)}
.pl-live .sk{background:var(--muted);border-radius:var(--radius);height:14px}
.pl-live .sk-card{border:1px solid var(--border);border-radius:var(--radius);padding:12px;margin-bottom:12px;display:flex;flex-direction:column;gap:8px}
.pl-live .live-bar{position:sticky;bottom:12px;display:flex;justify-content:center;margin-top:8px}
.pl-live .live-bar .btn{box-shadow:0 1px 3px oklch(0% 0 0 / .2)}
.pl-live.pl-panel{padding:0;max-width:none}
.pl-live .panel>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:8px;min-height:28px;flex-wrap:wrap}
.pl-live .panel>summary::-webkit-details-marker{display:none}
.pl-live .panel[open] .caret::before{content:"▼"}.pl-live .panel:not([open]) .caret::before{content:"▶"}
.pl-live .panel-body{margin-top:12px;max-height:55vh;overflow:auto;overscroll-behavior:contain}
@media (max-width:640px){.pl-live .stats{margin-left:0;width:100%}.pl-live .card-h .meta{margin-left:0}}
`;
