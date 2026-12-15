// F2: real usage and cost from the claude CLI's stream-json output.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

import { createStreamJsonHandler, buildCliArgs } from "../src/agents/spawner.mjs";
import { usdFor, PRICES } from "../src/pricing.mjs";
import { tmp } from "./helpers/genom.mjs";

const FIXTURE = readFileSync(new URL("./fixtures/stream-json/two-turns.jsonl", import.meta.url));

/** Feed the fixture in the given chunk sizes and return the usage lines and md text. */
function feed(chunkSize) {
  const dir = tmp();
  const usagePath = join(dir, "usage.jsonl");
  const mdPath = join(dir, "agent.md");
  const h = createStreamJsonHandler({ agentId: "general-scanner", model: "haiku", usagePath, mdPath });
  for (let i = 0; i < FIXTURE.length; i += chunkSize) h.push(FIXTURE.subarray(i, i + chunkSize));
  h.end();
  const usage = existsSync(usagePath) ? readFileSync(usagePath, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
  return { usage, md: existsSync(mdPath) ? readFileSync(mdPath, "utf8") : null };
}

describe("F2 stream-json usage", () => {
  it("two assistant messages and a result give 3 usage lines, the last final with total_cost_usd", () => {
    const { usage } = feed(FIXTURE.length);
    assert.equal(usage.length, 3);
    assert.deepEqual(usage.map((u) => u.final), [false, false, true]);
    assert.equal(usage[2].usd, 0.0123);
    assert.deepEqual(Object.keys(usage[0]).sort(), ["agentId", "cacheReadTokens", "cacheWriteTokens", "final", "inputTokens", "model", "outputTokens", "ts", "usd"]);
    assert.equal(usage[0].agentId, "general-scanner");
    assert.equal(usage[0].inputTokens, 1200);
    assert.equal(usage[0].cacheWriteTokens, 3000);
    assert.equal(usage[1].cacheReadTokens, 3000);
    assert.equal(usage[0].usd, usdFor("claude-haiku-5-5", { inputTokens: 1200, outputTokens: 80, cacheReadTokens: 0, cacheWriteTokens: 3000 }));
  });

  it("the .md file equals the result text", () => {
    assert.equal(feed(FIXTURE.length).md, "# Raport\n\nZażółć gęślą jaźń. Wynik testowy.");
  });

  it("a JSON line split across chunks (also mid-character) is parsed once", () => {
    for (const size of [1, 7, 64]) {
      const { usage, md } = feed(size);
      assert.equal(usage.length, 3, "chunk size " + size);
      assert.equal(md, "# Raport\n\nZażółć gęślą jaźń. Wynik testowy.");
    }
  });

  it("a non-JSON stdout line is ignored and does not throw", () => {
    assert.ok(FIXTURE.toString().includes("not json at all"));
    assert.doesNotThrow(() => feed(13));
  });

  it("usdFor of a known model and 50,000 input tokens is its input price per token", () => {
    for (const [model, p] of Object.entries(PRICES)) {
      assert.ok(Math.abs(usdFor(model, { inputTokens: 50_000 }) - (50_000 * p.input) / 1_000_000) < 1e-12, model);
    }
    assert.equal(usdFor("claude-haiku-5-5", { inputTokens: 1_000_000 }), 0.5); // over 100K: long-context rate
  });

  it("the CLI is asked for stream-json with a turn limit", () => {
    const args = buildCliArgs({ resolvedModel: "m", systemPrompt: "s", mcpConfigPath: "/x.json", userPrompt: "u", maxTurns: 12 });
    for (const flag of ["--output-format", "--verbose", "--max-turns"]) assert.ok(args.includes(flag), flag);
    assert.equal(args[args.indexOf("--output-format") + 1], "stream-json");
    assert.equal(args[args.indexOf("--max-turns") + 1], "12");
    assert.equal(buildCliArgs({ resolvedModel: "m", systemPrompt: "s", mcpConfigPath: "/x.json", userPrompt: "u" })[args.indexOf("--max-turns") + 1], "40");
    assert.equal(args.at(-1), "u");
  });
});
