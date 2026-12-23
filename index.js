import { connect } from './optimizer.js';

const id = 'plan-cache';
const label = 'ChatGPT 套餐缓存优化';
function meter() {
  const data = {count:0, missing:0, input:0, cached:0, last:null, zeros:0};
  return {
    data,
    accept(attempt, moved) {
      if (attempt?.outcome!=='completed' || attempt.purpose==='diagnostic') return;
      const {input,cachedInput} = attempt.meters ?? {};
      if (!Number.isSafeInteger(input) || input<=0 || !Number.isSafeInteger(cachedInput) ||
          cachedInput<0 || cachedInput>input) {
        data.missing++;
        data.zeros=0;
        return;
      }
      data.count++;
      data.input+=input;
      data.cached+=cachedInput;
      data.zeros=cachedInput===0 ? data.zeros+1 : 0;
      data.last={input,cached:cachedInput,moved};
    }
  };
}
export default {
  id,label,defaults:()=>({enabled:false,developerCache:true,turnHint:false}),
  describe:{tools:[],events:[]},
  create(ctx) {
    let runtime, stats=meter();
    const settings=()=>({developerCache:ctx.cfg.developerCache!==false,turnHint:ctx.cfg.turnHint===true});
    const state=()=>runtime?.state ?? 'off';
    const snapshot=()=>({state:state(),path:runtime?.path ?? null,version:process.env.COOPANION_VERSION ?? '',
      settings:settings(),stats:structuredClone(stats.data)});
    function activate() {
      if (!ctx.cfg.enabled || state()==='active') return;
      runtime?.stop?.();
      try { runtime=connect(ctx,settings,()=>stats); }
      catch { runtime={state:'provider'}; }
    }
    return {
      id,tools:()=>[],envPromptVars:()=>null,
      async start(){activate();},
      async stop(){runtime?.stop?.();runtime=undefined;stats=meter();},
      webUi(lang='zh') {
        const zh=lang.startsWith('zh');
        const title=zh?'缓存状态与设置':'Cache status and settings';
        return {
          label:zh?label:'ChatGPT Plan Cache',
          lamps:[{label:title,state:state()==='active'?'online':state()==='off'?'offline':'error'}],
          panels:[{id:'cache',title}],
          async invoke(panel,method,args=[]) {
            if (panel!=='cache' || !Array.isArray(args)) throw Error('Invalid panel');
            if (method==='set') {
              const [key,value]=args;
              if (state()!=='active' || args.length!==2 || !['developerCache','turnHint'].includes(key) ||
                  typeof value!=='boolean') throw Error('Invalid cache setting');
              ctx.persist({[key]:value});
            } else if (args.length) throw Error('Unexpected arguments');
            else if (method==='reset') stats=meter();
            else if (method==='retry') activate();
            else if (method!=='status') throw Error('Unknown method');
            return snapshot();
          }
        };
      }
    };
  }
};
