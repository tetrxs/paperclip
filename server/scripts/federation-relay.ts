/**
 * A federation relay on its own, without Paperclip and without a database.
 * Start it on any machine both Paperclips can reach (HTTPS in front of it, for
 * example a reverse proxy or a tunnel), then give its address as the relay
 * when you create the invite.
 *
 *   npx tsx server/scripts/federation-relay.ts --port 8787 [--host 0.0.0.0]
 *
 * A Paperclip that can be reached does the same with
 * PAPERCLIP_FEDERATION_RELAY=true.
 */
import { createServer } from "node:http";
import { createFederationRelay } from "../src/services/federation-relay.js";

function arg(name: string, fallback: string) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1]! : fallback;
}

const port = Number(arg("port", process.env.PORT ?? "8787"));
const host = arg("host", "127.0.0.1");
const relay = createFederationRelay();
const server = createServer((req, res) => {
  if (!relay.handle(req, res)) {
    res.statusCode = 404;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ error: "This is a Paperclip federation relay. See /relay/v1/health." }));
  }
});
server.requestTimeout = 0; // relayed requests wait up to 55 s for the answer
server.listen(port, host, () => console.log(`federation relay listening on http://${host}:${port}`));
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    relay.stop();
    server.close(() => process.exit(0));
    server.closeAllConnections();
  });
}
