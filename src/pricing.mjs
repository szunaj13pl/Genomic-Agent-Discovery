// genom F2: USD per million tokens for the model ids in spawner.mjs MODEL_MAPS.anthropic.
// Source: Anthropic first-party API prices (claude-api skill, cached 2026-11-03).
// Cache write = 5-minute cache write (1.25x input), cache read = 0.1x input.

export const PRICES = {
  "claude-haiku-4-5-20251001": { input: 1, output: 5, cacheWrite: 1.25, cacheRead: 0.1 },
  "claude-sonnet-4-6": { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.3 },
  "claude-opus-4-6": { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 },
};

const ALIASES = { "claude-haiku-4-5": "claude-haiku-4-5-20251001", haiku: "claude-haiku-4-5-20251001", sonnet: "claude-sonnet-4-6", opus: "claude-opus-4-6" };

/**
 * Cost in USD of one usage record. An unknown model is priced as the most
 * expensive one, so a cost cap errs on the safe side.
 */
export function usdFor(model, usage) {
  const p = PRICES[model] || PRICES[ALIASES[model]] || PRICES["claude-opus-4-6"];
  const { inputTokens = 0, outputTokens = 0, cacheReadTokens = 0, cacheWriteTokens = 0 } = usage;
  return (inputTokens * p.input + outputTokens * p.output + cacheReadTokens * p.cacheRead + cacheWriteTokens * p.cacheWrite) / 1_000_000;
}
