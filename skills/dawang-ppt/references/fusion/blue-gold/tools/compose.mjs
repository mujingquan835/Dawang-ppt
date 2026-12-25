// New, editable blue-gold reports. The author supplies the reading order and geometry.
import path from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {Studio,root,read,save,font,I,B,M} from './objects.mjs'
const [input,out]=process.argv.slice(2)
assert(input&&out,'node compose.mjs design.json new-directory')
const dir=path.resolve(out),base=path.dirname(path.resolve(input)),spec=read(input)
assert(!fs.existsSync(dir),'输出目录必须是新目录，请保留上轮试排')
assert(spec.title&&spec.sources?.length&&spec.pages?.length,'需要标题、来源和页面')
assert(!spec.copyMode&&!spec.base,'仅供新稿，锁稿与增量修改使用原工作流')
assert(new Set(spec.pages.map(p=>p.id)).size===spec.pages.length,'页 ID 不能重复')
const sources=spec.sources.map((name,i)=>({name,kind:'document',sourceId:'src'+(i+1)}))
assert(sources.every(x=>typeof x.name==='string'&&x.name&&!x.name.startsWith('/')),'来源填简短文件名或说明')
const tables=[]
for(const p of spec.pages){
 assert(p.id&&p.question&&p.decision&&p.blocks?.length&&p.sources?.length&&p.sources.every(k=>Number.isInteger(k)&&sources[k-1]),'请核对问题、取舍、来源序号和内容 '+p.id)
 for(const b of p.blocks){
  if(b.type!=='table')continue
  assert(!tables.some(r=>r.id===p.id),'每页只支持一个绑定表格')
  assert(b.columns.length&&new Set(b.columns).size===b.columns.length&&b.rows.length&&b.rows.every(r=>r.length===b.columns.length&&r.every(x=>x!=null&&String(x).trim())),'请核查列数、重名、空值')
  const table={columns:b.columns,rows:b.rows.map(r=>r.map(String))}
  tables.push({id:p.id,title:p.question,role:'content',readerTask:p.question,table})
 }
}
fs.mkdirSync(dir,{recursive:true})
const f=name=>path.join(dir,name)
function run(name,args){
 const r=spawnSync(process.execPath,[root+'/scripts/dawang.mjs',...args],{encoding:'utf8',maxBuffer:64*1024**2})
 const log=(r.stdout||'')+(r.stderr||'');fs.writeFileSync(f(name+'.log'),log)
 if(r.status!==0)throw Error(name+' 失败，详见 '+f(name+'.log')+'\n'+log.slice(-780))
}
let native
if(tables.length){
 // The existing authoring pipeline builds tableGrid, members, row references and share bars.
 native=f('table-ws')
 save(f('tables.json'),{title:spec.title,pages:tables})
 run('tables',['fast:build',f('tables.json'),f('tables.html'),'--workspace',native])
}
const w=Studio(native,spec.title,sources,spec.projectId||'blue-gold-'+Date.now())
if(spec.audience)w.deck.requirements.audience=spec.audience
for(const [index,p] of spec.pages.entries()){
 const key=p.blocks.find(b=>b.type==='heading'||b.id==='title')
 const words=key?.type==='heading'?[key.text,key.tail].filter(Boolean).join('  '):key?.text
 assert(words,'每页需要 heading 或 id 为 title 的主张文本 '+p.id)
 const refs=p.sources.map(n=>sources[n-1].sourceId)
 w.begin(p.id,p.tag,words,p.question,p.decision,p.foot??spec.foot,p.folio??String(index+1).padStart(2,'0')+'   /   '+String(spec.pages.length).padStart(2,'0'),refs)
 for(const [i,b] of p.blocks.entries()){
  const id=b.id||'local-'+(i+1),box=b.box
  if(b.type==='heading'){w.title(b.text,b.tail,b.size);continue}
  if(b.type==='metrics'){w.metrics(b.items);continue}
  assert(box?.length===4,p.id+' 缺少 box '+id)
  const [x,y,width,height]=box
  switch(b.type){
   case 'text':{const el=w.txt(b.text,x,y,width,b.size||32,b.color||I,b.weight||500,b.align||'left',id,b.font||font,height)
     if(b.runs){assert.equal(b.runs.map(r=>r.text).join(''),b.text);el.runs=b.runs}break}
   case 'image':w.image(id,path.resolve(base,b.src),b.alt,box,b.fit,b.focal,b.radius);break
   case 'rect':case 'ellipse':w.shape(...box,b.fill||B,id,b.radius||0,b.type);break
   case 'vector':assert(b.path&&b.viewBox);w.add({type:'vector',id,bounds:box,viewBox:b.viewBox,path:b.path,style:b.style||{fill:'none',stroke:B,strokeWidth:3}});break
   case 'table':{
     w.table(...box,b.widths||b.columns.map(()=>1),b.options)
     const made=w.deck.slides.at(-1).semanticPage.table
     const raw=tables.find(t=>t.id===p.id).table
     assert.deepEqual(made.columns,raw.columns);assert.deepEqual(made.rows,raw.rows);break}
   case 'line':case 'bar':{
    const line=b.type==='line',unit=b.unit||''
    const explicit=line&&!['','%','亿元','万元','元'].includes(unit)
    w.chart(b.type,...box,b.title+(explicit?'（'+unit+'）':''),b.categories,b.series,b.variant||(line?'line':'grouped'),explicit?'':unit,b.emphasis);break}
   default:throw Error('不支持的对象类型 '+b.type)
  }
 }
 w.finish()
}
w.deck.requirements.fixedPageCount=spec.pages.length
save(f('authored.json'),w.deck)
run('build',['fast:build',f('authored.json'),f('editor.html'),'--workspace',f('ws'),'--preview',f('grid.png')])
const proj=read(f('ws/deck-project.json'))
const {boundTable}=await import(root+'/project/src/fusion/editor/table-data.mjs')
const {boundMetrics}=await import(root+'/project/src/fusion/editor/metric-data.mjs')
const {boundBar}=await import(root+'/project/src/fusion/editor/bar-data.mjs')
const {boundLineChart}=await import(root+'/project/src/fusion/editor/chart-selection.mjs')
const checks=proj.slides.map(s=>{
 const components=[]
 for(const [key,bind] of Object.entries({table:boundTable,data:boundMetrics,lineChart:boundLineChart,barChart:boundBar})){
   if(!s.semanticPage?.[key])continue
   assert(bind(proj,s,s.elements),'数据绑定失败 '+s.slideId+' '+key)
   components.push(key)
 }
 const page=spec.pages.find(p=>p.id===s.slideId)
 assert.equal(components.length,page.blocks.filter(b=>['table','metrics','line','bar'].includes(b.type)).length,'数据组件数量不符')
 return {id:s.slideId,components,images:s.elements.filter(e=>e.type==='image').length}
})
save(f('bindings.json'),checks);console.log(JSON.stringify(checks));console.log(f('editor.html'))
