import { chartDraft } from './chart-data.mjs';
import { updateBar } from './bar-data.mjs';
import React, { useState } from 'react';
import { tableDraft, sortTable, updateTable } from './table-data.mjs';

export function TableSheet({kind,project,slide,commonCss,FramePreview,tab,submit,close}) {
  const bar = kind==='bar';
  const [draft,set] = useState(()=>bar ? chartDraft(slide.semanticPage.barChart) : tableDraft(slide.semanticPage.table));
  const [error,fail] = useState('');
  const review = tab==='文案复核';
  const command = {slideId:slide.slideId,type:kind+(review?'-review':'-data'),...draft};
  const preview = structuredClone(slide);
  const {keyLine,title} = slide.semanticPage;
  let issue;
  try {
    const plan = project.contentPlan.slides.find(p=>p.slideId===slide.slideId);
    (bar?updateBar:updateTable)({...project,contentPlan:{slides:[structuredClone(plan)]}},preview,command);
  } catch(e) { issue=e.message; }
  function apply() {
    const result=submit(command);
    if (result.ok) close();
    else fail(result.conflicts[0].message || '暂时无法应用');
  }
  function change(r,c,value) {
    const next=structuredClone(draft);
    (r<0?(bar?next.names:next.columns):next.rows[r])[c]=value;
    set(next);
  }
  return <section><style>{commonCss}</style>
    <header><strong>{review?(bar?'柱状图':'表格')+'文案复核':bar?'编辑柱状图数据':'编辑表格数据'}</strong></header>
    {review ? <article>
      <b>当前标题 · {keyLine?.text ?? keyLine ?? title}</b>
      <ul>{(bar?slide.barReview:slide.tableReview).map((v,i)=><li key={i}>{v}</li>)}</ul>
      请核对标题、解读和合计。如需修改，请先返回页面编辑，再确认复核。
    </article> : <>
      <div>{bar?'可修改分类、系列名称和非负数值，数量和单位保持不变。':'保持现有行列数。点击箭头按列排序。占比和合计需自行核对，系统不会代算。'}</div>
      <main><article><table><thead><tr>{bar?<><th>分类</th>{draft.names.map((v,c)=><th key={c}>
        <input aria-label={`系列${c+1}`} value={v} onChange={e=>change(-1,c,e.target.value)}/>
      </th>)}</>:draft.columns.map((v,c)=><th key={c}>
        <input style={{width:"calc(100% - 62px)",minWidth:80}} aria-label={`列名${c+1}`} value={v} onChange={e=>change(-1,c,e.target.value)}/>
        {[1,-1].map(d=><button key={d} aria-label={`${v}${d===1?'升':'降'}序`} onClick={()=>set(sortTable(draft,c,d))}>{d===1?'↑':'↓'}</button>)}
      </th>)}</tr></thead><tbody>{draft.rows.map((row,r)=><tr key={r}>{row.map((v,c)=>
        <td key={c}><input aria-label={`第${r+1}行第${c+1}列`} value={v} onChange={e=>change(r,c,e.target.value)}/></td>
      )}</tr>)}</tbody></table></article>
      <aside>{!issue && <>
        <b>实时预览 · 同步更新全部版式</b>
        <FramePreview project={project} slide={slide} elements={preview.elements} frame={preview.elements.find(e=>bar?e.barGrid:e.tableGrid)}/>
      </>}</aside></main>
    </>}
    <footer><span role="status">{issue||error}</span><button onClick={close}>取消</button>
      <button className="primary" disabled={!!issue} onClick={apply}>{review?'已人工核对':'应用'}</button></footer>
  </section>;
}
