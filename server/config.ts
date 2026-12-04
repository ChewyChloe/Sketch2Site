// Fixed model for this single-test backend; no alternate model or fallback.
export const defaultModel = "gpt-6-luna";
// gpt-6.2-sol: the local server, and the public site since 2026-12-04 (owner). Its call and budget caps are unchanged.
export const candidateModels = [defaultModel, "gpt-6.2-sol"] as const;
const sol = (model: string) => model === "gpt-6.2-sol";
export const pagesMaxCalls = 20;
export const pagesMaxBudgetUsd = 1;

export function configFromEnv(env: NodeJS.ProcessEnv, { pages = false } = {}) {
  const inputRate = Number(env.SKETCH_AI_INPUT_USD_PER_MILLION),
    outputRate = Number(env.SKETCH_AI_OUTPUT_USD_PER_MILLION);
  const model = env.SKETCH_AI_MODEL ?? defaultModel;
  const apiKey = env.SKETCH_AI_API_KEY || env.OPENAI_API_KEY;
  const cachedInputRate = Number(env.SKETCH_AI_CACHED_INPUT_USD_PER_MILLION);
  const maxCalls = Number(env.SKETCH_AI_MAX_CALLS ?? 1);
  const budgetUsd = Number(env.SKETCH_AI_BUDGET_USD);
  const reviewed =
    env.SKETCH_AI_PRICING_REVIEWED === "true" &&
    inputRate > 0 &&
    inputRate <= 2 &&
    outputRate > 0 &&
    outputRate <= (sol(env.SKETCH_AI_MODEL ?? defaultModel) ? 10 : 8) &&
    env.SKETCH_AI_CACHED_INPUT_USD_PER_MILLION?.trim() !== "" &&
    env.SKETCH_AI_CACHED_INPUT_USD_PER_MILLION !== undefined &&
    Number.isFinite(cachedInputRate) &&
    cachedInputRate >= 0 &&
    cachedInputRate <= inputRate;
  return {
    apiKey,
    model,
    inputRate,
    outputRate,
    cachedInputRate,
    maxCalls,
    budgetUsd,
    enabled:
      env.SKETCH_AI_ENABLED === "true" &&
      Boolean(apiKey) &&
      reviewed &&
      env.SKETCH_AI_MODEL_REVIEWED === "true" &&
      Number.isInteger(maxCalls) &&
      maxCalls >= 1 &&
      // Local Sol runs: at most 20 calls and US$2 per server start (owner budget US$4.77, 2026-12-01).
      maxCalls <= (pages ? pagesMaxCalls : sol(model) ? 20 : 5) &&
      budgetUsd > 0 &&
      budgetUsd <= (pages ? pagesMaxBudgetUsd : sol(model) ? 2 : 0.25) &&
      candidateModels.some((candidate) => candidate === model),
  };
}
