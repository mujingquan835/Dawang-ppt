import React, {useState} from 'react';
import { copyLocked } from './chart-review.mjs';
import { summarize } from './chart-data.mjs';

const labels={accept:'已采用建议',edit:'已自行修改',keep:'已保留原文'};
export function ReviewPanel({project,slide,submit,close,commonCss}) {
  const [rows,setRows]=useState(slide.chartReview||[]);
  const [editing,setEditing]=useState('');
  const [text,setText]=useState('');
  const [issue,setIssue]=useState('');
  const locked=copyLocked(project,slide);
  function decide(row,action) {
    const result=submit({type:'chart-review',slideId:slide.slideId,elementId:row.id,action,text});
    if(!result.ok) return setIssue(result.conflicts[0].message || '未应用，请重新核对');
    setRows(result.project.slides.find(s=>s.slideId===slide.slideId).chartReview);
    setEditing('');setIssue('');
  }
  return <section>
    <style>{commonCss}</style>
    <header><strong>文案复核 · {rows.filter(r=>r.state==='pending').length} 项待处理</strong>
      <button onClick={close}>关闭</button></header>
    <b>{summarize(slide.semanticPage.lineChart)}</b>
    {locked && <div role="alert">原稿已锁定，仅可查看或保留原文。</div>}
    {!rows.length && <div>未识别可靠引用，请人工检查标题、指标和解读。</div>}
    <div style={{overflow:'auto',maxHeight:'62vh'}}>
    {rows.map(r=><div key={r.id} data-review={r.id} style={{padding:'14px 8px',borderTop:'1px solid #dee5f0',display:'grid',gap:6}}>
      <b>{r.label}　<small>{r.refs.join(' · ')}</small></b>
      <div>原文　{r.original}</div>
      {r.suggestion && <div style={{color:'#2146a3'}}>建议　{r.suggestion}</div>}
      {!r.suggestion && <small>人工核对　{r.hint}</small>}
      {r.state!=='pending'?<b>{labels[r.state]}　{r.applied}</b>:editing===r.id?
        <><input aria-label="修改文案" value={text} onChange={e=>setText(e.target.value)}/>
        <nav><button className="primary" onClick={()=>decide(r,'edit')}>保存修改</button>
        <button onClick={()=>setEditing('')}>取消</button></nav></>:
        <nav>{r.suggestion && <button className="primary" disabled={locked||!!editing} onClick={()=>decide(r,'accept')}>采用建议</button>}
        <button disabled={locked||!!editing} onClick={()=>{setText(r.original);setEditing(r.id)}}>自行修改</button>
        <button disabled={!!editing} onClick={()=>decide(r,'keep')}>保留原文</button></nav>}
    </div>)}
    </div>
    <footer><span>每项单独生效，关闭后可逐步撤销。保留原文可能留下旧数据。</span>
    {issue && <div role="alert">{issue}</div>}</footer>
  </section>;
}
