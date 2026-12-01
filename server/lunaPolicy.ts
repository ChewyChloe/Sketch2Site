import { GenerationError } from '../src/generation';
export const LUNA_MODEL='gpt-6-luna' as const;
// The local server may run a larger model, chosen by SKETCH_AI_MODEL (owner's choice 2026-12-01:
// gpt-6.2-sol for design judgement). Cloudflare Pages has no process.env here and stays on Luna,
// whose ledger, slots and rates below are unchanged. Standard rates per 1M tokens, read from
// developers.openai.com/api/docs/pricing on 2026-12-01.
export const SOL_MODEL='gpt-6.2-sol' as const;
export const SOL_RATES=Object.freeze({input:2,cachedInput:.10,cacheWrite30m:2.5,cacheWrite12h:5,output:10});
export type ModelId=typeof LUNA_MODEL|typeof SOL_MODEL;
export function activeModel():ModelId{
 const m=typeof process!=='undefined'?process.env?.SKETCH_AI_MODEL:undefined;
 return m===SOL_MODEL?SOL_MODEL:LUNA_MODEL;
}
export const LUNA_MAX_INPUT_TOKENS=8192;
// Generating a site (2026-12-01, approved by the owner): three design strategies with tokens plus
// copy in 智慧補全／自由創作 need more than 4,096 output tokens, and a longer answer takes longer.
export const LUNA_MAX_OUTPUT_TOKENS=8192;
export const LUNA_GENERATION_TIMEOUT_MS=60000;
// 40 KB (the owner raised it from 24 KB on 2026-12-01, for the three kinds of direction, their idea and own words): each direction now carries motion, interactions and the
// references it learned from; the 8,192 input-token cap above still bounds the cost.
export const LUNA_MAX_REQUEST_BYTES=40960;
export const LUNA_RATES=Object.freeze({input:.10,cachedInput:.01,cacheWrite30m:.125,cacheWrite12h:.25,output:.50});
// All input is reserved at the worst rate permitted by the pinned 30m cache policy.
export function reserveLunaMicros(inputTokens:number) {
 if(!Number.isSafeInteger(inputTokens)||inputTokens<1||inputTokens>LUNA_MAX_INPUT_TOKENS) throw new GenerationError('LIMIT');
 return Math.ceil(inputTokens*LUNA_RATES.cacheWrite30m+LUNA_MAX_OUTPUT_TOKENS*LUNA_RATES.output);
}
export function lunaUsageUsd(usage:{inputTokens:number;outputTokens:number;cachedInputTokens?:number|null;cacheWrite30mTokens?:number|null;cacheWrite12hTokens?:number|null}) {
 const cached=usage.cachedInputTokens??0;
 // Missing cache accounting is conservatively priced, never assumed to be a hit.
 const writes=usage.cacheWrite30mTokens??(usage.inputTokens-cached);
 const longWrites=usage.cacheWrite12hTokens??0;
 if(longWrites!==0||writes<0||cached+writes>usage.inputTokens)throw new GenerationError('INVALID_OUTPUT');
 return ((usage.inputTokens-cached-writes)*LUNA_RATES.input+cached*LUNA_RATES.cachedInput+writes*LUNA_RATES.cacheWrite30m+usage.outputTokens*LUNA_RATES.output)/1e6;
}
