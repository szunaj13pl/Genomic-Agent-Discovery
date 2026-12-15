// genom D3: current model ids and their list prices (platform.claude.com pricing page, read 2026-12-15).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveModelName } from "../src/agents/spawner.mjs";
import { usdFor } from "../src/pricing.mjs";

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, a + " != " + b);

describe("genom model ids and prices", () => {
  it("haiku, sonnet and opus resolve to the 5.5 models", () => {
    assert.equal(resolveModelName("haiku", "claude-cli"), "claude-haiku-5-5");
    assert.equal(resolveModelName("sonnet", "claude-cli"), "claude-sonnet-5-5");
    assert.equal(resolveModelName("opus", "claude-cli"), "claude-opus-5-5");
  });
  it("list prices per million tokens", () => {
    close(usdFor("claude-haiku-5-5", { inputTokens: 50_000 }), 0.005);
    close(usdFor("claude-haiku-5-5", { inputTokens: 10_000, outputTokens: 1e6 }), 0.001 + 0.5);
    close(usdFor("claude-sonnet-5-5", { inputTokens: 1e6, outputTokens: 1e6 }), 2 + 10);
    close(usdFor("claude-sonnet-5-5", { cacheReadTokens: 1e6, cacheWriteTokens: 1e6 }), 0.1 + 2.5);
    close(usdFor("claude-opus-5-5", { inputTokens: 1e6, outputTokens: 1e6, cacheReadTokens: 1e6, cacheWriteTokens: 1e6 }), 4 + 20 + 0.2 + 5);
  });
  it("haiku 5.5 prompts over 100,000 tokens use the long-context rates", () => {
    // Prompt = input + cache read + cache write = 150,000 tokens.
    close(usdFor("claude-haiku-5-5", { inputTokens: 50_000, cacheReadTokens: 60_000, cacheWriteTokens: 40_000, outputTokens: 1000 }),
      (50_000 * 0.5 + 60_000 * 0.05 + 40_000 * 0.625 + 1000 * 2.5) / 1e6);
    close(usdFor("claude-haiku-5-5", { inputTokens: 100_000 }), 0.01);
  });
  it("aliases and an unknown model (priced as opus, the dearest)", () => {
    close(usdFor("haiku", { inputTokens: 50_000 }), 0.005);
    close(usdFor("some-new-model", { inputTokens: 1e6 }), 4);
  });
});
