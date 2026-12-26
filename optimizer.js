import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { providerModule } from 'cortico/providers/registry.ts';
import { nullLogger } from 'cortico/core/util.ts';

const models = new Set(['gpt-6.3-astra','gpt-6.2-astra','gpt-6.2-sol']);
const hint = '闲聊无需后续操作时，在同一次响应中依次调用 pet_say 和 end_turn。';
const methods = ['respond','headers','buildResponseBody'];
const sha = text => createHash('sha256').update(String(text)).digest('hex');
// Fingerprints of Coo 0.4.0 as loaded by Coopanion 0.2.30 and 0.2.31 (bundled / tsx).
const builds = new Map([
  ['2ca340aa783d3d682f3efc8d98b0a6f062ad3ffed127ceefd5735f697a350943',
    ['bundled','bdd346ed2a8053a25d43a1e00b028e83c0c84ec69bea6b11dbef49200e1c5e6a']],
  ['fb0d24a75314e365bd2dd2885acfde79c03516d5d08877a84ecbc6917333a68a',
    ['extension','69cb128e2f6cd1daca0a6d92f34ebb263b4778185dd0229f93c3d0fd49c6f165']]
]);

function route(instance, session) {
  const buf = createHash('sha1').update(Buffer.from('4d6039d868674f2c8f94cbfdaea8d544','hex'))
    .update(JSON.stringify([instance,session])).digest().subarray(0,16);
  buf[6] = (buf[6] & 15) | 80;
  buf[8] = (buf[8] & 63) | 128;
  const h = buf.toString('hex');
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}

function updateBody(body, work) {
  if (work.hint && Array.isArray(body.tools)) {
    const tools = body.tools.find(t=>t?.type==='namespace' && t.name==='app')?.tools;
    if (Array.isArray(tools) && ['pet_say','end_turn'].every(name=>tools.some(t=>t?.name===name))) {
      body.instructions = body.instructions ? `${body.instructions}\n\n${hint}` : hint;
    }
  }
  if (work.developer && typeof body.instructions==='string' && body.instructions && Array.isArray(body.input)) {
    body.input = [{type:'message',role:'developer',content:[{type:'input_text',text:body.instructions}]},...body.input];
    delete body.instructions;
    work.moved = true;
  }
}

export function connect(ctx, options, metrics) {
  if (!['0.2.30','0.2.31'].includes(process.env.COOPANION_VERSION)) return {state:'version'};
  const coo = providerModule('coo');
  const build = builds.get(sha(coo.create));
  if (!build) return {state:'provider'};
  // Ask the actual registered factory for an unused client. No account or network calls.
  const probe = coo.create('plan-cache-probe',{kind:'coo',baseUrl:'https://chatgpt-plan.invalid',options:{}},
    {log:nullLogger(),stateDir:join(ctx.dataDir,'plan-cache','empty-probe')});
  const proto = Object.getPrototypeOf(probe.client.inner);
  if (proto.constructor.name !== 'ChatGPTResponses' || sha(methods.map(k=>proto[k]).join('\n')) !== build[1] ||
      !methods.every(k=>Object.getOwnPropertyDescriptor(proto,k)?.writable))
    return {state:'conflict',path:build[0]};
  const original = Object.fromEntries(methods.map(k=>[k,proto[k]]));
  const scope = new AsyncLocalStorage();
  let live = true;
  const intact = () => live && methods.every(k=>proto[k]===wrappers[k]);
  const wrappers = {
    respond(request, opts={}) {
      const origin = opts.origin;
      const eligible = intact() && origin?.module==='coo' && origin.instance && !opts.diagnostic &&
        opts.sessionId && request.model?.startsWith('gpt-');
      const invoke = () => original.respond.call(this,request,opts);
      if (!eligible) return scope.run(undefined,invoke);
      const main = opts.sessionId==='main';
      const settings = options();
      const work = {key:route(origin.instance,opts.sessionId),hint:settings.turnHint,
        developer:settings.developerCache && models.has(request.model),main,moved:false,routed:false};
      const counters = metrics();
      const pending = scope.run(work,invoke);
      if (!main) return pending;
      return pending.then(generation=>{
        // Observability must never turn an otherwise valid generation into a retry.
        try {
          if (live && work.routed) counters.accept(generation.attempts?.at(-1),work.moved);
        } catch { /* unknown metering format: skip this sample */ }
        return generation;
      });
    },
    headers() {
      const h = original.headers.call(this);
      const work = scope.getStore();
      if (!work || !intact()) return h;
      work.routed = true;
      return {...h,'session-id':work.key};
    },
    buildResponseBody(request,opts) {
      const body = original.buildResponseBody.call(this,request,opts);
      const work = scope.getStore();
      if (work?.main && intact() && !opts.diagnostic) updateBody(body,work);
      return body;
    }
  };
  function stop() {
    live = false;
    for (const k of methods) if (proto[k]===wrappers[k]) proto[k]=original[k];
  }
  try { Object.assign(proto,wrappers); } catch (err) { stop(); throw err; }
  return {get state(){return intact()?'active':'conflict'}, path:build[0],stop};
}
