// genom: agents.narrator_model in the config overrides the narrator's model (spec D3).
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { loadConfig, getPhaseOrder, getAllAgents } from "../src/config-loader.mjs";
import { tmp } from "./helpers/genom.mjs";

let key;
before(() => { key = process.env.ANTHROPIC_API_KEY; process.env.ANTHROPIC_API_KEY = "sk-ant-test-key"; });
after(() => { process.env.ANTHROPIC_API_KEY = key; });

describe("agents.narrator_model", () => {
  it("sets the narrator model and leaves the others alone", () => {
    const file = join(tmp(), "job.yaml");
    writeFileSync(file, "agents:\n  narrator_model: sonnet\n");
    const config = loadConfig({ preset: "quick-scan", config: file });
    const agents = getPhaseOrder(config).flatMap((p) => p.agents);
    assert.equal(agents.find((a) => a.role === "narrator").model, "sonnet");
    assert.equal(agents.find((a) => a.role === "collector").model, "haiku");
    assert.equal(getAllAgents(config).find((a) => a.role === "narrator").model, "sonnet");
  });

  it("without the key the preset model stays", () => {
    const config = loadConfig({ preset: "quick-scan" });
    assert.equal(getPhaseOrder(config).flatMap((p) => p.agents).find((a) => a.role === "narrator").model, "haiku");
  });
});
