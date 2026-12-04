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
// 12,288 since 2026-12-04 (owner): the direction now composes every screen and builds the 3D room
// itself, and those rules no longer fit in 8,192. Worst-case reserve per request: 5,632 micros.
export const LUNA_MAX_INPUT_TOKENS=12288;
// The local Sol server (the owner's own key and budget) may send the larger request the three kinds
// of direction need; the public site stays on Luna and its 12,288 cap.
export const maxInputTokens=()=>activeModel()===SOL_MODEL?16384:LUNA_MAX_INPUT_TOKENS;
// Generating a site (2026-12-01, approved by the owner): three design strategies with tokens plus
// copy in 智慧補全／自由創作 need more than 4,096 output tokens, and a longer answer takes longer.
export const LUNA_MAX_OUTPUT_TOKENS=8192;
// 120 s since 2026-12-04: with the room, the composed screens and the camera in one answer, a real
// generation took 58 s and then timed out at 60 s (a paid slot lost). Output and cost caps are unchanged.
export const LUNA_GENERATION_TIMEOUT_MS=120000;
// 40 KB (the owner raised it from 24 KB on 2026-12-01, for the three kinds of direction, their idea and own words): each direction now carries motion, interactions and the
// references it learned from; the input-token cap still bounds the cost (12,288 on Luna and the
// public site; 16,384 on the local Sol server, see maxInputTokens).
export const LUNA_MAX_REQUEST_BYTES=40960;
export const LUNA_RATES=Object.freeze({input:.10,cachedInput:.01,cacheWrite30m:.125,cacheWrite12h:.25,output:.50});
// All input is reserved at the worst rate permitted by the pinned 30m cache policy.
export function reserveLunaMicros(inputTokens:number) {
 if(!Number.isSafeInteger(inputTokens)||inputTokens<1||inputTokens>maxInputTokens()) throw new GenerationError('LIMIT');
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
