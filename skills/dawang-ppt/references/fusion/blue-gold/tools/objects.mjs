import fs from 'node:fs'
import assert from 'node:assert/strict'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
export const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..')
const U=root+'/project/src/fusion'
const {createTheme,metricGroup,groupedBarChart,multiLineChart}=await import(U+'/authoring/layout-kit.mjs')
const {attachMetricSlots}=await import(U+'/authoring/metric-fields.mjs')
export const B='#23338B', I='#141C2E',G='#E2B898',M='#64748B',W='#FFFFFF',R='#9E6339',O='#FA6500',D='#334155',L='#DCE2EE',P='#F3F6FC',Q='#FBF5EE'
export const font='Source Han Sans SC, PingFang SC, sans-serif',en='Arial, '+font
export const clone=structuredClone,read=p=>JSON.parse(fs.readFileSync(p)),save=(p,a)=>fs.writeFileSync(p,JSON.stringify(a,null,2))
export function Studio(work,deckTitle,src,series){
 const library=work?read(work+'/deck-project.json'):null
 const deck={requirements:{projectId:series,title:deckTitle,audience:'市场负责人'},sources:{entries:src},contentPlan:{slides:[],nodes:{}},media:{entries:[]},slides:[],designChoice:{styleId:'authored/custom',layoutEngine:'dawang-authored-v1',appearance:{palette:{bg:W,surface:W,ink:I,body:D,muted:M,line:L,inverse:W,accent:B,primary:B,secondary:G,pop:O,pale:P,band:P,highlightBg:Q}}}}
 const appearance=deck.designChoice.appearance
 appearance.radius=8
 const theme=createTheme(appearance)
 let s,a,plan,sem,serial
 const add=(...e)=>a.push(...e)
 const shape=(x,y,w,h,fill,id='sh'+ ++serial,radius=0,shape='rect')=>add({type:'shape',shape,id,bounds:[x,y,w,h],style:{fill,radius}})
 const rule=(x,y,w,c=L,h=2)=>shape(x,y,w,h,c)
 const dot=(x,y,size,c=O)=>shape(x,y,size,size,c,undefined,0,'ellipse')
 function txt(text,x,y,w,size=32,color=I,weight=500,align='left',id='tx'+ ++serial,family=font,h=Math.ceil(size*1.34)){
   const e={type:'text',id,bounds:[x,y,w,h],text,style:{fontSize:size,lineHeight:1.25,fontWeight:weight,color,fontFamily:family,textAlign:align}}
   add(e);return e
 }
 function begin(id,tag,title,task,note,foot,folio,support){
   serial=0;const sid=id
   sem={id:sid,role:'content',title,eyebrow:tag,keyLine:{text:title,source:'distilled'}}
   s={slideId:sid,activeLayoutId:'classic',layoutVariants:[],elements:[],semanticPage:sem};a=s.elements
   plan={slideId:sid,readerTask:task,role:'content',keyLine:{elementId:'title',text:title,source:'distilled',support},visualDecision:{layout:note,basis:task,focus:{elementId:'title'}},regions:[]}
   if(tag){const tagW=tag.length*26+61
   shape(96,51,tagW,46,P,'label',23);dot(115,68,12);txt(tag,139,57,tagW,25,B,700,'left','tag')}
   if(foot||folio)rule(96,997,1728,L,1.5)
   if(foot)txt(foot,96,1016,1040,22,M,500,'left','foot')
   if(folio)txt(folio,1520,1014,304,24,B,700,'right','folio',en)
   deck.contentPlan.slides.push(plan);deck.slides.push(s)
 }
 function title(t1,t2='',size=61){
   let e=txt(t1+(t2?'  '+t2:''),94,119,1740,size,B,900,'left','title')
   if(t2)e.runs=[{text:t1,style:{color:B,fontWeight:900}},{text:'  '+t2,style:{color:I,fontWeight:800}}]
   rule(96,218,1728);rule(96,216,206,B,6);rule(302,216,60,G,6)
 }
 function section(t,x,y,w,c=B,z=33){shape(x,y+6,7,z-1,G);txt(t,x+24,y,w-24,z,c,700)}
 function note(t,x=96,y=904,w=1728,z=31){dot(x,y+13,14);txt(t,x+34,y,w-34,z,I,600)}
 function region(zoneId,frameElementId,name,variant,bindings){
   plan.regions.push({zoneId,role:'data',frameElementId,module:{name,variant},representation:variant,bindings})
 }
 function metrics(rows){
  assert(!sem.data&&rows.length&&rows.every(r=>r[0]&&/^[+−-]?\d+(?:\.\d+)?$/.test(String(r[1]))&&r[5]>0)&&new Set(rows.map(r=>r[0])).size===rows.length,'每页一个指标组，标签不能重复，数字与单位分开写')
  sem.data=rows.map(([label,value,unit])=>({label,value:String(value),unit}))
  const els=[];let x0=1990,y0=1100,x1=0,y1=0
  rows.forEach(([label,value,unit,x,y,width,size=72,ls=28,c=B,align='left',place='top',lc=D],i)=>{
    const {elements:[v,l]}=metricGroup({id:'m',label,value,unit,x,y,width,size,labelSize:ls,theme,color:c})
    l.id='m-label-'+(i+1);v.id='m-value-'+(i+1)
    l.bounds=[x,y+(place==='top'?0:Math.ceil(size*1.24)+5),width,Math.ceil(ls*1.4)]
    v.bounds=[x,y+(place==='top'?Math.ceil(ls*1.4)+6:0),width,Math.ceil(size*1.28)]
    Object.assign(l.style,{fontWeight:600,fontFamily:font,lineHeight:1.24,textAlign:align,color:lc})
    Object.assign(v.style,{fontFamily:en,textAlign:align,lineHeight:1.16})
    if(v.runs?.[1])Object.assign(v.runs[1].style,{color:c,fontSize:Math.max(24,Math.min(44,Math.round(size*.39))),fontWeight:600,fontFamily:font})
    els.push(l,v)
    x0=Math.min(x0,x);x1=Math.max(x1,x+width);y0=Math.min(y0,y);y1=Math.max(y1,l.bounds[1]+l.bounds[3],v.bounds[1]+v.bounds[3])
  })
  shape(x0,y0,x1-x0,y1-y0,'none','metrics-panel')
  add(...els)
  region('metrics','metrics-panel','metricTiles',rows.length+'-results',rows.map((_,i)=>({ref:s.slideId+':data-'+(i+1),elementIds:['m-value-'+(i+1)]})))
  attachMetricSlots(s,sem)
 }
 function table(x,y,w,h,ratios,opt={}){
   const sid=s.slideId,ss=library.slides.find(q=>q.slideId===sid), orig=library.contentPlan.slides.find(q=>q.slideId===sid).regions.find(q=>q.zoneId==='table')
   const r=clone(orig);plan.regions.push(r)
   let table=sem.table=clone(ss.semanticPage.table)
   let frame=clone(ss.elements.find(e=>e.tableGrid)),grid=frame.tableGrid
   assert(!a.some(e=>e.tableGrid),'每页至多一个绑定表格')
   const n=table.rows.length,cols=table.columns.length
   assert.equal(ratios.length,cols);assert(ratios.every(v=>Number.isFinite(v)&&v>0))
   const total=ratios.reduce((a,b)=>a+b),xpos=[x]
   for(let i=0;i<cols;i++)xpos.push(x+Math.round(w*ratios.slice(0,i+1).reduce((a,b)=>a+b)/total))
   const {size=31,hs=size-3,pad=23,band=true,focus=-1,hot=[],warm=[],stripe=false,head=band?B:P,hh=Math.round(h/(n+1)*.87),white=false}=opt
   const rh=(h-hh)/n
   frame.style={fill:'none'};frame.bounds=[x,y,w,h]
   add(frame)
   const memberStart=a.length
   shape(x,y,w,hh,head,'t-head-bg',0)
   // Preserve the engine's row map, including holes for totals and 100% rows.
   const share=grid.share, chartRows=grid.bars||[]
   const peak=share>0?Math.max(0,...table.rows.map((row,k)=>chartRows[k]?parseFloat(row[share]):0)):0
   if(share>0){
     assert(table.rows.every(r=>/^\d+(?:\.\d+)?%$/.test(String(r[share])) && parseFloat(r[share])<=100),'占比列请使用 0% 到 100% 的明确百分数')
     grid.room=[]
   }
   for(let i=0;i<=n;i++){
     const top=i?y+hh+Math.round(rh*(i-1)):y,H=i?Math.round(rh):hh
     if(i){
       const f=hot.includes(i-1)?P:warm.includes(i-1)?Q:stripe&&i%2===0?'#F8FAFD':W
       if(f!==W)shape(x,top,w,H,f,'t-row-'+i+'-bg')
       if(focus>=0)shape(xpos[focus],top,xpos[focus+1]-xpos[focus],H,opt.focusBg||P,'t-focus-'+i)
       shape(x,top+H-1,w,1.3,L,'t-row-border-'+i)
     }
     for(let j=0;j<cols;j++){
       let obj=clone(ss.elements.find(e=>e.id===grid.cells[i][j]))
       const t=String(i?table.rows[i-1][j]:table.columns[j])
       assert(obj&&String(obj.text)===t,JSON.stringify([sid,t,obj?.text]))
       const q=xpos[j],Wc=xpos[j+1]-q,align=j===0?'left':opt.align||'center'
       const bold=i&&(j===focus||hot.includes(i-1)||warm.includes(i-1)||j===0)
       const z=i?size:hs,th=Math.ceil(z*1.36)
       let color=i?(j===focus||hot.includes(i-1)?B:warm.includes(i-1)?R:j===0?I:D):band?W:B
       if(i&&(opt.sign===j||opt.signed))color=parseFloat(t)<0?R:B
       if(i&&opt.ticks?.some(([r,c])=>r===i&&c===j)){
        color=R;shape(q+3,top+9,Wc-6,H-18,Q,'t-except-'+i+'-'+j);shape(q+3,top+9,5,H-18,G,'t-except-mark-'+i+'-'+j)
       }
       obj.style={fontSize:z,fontFamily:i&&j>0?en:font,fontWeight:i?(bold||opt.sign===j?700:500):700,color,lineHeight:1.24,textAlign:align}
       obj.bounds=[q+pad,top+Math.round((H-th)/2)+2,Wc-2*pad,th]
       if(i&&j===share&&chartRows[i-1]){
         const room=Wc-2*pad-Math.floor(size*2.8)-12
         assert(room>0)
         const id=chartRows[i-1]; grid.room[i-1]=room
         const start=q+pad+Math.floor(size*2.8)+12,bh=Math.max(11,Math.round(size*.53))
         if(opt.track)shape(start,top+Math.round((H-bh)/2),room,bh,'#E5EAF3',id+'-track',3)
         shape(start,top+Math.round((H-bh)/2),Math.max(6,Math.round(room*parseFloat(t)/(peak||1))),bh,i===1?B:i===2?'#DDA579':'#88A9CE',id,3)
         a.at(-1).component='shareBar'
         obj.style.textAlign='left';obj.bounds[2]=Math.floor(size*2.8)+7
       }
       add(obj)
     }
   }
   grid.members=[frame.id,...a.slice(memberStart).map(e=>e.id)]
 }
 function chart(kind,x,y,width,height,title,categories,sets,variant,unit='套',emphasis){
   assert(['line','bar'].includes(kind))
   const line=kind==='line',id=line?'lc':'bc',field=line?'lineChart':'barChart'
   assert(!sem[field] && title && width>=680 && height>=440,'图表重复、缺标题或空间不足')
   assert((line?['line','area','bars','combo']:['grouped','horizontal','stacked']).includes(variant),'图表形式不支持')
   assert(sets.length>=1 && sets.length<=3 && categories.length<=(line?12:10) && new Set(categories).size===categories.length && sets.every(([n,v])=>n&&v.length===categories.length&&v.every(t=>Number.isFinite(t)&&t>=0)),'请检查系列数、类别个数和非负数值')
   if(line)assert(sets.length===2&&new Set(sets[1][1]).size===1,'目标线必须为常量')
   const source=sem[field]={title,unit,categories,series:sets.map(([name,values,tone],i)=>({name,values,...(line&&i===1?{dashed:true}:{}),...(tone?{tone}:{})})),...(line?{emphasis:{mode:emphasis||'off'}}:{})}
   sem[field+'Style']=variant
   let es=(line?multiLineChart:groupedBarChart)({id,x,y,width,height,...source,variant,theme}).elements
   if(line){
    for(const e of es){
      if(e.id==='lc-title'){e.style.fontSize=25;e.style.lineHeight=1.1}
      if(e.id.startsWith('lc-lgt-')){e.manualStyle={fontSize:17,fontWeight:600,color:D,lineHeight:1.12};Object.assign(e.style,e.manualStyle)}
    }
   }
   if(!line){
    const palette=sets.length===3?[B,'#DDA579','#88A9CE']:sets.length===2?['#99AECD',B]:[B]
    for(const e of es){
      const bi=/^bc-[sh]?b-[0-9]+-([0-9]+)$/.exec(e.id)||/^bc-lgd-([0-9]+)$/.exec(e.id)
      if(bi&&sets.length>1&&e.style.fill!=='none'){e.manualStyle={fill:palette[+bi[1]-1]};Object.assign(e.style,e.manualStyle)}
      if(e.id.startsWith('bc-lgt-'))Object.assign(e.style,{fontSize:e.text.length>=4?16:17,fontWeight:600,color:D,lineHeight:1.12})
      if(/^bc-[sh]?v-/.test(e.id))Object.assign(e.style,{fontWeight:600,color:D})
 
     if(e.id==='bc-panel') Object.assign(e.style,{stroke:L,radius:6})
     if(e.type==='text'){
       if(e.id.includes('-title')){e.style.fontSize=24;e.bounds[2]=Math.max(e.bounds[2],370);e.style.lineHeight=1.16}
       if(e.id.includes('-cat-')){e.style.fontSize=19;e.style.lineHeight=1.12;e.style.fontWeight=600}
       if(/^bc-(h|s)?v-/.test(e.id)){e.style.fontSize=variant==='horizontal'&&sets.length>1?15:18;e.style.lineHeight=1.05}
     }
    }
   }
   add(...es);region(field,id+'-panel',line?'multiLineChart':'groupedBarChart',categories.length+'-'+variant,categories.map((_,i)=>({ref:s.slideId+':'+kind+'-'+(i+1),elementIds:[id+'-cat-'+(i+1)]})))
 }
 function image(id,src,alt,box,fit='contain',focal='50% 50%',radius=0){
   assert(alt&&['contain','cover'].includes(fit)&&fs.statSync(src).isFile(),'图片需提供原文件与说明')
   add({id,type:'image',src,alt,bounds:box,fit,focal,style:{radius}})
 }
 function finish(){
   assert(a.some(e=>e.id==='title'&&e.type==='text'),s.slideId+' 缺少主张文本 title')
   for(const e of a)assert(e.id && e.bounds.length===4 && e.bounds.every(Number.isFinite) && e.bounds[0]>=0 && e.bounds[1]>=0 && e.bounds[2]>=0 && e.bounds[3]>=0 && e.bounds[0]+e.bounds[2]<=1920.5 && e.bounds[1]+e.bounds[3]<=1080.5,s.slideId+' 对象超出画布或尺寸无效 '+e.id+' '+e.bounds)
   assert.equal(a.length,new Set(a.map(e=>e.id)).size)
   if(!plan.regions.length){delete s.semanticPage;delete s.activeLayoutId;delete s.layoutVariants;return}
   s.layoutVariants=[{id:'classic',name:'本页设计',tag:'蓝金',elements:clone(a)}]
 }
 return {begin,finish,image,add,shape,rule,txt,title,section,note,dot,metrics,table,chart,deck}
}
