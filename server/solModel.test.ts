import { afterEach, expect, it } from "vitest";
import { activeModel, LUNA_MODEL, SOL_MODEL, SOL_RATES } from "./lunaPolicy";
import { configFromEnv } from "./config";
import { buildLunaRequest } from "./provider";
import { prepareIntent } from "../src/generation";
import { starterDrafts } from "../src/starters";

const saved = process.env.SKETCH_AI_MODEL;
afterEach(() => { if (saved === undefined) delete process.env.SKETCH_AI_MODEL; else process.env.SKETCH_AI_MODEL = saved; });
const env = (extra: Record<string, string>) => ({
  SKETCH_AI_ENABLED: "true", SKETCH_AI_API_KEY: "test", SKETCH_AI_MODEL_REVIEWED: "true", SKETCH_AI_PRICING_REVIEWED: "true",
  SKETCH_AI_INPUT_USD_PER_MILLION: String(SOL_RATES.input), SKETCH_AI_OUTPUT_USD_PER_MILLION: String(SOL_RATES.output),
  SKETCH_AI_CACHED_INPUT_USD_PER_MILLION: String(SOL_RATES.cachedInput), ...extra,
}) as NodeJS.ProcessEnv;

it("uses Luna unless the local server names gpt-6.2-sol; anything else falls back to Luna", () => {
  delete process.env.SKETCH_AI_MODEL;
  expect(activeModel()).toBe(LUNA_MODEL);
  process.env.SKETCH_AI_MODEL = "gpt-6.2-astra";
  expect(activeModel()).toBe(LUNA_MODEL);
  process.env.SKETCH_AI_MODEL = SOL_MODEL;
  expect(activeModel()).toBe(SOL_MODEL);
  expect(buildLunaRequest(prepareIntent(starterDrafts()[0])).model).toBe(SOL_MODEL);
});

it("Sol: its own rates; at most 20 calls and US$2 per local start; Pages keeps its 20 calls and US$1", () => {
  expect(configFromEnv(env({ SKETCH_AI_MODEL: SOL_MODEL, SKETCH_AI_MAX_CALLS: "20", SKETCH_AI_BUDGET_USD: "2" })).enabled).toBe(true);
  expect(configFromEnv(env({ SKETCH_AI_MODEL: SOL_MODEL, SKETCH_AI_MAX_CALLS: "21", SKETCH_AI_BUDGET_USD: "2" })).enabled).toBe(false);
  expect(configFromEnv(env({ SKETCH_AI_MODEL: SOL_MODEL, SKETCH_AI_MAX_CALLS: "20", SKETCH_AI_BUDGET_USD: "2.01" })).enabled).toBe(false);
  expect(configFromEnv(env({ SKETCH_AI_MODEL: SOL_MODEL, SKETCH_AI_MAX_CALLS: "20", SKETCH_AI_BUDGET_USD: "1" }), { pages: true }).enabled).toBe(true);
  expect(configFromEnv(env({ SKETCH_AI_MODEL: SOL_MODEL, SKETCH_AI_MAX_CALLS: "21", SKETCH_AI_BUDGET_USD: "1" }), { pages: true }).enabled).toBe(false);
  expect(configFromEnv(env({ SKETCH_AI_MODEL: SOL_MODEL, SKETCH_AI_MAX_CALLS: "20", SKETCH_AI_BUDGET_USD: "1.01" }), { pages: true }).enabled).toBe(false);
  // Luna keeps its old local caps.
  expect(configFromEnv(env({ SKETCH_AI_MODEL: LUNA_MODEL, SKETCH_AI_OUTPUT_USD_PER_MILLION: "0.5", SKETCH_AI_INPUT_USD_PER_MILLION: "0.1", SKETCH_AI_CACHED_INPUT_USD_PER_MILLION: "0.01", SKETCH_AI_MAX_CALLS: "6", SKETCH_AI_BUDGET_USD: "0.2" })).enabled).toBe(false);
});
