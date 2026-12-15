// F3: output.language adds a language instruction to every agent's system prompt.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { loadConfig, getPhaseOrder } from "../src/config-loader.mjs";
import { Orchestrator } from "../src/orchestrator.mjs";
import { writeDna, tmp, stubSpawner } from "./helpers/genom.mjs";

let key;
before(() => { key = process.env.ANTHROPIC_API_KEY; process.env.ANTHROPIC_API_KEY = "sk-ant-test-key"; });
after(() => { process.env.ANTHROPIC_API_KEY = key; });

// Taken on origin/main (0823246) before the patch.
const SNAPSHOT = JSON.parse(readFileSync(new URL("./fixtures/genom-f3-prompts.quick-scan.json", import.meta.url), "utf8"));

async function promptsFor(language) {
  const dir = tmp();
  const config = loadConfig({ preset: "quick-scan", dna_file: writeDna(dir), "no-dashboard": true });
  config.advanced.state_directory = join(dir, "state");
  if (language) config.output.language = language;
  const stub = stubSpawner();
  await new Orchestrator(config, { spawnAgent: stub.spawnAgent }).run();
  return Object.fromEntries(stub.calls.map((c) => [c.id, c.systemPrompt]));
}

describe("F3 output language", () => {
  it("pl: every agent gets the language instruction and keeps identifiers unchanged", async () => {
    const prompts = await promptsFor("pl");
    assert.deepEqual(Object.keys(prompts).sort(), ["general-scanner", "narrator"]);
    for (const p of Object.values(prompts)) {
      assert.match(p, /Write every finding, message and report in Polish/);
      assert.match(p, /Gene names, rsIDs, star alleles, drug names and other identifiers stay unchanged/);
    }
  });

  it("no output.language: prompts are byte-identical to origin/main", async () => {
    assert.deepEqual(await promptsFor(undefined), SNAPSHOT);
  });

  it("the config key is read from the YAML", () => {
    const config = loadConfig({ preset: "quick-scan" });
    assert.equal(config.output.language, undefined);
    assert.ok(getPhaseOrder(config).length > 0);
  });
});
