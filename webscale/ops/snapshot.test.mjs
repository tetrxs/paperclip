import assert from "node:assert/strict";
import test from "node:test";
import { compareSnapshots } from "./snapshot.mjs";

const before = { tables: { issues: 10, issue_comments: 50, agents: 3 }, issuesByStatus: { todo: 4, backlog: 6 } };

test("new tables and growth are not losses", () => {
  const r = compareSnapshots(before, { tables: { issues: 10, issue_comments: 52, agents: 3, federation_links: 0 }, issuesByStatus: { todo: 4, backlog: 6 } });
  assert.deepEqual(r.lost, []);
  assert.deepEqual(r.added, ["federation_links"]);
  assert.deepEqual(r.changed, ["issue_comments: 50 -> 52"]);
  assert.deepEqual(r.statusChanges, []);
});

test("fewer rows or a missing table is a loss", () => {
  const r = compareSnapshots(before, { tables: { issues: 9, issue_comments: 50 }, issuesByStatus: { todo: 3, backlog: 6 } });
  assert.deepEqual(r.lost, ["issues: 10 -> 9", "agents: table gone (had 3)"]);
  assert.deepEqual(r.statusChanges, ["todo: 4 -> 3"]);
});
