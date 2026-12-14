import { TableSheet } from './table-sheet.jsx';
import { ReviewPanel } from './review-panel.jsx';
import { copyLocked } from './chart-review.mjs';
import { ChartSettings } from './chart-settings.jsx';
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { SceneElement } from '../scene/render.jsx';
import { resolveSlideStyle } from '../styles/registry.mjs';
import { chartDraft, pasteCells, planChart, summarize } from './chart-data.mjs';

const css = `
.chart-data{margin:auto;padding:0;border:0;border-radius:16px;width:min(1120px,94vw);max-height:94vh;background:white;color:#172238;box-shadow:0 20px 90px #10162d44;font:14px/1.5 system-ui}
.chart-data::backdrop{background:#0e203a66}
.chart-data section{padding:20px;display:grid;gap:12px}
.chart-data header,.chart-data footer,.chart-data nav{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.chart-data strong{font-size:18px;margin-right:auto}
.chart-data button,.chart-data select,.chart-data input{font:inherit;background:white;color:inherit;border:1px solid #cad4e1;border-radius:6px;padding:5px 10px}
.chart-data button{cursor:pointer}
.chart-data button:hover{background:#eff4ff}
.chart-data button:disabled{opacity:.45;cursor:default}
.chart-data button.primary{background:#2543aa;color:white}
.chart-data main{display:grid;grid-template-columns:minmax(360px,43%) 1fr;gap:18px}
.chart-data article{min-width:0;overflow:auto;max-height:50vh}
.chart-data table{border-collapse:collapse;width:100%;text-align:left;font-size:13px}
.chart-data th{position:sticky;top:0;background:#eef2fa;padding:4px;white-space:nowrap}
.chart-data td{padding:2px;border-bottom:1px solid #e9edf3}
.chart-data input{width:100%;min-width:82px;box-sizing:border-box;font-variant-numeric:tabular-nums}
.chart-data td input{border-color:transparent}
.chart-data input:focus{outline:2px solid #3156b0;background:#f5f8ff}
.chart-data td button,.chart-data th button{padding:3px 6px;border:none;color:#64748b;background:transparent}
.chart-data aside{min-width:0;display:grid;align-content:start;gap:12px}
.chart-data figure{position:relative;overflow:hidden;margin:0;pointer-events:none;border:1px solid #dbe3f0;border-radius:8px;container-type:inline-size}
.chart-data small{color:#566781;font-size:13px}
.chart-data [role=alert]{color:#ae341d;overflow-wrap:anywhere;max-height:14vh;overflow:auto}
.chart-data footer{justify-content:flex-end}
.chart-data footer span{margin-right:auto;color:#91440c}
@media(max-width:880px){.chart-data main{grid-template-columns:1fr}.chart-data article{max-height:32vh}}
`;

function FramePreview({project,slide,elements,frame}) {
  const members = frame.barGrid?.members || frame.tableGrid?.members || frame.chartMemberIds;
  const [x,y,w,h] = frame.bounds;
  const style = resolveSlideStyle(slide, project);
  return <>
    <figure style={{aspectRatio:w+'/'+h}}>
      <div style={{position:'absolute',transformOrigin:'0 0',transform:'scale(calc(100cqw / '+w+'px)) translate(-'+x+'px,-'+y+'px)'}}>
        {elements.filter(e => members.includes(e.id)).map(e =>
          <SceneElement key={e.id} element={e} styleDefinition={style}/>)}
      </div>
    </figure>
  </>;
}

function Preview({project,slide,plan}) {
  return <>
    <FramePreview project={project} slide={slide} elements={plan.elements} frame={plan.elements.find(e=>e.id==='lc-panel')}/>
    <b>{summarize(plan.data)}</b>
    <small>{plan.data.series.map(s => s.name + '　' + s.values.map(v => v + plan.data.unit).join('、')).join(' ｜ ')}</small>
  </>;
}

function Sheet({ project, slide, submit, close }) {
  const [draft,setDraft] = useState(() => chartDraft(slide.semanticPage.lineChart));
  const [error,setError] = useState('');
  const [confirmed,confirm] = useState(false);
  const [wide,expand] = useState(false);
  const {names,rows,unit,decimals} = draft;
  function change(patch) {
    confirm(false);
    setError('');
    setDraft({...draft,...patch});
  }
  let plan, issue = error;
  try { plan = planChart(project,slide,draft); } catch (e) { issue ||= e.message; }
  const conflicts = plan?.conflicts.length > 0;
  const dirty = plan && JSON.stringify(plan.data) !== JSON.stringify(slide.semanticPage.lineChart);
  function paste(e,i,j) {
    const text = e.clipboardData.getData('text/plain');
    if (!/[\t\r\n]/.test(text)) return;
    e.preventDefault();
    try { change(pasteCells(draft,i,j,text)); } catch (err) { setError(err.message); }
  }
  function apply() {
    const result = submit({type:'chart-data',slideId:slide.slideId,draft,confirmDiscardOverrides:confirmed});
    if (result.ok) close();
    else setError(result.conflicts[0].message || '未应用，请检查数据');
  }
  return <section>
    <style>{css}</style>
    <header><strong>编辑图表数据</strong>
      <label>单位　<select value={unit} onChange={e=>change({unit:e.target.value})}>
        {['%','元','万元','亿元',''].map(u=><option key={u} value={u}>{u || '无单位'}</option>)}
      </select></label>
      <label>小数位　<select value={decimals} onChange={e=>change({decimals:e.target.value === '' ? '' : Number(e.target.value)})}>
        <option value="">自动</option>{[0,1,2,3,4].map(n=><option key={n}>{n}</option>)}
      </select></label>
      <button onClick={()=>expand(!wide)}>{wide?'收起表格':'展开表格'}</button>
    </header>
    <small>从任意数据格粘贴 Excel 区域（不含表头）。裸数按所选单位读取，104 表示 104 个单位，切换单位不换算。小数位只影响显示。</small>
    <nav>
      <button disabled={rows.length>=12} onClick={()=>change({rows:[...rows,Array(names.length+1).fill('')]})}>＋ 行</button>
      <button onClick={()=>change({names:[...names,''],rows:rows.map(r=>[...r,''])})}>＋ 系列</button>
      <select aria-label="整行排序" value="" onChange={e=>{
        const key=e.target.value;
        if(key==='category') change({rows:[...rows].sort((a,b)=>a[0].localeCompare(b[0],'zh',{numeric:true}))});
        else if(plan) {
          const v=plan.data.series[0].values;
          change({rows:rows.map((_,i)=>i).sort((a,b)=>(v[a]-v[b])*Number(key)).map(i=>rows[i])});
        }
      }}><option value="" disabled>整行排序</option><option value="category">按类别升序</option>
        <option disabled={!plan} value="1">实绩升序</option><option disabled={!plan} value="-1">实绩降序</option>
      </select>
      <small>{rows.length} / 12 行 · 实绩与固定目标</small>
    </nav>
    <main style={wide?{gridTemplateColumns:'1fr'}:{}}>
      <article><table><thead><tr><th>类别</th>{names.map((name,j)=><th key={j}>
        <div style={{display:'flex'}}><input aria-label={'系列'+(j+1)} value={name} onChange={e=>change({names:names.with(j,e.target.value)})}/>
        <button aria-label={'删除系列'+(j+1)} onClick={()=>change({names:names.filter((_,k)=>k!==j),rows:rows.map(r=>r.filter((_,k)=>k!==j+1))})}>×</button></div>
      </th>)}<th/></tr></thead>
      <tbody>{rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>
        <input aria-label={'第'+(i+1)+'行第'+(j+1)+'列'} value={v} onPaste={e=>paste(e,i,j)}
          onChange={e=>change({rows:rows.with(i,r.with(j,e.target.value))})}/>
      </td>)}<td><button aria-label={'删除第'+(i+1)+'行'} onClick={()=>change({rows:rows.filter((_,k)=>k!==i)})}>×</button></td></tr>)}</tbody></table></article>
      <aside>
        {issue ? <div role="alert">{issue}</div> : <>
          <b>实时预览 · {plan.layoutVariants.length} 个版式将同步</b>
          {!wide && <Preview project={project} slide={slide} plan={plan}/>}
          {conflicts && <div role="alert"><label><input style={{minWidth:0,width:'auto'}} type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/> 同意重绘并替换这些人工修改，否则请取消保留原稿</label><br/>{plan.conflicts.join('、')}</div>}
        </>}
      </aside>
    </main>
    <footer><span>应用后请复核标题、图例、指标和解读，旧结论尚未验证。</span>
      <button onClick={close}>取消</button>
      <button className="primary" disabled={!dirty || !!issue || (conflicts&&!confirmed)} onClick={apply}>应用</button>
    </footer>
  </section>;
}

export function openChartData(project,slide,submit,tab,kind) {
  if (!tab && copyLocked(project,slide)) {
    window.alert('原稿已锁定，不能修改图表数据。');
    return;
  }
  const Editor = ['metric','bar','table'].includes(kind) ? TableSheet : tab === '文案复核' ? ReviewPanel : tab ? ChartSettings : Sheet;
  const dialog=document.createElement('dialog');
  dialog.className='chart-data';
  dialog.setAttribute('aria-label',tab === '文案复核' ? tab : tab ? '图表设置' : kind==='metric' ? '编辑指标卡数据' : kind==='table' ? '编辑表格数据' : '编辑图表数据');
  document.body.append(dialog);
  const root=createRoot(dialog);
  const stop = e => { if (dialog.contains(e.target)) e.stopPropagation(); };
  window.addEventListener('keydown',stop,true);
  dialog.onclose=()=>{
    window.removeEventListener('keydown',stop,true);
    root.unmount();
    dialog.remove();
  };
  flushSync(()=>root.render(<Editor kind={kind} FramePreview={FramePreview} commonCss={css} tab={tab} project={project} slide={slide} submit={submit} close={()=>dialog.close()}/>));
  dialog.showModal();
}
