// F4: web search is off for every agent, whatever the preset or config says.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { loadConfig, getPhaseOrder, getAllAgents } from "../src/config-loader.mjs";
import { buildCliArgs } from "../src/agents/spawner.mjs";
import { buildAgentPrompt } from "../src/agents/prompts.mjs";
import { tmp } from "./helpers/genom.mjs";

let key;
before(() => { key = process.env.ANTHROPIC_API_KEY; process.env.ANTHROPIC_API_KEY = "sk-ant-test-key"; });
after(() => { process.env.ANTHROPIC_API_KEY = key; });

function configWithWebOn() {
  const file = join(tmp(), "user.yaml");
  writeFileSync(file, "agent_defaults:\n  web_search: true\nweb_search: true\n");
  // default.yaml's own pipeline sets web_search: true on every collector
  return loadConfig({ config: file });
}

describe("F4 web search always off", () => {
  it("agent definitions have web search off", () => {
    const config = configWithWebOn();
    const fromPhases = getPhaseOrder(config).flatMap((p) => p.agents);
    assert.ok(fromPhases.length >= 3);
    for (const a of [...fromPhases, ...getAllAgents(config)]) assert.equal(a.web_search, false, a.id);
  });

  it("the prompt tells the agent web search is disabled", () => {
    const config = configWithWebOn();
    const agent = getPhaseOrder(config)[0].agents[0];
    const { systemPrompt } = buildAgentPrompt(agent.role, agent, config);
    assert.match(systemPrompt, /Web search is disabled/);
    assert.doesNotMatch(systemPrompt, /You may perform web searches/);
  });

  it("the claude argument list denies the web tools and allows none", () => {
    const args = buildCliArgs({ resolvedModel: "m", systemPrompt: "s", mcpConfigPath: "/x.json", userPrompt: "u" });
    const i = args.indexOf("--disallowedTools");
    assert.ok(i >= 0);
    assert.deepEqual(args.slice(i + 1, i + 3), ["WebSearch", "WebFetch"]);
    assert.ok(!args.includes("--allowedTools"));
    assert.ok(!args.some((a, j) => /Web(Search|Fetch)/.test(a) && j !== i + 1 && j !== i + 2));
  });

  it("C1: the claude argument list allows no built-in tool and no MCP server outside --mcp-config", () => {
    const args = buildCliArgs({ resolvedModel: "m", systemPrompt: "s", mcpConfigPath: "/x.json", userPrompt: "u" });
    const t = args.indexOf("--tools");
    assert.ok(t >= 0 && t < args.indexOf("--"));
    assert.equal(args[t + 1], "");
    assert.equal(args.filter((a) => a === "--tools").length, 1);
    assert.ok(args.includes("--strict-mcp-config"));
    assert.ok(!args.includes("--allowedTools") && !args.includes("--allowed-tools"));
  });
});
