function mount(ctx) {
  const zh = ctx.language.startsWith('zh');
  const t = (cn,en) => zh ? cn : en;
  const text = {
    off:t('请先启用此 World','Enable this World first'),
    version:t('当前版本未经验证，已跳过优化。支持 Coopanion 0.2.30 和 0.2.31。','Unsupported build. Tested with Coopanion 0.2.30 and 0.2.31.'),
    provider:t('找不到兼容的官方 Coo 供应商，未修改请求。','Compatible Coo provider unavailable. Requests are unchanged.'),
    conflict:t('套餐客户端已修改或不兼容。为防止重复优化，本扩展未介入。','Client modified or incompatible. This extension is inactive.'),
    active:t('已接管套餐请求','Plan optimization active')
  };
  const el = (parent,tag,cls,content='') => {
    const child=ctx.root.ownerDocument.createElement(tag);
    child.className=cls;
    child.textContent=content;
    parent.append(child);
    return child;
  };
  const box=el(ctx.root,'section','pc-world');
  const head=el(box,'div','pc-head');
  const title=el(head,'div','');
  const status=el(title,'strong','pc-status',t('检查中…','Checking…'));
  status.setAttribute('role','status');
  const detail=el(title,'div','pc-muted');
  const refresh=el(head,'button','pc-button',t('刷新','Refresh'));
  const grid=el(box,'div','pc-grid');
  const cells=[t('输入命中率','Cached input'),t('有效请求','Requests'),t('命中 Token','Cached tokens'),t('未命中 Token','Uncached tokens')].map(caption=>{
    const cell=el(grid,'div','pc-stat');
    el(cell,'div','pc-muted',caption);
    return el(cell,'strong','pc-value','—');
  });
  const note=el(box,'div','pc-note');
  const warn=el(box,'div','pc-warn');
  const toggles={};
  function option(key,label,description) {
    const row=el(box,'label','pc-option');
    const body=el(row,'span','');
    el(body,'strong','',label);
    el(body,'span','pc-muted',description);
    const input=el(row,'input','');
    input.type='checkbox';
    input.disabled=true;
    input.setAttribute('role','switch');
    input.addEventListener('change',()=>void call('set',[key,input.checked]),{signal:ctx.signal});
    toggles[key]=input;
  }
  option('developerCache',t('系统提示缓存','Cache instructions'),
    t('仅主会话的 GPT-6.3 Astra、6.2 Astra 和 6.2 Sol。保留提示原文，调整发送位置。','Move instructions into the first developer message for main-session GPT-6.3 Astra, 6.2 Astra and 6.2 Sol.'));
  option('turnHint',t('闲聊同轮结束','Finish casual chat in one turn'),
    t('同时提供 pet_say 和 end_turn 时追加简短建议。更改后可能需要重建缓存。','Add a short suggestion when both tools are available. Changing this may cause a cache miss.'));
  const footer=el(box,'div','pc-head');
  el(footer,'small','pc-muted',t('仅统计本次启用后的套餐 GPT 主会话，含首次请求。数据只保留在内存中。','Main-session plan GPT only, including the first request. Totals are kept in memory.'));
  const reset=el(footer,'button','pc-button',t('清零统计','Reset totals'));
  const error=el(box,'div','pc-warn');
  error.setAttribute('role','alert');
  const format=n=>n.toLocaleString(zh?'zh-CN':'en-US');
  let busy=false,last;
  function render(data) {
    const {stats:s,state,path,version,settings}=data;
    box.dataset.state=state;
    status.textContent=text[state] ?? text.provider;
    detail.textContent=[`Coopanion ${version || '?'}`,path==='extension'?t('官方扩展','Extension'):path==='bundled'?t('内置备用','Bundled'):'',
      state==='active'?t('会话路由已开启','Session routing on'):''].filter(Boolean).join(' · ');
    refresh.textContent=['provider','version','conflict'].includes(state)?t('重新检查','Recheck'):t('刷新','Refresh');
    const values=[s.input?`${(100*s.cached/s.input).toFixed(2)}%`:'—',format(s.count),format(s.cached),format(s.input-s.cached)];
    cells.forEach((cell,i)=>cell.textContent=values[i]);
    note.textContent=s.last
      ? `${t('最近一次有效请求','Last measured')}: ${format(s.last.cached)} / ${format(s.last.input)} · ${s.last.moved?t('提示已移入 developer','Developer message used'):t('未移动提示','Instructions unchanged')}`
      : t('暂无有效用量。无需为刷新面板发送模型请求。','No measured usage yet. Refreshing does not send model requests.');
    if (s.missing) note.textContent+=t(` 另有 ${s.missing} 次用量不完整，已排除。`,` ${s.missing} missing usage records excluded.`);
    warn.textContent=s.zeros>=3?t('连续至少 3 次零命中，建议暂停并核对模型切换或上下文变化。','At least 3 consecutive misses. Check model or context changes.'):'';
    for (const [key,input] of Object.entries(toggles)) input.checked=settings[key];
  }
  async function call(method,args=[]) {
    if (busy || ctx.signal.aborted) return;
    busy=true;
    refresh.disabled=reset.disabled=true;
    for(const input of Object.values(toggles)) input.disabled=true;
    try {
      const data=await ctx.invoke(method,args);
      if (ctx.signal.aborted) return;
      render(data);
      last=data;
      error.textContent='';
    } catch {
      if (ctx.signal.aborted) return;
      if (last) render(last);
      else status.textContent=t('无法获取状态','Status unavailable');
      error.textContent=t('操作未确认，请刷新检查。','Operation not confirmed. Refresh to check.');
    } finally {
      busy=false;
      if (!ctx.signal.aborted) {
        refresh.disabled=false;
        reset.disabled=!last;
        for(const input of Object.values(toggles)) input.disabled=last?.state!=='active';
      }
    }
  }
  refresh.addEventListener('click',()=>void call(last && last.state!=='active'?'retry':'status'),{signal:ctx.signal});
  reset.addEventListener('click',()=>void call('reset'),{signal:ctx.signal});
  void call('status');
}
export default {panels:{cache:{mount}}};
