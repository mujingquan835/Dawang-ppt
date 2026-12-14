import React, { useState } from 'react';
import { chartFocus } from '../authoring/chart-focus.mjs';
import { planChart } from './chart-data.mjs';
import { effectiveRule, layoutFor } from './chart-view.mjs';
import { SceneElement } from '../scene/render.jsx';
import { resolveSlideStyle } from '../styles/registry.mjs';

const css = `
.chart-data .settings{grid-template-columns:310px minmax(0,1fr);gap:24px}
.chart-data .settings article{display:flex;flex-direction:column;gap:12px;max-height:60vh;padding:4px 10px 4px 2px}
.chart-data .settings label{display:flex;align-items:center;justify-content:space-between;gap:6px}
.chart-data .settings input{min-width:0;width:104px}
.chart-data .settings input[type=color]{height:30px;padding:2px;width:68px}
.chart-data .settings input[type=checkbox]{width:16px;accent-color:#2543aa}
.chart-data .pairs{display:grid;grid-template-columns:1fr 1fr;gap:10px 16px}
.chart-data .settings .pairs input[type=number]{width:80px}
.chart-data .settings aside{background:#f4f6fb;padding:16px;border-radius:12px}
.chart-data .settings figure{background:white}
.chart-data .settings select{max-width:188px}
@media(max-width:800px){.chart-data .settings{grid-template-columns:1fr}.chart-data .settings article{max-height:34vh}}
`;

function ChartPreview({project, slide, plan, full, view}) {
  const frame = plan.elements.find(e => e.id === 'lc-panel');
  const [x,y,w,h] = full ? [0,0,1920,1080] : frame.bounds;
  const style = resolveSlideStyle(slide,project);
  const {categories, series} = plan.data;
  const rule = effectiveRule(plan.data,view);
  const {main,start,end} = chartFocus(categories,series[0].values,series[1].values[0],rule);
  const focus = [...main].map(i=>categories[i]).join('、');
  return <>
    <b>{full ? '当前页面' : '图表预览'}</b>
    <figure style={{aspectRatio:w+'/'+h}}>
      <div style={{position:'absolute',transformOrigin:'0 0',transform:'scale(calc(100cqw / '+w+'px)) translate('+(-x)+'px,'+(-y)+'px)'}}>
        {plan.elements.filter(e=>full || frame.chartMemberIds.includes(e.id)).map(e=>
          <SceneElement key={e.id} element={e} styleDefinition={style}/>)}
      </div>
    </figure>
    <b>{rule.mode === 'off' ? '已关闭重点' : focus ?
      (start >= 0 ? categories[start]+' 至 '+categories[end]+' · ' : '')+'重点显示 '+focus : '无符合条件的数据，未标记重点'}</b>
    <small>样式和重点同步至各版，位置与留白仅影响当前版式。源数据和文案保持原样。</small>
  </>;
}

const modes = {shortfall:'复盘 · 最大缺口','range-end':'收官 · 时间范围',max:'最大值',min:'最小值',excess:'最大超额',growth:'连续增长',off:'关闭重点'};
const types = {'':'跟随版式',line:'折线',area:'面积',bars:'柱状',combo:'组合 · 柱与折线'};
const options = map => Object.entries(map).map(([key,label])=><option key={key} value={key}>{label}</option>);

export function ChartSettings({project,slide,submit,close,tab,commonCss}) {
  const [page,setPage] = useState(tab);
  const [view,setView] = useState(slide.chartView || {});
  const [confirmed,confirm] = useState(false);
  const [error,setError] = useState('');
  const data = slide.semanticPage.lineChart;
  const cats = data.categories;
  const palette = project.designChoice.appearance?.palette || {};
  const style = view.style || {};
  const layout = layoutFor(slide,view);
  const auto = layoutFor(slide).auto || slide.elements.find(e=>e.id==='lc-panel').bounds;
  const bounds = layout.bounds || auto;
  const rule = view.rule || data.emphasis;
  const dirty = JSON.stringify(view) !== JSON.stringify(slide.chartView || {});
  function change(patch) {
    confirm(false);
    setError('');
    setView({...view,...patch});
  }
  const look = patch => change({style:{...style,...patch}});
  const place = patch => change({layouts:{...view.layouts,[slide.activeLayoutId]:{auto,...layout,...patch}}});
  function setRule(mode) {
    const range = {mode,from:cats[Math.min(cats.length-2, Math.floor(cats.length/2))],to:cats.at(-1)};
    change({rule:mode==='range-end' ? range : {mode},manual:undefined});
  }
  const color = (key,label,fallback) => <label>{label}<input type="color" value={style[key] || fallback}
    onChange={e=>look({[key]:e.target.value})}/></label>;
  const toggle = (key,label,disabled=false) => <label>{label}<input type="checkbox" disabled={disabled}
    checked={!disabled && style[key]!==false} onChange={e=>look({[key]:e.target.checked})}/></label>;
  const category = (label,value,onSelect,optional) => <label>{label}<select aria-label={label} value={value}
    onChange={e=>onSelect(e.target.value)}>
    {optional && <option value="">按规则计算</option>}
    {cats.map(c=><option key={c}>{c}</option>)}
  </select></label>;
  let plan, issue = error;
  try { plan = planChart(project,slide,null,view); } catch (e) { issue ||= e.message; }
  const conflicts = plan?.conflicts.length > 0;
  function apply() {
    const result = submit({type:'chart-view',slideId:slide.slideId,view,confirmDiscardOverrides:confirmed});
    if (result.ok) close();
    else setError(result.conflicts[0].message || '无法应用设置');
  }
  return <section>
    <style>{commonCss+css}</style>
    <header><strong>图表设置</strong>{['样式','重点','布局'].map(t=>
      <button key={t} className={page===t?'primary':''} onClick={()=>setPage(t)}>{t}</button>)}</header>
    <main className="settings">
      <article>
        {page==='样式' && <>
          <label>图形<select aria-label="图形" value={style.type || ''} onChange={e=>look({type:e.target.value})}>{options(types)}</select></label>
          {color('primary','实绩颜色',palette.primary || '#23338b')}
          <label>实绩线型<select value={style.dash?'dash':'solid'} disabled={style.type==='bars'} onChange={e=>look({dash:e.target.value==='dash'})}>
            <option value="solid">实线</option><option value="dash">虚线</option></select></label>
          {color('targetColor','目标颜色',palette.muted || '#64748b')}
          <label>目标线型<select value={style.targetDash===false?'solid':'dash'} onChange={e=>look({targetDash:e.target.value==='dash'})}>
            <option value="dash">虚线</option><option value="solid">实线</option></select></label>
          {color('background','图表背景',palette.surface || '#ffffff')}
          <div className="pairs">{toggle('labels','数据标签')}{toggle('axis','坐标轴')}{toggle('grid','网格')}{toggle('legend','图例')}</div>
          <button onClick={()=>change({style:{band:style.band,highlight:style.highlight,gap:style.gap,target:style.target}})}>恢复默认样式</button>
        </>}
        {page==='重点' && <>
          <label>自动规则<select aria-label="自动规则" value={rule.mode} onChange={e=>setRule(e.target.value)}>{options(modes)}</select></label>
          {rule.mode==='range-end' && <>
            {category('起点',rule.from,from=>change({rule:{...rule,from}}))}
            {category('终点',rule.to,to=>change({rule:{...rule,to}}))}
          </>}
          {rule.mode==='growth' && <small>按表格顺序，至少连续两次上升。取最长一段，并列时取最近一段。</small>}
          {category('手动指定',view.manual || '',manual=>change({manual:manual || undefined}),true)}
          <button disabled={!view.manual} onClick={()=>change({manual:undefined})}>恢复自动重点</button>
          {color('highlight','重点色',palette.pop || '#fa6500')}
          {color('band','重点底色','#ffecdd')}
          <div className="pairs">{toggle('target','目标线')}{toggle('gap','差值线',style.target===false)}</div>
          <button onClick={()=>change({manual:undefined,rule:undefined,style:{...style,highlight:undefined,band:undefined,gap:undefined,target:undefined}})}>恢复原稿重点</button>
        </>}
        {page==='布局' && <>
          <label>锁定位置和尺寸<input type="checkbox" checked={!!layout.locked} onChange={e=>place({locked:e.target.checked})}/></label>
          <div className="pairs">{['左距','顶距','宽度','高度'].map((label,i)=>
            <label key={label}>{label}<input type="number" disabled={layout.locked} value={bounds[i] ?? ''}
              onChange={e=>place({bounds:bounds.with(i,e.target.value===''?null:Number(e.target.value))})}/></label>)}</div>
          <small>按页面安全边距对齐 · 像素</small>
          <nav>{['左对齐','水平居中','右对齐'].map((label,i)=>
            <button key={label} disabled={layout.locked} onClick={()=>place({bounds:bounds.with(0,[auto[0],(1920-bounds[2])/2,auto[0]+auto[2]-bounds[2]][i])})}>{label}</button>)}</nav>
          <label>内部留白<input type="number" min="8" max="96" value={layout.padding ?? 26} onChange={e=>place({padding:Number(e.target.value)})}/></label>
          <button disabled={layout.locked} onClick={()=>place({bounds:auto,padding:undefined})}>恢复自动排版</button>
          <small>解锁后可拖动整图或使用方向键。恢复自动排版会回到本版原始图框。</small>
        </>}
      </article>
      <aside>
        {issue ? <div role="alert">{issue}</div> : <ChartPreview project={project} slide={slide} plan={plan} view={view} full={page==='布局'}/>}
        {conflicts && <div role="alert"><label><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>同意重绘并替换以下人工修改，否则取消保留原稿</label>{plan.conflicts.join('、')}</div>}
      </aside>
    </main>
    <footer>{slide.chartReviewPending && <span>图表数据已变更，标题、指标和解读待复核。</span>}
      <button onClick={close}>取消</button><button className="primary" disabled={!dirty || !!issue || (conflicts&&!confirmed)} onClick={apply}>应用</button>
    </footer>
  </section>;
}
