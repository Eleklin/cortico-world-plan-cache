// Run from resources/app with node --import tsx. Only this process sees the fake host.
import {readFileSync, mkdtempSync, mkdirSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const mode=process.argv[2];
assert(['normal','fallback','existing','reverse'].includes(mode));
const sandbox=mkdtempSync(join(tmpdir(),'coo-probe-'));
const ext=join(sandbox,'extensions');
const pkg='cortico-world-plan-cache';
const cooName='cortico-provider-coo';
const modules=join(ext,'node_modules');
const local=f=>pathToFileURL(resolve(f));
const current=JSON.parse(readFileSync('package.json')).version;
Object.assign(process.env,{CORTICO_HOME:join(sandbox,'home'),CORTICO_EXTENSIONS_DIR:ext,COOPANION_VERSION:current});
mkdirSync(modules,{recursive:true});
const manifest=JSON.parse(readFileSync(new URL('package.json',import.meta.url)));
const archive=join(import.meta.dirname,`${pkg}-${manifest.version}.tgz`);
mkdirSync(join(modules,pkg));
execFileSync('tar',['-xzf',archive,'--strip-components','1','-C',join(modules,pkg)]);
const deps={[pkg]:manifest.version};
if(mode==='normal'||mode==='reverse'){
  const provider=resolve('../../data/extensions/node_modules',cooName);
  assert.equal(JSON.parse(readFileSync(join(provider,'package.json'))).version,'0.4.0');
  symlinkSync(provider,join(modules,cooName),'junction');
  deps[cooName]='0.4.0';
}
const dependencies=mode==='normal'?{[cooName]:'0.4.0',...deps}:deps;
writeFileSync(join(ext,'package.json'),JSON.stringify({dependencies}),{flag:'wx'});
const sent=new Map();
globalThis.fetch=async(url,init)=>{
  const body=JSON.parse(init.body);
  const key=body.input.at(-1).content[0].text;
  sent.set(key,{url:String(url),headers:Object.fromEntries(new Headers(init.headers)),body});
  if(key.startsWith('success:')){
    const cached=Number(key.split(':')[1]);
    const response={id:'resp_test',object:'response',created_at:1,status:'completed',model:body.model,output:[],
      usage:{input_tokens:1000,input_tokens_details:{cached_tokens:cached},output_tokens:1,output_tokens_details:{reasoning_tokens:0},total_tokens:1001}};
    const frames=[{type:'response.created',sequence_number:0,response:{...response,status:'in_progress',usage:null}},
      {type:'response.completed',sequence_number:1,response}];
    return new Response(frames.map(o=>'data: '+JSON.stringify(o)+'\n\n').join(''),{headers:{'Content-Type':'text/event-stream'}});
  }
  return new Response('offline',{status:400});
};
const loader=local('core/modules.mjs');
assert.equal(createHash('sha256').update(readFileSync(loader)).digest('hex'),'5e8e779070c323340ec8689c80d03b33fe641e311d102b509b6dc156eb3255b2');
await import(loader);
await import(local('build/cortico/src/extensions/runtime.ts'));
const {loadExtensions}=await import('cortico/extensions.ts');
const {nullLogger}=await import('cortico/core/util.ts');
const {registerProviderModules,ProviderRegistry,providerModules}=await import('cortico/providers/registry.ts');
const bundled=(await import(local('node_modules/cortico-provider-coo/src/index.ts'))).default;
const set=await loadExtensions(sandbox,{reservedProviders:[...providerModules.map(m=>m.id),'chatgpt']});
for(const record of set.records)assert(record.loaded,record.reason?.('en'));
assert.equal(set.worlds.length,1);
assert.equal(set.providers.length,Number('cortico-provider-coo' in dependencies));
registerProviderModules(set.providers.length?set.providers:[bundled]);
const names=providerModules.map(m=>m.id);
const def=set.worlds[0];
assert.equal(def.defaults().enabled,false);
const record=set.records.find(r=>r.name===pkg);
assert.equal(record.webUi,'served');
assert(!record.warnings, record.warnings?.('en')?.join(' '));
const {WorldAssembly}=await import('cortico/world.ts');
const loaded={rootDir:sandbox,dataDir:join(sandbox,'data'),config:{worlds:{[def.id]:def.defaults()}}};
writeFileSync(join(sandbox,'config.json'),JSON.stringify({worlds:{},keep:42}),{flag:'wx'});
const assembly=new WorldAssembly(loaded,[def],[]);
assembly.bind({
  async mount(w){await w.start({});assembly.mounted.push(w);},
  async unmount(id){const i=assembly.mounted.findIndex(w=>w.id===id);await assembly.mounted[i].stop();assembly.mounted.splice(i,1);}
});
const start=()=>assembly.activate(def.id),stop=()=>assembly.deactivate(def.id);
const panel=(method,...args)=>assembly.mounted[0].webUi().invoke('cache',method,args);
const status=()=>panel('status');
const model='gpt-6.3-astra';
const endpoint=(baseUrl,modelName=model)=>({kind:'coo',baseUrl,options:{},spec:{model:modelName}});
const entries={
  current:endpoint('https://chatgpt-plan.invalid'),later:endpoint('https://chatgpt-plan.invalid'),
  api:endpoint('https://api.openai.com/v1'),relay:endpoint('https://relay.invalid/v1'),
  ds:endpoint('https://api.deepseek.com','deepseek-flash'),gemini:endpoint('https://generativelanguage.googleapis.com/v1beta','gemini')
};
const config=structuredClone(entries);
const registry=new ProviderRegistry(()=>entries,{stateRoot:join(sandbox,'providers'),log:nullLogger()});
function bind(name){
  const instance=registry.resolve(name);
  if(instance.control)instance.control.accessToken=async()=>'mock';
  return registry.bind(name);
}
const before=registry.resolve('current');
const client=bind('current');
const proto=Object.getPrototypeOf(before.client.inner);
if(mode==='existing'){
  const headers=proto.headers;
  proto.headers=function(){return {...headers.call(this),'session-id':'mock-previous-patch'};};
}
const snapshot=Object.getOwnPropertyDescriptors(proto);
const tools=['pet_say','end_turn'].map(name=>({type:'function',name,parameters:{type:'object'}}));
async function send(label,target=client,m=model,sessionId='main',diagnostic=false){
  const input=[{type:'message',role:'user',content:[{type:'input_text',text:label}]}];
  sent.delete(label);
  await assert.rejects(target.respond({model:m,tools,instructions:'system\nmemory',input},
    {sessionId,diagnostic,onEvent:()=>{}}),e=>e.status===400);
  assert(sent.has(label));
  return sent.get(label);
}
const base=await send('compare');
if(mode==='existing'){
  assert(base.headers['session-id']);
  await start();
  assert.equal((await status()).state,'conflict');
  await assert.rejects(panel('set','turnHint',true));
  await stop();
  assert.deepEqual(await send('compare'),base);
  console.log('PASS simulated conflict: no double patch');process.exit(0);
}
assert(!base.headers['session-id']);
assert.equal(base.body.instructions,'system\nmemory');
const direct=['ds','api','relay','gemini'].map(name=>registry.resolve(name).client.inner);
const untouched=direct.map(c=>[c.respond,c.headers,c.buildResponseBody]);
const controls=['api','relay','ds'].map(name=>bind(name));
const compareOthers=()=>Promise.all(controls.map((c,i)=>send('control'+i,c,i===2?'deepseek-flash':model)));
const controlsBefore=await compareOthers();
const diag=await send('probe',client,model,'main',true);
process.env.COOPANION_VERSION='0.2.32';
await start();
assert.equal((await status()).state,'version');
process.env.COOPANION_VERSION=current;
assert.deepEqual(await send('compare'),base);
assert.equal((await panel('retry')).state,'active');
await start();
assert.equal(before,registry.resolve('current'));
const first=await send('compare');
const route=first.headers['session-id'];
assert.match(route,/^[0-9a-f-]{36}$/);
assert.equal(first.body.prompt_cache_key,'main');
assert(!('instructions' in first.body));
const copy=structuredClone(first);
delete copy.headers['session-id'];
assert.deepEqual(copy.body.input.shift(),{type:'message',role:'developer',content:[{type:'input_text',text:base.body.instructions}]});
copy.body.instructions=base.body.instructions;
assert.deepEqual(copy,base);
const [a,b,c,d]=await Promise.all([send('a'),send('b',client,model,'other'),send('c',bind('later')),send('d',client,model,'main',true)]);
assert.equal(a.headers['session-id'],route);
assert.equal(new Set([route,b.headers['session-id'],c.headers['session-id']]).size,3);
assert(!d.headers['session-id']);
assert.equal(b.body.instructions,base.body.instructions);
assert.deepEqual(await send('probe',client,model,'main',true),diag);
assert.deepEqual(await compareOthers(),controlsBefore);
assert.deepEqual(direct.map(c=>[c.respond,c.headers,c.buildResponseBody]),untouched);
for(const m of ['gpt-6.2-astra','gpt-6.2-sol'])assert.equal((await send(m,client,m)).body.input[0].role,'developer');
for(const m of ['gpt-6-luna','deepseek-flash']){
  const r=await send(m,client,m);
  assert.equal(r.body.instructions,base.body.instructions);
  assert.equal(!!r.headers['session-id'],m.startsWith('gpt-'));
}
assert.deepEqual(providerModules.map(m=>m.id),names);
assert.deepEqual(entries,config);
assert.equal((await status()).stats.count,0);
async function complete(cached,extra={}) {
  return client.respond({model,tools,instructions:'example',input:[{type:'message',role:'user',content:[
    {type:'input_text',text:'success:'+cached}]}]},{sessionId:'main',onEvent:()=>{},...extra});
}
await complete(0);
await complete(0);
await complete(0);
assert.equal((await status()).stats.zeros,3);
await complete(888);
await complete(555,{diagnostic:true});
await complete(555,{sessionId:'other'});
assert.deepEqual((await status()).stats,{input:4000,cached:888,count:4,zeros:0,missing:0,last:{input:1000,cached:888,moved:true}});
assert.equal((await panel('reset')).stats.count,0);
await assert.rejects(panel('set','enabled',false));
await assert.rejects(panel('set','turnHint','yes'));
await panel('set','developerCache',false);
await panel('set','turnHint',true);
const hinted=await send('hint');
assert.match(hinted.body.instructions,/pet_say 和 end_turn/);
assert.equal(hinted.headers['session-id'],route);
await assembly.restart(def.id);
assert.equal((await status()).settings.turnHint,true);
const disk=JSON.parse(readFileSync(join(sandbox,'config.json')));
assert.equal(disk.keep,42);
assert.equal(disk.worlds[def.id].developerCache,false);
await panel('set','developerCache',true);
await panel('set','turnHint',false);
await stop();
assert.deepEqual(Object.getOwnPropertyDescriptors(proto),snapshot);
assert.deepEqual(await send('compare'),base);
// Exercise both supported version gates with the installed provider.
process.env.COOPANION_VERSION=current==='0.2.31'?'0.2.30':'0.2.31';
await start();
assert.equal((await status()).state,'active');
assert.deepEqual(await send('compare'),first);
await stop();
process.env.COOPANION_VERSION=current;
await start();
assert.deepEqual(await send('compare'),first);
await stop();
assert.deepEqual(Object.getOwnPropertyDescriptors(proto),snapshot);
console.log('PASS',mode,set.records.map(r=>r.name),'existing binding, new binding, 3 models, concurrent sessions, controls, version guard, restore');
