// genom F2: the orchestrator's own cost limit reads usage.jsonl, not the log size.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { loadConfig } from "../src/config-loader.mjs";
import { Orchestrator } from "../src/orchestrator.mjs";
import { writeDna, tmp } from "./helpers/genom.mjs";

let key;
before(() => { key = process.env.ANTHROPIC_API_KEY; process.env.ANTHROPIC_API_KEY = "sk-ant-test-key"; });
after(() => { process.env.ANTHROPIC_API_KEY = key; });

const u = (agentId, usd, final = false) => JSON.stringify({ ts: "t", agentId, model: "m", inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, usd, final }) + "\n";

describe("orchestrator cost from usage.jsonl", () => {
  it("final line wins per agent; a huge log does not count", () => {
    const dir = tmp();
    const config = loadConfig({ preset: "quick-scan", dna_file: writeDna(dir), "no-dashboard": true });
    const orch = new Orchestrator(config, { stateDir: dir });
    orch.stateDir = dir;
    const log = join(dir, "big.log");
    writeFileSync(log, "x".repeat(4_000_000));
    orch.agents = { a: { model: "haiku", status: "done", logPath: log, costEstimate: 0 } };
    appendFileSync(join(dir, "usage.jsonl"), u("a", 0.1) + u("a", 0.2) + u("a", 0.25, true) + u("b", 0.1));
    assert.equal(Math.round(orch._updateTotalCost() * 1e6) / 1e6, 0.35);
  });
});
