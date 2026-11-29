import type { CandidateResult } from "./demo";
import {generationProtocol} from './generationProtocol';
import {CanvasSchema} from "./spec";
import {
  GenerationError,
  GenerationResponseSchema,
  prepareIntent,
  generationCodes,
  verifyPreservation,
} from "./generation";
import type { CanvasSpec } from "./spec";
import { draftSnapshot } from "./draftSnapshot";
import { applyFill } from "./smartFill";
import { buildProposals } from "./proposals";
export async function requestGeneration(
  canvasSpec: CanvasSpec,
  signal: AbortSignal,
  rateWaited = false,
): Promise<CandidateResult> {
  if (import.meta.env.VITE_SITES_FRONTEND_ONLY === "true")
    throw new GenerationError("NOT_CONFIGURED");
  canvasSpec=CanvasSchema.parse(structuredClone(canvasSpec)); // Snapshot before asynchronous status fetch.
  prepareIntent(canvasSpec);
  const draftApproval=await checkApprovedDraft(canvasSpec); // Same immutable snapshot; failure cannot send generation POST.
  let status: Response;
  try {
    status = await fetch("/api/generation/status", {
      signal,
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new GenerationError("UNAVAILABLE");
  }
  let config: { configured?: boolean; csrfToken?: string; remainingCalls?:number; busy?:boolean; snapshot?: boolean };
  try {
    config = await status.json();
  } catch {
    throw new GenerationError("UNAVAILABLE");
  }
  if (!status.ok) { const code=(config as {code?:unknown}).code; throw new GenerationError(generationCodes.includes(code as never)?code as (typeof generationCodes)[number]:"FORBIDDEN"); }
  if (!config.configured) throw new GenerationError(config.remainingCalls===0?"LIMIT":config.busy?"BUSY":"NOT_CONFIGURED");
  if (!/^[a-f0-9]{64}$/.test(config.csrfToken ?? ""))
    throw new GenerationError("CSRF_INVALID");
  const requestId = crypto.randomUUID();
  // Only a back end that says it can look at the draft gets the small drawing of it.
  const snapshot = config.snapshot === true ? await draftSnapshot(canvasSpec) : null;
  let response: Response;
  try {
    response = await fetch("/api/generation", {
      method: "POST",
      credentials: "same-origin",
      signal,
      headers: {
        "Content-Type": "application/json",
        "X-Sketch-CSRF": config.csrfToken!,
      },
      body: JSON.stringify({ requestId, canvasSpec:CanvasSchema.parse(canvasSpec),...(snapshot?{snapshot}:{}),...(draftApproval?{draftApproval}:{}) }),
    });
  } catch {
    throw new GenerationError("UNAVAILABLE");
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new GenerationError("INVALID_OUTPUT");
  }
  if (!response.ok && (data as { code?: unknown })?.code === "RATE" && !rateWaited) {
    // Too many requests this minute (e.g. a multi-page site): the server sent nothing to the AI.
    // Wait the time it names (at most a minute) and send this page once more; never more than once.
    const wait = Math.min(60000, Math.max(1000, Number((data as { retryAfterMs?: unknown }).retryAfterMs) || 30000));
    await new Promise((r, j) => { const t = setTimeout(r, wait); signal?.addEventListener("abort", () => { clearTimeout(t); j(new GenerationError("UNAVAILABLE")); }, { once: true }); });
    return requestGeneration(canvasSpec, signal, true);
  }
  if (!response.ok) {
    const code = (data as { code?: unknown })?.code;
    throw new GenerationError(
      generationCodes.includes(code as never)
        ? (code as (typeof generationCodes)[number])
        : "UNAVAILABLE",
    );
  }
  const result = GenerationResponseSchema.safeParse(data);
  if (!result.success || result.data.requestId !== requestId)
    throw new GenerationError("INVALID_OUTPUT");
  // 智慧補全: apply the same checked fill to the same draft, so the site is verified against
  // the draft as filled and the editor can show the AI copy in place.
  const fill = result.data.fill;
  if (fill) {
    const filled = applyFill(canvasSpec, fill.answer, canvasSpec.metadata.brief?.mode ?? "faithful");
    if (filled.applied.join() !== fill.applied.join()) throw new GenerationError("INVALID_OUTPUT");
    verifyPreservation(filled.canvas, result.data.page);
    const mode = canvasSpec.metadata.brief?.mode;
    const proposals = mode === "create" ? buildProposals(filled.canvas, fill.answer.proposals) : [];
    return { ...result.data, filledDraft: filled.canvas, ...(proposals.length ? { proposals } : {}) };
  }
  verifyPreservation(canvasSpec, result.data.page);
  return result.data;
}

// Owner-only free verification, available while generation is disabled. No token is persisted.
export async function checkApprovedDraft(canvasSpec:CanvasSpec) {
 let status:Response,state:{code?:unknown;protocol?:unknown;csrfToken?:string};
 // A missing or non-JSON backend is "unavailable", not an unexplained failure.
 try{status=await fetch('/api/generation/check',{credentials:'same-origin',cache:'no-store'});state=await status.json();}catch{throw new GenerationError('UNAVAILABLE');}
 if(!status.ok)throw new GenerationError(generationCodes.includes(state.code as never)?state.code as (typeof generationCodes)[number]:'FORBIDDEN');
 if(state.protocol!==generationProtocol)throw new GenerationError('VERSION_MISMATCH');
 if(!/^[a-f0-9]{64}$/.test(state.csrfToken??''))throw new GenerationError('CSRF_INVALID');
 const response=await fetch('/api/generation/check',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Sketch-CSRF':state.csrfToken!},body:JSON.stringify({requestId:crypto.randomUUID(),canvasSpec:CanvasSchema.parse(canvasSpec)})});
 const result=await response.json();
 if(!response.ok||result.code!=='DRAFT_APPROVED')throw new GenerationError(generationCodes.includes(result.code)?result.code:'UNAVAILABLE');
 return typeof result.draftApproval==='string'?result.draftApproval:undefined;
}

export async function loadApprovedDraft():Promise<CanvasSpec>{
 const response=await fetch('/api/generation/approved-draft',{credentials:'same-origin',cache:'no-store'});
 const data=await response.json();
 if(!response.ok)throw new GenerationError(generationCodes.includes(data.code)?data.code:'UNAVAILABLE');
 if(data.protocol!==generationProtocol)throw new GenerationError('VERSION_MISMATCH');
 return CanvasSchema.parse(data.canvasSpec);
}
