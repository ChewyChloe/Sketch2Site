import { describe, it, expect, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSitesAPI, canvasHash, type D1, type SitesEnv } from './sitesWorker';
import { generationFixtures, mockProvider } from '../tests/fixtures/generation';
import { CanvasSchema } from '../src/spec';
import {warmOwnerPreflight} from './sitesPreflight';
import {LUNA_MAX_INPUT_TOKENS,LUNA_MAX_OUTPUT_TOKENS,reserveLunaMicros,lunaUsageUsd} from './lunaPolicy';
import {authenticatedOwner} from './sitesIdentity';
const origin = 'https://test.example';
const user = 'test-site-scoped-user';
function db(sqlite = new DatabaseSync(':memory:'), migrate = true): D1 {
 const migrations = readdirSync('drizzle').filter(p=>p.endsWith('.sql')).sort();
 if (migrate) for(const migration of migrations)sqlite.exec(readFileSync('drizzle/'+migration,'utf8'));
 return { prepare(sql) { return { bind(...values) { return {
  async run() { const result=sqlite.prepare(sql).run(...values as never[]); return {meta:{changes:Number(result.changes)}}; },
  async first<T>() { return (sqlite.prepare(sql).get(...values as never[]) ?? null) as T|null; },
 }; } }; } };
}
async function setup() {
 const canvas = CanvasSchema.parse(generationFixtures()[0]);
 const database=db();
 const env: SitesEnv={DB:database,SKETCH_SITE_ORIGIN:origin,OPENAI_API_KEY:'test-only-placeholder',SKETCH_AI_API_KEY:'test-only-placeholder',SKETCH_AI_OWNER_EMAIL:'owner@sites.test',SKETCH_AI_BILLING_CONFIRMED:'true',SKETCH_AI_CACHE_WRITE_USD_PER_MILLION:'0.125',
 SKETCH_AI_ENABLED:'true',SKETCH_AI_MODEL_REVIEWED:'true',SKETCH_AI_PRICING_REVIEWED:'true',
 SKETCH_AI_INPUT_USD_PER_MILLION:'0.1',SKETCH_AI_OUTPUT_USD_PER_MILLION:'0.5',SKETCH_AI_CACHED_INPUT_USD_PER_MILLION:'0.01',
 SKETCH_AI_MAX_CALLS:'1',SKETCH_AI_BUDGET_USD:'0.01',SKETCH_AI_TEST_APPROVED:'true',
 SKETCH_AI_TEST_EXPIRES_AT:new Date(Date.now()+1800000).toISOString(),SKETCH_AI_TEST_CANVAS_SHA256:await canvasHash(canvas)};
 const generate=vi.fn(mockProvider.generate); const factory=vi.fn(()=>({generate,countInputTokens:vi.fn(async()=>2000),modelAvailable:vi.fn(async()=>true)})); const api=createSitesAPI(factory);
 const req=(path:string, init:RequestInit={})=>new Request(origin+path,{...init,headers:{'oai-authenticated-user-id':user,'oai-authenticated-user-email':'owner@sites.test',...init.headers}});
 const status=()=>api(req('/api/generation/status'),env);
 const post=async (overrides:Record<string,unknown>={},headers:Record<string,string>={})=>{
  const state=await (await status()).json() as {csrfToken?:string};
  return api(req('/api/generation',{method:'POST',headers:{origin,'content-type':'application/json','x-sketch-csrf':state.csrfToken??'0'.repeat(64),...headers},body:JSON.stringify({requestId:crypto.randomUUID(),canvasSpec:canvas,...overrides})}),env);
 };
 await warmOwnerPreflight(req('/'),env,factory);factory.mockClear();generate.mockClear();
 return {canvas,env,api,factory,generate,req,status,post,database};
}
describe('Sites paid-test boundary (mock only)',()=>{
 it('rejects model/tier/tool/owner overrides from the browser before Provider construction',async()=>{
  const s=await setup();for(const override of [{model:'gpt-6.1-sol'},{service_tier:'priority'},{tools:[{type:'web_search'}]},{ownerId:user}])expect((await s.post(override)).status).toBe(400);
  expect(s.factory).not.toHaveBeenCalled();
 });
 it('refuses unknown counts and counts over the hard limit before consuming any paid slot',async()=>{
  for(const count of [undefined,0,12289,NaN,Infinity]){
   const s=await setup();const provider={generate:s.generate,countInputTokens:count===undefined?undefined:async()=>count};
   const api=createSitesAPI(()=>provider);const token=(await (await s.status()).json()).csrfToken;
   const r=await api(s.req('/api/generation',{method:'POST',headers:{origin,'content-type':'application/json','x-sketch-csrf':token},body:JSON.stringify({requestId:crypto.randomUUID(),canvasSpec:s.canvas})}),s.env);
   expect(r.status).toBe(429);expect(s.generate).not.toHaveBeenCalled();
   expect(await s.database.prepare('SELECT id FROM sketch_ai_single_test WHERE id = ?').bind('sites-ai-single-test-v1').first()).toBe(null);
  }
 });
 it('will not use a cheaper configured price or a different model to bypass the hard budget',async()=>{
  for(const override of [{SKETCH_AI_INPUT_USD_PER_MILLION:'.001'},{SKETCH_AI_CACHE_WRITE_USD_PER_MILLION:'.01'},{SKETCH_AI_MODEL:'gpt-6.1-sol'},{SKETCH_AI_BILLING_CONFIRMED:'false'}]){
   const s=await setup();Object.assign(s.env,override);expect((await s.post()).status).toBe(503);expect(s.factory).not.toHaveBeenCalled();
  }
 });
 it('binds only dispatch-authenticated owner subject, using trusted owner email once and then persistent subject',async()=>{
  const env:SitesEnv={DB:db(),SKETCH_AI_OWNER_EMAIL:'owner@sites.test'};
  const make=(id:string,email:string)=>new Request(origin,{headers:{'oai-authenticated-user-id':id,'oai-authenticated-user-email':email}});
  expect(await authenticatedOwner(make('intruder','intruder@sites.test'),env)).toBe(null);
  expect(await authenticatedOwner(new Request(origin,{method:'POST',body:JSON.stringify({ownerId:user,email:'owner@sites.test'})}),env)).toBe(null);
  expect(await authenticatedOwner(make(user,'owner@sites.test'),env)).toBe(user);
  expect(await authenticatedOwner(make('different-subject','owner@sites.test'),env)).toBe(null);
  expect(await authenticatedOwner(make(user,'changed-display-email@sites.test'),env)).toBe(user);
 });
 it('runs only free model access/count on an authenticated page load while generation is off, once per profile',async()=>{
  const s=await setup();const env:SitesEnv={...s.env,DB:db(),SKETCH_AI_ENABLED:'false',SKETCH_AI_TEST_APPROVED:'false'};
  const count=vi.fn(async()=>1791),available=vi.fn(async()=>true),factory=vi.fn(()=>({generate:s.generate,countInputTokens:count,modelAvailable:available}));
  await warmOwnerPreflight(new Request(origin+'/'),env,factory);expect(factory).not.toHaveBeenCalled();
  await warmOwnerPreflight(s.req('/'),env,factory);await warmOwnerPreflight(s.req('/'),env,factory);
  expect(available).toHaveBeenCalledTimes(1);expect(count).toHaveBeenCalledTimes(1);expect(s.generate).not.toHaveBeenCalled();
  const proof=await env.DB!.prepare('SELECT outcome,input_tokens,reserved_micros FROM sketch_ai_preflight WHERE outcome = ?').bind('READY').first<{input_tokens:number;reserved_micros:number}>();
  expect(proof).toMatchObject({input_tokens:1791,reserved_micros:4320});
 });
 it('reserves the full worst-case cache write cost, never counts reasoning twice, and rejects 12h writes',()=>{
  expect(reserveLunaMicros(1791)).toBe(4320);
  expect(reserveLunaMicros(LUNA_MAX_INPUT_TOKENS)).toBe(5632);
  expect(()=>reserveLunaMicros(12289)).toThrow();
  expect(lunaUsageUsd({inputTokens:1000,outputTokens:100,cachedInputTokens:200,cacheWrite30mTokens:300,cacheWrite12hTokens:0})).toBeCloseTo((500*.1+200*.01+300*.125+100*.5)/1e6);
  expect(lunaUsageUsd({inputTokens:1000,outputTokens:LUNA_MAX_OUTPUT_TOKENS})).toBe((1000*.125+8192*.5)/1e6);
  expect(()=>lunaUsageUsd({inputTokens:1000,outputTokens:100,cacheWrite12hTokens:1})).toThrow();
 });

 it('retains the consumed slot after closing and reopening the database with a new Worker handler',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'sketch-sites-persistent-'));
  let connection:DatabaseSync|undefined=new DatabaseSync(join(dir,'quota.sqlite'));
  try {
   const s=await setup();s.env.DB=db(connection);await warmOwnerPreflight(s.req('/'),s.env,s.factory);s.factory.mockClear();
   const token=(await (await s.status()).json()).csrfToken;
   expect((await s.post()).status).toBe(200);
   connection.close();connection=new DatabaseSync(join(dir,'quota.sqlite'));s.env.DB=db(connection,false);
   const cold=createSitesAPI(s.factory);
   expect((await (await cold(s.req('/api/generation/status'),s.env)).json()).configured).toBe(false);
   const retry=s.req('/api/generation',{method:'POST',headers:{origin,'content-type':'application/json','x-sketch-csrf':token},body:JSON.stringify({requestId:crypto.randomUUID(),canvasSpec:s.canvas})});
   expect((await cold(retry,s.env)).status).toBe(429);expect(s.generate).toHaveBeenCalledTimes(1);
  } finally {connection?.close();rmSync(dir,{recursive:true,force:true});}
 });
 it('allows one call across independent SQLite connections and independent Worker handlers, including exact replay',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'sketch-sites-concurrent-'));
  const first=new DatabaseSync(join(dir,'quota.sqlite')),second=new DatabaseSync(join(dir,'quota.sqlite'));
  try {
   const s=await setup(),env1={...s.env,DB:db(first)},env2={...s.env,DB:db(second,false)};
   await warmOwnerPreflight(s.req('/'),env1,s.factory);s.factory.mockClear();
   const a=createSitesAPI(s.factory),b=createSitesAPI(s.factory);
   const token=(await (await a(s.req('/api/generation/status'),env1)).json()).csrfToken;
   const requestId=crypto.randomUUID(),body=JSON.stringify({requestId,canvasSpec:s.canvas});
   const make=()=>s.req('/api/generation',{method:'POST',headers:{origin,'content-type':'application/json','x-sketch-csrf':token},body});
   const result=await Promise.all([a(make(),env1),b(make(),env2),b(make(),env2)]);
   expect(result.map(r=>r.status).sort()).toEqual([200,429,429]);expect(s.generate).toHaveBeenCalledTimes(1);
  } finally {first.close();second.close();rmSync(dir,{recursive:true,force:true});}
 });

 it('reads OPENAI_API_KEY from runtime env and never echoes or logs the mock key',async()=>{
  const marker='SKETCH2SITE_RUNTIME_SECRET_CANARY_4e52';
  const logs:string[]=[];
  const spies=(["log","info","warn","error","debug"] as const).map(method=>vi.spyOn(console,method).mockImplementation((...args)=>{logs.push(args.map(String).join(' '));}));
  try {
   for(const failure of [false,true]) {
    const s=await setup();delete s.env.SKETCH_AI_API_KEY;s.env.OPENAI_API_KEY=marker;
    if(failure)s.generate.mockRejectedValue(new Error('upstream includes '+marker));
    const status=await s.status();expect(await status.text()).not.toContain(marker);
    const response=await s.post();expect(response.status).toBe(failure?502:200);
    expect(await response.text()).not.toContain(marker);
    expect(JSON.stringify([...response.headers])).not.toContain(marker);
    expect(s.factory).toHaveBeenCalledWith(marker,'gpt-6-luna');
    expect(s.generate).toHaveBeenCalledTimes(1);
   }
   expect(logs.some(line=>line.includes(marker))).toBe(false);
  } finally {spies.forEach(spy=>spy.mockRestore());}
 });
 it('keeps AI off with a mock runtime key while billing/test approval is absent',async()=>{
  const s=await setup();delete s.env.SKETCH_AI_API_KEY;s.env.OPENAI_API_KEY='SKETCH2SITE_RUNTIME_SECRET_CANARY_4e52';
  s.env.SKETCH_AI_ENABLED='false';s.env.SKETCH_AI_TEST_APPROVED='false';
  expect((await (await s.status()).json()).configured).toBe(false);
  expect((await s.post()).status).toBe(503);expect(s.factory).not.toHaveBeenCalled();
 });

 it('returns original validated DTO and permanently consumes the slot across cold instances',async()=>{
  const s=await setup(); const r=await s.post(); expect(r.status).toBe(200); expect((await r.json()).mode).toBe('live'); expect(s.generate).toHaveBeenCalledTimes(1);
  const cold=createSitesAPI(s.factory); const r2=await cold(s.req('/api/generation/status'),s.env); expect((await r2.json()).configured).toBe(false);
  expect((await s.post()).status).not.toBe(200); expect(s.generate).toHaveBeenCalledTimes(1);
 });
 it('atomically allows only one concurrent reservation, including different request IDs',async()=>{
  const s=await setup(); const token=(await (await s.status()).json()).csrfToken;
  const send=()=>s.api(s.req('/api/generation',{method:'POST',headers:{origin,'content-type':'application/json','x-sketch-csrf':token},body:JSON.stringify({requestId:crypto.randomUUID(),canvasSpec:s.canvas})}),s.env);
  const results=await Promise.all([send(),send(),send()]);expect(results.map(x=>x.status).sort()).toEqual([200,429,429]);expect(s.generate).toHaveBeenCalledTimes(1);
 });
 it.each(['SKETCH_AI_ENABLED','SKETCH_AI_MODEL_REVIEWED','SKETCH_AI_PRICING_REVIEWED','SKETCH_AI_TEST_APPROVED'])('fails closed without %s',async key=>{
  const s=await setup();s.env[key]='false';expect((await s.post()).status).toBe(503);expect(s.factory).not.toHaveBeenCalled();
 });
 it('requires signed-in owner identity, exact origin and CSRF token',async()=>{
  const s=await setup();expect((await s.api(new Request(origin+'/api/generation/status'),s.env)).status).toBe(403);
  expect((await s.api(new Request(origin+'/api/generation/status',{headers:{'oai-authenticated-user-id':'someone-else'}}),s.env)).status).toBe(403);
  for(const headers of ([{origin:'https://evil.example'},{'sec-fetch-site':'cross-site'},{'x-sketch-csrf':'0'.repeat(64)}] as Record<string,string>[])) expect((await s.post({},headers)).status).toBe(403);
  expect(s.factory).not.toHaveBeenCalled();
 });
 it('rejects changed fixture, invalid schema and oversized streaming body before reserving',async()=>{
  const s=await setup();const changed=structuredClone(s.canvas);changed.metadata.name='changed';
  expect((await s.post({canvasSpec:changed})).status).toBe(403);
  expect((await s.post({canvasSpec:{}})).status).toBe(400);
  const token=(await (await s.status()).json()).csrfToken;
  expect((await s.api(s.req('/api/generation',{method:'POST',headers:{origin,'content-type':'application/json','x-sketch-csrf':token},body:' '.repeat(32769)}),s.env)).status).toBe(400);
  expect((await s.post()).status).toBe(200);expect(s.generate).toHaveBeenCalledTimes(1);
 });
 it('does not refund provider failures, invalid output or timeouts',async()=>{
  for(const mode of ['failure','invalid','timeout']) {
   const s=await setup();s.generate.mockImplementation(async (_intent,signal)=>{
    if(mode==='failure')throw Error('upstream-secret-stack');
    if(mode==='invalid')return {layout:{},inputTokens:1,outputTokens:1};
    return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted'))));
   });
   const api=createSitesAPI(s.factory,5);const token=(await (await s.status()).json()).csrfToken;
   const request=s.req('/api/generation',{method:'POST',headers:{origin,'content-type':'application/json','x-sketch-csrf':token},body:JSON.stringify({requestId:crypto.randomUUID(),canvasSpec:s.canvas})});
   const r=await api(request,s.env);expect(r.status).toBe(mode==='timeout'?504:502);expect(await r.text()).not.toContain('secret');
   expect((await (await s.status()).json()).configured).toBe(false);expect(s.generate).toHaveBeenCalledTimes(1);
  }
 });
 it('fails closed on absent/failed DB, expired approval, multi-call config and insufficient budget',async()=>{
  for(const change of [{DB:undefined},{SKETCH_AI_TEST_EXPIRES_AT:new Date(0).toISOString()},{SKETCH_AI_MAX_CALLS:'2'},{SKETCH_AI_BUDGET_USD:'0.000001'}]) {
   const s=await setup();Object.assign(s.env,change);expect((await s.post()).status).toBeGreaterThanOrEqual(400);expect(s.factory).not.toHaveBeenCalled();
  }
  const s=await setup();s.env.DB={prepare(){throw Error('private-db-error')}} as D1;
  const r=await s.post();expect(r.status).toBeGreaterThanOrEqual(400);expect(s.factory).not.toHaveBeenCalled();
 });
});

 describe('safe free draft diagnostics',()=>{
 it('distinguishes missing/invalid CSRF from changed draft, including with generation off',async()=>{
  const s=await setup();s.env.SKETCH_AI_ENABLED='false';s.env.SKETCH_AI_TEST_APPROVED='false';
  const state=await (await s.api(s.req('/api/generation/check'),s.env)).json();
  const send=(canvas:unknown,token:string)=>s.api(s.req('/api/generation/check',{method:'POST',headers:{origin,'content-type':'application/json','x-sketch-csrf':token},body:JSON.stringify({requestId:crypto.randomUUID(),canvasSpec:canvas})}),s.env);
  for(const token of ['', '0'.repeat(64)]){const r=await send(s.canvas,token);expect(r.status).toBe(403);expect(await r.json()).toEqual({code:'CSRF_INVALID'});}
  const changed=structuredClone(s.canvas);changed.metadata.name+=' changed';
  const mismatch=await send(changed,state.csrfToken);expect(mismatch.status).toBe(403);expect(await mismatch.json()).toEqual({code:'DRAFT_HASH_MISMATCH'});
  const reordered=JSON.parse(JSON.stringify(s.canvas),(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).reverse()):v);
  expect(await (await send(reordered,state.csrfToken)).json()).toEqual({code:'DRAFT_APPROVED',schemaVersion:1});
  expect(s.factory).not.toHaveBeenCalled();
  expect(await s.env.DB!.prepare('SELECT id FROM sketch_ai_single_test WHERE id = ?').bind('sites-ai-single-test-v1').first()).toBeNull();
 });
 it('returns distinct codes on actual generation POST before provider or reservation',async()=>{
  const s=await setup();
  expect(await (await s.post({}, {'x-sketch-csrf':'0'.repeat(64)})).json()).toEqual({code:'CSRF_INVALID'});
  const changed=structuredClone(s.canvas);changed.metadata.name+=' changed';
  expect(await (await s.post({canvasSpec:changed})).json()).toEqual({code:'DRAFT_HASH_MISMATCH'});
  expect(s.factory).not.toHaveBeenCalled();
 });
 });

it('loads only exact server-approved sample while disabled, refuses configuration mismatch and unauthorized access',async()=>{
 const s=await setup();s.env.SKETCH_AI_ENABLED='false';s.env.SKETCH_AI_TEST_APPROVED='false';
 const r=await s.api(s.req('/api/generation/approved-draft'),s.env);expect(r.status).toBe(200);const data=await r.json();expect(await canvasHash(data.canvasSpec)).toBe(s.env.SKETCH_AI_TEST_CANVAS_SHA256);
 expect((await s.api(new Request(origin+'/api/generation/approved-draft'),s.env)).status).toBe(403);
 s.env.SKETCH_AI_TEST_CANVAS_SHA256='0'.repeat(64);expect((await s.api(s.req('/api/generation/approved-draft'),s.env)).status).toBe(503);expect(s.factory).not.toHaveBeenCalled();
});

describe('separate animation approval retains consumed first test',()=>{
 it('accepts legal animations without changing content whitelist; preserves all six effects in validated PageSpec',async()=>{
  const {approvedDraft,approvalBase,paidSlot}=await import('./sitesDraftPolicy');
  const {PageSchema}=await import('../src/pageSpec');const s=await setup();
  // Already-consumed first test remains immutable.
  await s.env.DB!.prepare('INSERT INTO sketch_ai_single_test (id,request_id,user_id,canvas_hash,reserved_micros,started_at,outcome) VALUES (?,?,?,?,?,?,?)').bind('sites-ai-single-test-v1',crypto.randomUUID(),user,'original',2272,Date.now(),'PASS').run();
  s.env.SKETCH_AI_DRAFT_POLICY='portfolio-motion-v1';const animated=approvedDraft(s.env);
  expect(await canvasHash(approvalBase(animated,s.env))).toBe(s.env.SKETCH_AI_TEST_CANVAS_SHA256);
  expect(paidSlot(s.env)).toBe('sites-ai-motion-test-v1');
  const state=await (await s.status()).json();
  const send=(path:string,canvas=animated)=>s.api(s.req(path,{method:'POST',headers:{origin,'content-type':'application/json','x-sketch-csrf':state.csrfToken},body:JSON.stringify({requestId:crypto.randomUUID(),canvasSpec:canvas})}),s.env);
  expect(await (await send('/api/generation/check')).json()).toEqual({code:'DRAFT_APPROVED',schemaVersion:1});
  const altered=structuredClone(animated);altered.nodes[0].content+=' unapproved';
  expect(await (await send('/api/generation/check',altered)).json()).toEqual({code:'DRAFT_HASH_MISMATCH'});
  const response=await send('/api/generation');expect(response.status).toBe(200);const result=await response.json();
  expect(PageSchema.safeParse(result.page).success).toBe(true);
  const all:any[]=[];const walk=(n:any)=>{all.push(n);n.children?.forEach(walk);};result.page.sections.forEach(walk);
  for(const n of animated.nodes)expect(all.find(x=>x.id===n.id)?.effects).toEqual(n.effects);
  expect((await send('/api/generation')).status).toBe(429);expect(s.generate).toHaveBeenCalledTimes(1);
  expect(await s.env.DB!.prepare('SELECT outcome FROM sketch_ai_single_test WHERE id = ?').bind('sites-ai-single-test-v1').first()).toEqual({outcome:'PASS'});
 });
 it('does not allow motion with legacy approval or invalid targets, and never claims quota on invalid count',async()=>{
  const {approvedDraft}=await import('./sitesDraftPolicy');const s=await setup();const animated=approvedDraft({...s.env,SKETCH_AI_DRAFT_POLICY:'portfolio-motion-v1'});
  expect(await (await s.post({canvasSpec:animated})).json()).toEqual({code:'DRAFT_HASH_MISMATCH'});
  s.env.SKETCH_AI_DRAFT_POLICY='portfolio-motion-v1';
  const factory=()=>({generate:s.generate,countInputTokens:async()=>12289});const api=createSitesAPI(factory);
  const state=await (await s.status()).json();const response=await api(s.req('/api/generation',{method:'POST',headers:{origin,'content-type':'application/json','x-sketch-csrf':state.csrfToken},body:JSON.stringify({requestId:crypto.randomUUID(),canvasSpec:animated})}),s.env);
  expect(response.status).toBe(429);expect(s.generate).not.toHaveBeenCalled();
  expect(await s.env.DB!.prepare('SELECT id FROM sketch_ai_single_test WHERE id = ?').bind('sites-ai-motion-test-v1').first()).toBeNull();
 });
});

describe('owner-signed current draft approval',()=>{
 it.each(['owner-draft-v1','owner-draft-studio-review-v1'])('accepts current draft once under %s without reopening historical slots',async policy=>{
  const {createNode}=await import('../src/spec');const {createMotion}=await import('../src/motion');
  const s=await setup();s.env.SKETCH_AI_DRAFT_POLICY=policy;
  if(policy==='owner-draft-studio-review-v1')for(const id of ['sites-ai-single-test-v1','sites-ai-motion-test-v1'])await s.env.DB!.prepare('INSERT INTO sketch_ai_single_test (id,request_id,user_id,canvas_hash,reserved_micros,started_at,outcome) VALUES (?,?,?,?,?,?,?)').bind(id,crypto.randomUUID(),user,'historical',2272,Date.now(),'PASS').run();
  const canvas=structuredClone(s.canvas);canvas.nodes[0].x=200;const card=createNode('card',70,624);card.id=crypto.randomUUID();card.content='我的新卡片';card.effects=[createMotion('fade-in',card.id)];canvas.nodes.push(card);
  const state=await (await s.api(s.req('/api/generation/check'),s.env)).json();
  const send=(path:string,c=canvas,approval?:string)=>s.api(s.req(path,{method:'POST',headers:{origin,'content-type':'application/json','x-sketch-csrf':state.csrfToken},body:JSON.stringify({requestId:crypto.randomUUID(),canvasSpec:c,...(approval?{draftApproval:approval}:{})})}),s.env);
  const check=await send('/api/generation/check');expect(check.status).toBe(200);const approved=await check.json();expect(approved.draftApproval).toMatch(/^\d{13}\.[a-f0-9]{64}$/);expect(s.generate).not.toHaveBeenCalled();
  expect(await (await send('/api/generation')).json()).toEqual({code:'DRAFT_APPROVAL_INVALID'});
  const tampered=structuredClone(canvas);tampered.nodes[0].x++;expect(await (await send('/api/generation',tampered,approved.draftApproval)).json()).toEqual({code:'DRAFT_APPROVAL_INVALID'});
  expect(await (await send('/api/generation',canvas,approved.draftApproval.replace(/.$/,'x'))).json()).toEqual({code:'DRAFT_APPROVAL_INVALID'});
  expect((await send('/api/generation',canvas,approved.draftApproval)).status).toBe(200);expect(s.generate).toHaveBeenCalledTimes(1);
  expect((await send('/api/generation',canvas,approved.draftApproval)).status).toBe(429);expect(s.generate).toHaveBeenCalledTimes(1);
 });
 it('does not issue a draft approval for unsafe data or failed token counting',async()=>{
  const s=await setup();s.env.SKETCH_AI_DRAFT_POLICY='owner-draft-v1';
  const state=await (await s.api(s.req('/api/generation/check'),s.env)).json();
  const api=createSitesAPI(()=>({generate:s.generate,countInputTokens:async()=>12289}));
  const r=await api(s.req('/api/generation/check',{method:'POST',headers:{origin,'content-type':'application/json','x-sketch-csrf':state.csrfToken},body:JSON.stringify({requestId:crypto.randomUUID(),canvasSpec:s.canvas})}),s.env);
  expect(r.status).toBe(503);expect(await r.text()).not.toContain('draftApproval');expect(s.generate).not.toHaveBeenCalled();
 });
});

describe('explicit additional three-call grant',()=>{
 it('allows exactly three sequential calls, rejects replays, and retains all historical slots',async()=>{
  const s=await setup();s.env.SKETCH_AI_DRAFT_POLICY='owner-draft-three-20261118-v1';s.env.SKETCH_AI_MAX_CALLS='3';
  for(const id of ['sites-ai-single-test-v1','sites-ai-motion-test-v1','sites-ai-studio-review-v1'])await s.env.DB!.prepare('INSERT INTO sketch_ai_single_test (id,request_id,user_id,canvas_hash,reserved_micros,started_at,outcome) VALUES (?,?,?,?,?,?,?)').bind(id,crypto.randomUUID(),user,'history',2272,Date.now(),'PASS').run();
  const state=await (await s.status()).json();expect(state.remainingCalls).toBe(3);
  const check=await s.api(s.req('/api/generation/check',{method:'POST',headers:{origin,'content-type':'application/json','x-sketch-csrf':state.csrfToken},body:JSON.stringify({requestId:crypto.randomUUID(),canvasSpec:s.canvas})}),s.env);const ticket=(await check.json()).draftApproval;
  const send=(requestId:string)=>s.api(s.req('/api/generation',{method:'POST',headers:{origin,'content-type':'application/json','x-sketch-csrf':state.csrfToken},body:JSON.stringify({requestId,canvasSpec:s.canvas,draftApproval:ticket})}),s.env);
  const first=crypto.randomUUID();expect((await send(first)).status).toBe(200);expect((await send(first)).status).toBe(409);
  expect((await (await s.status()).json()).remainingCalls).toBe(2);
  expect((await send(crypto.randomUUID())).status).toBe(200);expect((await send(crypto.randomUUID())).status).toBe(200);
  const final=await (await s.status()).json();expect(final.remainingCalls).toBe(0);expect(final.configured).toBe(false);expect((await send(crypto.randomUUID())).status).toBe(429);expect(s.generate).toHaveBeenCalledTimes(3);
  for(const id of ['sites-ai-single-test-v1','sites-ai-motion-test-v1','sites-ai-studio-review-v1'])expect(await s.env.DB!.prepare('SELECT outcome FROM sketch_ai_single_test WHERE id = ?').bind(id).first()).toEqual({outcome:'PASS'});
 });
 it('atomically rejects concurrent submissions without spending the next slot',async()=>{
  const s=await setup();s.env.SKETCH_AI_DRAFT_POLICY='owner-draft-three-20261118-v1';s.env.SKETCH_AI_MAX_CALLS='3';
  const state=await (await s.status()).json();const check=await s.api(s.req('/api/generation/check',{method:'POST',headers:{origin,'content-type':'application/json','x-sketch-csrf':state.csrfToken},body:JSON.stringify({requestId:crypto.randomUUID(),canvasSpec:s.canvas})}),s.env);const ticket=(await check.json()).draftApproval;
  const send=()=>s.api(s.req('/api/generation',{method:'POST',headers:{origin,'content-type':'application/json','x-sketch-csrf':state.csrfToken},body:JSON.stringify({requestId:crypto.randomUUID(),canvasSpec:s.canvas,draftApproval:ticket})}),s.env);
  const results=await Promise.all([send(),send(),send(),send()]);expect(results.filter(r=>r.status===200)).toHaveLength(1);expect(s.generate).toHaveBeenCalledTimes(1);expect((await (await s.status()).json()).remainingCalls).toBe(2);
 });
});

describe('Google sign-in on Sites', () => {
 it('answers /api/auth/me for any visitor and refuses cross-site sign-in posts', async () => {
  const api = createSitesAPI();
  const env: SitesEnv = { SKETCH_SITE_ORIGIN: origin, GOOGLE_CLIENT_ID: '1234567890-abc.apps.googleusercontent.com', SESSION_SECRET: 'z'.repeat(40) };
  const me = await api(new Request(origin + '/api/auth/me'), env);
  expect(me.status).toBe(200);
  expect(await me.json()).toMatchObject({ providers: ['google'], google: { clientId: '1234567890-abc.apps.googleusercontent.com' }, user: null });
  const cross = await api(new Request(origin + '/api/auth/google', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{"credential":"x.y.z.zzzzzz"}' }), env);
  expect(cross.status).toBe(403);
  const off = await api(new Request(origin + '/api/auth/me'), { SKETCH_SITE_ORIGIN: origin });
  expect(await off.json()).toEqual({ providers: [], user: null });
 });
});

describe('Cloudflare Pages runtime bindings', () => {
 const secret = 'test-only-signing-key-with-32-characters';
 const email = 'owner@sites.test';
 async function signedSession(email: string, expires: number, sub = 'github:123') {
  const body = Buffer.from(JSON.stringify({ sub, email, name: 'Owner', exp: expires })).toString('base64url');
  const { createHmac } = await import('node:crypto');
  const signature = createHmac('sha256', secret).update('session:' + body).digest('base64url');
  return 's2_session=' + body + '.' + signature;
 }
 it('requires a signed owner session and reads the real runtime flag and key without leaking them', async () => {
  const { onRequest } = await import('../functions/api/[[path]]');
  const s = await setup();
  const env: SitesEnv = { ...s.env, DB: db(), SESSION_SECRET: secret, GOOGLE_CLIENT_ID: '123-example.apps.googleusercontent.com' };
  const expiry = Math.floor(Date.now() / 1000) + 60;
  const cookie = await signedSession(email, expiry);
  const request = (headers: HeadersInit = {}, path = '/api/generation/ready', bindings = env) =>
   onRequest({ request: new Request(origin + path, { headers }), env: bindings });
  expect((await request({ 'oai-authenticated-user-id': user, 'oai-authenticated-user-email': email })).status).toBe(403);
  expect((await request({ cookie: await signedSession('visitor@sites.test', expiry) })).status).toBe(403);
  expect((await request({ cookie: await signedSession(email, expiry - 180) })).status).toBe(403);
  expect((await request({ cookie: cookie + 'x' })).status).toBe(403);
  expect((await request({ cookie, origin: 'https://other.example' })).status).toBe(403);
  expect(await (await request({ cookie }, undefined, { ...env, SKETCH_AI_ENABLED: 'false' })).json()).toEqual({ configured: false });
  expect(await (await request({ cookie }, undefined, { ...env, OPENAI_API_KEY: '' })).json()).toEqual({ configured: false });
  expect(await (await request({ cookie })).json()).toEqual({ configured: true });
  const status = await request({ cookie }, '/api/generation/status');
  const data = await status.json();
  expect(data).toEqual({ configured: true, remainingCalls: 1, busy: false, csrfToken: expect.stringMatching(/^[a-f0-9]{64}$/) });
  expect(status.headers.get('cache-control')).toBe('no-store');
 });
 it('shares one quota across the signed owner and delegates, and preserves it across requests', async () => {
  const { authenticatePagesOwner } = await import('../functions/api/[[path]]');
  const s = await setup();
  const env: SitesEnv = { ...s.env, DB: db(), SESSION_SECRET: secret, GOOGLE_CLIENT_ID: '123-example.apps.googleusercontent.com', SKETCH_AI_AUTHORIZED_EMAILS: ' Delegate@sites.test ' };
  const api = createSitesAPI(s.factory, undefined, { authenticate: authenticatePagesOwner, pages: true });
  const expiry = Math.floor(Date.now() / 1000) + 60;
  const owner = await signedSession(email, expiry);
  const delegate = await signedSession('delegate@sites.test', expiry, 'github:456');
  const send = (path: string, cookie: string, token?: string, requestId = crypto.randomUUID()) =>
   api(new Request(origin + '/api/generation' + path, {
    method: token ? 'POST' : 'GET',
    headers: { cookie, origin, 'content-type': 'application/json', ...(token ? { 'x-sketch-csrf': token } : {}) },
    body: token ? JSON.stringify({ requestId, canvasSpec: s.canvas }) : undefined,
   }), env);
  expect((await send('/status', delegate)).status).toBe(403);
  const ownerToken = (await (await send('/status', owner)).json()).csrfToken;
  const delegateToken = (await (await send('/status', delegate)).json()).csrfToken;
  expect(delegateToken).not.toEqual(ownerToken);
  expect((await send('/check', delegate, ownerToken)).status).toBe(403);
  expect((await send('', delegate, delegateToken)).status).toBe(503); // No matching preflight proof.
  expect((await send('/check', delegate, delegateToken)).status).toBe(200);
  const requestId = crypto.randomUUID();
  const answers = await Promise.all([send('', owner, ownerToken, requestId), send('', delegate, delegateToken, requestId)]);
  expect(answers.filter(answer => answer.ok)).toHaveLength(1);
  expect((await send('', delegate, delegateToken, requestId)).status).toBe(429);
  const counted = s.factory.mock.calls.length;
  expect((await send('/check', delegate, delegateToken)).status).toBe(429);
  expect(s.factory).toHaveBeenCalledTimes(counted);
  expect(s.generate).toHaveBeenCalledTimes(1);
  env.SKETCH_AI_AUTHORIZED_EMAILS = '';
  expect((await send('/status', delegate)).status).toBe(403);
 });

 it.each(['0', '1.5', '21'])('rejects invalid Pages call cap %s', async maxCalls => {
  const s = await setup();
  const api = createSitesAPI(s.factory, undefined, { pages: true });
  s.env.SKETCH_AI_MAX_CALLS = maxCalls;
  expect(await (await api(s.req('/api/generation/ready'), s.env)).json()).toEqual({ configured: false });
  expect(s.factory).not.toHaveBeenCalled();
 });

 it.each(['0.002047', '1.000001', '0.0050001', 'Infinity'])('rejects invalid Pages budget %s', async budget => {
  const s = await setup();
  const api = createSitesAPI(s.factory, undefined, { pages: true });
  s.env.SKETCH_AI_BUDGET_USD = budget;
  expect(await (await api(s.req('/api/generation/ready'), s.env)).json()).toEqual({ configured: false });
  expect(s.factory).not.toHaveBeenCalled();
 });

 it('Pages runs gpt-6.2-sol when the reviewed settings name it with its own rates, and reserves at those rates', async () => {
  const s = await setup();
  const sol = { SKETCH_AI_MODEL: 'gpt-6.2-sol', SKETCH_AI_INPUT_USD_PER_MILLION: '2', SKETCH_AI_OUTPUT_USD_PER_MILLION: '10', SKETCH_AI_CACHED_INPUT_USD_PER_MILLION: '0.1', SKETCH_AI_CACHE_WRITE_USD_PER_MILLION: '2.5', SKETCH_AI_MAX_CALLS: '8', SKETCH_AI_BUDGET_USD: '1' };
  const api = createSitesAPI(s.factory, undefined, { pages: true });
  const ready = async () => (await api(s.req('/api/generation/ready'), s.env)).json();
  // Sol named with Luna's rates stays closed.
  s.env.SKETCH_AI_MODEL = 'gpt-6.2-sol';
  expect(await ready()).toEqual({ configured: false });
  Object.assign(s.env, sol);
  await warmOwnerPreflight(s.req('/'), s.env, s.factory); s.factory.mockClear();
  const token = ((await (await api(s.req('/api/generation/status'), s.env)).json()) as { csrfToken: string }).csrfToken;
  const sent = await api(s.req('/api/generation', { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-sketch-csrf': token }, body: JSON.stringify({ requestId: crypto.randomUUID(), canvasSpec: s.canvas }) }), s.env);
  expect(sent.status).toBe(200);
  expect(s.factory).toHaveBeenCalledWith('test-only-placeholder', 'gpt-6.2-sol');
  const row = await s.database.prepare('SELECT reserved_micros FROM sketch_ai_single_test WHERE id = ?').bind('sites-ai-single-test-v1').first<{ reserved_micros: number }>();
  expect(row?.reserved_micros).toBe(2000 * 2.5 + 8192 * 10);
  // The Pages budget cap is the same for either model.
  s.env.SKETCH_AI_BUDGET_USD = '1.000001';
  expect(await ready()).toEqual({ configured: false });
  s.env.SKETCH_AI_MODEL = 'gpt-6-luna'; s.env.SKETCH_AI_BUDGET_USD = '1';
  expect(await ready()).toEqual({ configured: false }); // Luna named with Sol's rates stays closed too
 });

 it('keeps the legacy slot and applies the new count cap across redeploys', async () => {
  const s = await setup();
  s.env.SKETCH_AI_MAX_CALLS = '8';
  s.env.SKETCH_AI_BUDGET_USD = '0.05';
  const api = createSitesAPI(s.factory, undefined, { pages: true });
  const status = async (handler = api) => (await handler(s.req('/api/generation/status'), s.env)).json();
  const token = (await status()).csrfToken;
  const send = (requestId = crypto.randomUUID()) => api(s.req('/api/generation', {
   method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-sketch-csrf': token },
   body: JSON.stringify({ requestId, canvasSpec: s.canvas }),
  }), s.env);
  expect(await status()).toMatchObject({ configured: true, remainingCalls: 8 });
  const requestId = crypto.randomUUID();
  expect((await send(requestId)).status).toBe(200);
  expect((await send(requestId)).status).toBe(409);
  expect((await send()).status).toBe(200);
  const cold = createSitesAPI(s.factory, undefined, { pages: true });
  expect(await status(cold)).toMatchObject({ configured: true, remainingCalls: 6 });
  s.env.SKETCH_AI_MAX_CALLS = '1';
  expect(await status(cold)).toMatchObject({ configured: false, remainingCalls: 0 });
  s.env.SKETCH_AI_MAX_CALLS = '8';
  expect(await status(cold)).toMatchObject({ configured: true, remainingCalls: 6 });
  expect(await s.env.DB!.prepare('SELECT reserved_micros FROM sketch_ai_single_test WHERE id = ?')
   .bind('sites-ai-single-test-v1').first()).toEqual({ reserved_micros: 4346 });
 });

 it('uses cumulative reservations in both preflight and the atomic Pages insert', async () => {
  const s = await setup();
  s.env.SKETCH_AI_MAX_CALLS = '20';
  s.env.SKETCH_AI_BUDGET_USD = '0.0045';
  const api = createSitesAPI(s.factory, undefined, { pages: true });
  const token = (await (await api(s.req('/api/generation/status'), s.env)).json()).csrfToken;
  const send = (path: string) => api(s.req('/api/generation' + path, {
   method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-sketch-csrf': token },
   body: JSON.stringify({ requestId: crypto.randomUUID(), canvasSpec: s.canvas }),
  }), s.env);
  s.generate.mockRejectedValueOnce(new Error('mock failure'));
  expect((await send('')).status).toBe(502);
  expect((await send('/check')).status).toBe(429);
  expect((await send('')).status).toBe(429);
  expect(s.generate).toHaveBeenCalledTimes(1);
  const sum = await s.env.DB!.prepare('SELECT COUNT(*) AS calls, SUM(reserved_micros) AS micros FROM sketch_ai_single_test').bind().first();
  expect(sum).toEqual({ calls: 1, micros: 4346 });
 });

 it.each([
  ['GET', 'ready'], ['GET', 'status'], ['GET', 'check'], ['GET', 'approved-draft'],
  ['POST', 'check'], ['POST', ''],
 ])('rejects anonymous %s generation/%s before reaching the provider', async (method, route) => {
  const { onRequest } = await import('../functions/api/[[path]]');
  const path = '/api/generation' + (route ? '/' + route : '');
  const response = await onRequest({ request: new Request(origin + path, { method, headers: { origin } }), env: {} });
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ code: 'OWNER_REQUIRED' });
 });

});

describe('web inspiration and AI critic on Sites (mock only)', () => {
 const restage = vi.fn(async () => ({ answer: { seen: '標題太小，放大並靠左。', screens: [{ parts: [{ what: 'title', x: 30, y: 40, w: 40, h: 0, turn: 0, round: 0, from: { zoom: 1, x: 0, y: 0, tilt: 0 } }, { what: 'items', x: 50, y: 70, w: 60, h: 0, turn: 0, round: 0, from: { zoom: 1, x: 0, y: 0, tilt: 0 } }] }] }, inputTokens: 5000, outputTokens: 900, cachedInputTokens: 0, reasoningTokens: 100 }));
 const reroomProp = (corner: number) => ({ shape: 'block', corner, x: 3, y: 0, z: -1, w: 1, h: 1, d: 1, tone: 'wood', turn: 0 });
 const reroom = vi.fn(async () => ({ answer: { seen: '角落太空，補上桌子。', props: [reroomProp(0), reroomProp(0), reroomProp(1), reroomProp(6)] }, inputTokens: 5000, outputTokens: 900, cachedInputTokens: 0, reasoningTokens: 100 }));
 const critique = vi.fn(mockProvider.critique!), search = vi.fn(mockProvider.searchInspiration!), analyse = vi.fn(mockProvider.analyseInspiration!);
 async function extra() {
  const s = await setup();
  critique.mockClear(); search.mockClear(); analyse.mockClear();
  const api = createSitesAPI(() => ({ generate: s.generate, countInputTokens: vi.fn(async () => 2000), modelAvailable: vi.fn(async () => true), critique, reviewStage: restage, reviewRoom: reroom, searchInspiration: search, analyseInspiration: analyse }));
  const call = async (path: string, body: unknown, headers: Record<string, string> = {}) => {
   const token = (await (await s.status()).json()).csrfToken;
   return api(s.req(path, { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-sketch-csrf': token ?? '0'.repeat(64), ...headers }, body: JSON.stringify(body) }), s.env);
  };
  return { ...s, api, call };
 }
 const jpeg = 'data:image/jpeg;base64,' + readFileSync('public/assets/samples/course-slide.jpg').toString('base64');
 it('a look at its own screens claims one paid slot and answers numbers for the same screens only', async () => {
  const s = await extra();
  const part = { what: 'title', x: 50, y: 50, w: 30, h: 0, turn: 0, round: 0, from: { zoom: 1, x: 0, y: 0, tilt: 0 } };
  const ask = { image: jpeg, screens: [{ parts: [part] }], has: [[{ what: 'title', n: 1, words: '開場' }]], brief: { purpose: '招募', audience: '新生', mood: '活潑' }, round: 1 };
  expect((await s.call('/api/generation/restage', { requestId: crypto.randomUUID(), ...ask }, { 'x-sketch-csrf': '0'.repeat(64) })).status).toBe(403);
  expect((await s.call('/api/generation/restage', { requestId: crypto.randomUUID(), ...ask, image: 'data:image/jpeg;base64,' + Buffer.from('\x89PNG fake picture bytes').toString('base64') })).status).toBe(400);
  expect((await s.call('/api/generation/restage', { requestId: crypto.randomUUID(), ...ask, has: [] })).status).toBe(400);
  expect(restage).not.toHaveBeenCalled();
  const requestId = crypto.randomUUID();
  const r = await s.call('/api/generation/restage', { requestId, ...ask });
  expect(r.status).toBe(200);
  const data = await r.json() as { seen: string; screens: { parts: { what: string; x: number }[] }[]; usage: { estimatedCostUsd: number } };
  // The screen has no cards: the part of that kind is dropped, the title's new place is kept.
  expect(data.screens).toHaveLength(1);
  expect(data.screens[0].parts.map((p) => [p.what, p.x])).toEqual([['title', 30]]);
  expect(data.usage.estimatedCostUsd).toBeGreaterThan(0);
  expect(await s.database.prepare('SELECT outcome, canvas_hash FROM sketch_ai_single_test WHERE request_id = ?').bind(requestId).first()).toEqual({ outcome: 'PASS', canvas_hash: 'step:restage' });
  expect((await s.call('/api/generation/restage', { requestId: crypto.randomUUID(), ...ask })).status).toBe(403);
  expect(restage).toHaveBeenCalledTimes(1);
 });
 it('a look at its own room claims one paid slot and answers solids for the corners the site has', async () => {
  const s = await extra();
  const prop = (corner: number) => ({ shape: 'block', corner, x: 3, y: 0, z: -1, w: 1, h: 1, d: 1, tone: 'wood', turn: 0 });
  const ask = { image: jpeg, props: [prop(0), prop(0), prop(1)], corners: [{ title: '開場', role: 'hero', pictures: 1 }, { title: '作品', role: 'gallery', pictures: 3 }], brief: { purpose: '招募', audience: '新生', mood: '活潑' }, round: 1 };
  expect((await s.call('/api/generation/reroom', { requestId: crypto.randomUUID(), ...ask }, { 'x-sketch-csrf': '0'.repeat(64) })).status).toBe(403);
  expect((await s.call('/api/generation/reroom', { requestId: crypto.randomUUID(), ...ask, props: [] })).status).toBe(400);
  expect(reroom).not.toHaveBeenCalled();
  const requestId = crypto.randomUUID();
  const r = await s.call('/api/generation/reroom', { requestId, ...ask });
  expect(r.status).toBe(200);
  const data = await r.json() as { seen: string; props: { corner: number }[] };
  // The prop put in a corner the site does not have is dropped.
  expect(data.props.map((p) => p.corner)).toEqual([0, 0, 1]);
  expect(await s.database.prepare('SELECT outcome, canvas_hash FROM sketch_ai_single_test WHERE request_id = ?').bind(requestId).first()).toEqual({ outcome: 'PASS', canvas_hash: 'step:reroom' });
  expect(reroom).toHaveBeenCalledTimes(1);
 });
 it('the critic claims one paid slot, answers fixed choices as patches, and refuses replays and missing CSRF', async () => {
  const s = await extra();
  const page = (await import('../src/siteGeneration')).createSiteCandidate(s.canvas).page;
  expect((await s.call('/api/generation/critic', { requestId: crypto.randomUUID(), image: jpeg, page }, { 'x-sketch-csrf': '0'.repeat(64) })).status).toBe(403);
  // A PNG labelled as JPEG is refused before any slot or provider call.
  expect((await s.call('/api/generation/critic', { requestId: crypto.randomUUID(), image: 'data:image/jpeg;base64,' + Buffer.from('\x89PNG fake picture bytes').toString('base64'), page })).status).toBe(400);
  expect(critique).not.toHaveBeenCalled();
  const requestId = crypto.randomUUID();
  const r = await s.call('/api/generation/critic', { requestId, image: jpeg, page });
  expect(r.status).toBe(200);
  const data = await r.json() as { critic: { patches: unknown[]; findings: unknown[] }; usage: { estimatedCostUsd: number } };
  expect(data.critic.findings.length).toBeGreaterThan(0);
  expect(data.usage.estimatedCostUsd).toBeGreaterThan(0);
  expect(await s.database.prepare('SELECT outcome, canvas_hash FROM sketch_ai_single_test WHERE request_id = ?').bind(requestId).first()).toEqual({ outcome: 'PASS', canvas_hash: 'step:critic' });
  // The single configured slot is now used: nothing more reaches the provider.
  expect((await s.call('/api/generation/critic', { requestId: crypto.randomUUID(), image: jpeg, page })).status).toBe(403);
  expect(critique).toHaveBeenCalledTimes(1);
 });
 it('search and analyse are paid steps under the same ledger and cap; bad input never reaches the provider', async () => {
  const s = await extra();
  Object.assign(s.env, { SKETCH_AI_MAX_CALLS: '1' });
  expect((await s.call('/api/generation/inspiration/search', { requestId: crypto.randomUUID(), query: { purpose: 'x'.repeat(30), audience: '', mood: '' } })).status).toBe(400);
  expect((await s.call('/api/generation/inspiration/analyse', { requestId: crypto.randomUUID(), owner: { purpose: '咖啡', audience: '學生', mood: '安靜' }, images: [{ n: 1, jpeg: 'data:image/png;base64,AAAA' }] })).status).toBe(400);
  expect(search).not.toHaveBeenCalled(); expect(analyse).not.toHaveBeenCalled();
  // A search reserves its worst case (tokens plus up to three web_search fees, about US$0.035):
  // more than this window's US$0.01 cap, so it is refused before the provider and no slot is used.
  const r = await s.call('/api/generation/inspiration/search', { requestId: crypto.randomUUID(), query: { purpose: '咖啡店', audience: '學生', mood: '安靜' } });
  expect(r.status).toBe(429);
  expect(search).not.toHaveBeenCalled();
  expect(await s.database.prepare('SELECT COUNT(*) AS n FROM sketch_ai_single_test').bind().first()).toEqual({ n: 0 });
  // An analysis fits the cap and takes the slot.
  const a = await s.call('/api/generation/inspiration/analyse', { requestId: crypto.randomUUID(), owner: { purpose: '咖啡', audience: '學生', mood: '安靜' }, images: [{ n: 1, jpeg }] });
  expect(a.status).toBe(200);
  expect(await a.json()).toMatchObject({ cases: [{ n: 1 }] });
  expect(analyse).toHaveBeenCalledTimes(1);
 });
 it('capture needs Browser Rendering credentials and sends only safe public addresses to it', async () => {
  const s = await extra();
  expect((await s.call('/api/generation/inspiration/capture', { urls: ['https://cafe.example.com/'] })).status).toBe(503);
  Object.assign(s.env, { CF_ACCOUNT_ID: 'acc', CF_BROWSER_TOKEN: 'test-only-token' });
  const seen: string[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
   const u = String(input); seen.push(u);
   if (u.endsWith('/robots.txt')) return new Response('User-agent: *\nDisallow: /private', { status: 200 });
   expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer test-only-token');
   return new Response(readFileSync('public/assets/samples/course-slide.jpg'), { status: 200, headers: { 'content-type': 'image/jpeg' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  try {
   const r = await s.call('/api/generation/inspiration/capture', { urls: ['https://cafe.example.com/', 'https://cafe.example.com/private/x', 'https://localhost/admin'] });
   const { shots } = await r.json() as { shots: { url: string; jpeg?: string; skipped?: string }[] };
   expect(shots[0].jpeg).toMatch(/^data:image\/jpeg;base64,/);
   expect(shots[1].skipped).toBe('robots');
   expect(shots[2].skipped).toBe('unsafe');
   // One site captured: a desktop and a phone picture.
   expect(seen.filter((u) => u.includes('/browser-run/screenshot'))).toHaveLength(2);
   expect((shots[0] as { phone?: string }).phone).toMatch(/^data:image\/jpeg;base64,/);
   expect(seen.some((u) => u.includes('localhost'))).toBe(false);
  } finally { vi.unstubAllGlobals(); }
  expect(critique).not.toHaveBeenCalled();
 });
});

describe('AI edits and reference reading on Sites (mock only)', () => {
 it('rewrite runs the same checks as the local server, carries the owner aesthetic, and uses one paid slot', async () => {
  const s = await setup();
  const page = (await import('../src/siteGeneration')).createSiteCandidate(s.canvas).page;
  const find = (n: { id: string; type: string; children?: unknown[] }): string | undefined => n.type === 'heading' ? n.id : (n.children as typeof n[] | undefined)?.map(find).find(Boolean);
  const heading = page.sections.map((x) => find(x as never)).find(Boolean)!;
  const asks: Record<string, unknown>[] = [];
  const rewriteSections = vi.fn(async (ask: unknown) => { asks.push(ask as Record<string, unknown>); return { inputTokens: 3000, outputTokens: 400, cachedInputTokens: 0, reasoningTokens: 0, answer: { requirements: [{ n: 1, kind: 'text', detail: '換標題', targets: [], already: false }], ops: [], notes: [{ n: 1, summary: '看不懂', question: '要改成什麼？', options: ['更短', '更溫暖'] }] } }; });
  const api = createSitesAPI(() => ({ generate: s.generate, countInputTokens: vi.fn(async () => 2000), modelAvailable: vi.fn(async () => true), rewriteSections }));
  const token = (await (await s.status()).json()).csrfToken;
  const call = (body: unknown) => api(s.req('/api/generation/rewrite', { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-sketch-csrf': token }, body: JSON.stringify(body) }), s.env);
  // A note on an element that is not on the page never reaches the provider.
  expect((await call({ requestId: crypto.randomUUID(), page, notes: [{ n: 1, nodeId: crypto.randomUUID(), note: '改短' }] })).status).toBe(400);
  expect(rewriteSections).not.toHaveBeenCalled();
  const aesthetic = { inspiration: { typeFamily: 'serif' } };
  const r = await call({ requestId: crypto.randomUUID(), page, notes: [{ n: 1, nodeId: heading, note: '改好一點' }], aesthetic });
  expect(r.status).toBe(200);
  const data = await r.json() as { notes: { question?: string }[]; sections: unknown[] };
  expect(data.notes[0].question).toBe('要改成什麼？');
  expect(data.sections).toEqual([]);
  expect(asks[0].aesthetic).toEqual(aesthetic);
  expect(await s.database.prepare("SELECT canvas_hash FROM sketch_ai_single_test WHERE outcome = 'PASS'").bind().first()).toEqual({ canvas_hash: 'step:rewrite' });
 });
 it('reference reading checks the pictures are JPEG before any slot is used', async () => {
  const s = await setup();
  const describeReference = vi.fn(async () => ({ inputTokens: 1500, outputTokens: 200, cachedInputTokens: 0, reasoningTokens: 0, answer: {} }));
  const api = createSitesAPI(() => ({ generate: s.generate, countInputTokens: vi.fn(async () => 2000), modelAvailable: vi.fn(async () => true), describeReference }));
  const token = (await (await s.status()).json()).csrfToken;
  const png = 'data:image/jpeg;base64,' + Buffer.from('\x89PNG fake picture bytes').toString('base64');
  const r = await api(s.req('/api/generation/reference', { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-sketch-csrf': token }, body: JSON.stringify({ requestId: crypto.randomUUID(), images: [png] }) }), s.env);
  expect(r.status).toBe(400);
  expect(describeReference).not.toHaveBeenCalled();
  expect(await s.database.prepare('SELECT COUNT(*) AS n FROM sketch_ai_single_test').bind().first()).toEqual({ n: 0 });
 });
});

describe('picture sources on Sites (mock only)', () => {
 it('OpenAI Images is off by default: refused before any slot; the providers route tells what is set up without secrets', async () => {
  const s = await setup();
  const token = (await (await s.status()).json()).csrfToken;
  const post = (path: string, body: unknown) => s.api(s.req(path, { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-sketch-csrf': token }, body: JSON.stringify(body) }), s.env);
  const r = await post('/api/generation/assets/image', { requestId: crypto.randomUUID(), prompt: 'a calm cafe counter in morning light', size: '1024x1024', quality: 'low', confirmedUsd: 0.011 });
  expect(r.status).toBe(503);
  expect(await s.database.prepare('SELECT COUNT(*) AS n FROM sketch_ai_single_test').bind().first()).toEqual({ n: 0 });
  Object.assign(s.env, { LOGO_DEV_PUBLISHABLE_KEY: 'pk_publishable123', LOGO_DEV_SECRET_KEY: 'sk_secret_test' });
  const p = await post('/api/generation/assets/providers', {});
  const text = await p.text();
  expect(p.status).toBe(200);
  expect(text).not.toContain('sk_secret_test');
  expect(JSON.parse(text)).toMatchObject({ logos: { show: true, search: true }, images: null });
  // A confirmed estimate below the reserve is refused even when enabled.
  Object.assign(s.env, { SKETCH_AI_IMAGES_ENABLED: 'true', SKETCH_IMAGE_PRICING_REVIEWED: 'true' });
  expect((await post('/api/generation/assets/image', { requestId: crypto.randomUUID(), prompt: 'a calm cafe counter in morning light', size: '1024x1024', quality: 'medium', confirmedUsd: 0.01 })).status).toBe(400);
  expect(await s.database.prepare('SELECT COUNT(*) AS n FROM sketch_ai_single_test').bind().first()).toEqual({ n: 0 });
 });
});

describe('inspiration without AI on Sites (mock only)', () => {
 it('capture uses the BROWSER binding when bound (no token), discover reads the gallery listing; neither uses a paid slot', async () => {
  const s = await setup();
  const token = (await (await s.status()).json()).csrfToken;
  const post = (path: string, body: unknown) => s.api(s.req(path, { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-sketch-csrf': token }, body: JSON.stringify(body) }), s.env);
  const actions: unknown[] = [];
  const jpg = readFileSync('public/assets/samples/course-slide.jpg');
  Object.assign(s.env, { BROWSER: { quickAction: async (_a: string, o: unknown) => { actions.push(o); return new Response(jpg, { headers: { 'content-type': 'image/jpeg' } }); } } });
  const listing = readFileSync('tests/fixtures/muuuuu-listing-20261129.html', 'utf8');
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => { const u = String(input); return u.endsWith('/robots.txt') ? new Response('User-agent: *\nDisallow: /wp-admin/', { status: 200 }) : u.startsWith('https://muuuuu.org/category/') ? new Response(listing, { headers: { 'content-type': 'text/html' } }) : new Response('', { status: 404 }); }));
  try {
   (await import('./caseDiscovery')).resetDiscovery();
   const d = await post('/api/generation/inspiration/discover', { words: '咖啡店', sources: ['muuuuu'] });
   expect(d.status).toBe(200);
   const found = await d.json() as { cases: { originalUrl: string | null }[]; sources: { status: string }[] };
   expect(found.sources[0].status).toBe('ok');
   expect(found.cases[0].originalUrl).toBe('https://mrblack-case.dolganev.com/');
   const c = await post('/api/generation/inspiration/capture', { urls: ['https://cafe.example.com/'] });
   const { shots } = await c.json() as { shots: { jpeg?: string }[] };
   expect(shots[0].jpeg).toMatch(/^data:image\/jpeg;base64,/);
   expect(actions).toHaveLength(2);
   expect(actions[0]).toMatchObject({ url: 'https://cafe.example.com/', viewport: { width: 1440 } });
  } finally { vi.unstubAllGlobals(); }
  expect(await s.database.prepare('SELECT COUNT(*) AS n FROM sketch_ai_single_test').bind().first()).toEqual({ n: 0 });
 }, 30_000);
});
