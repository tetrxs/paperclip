#!/usr/bin/env node
// Gives the shared agents of both labs a built avatar and a description, names
// each partner as people would (B calls A "Vincent", A calls B "Berg"), shares
// Emil too, then measures how long until the other side shows it.
//   labrun webscale/lab/verbund/partnerlook.mjs          (state: G3_STATE, default /home/lab/g3fw.json)
import fs from "node:fs";
const s = JSON.parse(fs.readFileSync(process.env.G3_STATE ?? "/home/lab/g3fw.json", "utf8"));
const A = { url: "http://127.0.0.1:3199", ...JSON.parse(fs.readFileSync("/home/lab/.paperclip-lab/lab.json", "utf8")) };
const B = { url: "http://127.0.0.1:3399", ...JSON.parse(fs.readFileSync("/home/lab/.paperclip-lab-b/lab.json", "utf8")) };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(side, method, path, body) {
  const res = await fetch(side.url + "/api" + path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const look = (paletteId, style, seed, options) => ({ schemaVersion: 1, characterVersion: "cap-v1", paletteId, built: { style, seed, options } });
const agentPatch = (side, id, patch) => call(side, "PATCH", `/agents/${id}?companyId=${side.companyId}`, patch);

const paulB = B.agents.Paul.id, lenaA = A.agents.Lena.id, emilA = A.agents.Emil.id;
await agentPatch(B, paulB, { title: "Buchhaltung", capabilities: "Bucht Rechnungen, prüft Zahlungen und beantwortet Fragen zur Buchhaltung.",
  appearance: look("golden-hour", "avataaars", "Paul", { top: "shortFlat", clothing: "blazerAndShirt", clothesColor: "25557c", accessories: "prescription02", eyes: "default", mouth: "smile", eyebrows: "defaultNatural", facialHair: "none" }) });
await agentPatch(A, lenaA, { capabilities: "Leitet das Labor, verteilt Aufgaben und spricht mit Partnern.",
  appearance: look("deep-tide", "notionists", "Lena", { hair: "variant20", glasses: "variant03", body: "variant10", beard: "none", gesture: "none" }) });
await agentPatch(A, emilA, { capabilities: "Baut und prüft den Webshop: Code, Tests, Auslieferung." });
const start = Date.now();
await call(B, "PATCH", `/companies/${B.companyId}/federation/links/${s.linkB}`, { name: "Vincent" });
await call(A, "PATCH", `/companies/${A.companyId}/federation/links/${s.linkA}`, { name: "Berg" });
const linkA = (await call(A, "GET", `/companies/${A.companyId}/federation?projectId=${s.projectA}`)).links.find((e) => e.link.id === s.linkA).link;
await call(A, "PATCH", `/companies/${A.companyId}/federation/links/${s.linkA}`, { sharedAgentIds: [...new Set([...linkA.sharedAgentIds, lenaA, emilA])] });

const seenOn = async (side, projectId, linkId, name, check) => {
  for (let i = 0; i < 120; i += 1) {
    const entry = (await call(side, "GET", `/companies/${side.companyId}/federation?projectId=${projectId}`)).links.find((e) => e.link.id === linkId);
    const agent = entry?.link.peerAgents.find((p) => p.name === name);
    if (agent && check(agent)) return { ms: Date.now() - start, agent };
    await sleep(250);
  }
  return { ms: null };
};
const paulOnA = await seenOn(A, s.projectA, s.linkA, "Paul", (p) => p.appearance?.built?.style === "avataaars");
const lenaOnB = await seenOn(B, s.projectB, s.linkB, "Lena", (p) => p.appearance?.built?.style === "notionists");
const emilOnB = await seenOn(B, s.projectB, s.linkB, "Emil", (p) => Boolean(p.description));
const standIn = await call(A, "GET", `/agents/${s.paulOnA}?companyId=${A.companyId}`);
console.log(JSON.stringify({
  paulLookOnA_ms: paulOnA.ms, lenaLookOnB_ms: lenaOnB.ms, emilOnB_ms: emilOnB.ms,
  standInOnA: { name: standIn.name, title: standIn.title, capabilities: standIn.capabilities, style: standIn.appearance?.built?.style, partnerName: standIn.adapterConfig?.partnerName, remoteName: standIn.adapterConfig?.remoteName },
}));
