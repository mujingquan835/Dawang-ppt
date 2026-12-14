// Bind copy by its semantic slot and month, never by a global number match.
export function copyLocked(project,slide) {
  return [project.requirements?.copyMode, slide.semanticPage?.copyMode,slide.copyMode]
    .some(m=>['locked-copy','layout-only'].includes(String(m).trim()));
}

const month = c => c.replace(/\s/g,'').replace('月',' 月');
const mentionedMonths = text => Array.from(text.matchAll(/(?<!\d)([1-9]|1[012])\s*月/g),a=>a[1]+' 月');
const points = n => Number(Math.abs(n).toFixed(10))+' 个百分点';
function monthly(data) {
  const labels=data.categories.map(month);
  if(data.unit!=='%' || !labels.every(c=>/^([1-9]|1[012]) 月$/.test(c)) || new Set(labels).size!==labels.length) return null;
  const values=data.series[0].values, target=data.series[1].values[0];
  const low=labels.filter((_,i)=>values[i]<target);
  const worst=Math.min(...values);
  const names=labels.filter((_,i)=>values[i]===worst).join('、');
  const prefix=labels.length===12?'全年':'';
  const title=!low.length ? prefix+'各月均达标' :
    prefix+(low.length===1?'仅 '+names+'未达标':low.length+' 个月未达标，'+names+'缺口最大')+'，低于目标 '+points(target-worst);
  return {title,count:low.length,target,byMonth:new Map(labels.map((c,i)=>[c,values[i]]))};
}

export function collectReview(slide,data) {
  const prev=monthly(slide.semanticPage.lineChart), next=monthly(data);
  const result=[];
  const changed=c=>!prev || !next || prev.byMonth.get(c)!==next.byMonth.get(c);
  const sameSeries=data.series.every((s,i)=>s.name===slide.semanticPage.lineChart.series[i].name);
  const safe=prev && next && sameSeries;
  function add(e,label,refs,suggestion,hint) {
    if(suggestion===e.text) return;
    result.push({id:e.id,label,refs,original:e.text,suggestion:safe?suggestion:null,
      hint:safe?hint:'单位、月份或系列含义需人工核对',state:'pending'});
  }
  const titles=new Map();
  for(const e of slide.elements) {
    const match=/^acts-title-(\d+)$/.exec(e.id);
    const name=e.text?.match(/^([1-9]|1[012])\s*月/)?.[1];
    if(match && name) titles.set(match[1],name+' 月');
  }
  for(const e of slide.elements) {
    if(e.type!=='text'||!e.text||e.contentRef) continue;
    const text=e.text;
    const prior=slide.chartReview?.find(r=>r.id===e.id);
    if(prior && prior.state!=='pending' && safe && text===(prior.applied ?? prior.original)) {
      const unchanged = e.id==='title' ? prev.title===next.title :
        e.id==='acts-heading' ? prev.count===next.count :
        prev.target===next.target && !prior.refs.some(changed);
      if(unchanged && !(prior.state==='edit' && mentionedMonths(text).some(changed))) {
        result.push(prior);
        continue;
      }
    }
    if(e.id==='title' && (prior || /未达标|缺口|各月均达标|达成率|超额|百分点|\d+%/.test(text))) {
      const simple=/^(全年)?(仅\s*\d+\s*月未达标|[一二两三四五六七八九十\d]+\s*个月未达标，(?:\d+\s*月、?)+缺口最大)，低于目标\s*[\d.]+\s*个百分点$|^(全年)?各月均达标$/.test(text);
      add(e,'页面标题',['未达标月数','最大缺口月份','缺口百分点'],simple?next?.title:null,next?.title);
    } else if(e.id==='acts-heading' && /未达标/.test(text) && (!safe||prev.count!==next.count||prior)) {
      const simple=/^[两一二三四五六七八九十\d]+次未达标的背景与改进建议$/.test(text);
      add(e,'解读栏标题',['未达标月数'],simple?'月度表现与改进建议':null,next?.count+' 个月未达标');
    } else {
      const m=/^acts-(title|detail)-(\d+)$/.exec(e.id);
      if(!m || !/达标|目标|百分点|达成率|\d+%/.test(text)) continue;
      const c=titles.get(m[2]);
      const refs=[...new Set([...(c?[c]:[]),...mentionedMonths(text)])];
      if(!refs.length || (safe && !prior && !refs.some(changed) && !(prev.target!==next.target && /目标|达标|百分点/.test(text)))) continue;
      const value=next?.byMonth.get(c);
      const diff=value-next?.target;
      const simple=m[1]==='title' && value!=null && /^\d+\s*月\s*·\s*((低于|高于)目标\s*[\d.]+\s*个百分点|达到目标)$/.test(text);
      const suggestion=simple?c+' · '+(diff===0?'达到目标':(diff>0?'高于':'低于')+'目标 '+points(diff)):null;
      const facts=refs.map(k=>k+' '+(next?.byMonth.has(k)?next.byMonth.get(k)+'%':'数据缺失')).join('，');
      add(e,'第 '+m[2]+' 项'+(m[1]==='title'?'指标':'解读'),refs,suggestion,facts+'。请核对数值和趋势，业务背景与原因由你判断。');
    }
  }
  return result;
}

export function reviewCopy(project,slide,command) {
  const row=slide.chartReview?.find(r=>r.id===command.elementId && r.state==='pending');
  if(!row) throw Error('复核项已失效');
  const {action}=command;
  if(!['accept','edit','keep'].includes(action)) throw Error('未知复核操作');
  if(action!=='keep') {
    if(copyLocked(project,slide)) throw Error('原稿已锁定');
    const text=action==='accept'?row.suggestion:command.text?.trim();
    if(!text) throw Error('请自行填写文案');
    const page=slide.semanticPage;
    const key=row.id==='title';
    const item=/^acts-(title|detail)-(\d+)$/.exec(row.id);
    const obj=key?page.keyLine:item?page.items?.[Number(item[2])-1]:page;
    const field=key?'text':item?item[1]:'itemsHeading';
    if(obj?.[field]!==row.original) throw Error('原稿已变化，请核对后手动编辑');
    const focus=key && text.match(/(?:[\d.]+ 个百分点|均达标)$/)?.[0];
    for(const v of [slide,...slide.layoutVariants]) {
      const e=v.elements.find(el=>el.id===row.id);
      if(!e || e.text!==row.original || e.contentRef) throw Error('存在不同的版式文案，请逐版核对');
      if(e.runs) {
        // Older all-met titles have a single run after the numeric focus was removed.
        if(key && e.runs.length===1 && e.runs[0].text===row.original && page.focus===row.original && /各月均达标$/.test(row.original)) {
          e.runs.unshift({...structuredClone(e.runs[0]),text:""});
        }
        if(!key || e.runs.length!==2 || e.runs[1].text!==page.focus || e.runs.map(r=>r.text).join('')!==row.original)
          throw Error('存在手动富文本，请在画布精修');
        e.runs[0].text=focus?text.slice(0,-focus.length):text;
        if(focus) e.runs[1].text=focus;
        else e.runs.pop();
      }
      e.text=text;
    }
    obj[field]=text;
    if(key) {
      page.focus=focus||text;
      const plan=project.contentPlan.slides.find(p=>p.slideId===slide.slideId);
      if(plan.keyLine) plan.keyLine.text=text;
      if(plan.visualDecision?.focus?.elementId==='title') plan.visualDecision.focus.text=page.focus;
    }
    row.applied=text;
  }
  row.state=action;
  slide.chartReviewPending=slide.chartReview.some(r=>r.state==='pending');
}
