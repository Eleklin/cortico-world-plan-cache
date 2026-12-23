import assert from 'node:assert/strict';
import ui from './panel.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
for (const language of ['zh','en']) {
  const nodes=[];
  const doc={createElement(tag){
    const node={tag,ownerDocument:doc,append(){},dataset:{},setAttribute(){},addEventListener(type,fn){this[type]=fn}};
    nodes.push(node);
    return node;
  }};
  const root=doc.createElement('root');
  const data={state:'active',path:'extension',version:'0.2.30',settings:{developerCache:true,turnHint:false},
    stats:{count:4,input:4000,cached:888,zeros:3,missing:0,last:{input:1000,cached:0,moved:true}}};
  const calls=[];
  const controller=new AbortController();
  ui.panels.cache.mount({root,language,signal:controller.signal,async invoke(method,args){
    calls.push(method);
    if(method==='set')data.settings[args[0]]=args[1];
    if(method==='reset')data.stats={count:0,input:0,cached:0,last:null,zeros:0};
    return structuredClone(data);
  }});
  await tick();
  const inputs=nodes.filter(n=>n.tag==='input');
  const [refresh,reset]=nodes.filter(n=>n.tag==='button');
  const value=nodes.find(n=>n.className==='pc-value');
  assert.equal(value.textContent,'22.20%');
  assert(nodes.find(n=>n.className==='pc-warn').textContent.includes('3'));
  assert.deepEqual(inputs.map(n=>n.checked),[true,false]);
  inputs[1].checked=true;
  inputs[1].change();await tick();
  assert(data.settings.turnHint);
  reset.click();await tick();
  assert.equal(value.textContent,'—');
  data.state='conflict';
  refresh.click();await tick();
  assert(inputs.every(n=>n.disabled));
  refresh.click();await tick();
  controller.abort();refresh.click();await tick();
  assert.deepEqual(calls,['status','set','reset','status','retry']);
  console.log('PASS: simulated panel',language);
}
