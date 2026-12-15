// F1: the orchestrator writes agent-events.jsonl on every agent state change.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

import { loadConfig } from "../src/config-loader.mjs";
import { Orchestrator } from "../src/orchestrator.mjs";
import { writeDna, tmp, stubSpawner } from "./helpers/genom.mjs";

let key;
before(() => { key = process.env.ANTHROPIC_API_KEY; process.env.ANTHROPIC_API_KEY = "sk-ant-test-key"; });
after(() => { process.env.ANTHROPIC_API_KEY = key; });

async function run(behaviour) {
  const dir = tmp();
  const config = loadConfig({ preset: "quick-scan", dna_file: writeDna(dir), "no-dashboard": true });
  config.advanced.state_directory = join(dir, "state");
  const stub = stubSpawner(behaviour);
  const orch = new Orchestrator(config, { spawnAgent: stub.spawnAgent });
  await orch.run();
  const file = join(orch.stateDir, "agent-events.jsonl");
  assert.ok(existsSync(file), "agent-events.jsonl exists in the state directory");
  return readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));
}

const statesOf = (rows, id) => rows.filter((r) => r.id === id).map((r) => r.state);

describe("F1 agent-events.jsonl", () => {
  it("every line has the contract keys and a known role", async () => {
    const rows = await run();
    assert.ok(rows.length >= 6);
    for (const r of rows) {
      assert.deepEqual(Object.keys(r).sort(), ["id", "label", "model", "phase", "role", "state", "ts"]);
      assert.ok(["collector", "synthesizer", "narrator"].includes(r.role), r.role);
      assert.ok(!Number.isNaN(Date.parse(r.ts)));
    }
  });

  it("per agent the states go spawned, running, done", async () => {
    const rows = await run();
    assert.deepEqual(statesOf(rows, "general-scanner"), ["spawned", "running", "done"]);
    assert.deepEqual(statesOf(rows, "narrator"), ["spawned", "running", "done"]);
    assert.equal(rows.find((r) => r.id === "narrator").role, "narrator");
    assert.equal(rows.find((r) => r.id === "general-scanner").phase, "collectors");
  });

  it("a spawner that rejects yields error", async () => {
    const rows = await run((id) => (id === "general-scanner" ? "reject" : "ok"));
    assert.equal(statesOf(rows, "general-scanner").at(-1), "error");
    assert.deepEqual(statesOf(rows, "narrator"), ["spawned", "running", "done"]);
  });

  it("a non-zero exit yields error", async () => {
    const rows = await run((id) => (id === "narrator" ? "exit1" : "ok"));
    assert.deepEqual(statesOf(rows, "narrator"), ["spawned", "running", "error"]);
  });
});
