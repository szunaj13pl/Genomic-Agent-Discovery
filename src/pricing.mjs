// genom F2 + D3: USD per million tokens for the model ids in spawner.mjs MODEL_MAPS.anthropic.
// Source: https://platform.claude.com/docs/en/about-claude/pricing (read 2026-12-15), first-party API, global routing.
// cacheWrite = 5-minute cache write. Sonnet 5.5 and Opus 5.5 cache reads are 0.05x input, Haiku 5.5 0.1x.
// Haiku 5.5 has a second rate card for prompts over 100,000 tokens (input + cache read + cache write).

export const PRICES = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01,
    long: { above: 100_000, input: 0.5, output: 2.5, cacheWrite: 0.625, cacheRead: 0.05 } },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
};

const ALIASES = { haiku: "claude-haiku-5-5", sonnet: "claude-sonnet-5-5", opus: "claude-opus-5-5" };

/**
 * Cost in USD of one usage record (one API message). An unknown model is priced as Opus 5.5,
 * the dearest of the three, so a cost cap errs on the safe side.
 */
export function usdFor(model, usage) {
  const base = PRICES[model] || PRICES[ALIASES[model]] || PRICES["claude-opus-5-5"];
  const { inputTokens = 0, outputTokens = 0, cacheReadTokens = 0, cacheWriteTokens = 0 } = usage;
  const p = base.long && inputTokens + cacheReadTokens + cacheWriteTokens > base.long.above ? base.long : base;
  return (inputTokens * p.input + outputTokens * p.output + cacheReadTokens * p.cacheRead + cacheWriteTokens * p.cacheWrite) / 1_000_000;
}
