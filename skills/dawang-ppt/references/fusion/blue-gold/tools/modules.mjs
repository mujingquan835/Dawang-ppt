// Look up a local design relationship without copying another customer's content.
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const load=file=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'))
export const definitions=load('modules.json')
function search(query){
 const group=Object.entries(definitions).filter(([key,[category,label]])=>!query||[key,category,label].includes(query))
 if(!query)return Object.entries(definitions).map(([key,[category,label,,object]])=>({key,category,label,object}))
 if(!fs.existsSync(path.join(root,'local/blocks.json'))||!fs.existsSync(path.join(root,'local/catalog.json')))return {mode:'original',message:'本地样本不可用。用当前材料独立构图。'}
 const cases=load('local/catalog.json').cases.filter(c=>c.state==='keep')
 const keys=new Set(group.map(([k])=>k))
 const results=[]
 for(const block of load('local/blocks.json')){
  const c=cases.find(c=>c.id===block.caseId)
  if(!c||!(keys.has(block.type)||c.id===query||block.key===query))continue
  const [category,label,guide,object]=definitions[block.type]
  const view={key:block.key,category,label,guide,object,example:c.label,task:c.readerTask,box:block.box,mode:block.data||object,preview:path.join(root,'local',c.preview)}
  if(!fs.existsSync(view.preview)||!fs.existsSync(path.join(root,'local',c.authored)))continue
  if(block.key===query){
    const a=load('local/'+c.authored).slides[0].elements
    // Geometry and typography only. Actual data, photos, graphic paths and text stay in the original case.
    view.parts=block.elements.map(part=>{
      const e=a.find(o=>o.id===part.id)
      return {...part,style:e.style,fit:e.fit,shape:e.shape}
    })
  }
  results.push(view)
 }
 return results.length?results:{mode:'original',message:'没有匹配案例。停止检索，按当前材料和编辑要求自主构图。'}
}
export function lookup(query=''){
 try{return search(query)}
 catch(error){
  if(error instanceof SyntaxError||['ENOENT','EACCES'].includes(error.code))
   return {mode:'original',message:'本地案例文件不完整。请直接用本次材料独立设计。'}
  throw error
 }
}
if(process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1])===fs.realpathSync(fileURLToPath(import.meta.url))) console.log(JSON.stringify(lookup(process.argv[2]||''),null,2))
