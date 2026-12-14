#!/usr/bin/env node
import {prepareMaterial} from '../src/fusion/authoring/prepare.mjs';
import {buildOutlineBaseline} from '../src/fusion/authoring/outline-baseline.mjs';
import {patchProject} from '../src/fusion/project/patch.mjs';
import {readAuthoringRules,writeRulesLock,SCENARIOS} from '../src/fusion/rules/index.mjs';
import {importPortableHtml} from "../src/fusion/portable/import.mjs";
import {stageMedia} from "../src/fusion/authoring/media.mjs";
import {makeHtml,publishHtml,checkProject} from "../src/fusion/authoring/pipeline.mjs";
import {fastBuildDeck} from "../src/fusion/authoring/fast-build.mjs";
import {exportProjectPptxHeadless} from "../src/fusion/export/pptx.mjs";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createAuthoredProject } from "../src/fusion/authoring/create-project.mjs";
import { importGoal } from "../src/fusion/project/import-goal.mjs";
import { loadProject, saveProject, hashFile } from "../src/fusion/project/store.mjs";
import { resolveSlideStyle } from "../src/fusion/styles/registry.mjs";
import { planContentSlide } from "../src/fusion/planning/plan-slide.mjs";
import { createLayoutMeasurer } from "../src/fusion/planning/measure-layout.mjs";
import { listAppearances, buildStyleOptions } from "../src/fusion/styles/options.mjs";
import { renderAppearanceGrid } from "../src/fusion/styles/appearance-grid.mjs";
import { renderProject } from "../src/fusion/scene/render-project.jsx";
import { createFusionServer } from "./fusion-preview.jsx";
import { measureProject } from "../src/fusion/qa/measure.mjs";
import { reviewKeyLines } from "../src/fusion/qa/key-lines.mjs";
import { reviewVisualDecisions } from "../src/fusion/qa/visual-decisions.mjs";
import { reviewRuleChecklist } from "../src/fusion/qa/rule-checklist.mjs";
import { ruleItems } from "../src/fusion/rules/items.mjs";
import { reviewRulesIndependently } from "../src/fusion/authoring/independent-review.mjs";
import { writeWireframes } from "../src/fusion/qa/wireframe.mjs";
import { checkOutline } from "../src/fusion/authoring/outline.mjs";
import { normalizeAndLintOutline, renderOutlinePlanMarkdown } from "../src/fusion/authoring/outline-normalizer.mjs";
const caller = process.env.INIT_CWD || process.cwd();
const absolute = (file) => path.resolve(caller, file);
function resolveBriefContents(brief, style) {
  const resolvedContents = brief.contentSlides.map((c) => {
    const v = structuredClone(c);
    for (const k of ["title", "explanation", "scope"]) if (v[k + "Ref"]) {
      const node = brief.contentNodes?.[v[k + "Ref"]];
      if (!node) throw new Error("Missing content node " + v[k + "Ref"]);
      v[k] = node.text;
    }
    for (const node of v.data?.nodes || []) if (node.contentRef) {
      const source = brief.contentNodes?.[node.contentRef];
      if (!source) throw new Error("Missing node content " + node.contentRef);
      node.label = source.text;
    }
    return v;
  });
  const contents = resolvedContents.flatMap((c) => {
    const images = c.data?.images || c.images || [];
    if (!style.media.onlyPrimary || images.length <= 1) return [c];
    if (style.media.multiImagePolicy !== "split") throw new Error("该家族的多照片处理尚需明确取舍；保留全部图片并询问，不自动拆页或删除。");
    if (brief.fixedPageCount || brief.pageCount) throw new Error("Moon-white requires photo page splitting, conflicting with fixed page count. Ask the user before changing page count.");
    return images.map((image, i) => ({ ...c, slideId: c.slideId + "/photo-" + (i + 1), title: c.title, data: { ...c.data, arrangement: "single", images: [image] }, imageSequence: { index: i + 1, total: images.length, sourceSlideId: c.slideId } }));
  });
  return contents;
}
function projectFromContents(brief, style, contents, slides) {
  const p = importGoal({ title: brief.title, audience: brief.audience, goal: brief.purpose, styleId: brief.styleId, slides });
  p.designChoice = { layoutEngine: "content-first", styleId: brief.styleId, sourceVariant: style.source.variant, originalTemplate: false };
  p.editorState.legacy.typography = { mode: "global", headingFont: "theme", bodyFont: "theme", monoFont: "theme" };
  p.contentPlan = { audience: brief.audience || "", purpose: brief.purpose || "", scenario: brief.scenario || "management-report", nodes: brief.contentNodes || {}, slides: contents.map((c, i) => ({ ...c, slideId: slides[i].slideId, requiredContentRefs: c.requiredContentRefs || [] })) };
  p.requirements.requiredMedia = brief.requiredMedia || [];
  p.requirements.fixedPageCount = brief.fixedPageCount || brief.pageCount || null;
  return p;
}
async function createPlannedProjectFromBrief(brief,{sourceDir=caller}={}) {
  if (!Array.isArray(brief.contentSlides) || !brief.contentSlides.length)
    throw new Error('新建需要 contentSlides 内容计划；原样模板请显式使用 render:goal。');
  if (!listAppearances().some(s=>s.id===brief.styleId))
    throw new Error('新建请选择 styles 中的可用外观；旧家族工程请使用 render:project。');
  const style=resolveSlideStyle({styleId:brief.styleId,appearance:brief.appearance}), contents=resolveBriefContents(brief,style);
  const measurer=await createLayoutMeasurer();
  const slides=[], reports=[];
  try {
    for(const content of contents) {
      if(content.pageType) throw new Error('该显式家族页型尚未迁入共享规划器；保留原工程并先确认迁移，不静默替换。');
      content.appearance=brief.appearance;
      content.typography=content.typography||brief.typography;
      for(const image of [...(content.data?.images || []),...(content.regions||[]).flatMap(r=>r.data?.images||[])]) {
        if(!image.src) throw new Error('图片缺失：'+image.mediaId+'；请补充素材或明确占位。');
        let source=image.src;
        if(!source.startsWith('data:')) {
          if(/^https?:/.test(source)) throw new Error('请先把图片归档到本地，再进行可离线验证的排版：'+image.mediaId);
          const file=source.startsWith('file:')?fileURLToPath(source):path.resolve(sourceDir,source);
          const mime=/\.png$/i.test(file)?'image/png':/\.webp$/i.test(file)?'image/webp':/\.gif$/i.test(file)?'image/gif':/\.svg$/i.test(file)?'image/svg+xml':'image/jpeg';
          source='data:'+mime+';base64,'+fs.readFileSync(file).toString('base64');
          image.src=file;
        }
        // Browser decoding applies EXIF orientation and ignores unverified supplied dimensions.
        Object.assign(image,await measurer.imageSize(source));
      }
      const result=await planContentSlide(content,style,{measurer});
      reports.push({slideId:content.slideId,ok:result.ok,candidates:result.candidates.map(({slide,...report})=>report),conflicts:result.conflicts});
      if(!result.ok) {
        const error=new Error(JSON.stringify({slideId:content.slideId,conflicts:result.conflicts}));
        error.planningReport=reports;throw error;
      }
      slides.push(result.slide);
    }
  } finally {await measurer.close();}
  const project=projectFromContents(brief,style,contents,slides);
  project.planningReport=reports;
  return project;
}
async function main(args = process.argv.slice(2)) {
  const [mode, input, output] = args;
  if(mode==='rules:checklist'){const r=ruleItems(input);const perItem=args.includes('--items');const units=perItem?r.items.map(i=>i.id):r.sections.map(x=>x.id);console.log(JSON.stringify({...r,sections:r.sections.map(x=>({...x,rules:r.items.filter(i=>i.section===x.id).map(i=>i.text)})),items:undefined,skeleton:{scenario:input,items:Object.fromEntries(units.map(id=>[id,{status:'',how:'',evidence:[{slideId:'',elementIds:[]}],reason:''}]))},note:perItem?'旧版逐条清单（v1 工程）。':'填入 contentPlan.ruleChecklist：每个章节一条。applied 写 how（这一章的要求在本稿怎么落实）与 evidence（指向实际 slideId/elementIds）；not-applicable/user-override 写 reason。sections[].rules 是该章原文要点，逐条读完再写。禁止卡片/矩形、禁止均分、统一圆角、场景配色、AI 配色这些被用户替换的条款按 Dawang 版式例外表（HS-01…HS-07）处理：所在章节照常记为 applied，在 how 里写其余要求怎么落实并引用 HS 编号，不要把整章记成 user-override。'},null,2));return;}
  if(mode==='outline:check'){if(!input)throw Error('outline:check <outline.json>');const file=absolute(input);console.log(JSON.stringify(checkOutline(JSON.parse(fs.readFileSync(file,'utf8')),{baseDir:path.dirname(file)}),null,2));return;}
  if(mode==='outline:lint'){
   if(!input)throw Error('Usage: outline:lint <outline.json> [--pack <material-pack.json>] [--base <base-outline.json>] [--md <outline-plan.md>] [--apply-upgrades] [--write [<out.json>]]');
   const file=absolute(input);
   const flag=name=>args.includes(name)?args[args.indexOf(name)+1]:undefined;
   const raw=JSON.parse(fs.readFileSync(file,'utf8'));
   const basePath=flag('--base')&&absolute(flag('--base'));
   const baseOutline=basePath?JSON.parse(fs.readFileSync(basePath,'utf8')):null;
   const {outline:normalized,report}=normalizeAndLintOutline(raw,{packFile:flag('--pack')&&absolute(flag('--pack')),baseDir:path.dirname(file),applyUpgrades:args.includes('--apply-upgrades'),baseOutline});
   const mdOut=flag('--md');
   let mdFile=null;
   if(mdOut){mdFile=absolute(mdOut);fs.mkdirSync(path.dirname(mdFile),{recursive:true});fs.writeFileSync(mdFile,renderOutlinePlanMarkdown(normalized,report));}
   const writeIdx=args.indexOf('--write');
   let writtenFile=null;
   if(writeIdx>=0 && !report.reportPlan?.blocked){const nextArg=args[writeIdx+1];writtenFile=nextArg&&!nextArg.startsWith('--')?absolute(nextArg):file;fs.mkdirSync(path.dirname(writtenFile),{recursive:true});fs.writeFileSync(writtenFile,JSON.stringify(normalized,null,2));}
   if(report.reportPlan?.blocked) process.exitCode=1;
   console.log(JSON.stringify({...report,...(mdFile?{mdFile}:{}),...(writtenFile?{writtenFile}:{})},null,2));
   return;
  }
  if(mode==='outline:baseline'){if(!input||!output)throw Error('outline:baseline <outline.json> <new-directory>');const file=absolute(input),dir=absolute(output),baselineFile=path.join(dir,'content-baseline.json'),scaffoldFile=path.join(dir,'authored-scaffold.json');if(fs.existsSync(baselineFile))throw Error('基线已存在：'+baselineFile+'；内容修订先审查来源，并在新目录生成新版本');const r=buildOutlineBaseline(JSON.parse(fs.readFileSync(file,'utf8')),{baseDir:path.dirname(file)});if(!r.ok){console.log(JSON.stringify({ok:false,issues:r.issues},null,2));process.exitCode=1;return;}fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(baselineFile,JSON.stringify(r.baseline,null,2));fs.writeFileSync(scaffoldFile,JSON.stringify(r.scaffold,null,2));console.log(JSON.stringify({ok:true,baselineFile,scaffoldFile,nodes:Object.keys(r.baseline.snapshot.nodes).length,relations:r.baseline.snapshot.relations.length,next:'复制 authored-scaffold.json 为同目录的 authored.json，填写页面、readerTask、regions 与规则清单后运行 make'},null,2));return;}
  if(mode==='wireframe'){if(!input||!output)throw Error('wireframe <authored.json|workspaceDir> <outDir>');const src=absolute(input);const project=fs.statSync(src).isDirectory()?loadProject(path.join(src,'deck-project.json')):createAuthoredProject(JSON.parse(fs.readFileSync(src,'utf8')));console.log(JSON.stringify({pages:await writeWireframes(project,absolute(output))},null,2));return;}
  if(mode==='review:rules'||mode==='review:kimi'){if(!input)throw Error('review:rules <workspaceDir> [--keep-packet <dir>]');const i=args.indexOf('--keep-packet'),p=args.indexOf('--prepare'),v=args.indexOf('--verdict');const r=await reviewRulesIndependently({workspaceDir:absolute(input),keepPacket:p>=0?absolute(args[p+1]):i<0?undefined:absolute(args[i+1]),full:args.includes('--full'),prepare:p>=0,verdict:v<0?undefined:absolute(args[v+1])});console.log(JSON.stringify(r,null,2));if(!r.ok)process.exitCode=1;return;}
  if(mode==='rules:list'){console.log(JSON.stringify(SCENARIOS.map(({id,zh})=>({id,name:zh})),null,2));return;}
  if(mode==='prepare'&&input&&path.extname(input).toLowerCase()==='.pptx'&&output){const {pptxToMarkdown}=await import('../src/fusion/authoring/pptx-source.mjs');const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'dawang-pptx-'));try{const c=await pptxToMarkdown(absolute(input),tmp);const i=args.indexOf('--scenario');console.log(JSON.stringify({convertedFrom:absolute(input),slides:c.slides,images:c.images,skippedImages:c.skippedImages,...prepareMaterial({inputFile:c.markdown,outDir:absolute(output),scenarioId:i<0?undefined:args[i+1]})},null,2));}finally{fs.rmSync(tmp,{recursive:true,force:true});}return;}
  if(mode==='prepare'){if(!input||!output)throw Error('prepare <material.pptx|html|json|md|txt> <new-directory> [--scenario id]');const i=args.indexOf('--scenario');console.log(JSON.stringify(prepareMaterial({inputFile:absolute(input),outDir:absolute(output),scenarioId:i<0?undefined:args[i+1]}),null,2));return;}
  if(mode==='ingest'){
   if(!input)throw Error('Usage: ingest <source...> <output-dir> | [source...] --out <output-dir> [--draft <path>] [--history <path>] [--note <text-or-path>]');
   const pyScript=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'ingest-folder.py');
   const res=spawnSync('python3',[pyScript,...args.slice(1)],{stdio:'inherit',env:{...process.env,DAWANG_CALLER_CWD:caller}});
   if(res.status!==0)process.exitCode=res.status??1;
   return;
  }
  if(mode==='fast:build'){
   if(!input||!output)throw Error('Usage: fast:build <outline.json|authored.json|deck-project.json> <output.html> [--depth fast|standard|fine] [--restore-base|--repair-draft] [--base <base-outline.json>] [--pptx <output.pptx>] [--preview <overview.png>] [--pack <material-pack.json>] [--merge-from <existing.html>] [--only <id1,id2>] [--palette <id>] [--font <bodyFont>] [--title-font <displayFont>] [--workspace <dir>]');
   const flag=name=>args.includes(name)?args[args.indexOf(name)+1]:undefined;
   if(args.includes('--merge-from') && (!flag('--merge-from') || flag('--merge-from').startsWith('--'))) throw Error('--merge-from 缺少底稿路径');
   if(args.includes('--base') && (!flag('--base') || flag('--base').startsWith('--'))) throw Error('--base 缺少原大纲路径');
   const onlyRaw=flag('--only');
   if(args.includes('--depth') && !flag('--depth')) throw Error('--depth 缺少制作深度');
   const r=await fastBuildDeck({
    depth:flag('--depth'),
    restoreBase:args.includes('--restore-base'),
    repairDraft:args.includes('--repair-draft'),
    baseFile:flag('--base')&&absolute(flag('--base')),
    inputFile:absolute(input),
    outFile:absolute(output),
    pptxFile:flag('--pptx')&&absolute(flag('--pptx')),
    previewFile:flag('--preview')&&absolute(flag('--preview')),
    packFile:flag('--pack')&&absolute(flag('--pack')),
    mergeFromHtml:flag('--merge-from')&&absolute(flag('--merge-from')),
    onlySlides:onlyRaw?onlyRaw.split(',').map(s=>s.trim()).filter(Boolean):null,
    palette:flag('--palette')||null,
    header:flag('--header')||'tag',
    footer:flag('--footer'),
    fontFamily:flag('--font')||'Source Han Sans SC',
    displayFamily:flag('--title-font')||'YouSheBiaoTiHei',
    workspaceDir:flag('--workspace')&&absolute(flag('--workspace'))
   });
   if(r.outlineLint){
    if(!r.outlineLint.baseComparison) console.error('未提供 --base，未核对原稿。');
    for(const warning of r.outlineLint.warnings){
     if(warning.code.startsWith('plan-')) console.error('['+warning.page+'] '+warning.message);
     if(warning.code.startsWith('base-') || warning.code==='locked-copy-modified') console.error(warning.message);
    }
   }
   if(!r.ok){console.error(r.error);process.exitCode=1;}
   console.log(JSON.stringify(r,null,2));
   return;
  }
  if(['make','publish:html','check'].includes(mode)){
   const flag=name=>args.includes(name)?args[args.indexOf(name)+1]:undefined;
   const screenshots=flag('--screenshots')&&absolute(flag('--screenshots'));
   let r;if(mode==='make'){if(!output)throw Error('make requires output.html');r=await makeHtml({inputFile:absolute(input),outFile:absolute(output),workspaceDir:flag('--workspace')&&absolute(flag('--workspace')),screenshots});}
   else if(mode==='publish:html'){if(!output)throw Error('publish:html requires output.html');r=await publishHtml({workspaceDir:absolute(input),outFile:absolute(output),reviewDraftFile:flag('--review-draft')&&absolute(flag('--review-draft')),screenshots});}
   else r=await checkProject({workspaceDir:absolute(input),slideIds:flag('--slides')?.split(','),screenshots:flag('--screenshots')&&absolute(flag('--screenshots'))});
   console.log(JSON.stringify(args.includes('--summary')?{ok:r.ok,releaseStatus:r.releaseStatus,reviewDraftFile:r.reviewDraftFile,decided:r.decided,drafted:r.drafted,issues:r.issues,warnings:r.warnings,contentReview:r.contentReview,visualReview:r.visualReview,ruleReview:r.ruleReview,independentReview:r.independentReview,workspaceDir:r.workspaceDir,outFile:r.outFile,revision:r.revision,phases:r.phases,durationMs:r.durationMs,reportFile:path.join(r.workspaceDir,'run.json'),screenshots}:r));if(!r.ok)process.exitCode=1;return;
  }
  if(mode==='import:html'){const i=args.indexOf('--expected-revision'),r=importPortableHtml(absolute(input),absolute(output),{expectedRevision:i<0?undefined:args[i+1]});console.log(JSON.stringify(r));if(!r.ok)process.exitCode=1;return;}
  if(mode==='patch:project'){const result=patchProject(absolute(input),JSON.parse(fs.readFileSync(absolute(output),'utf8')));console.log(JSON.stringify(result));if(!result.ok)process.exitCode=1;return;}
  if(mode==='rules:read') {const docs=args.flatMap((v,i)=>v==='--format'?[args[i+1]]:[]);console.log(JSON.stringify(readAuthoringRules({scenarioId:input,designDoc:args.includes('--design')?args[args.indexOf('--design')+1]:undefined,formatDocs:docs,allowDrift:args.includes('--allow-drift'),includeReplaced:args.includes('--full')}),null,2));return;}
  if(mode==='rules:lock') {const flag=name=>args.includes(name)?args[args.indexOf(name)+1]:undefined;console.log(JSON.stringify(writeRulesLock({root:flag('--root')&&absolute(flag('--root')),label:flag('--label')}),null,2));return;}
  if(mode==='text:measure') {const m=await createLayoutMeasurer();try{const i=args.indexOf('--project'),p=i<0?null:loadProject(path.join(absolute(args[i+1]),'deck-project.json'));const specs=JSON.parse(fs.readFileSync(absolute(input),'utf8'));const results=[];for(const spec of specs)results.push(...await m.texts([spec],p?resolveSlideStyle(p.slides.find(s=>s.slideId===spec.slideId)||p.slides[0],p):undefined));console.log(JSON.stringify(results,null,2));}finally{await m.close();}return;}
  if (mode === "styles") { console.log(JSON.stringify(listAppearances(),null,2)); return; }
  if (mode === "styles:grid") {
    if (!input || !output) throw new Error('Usage: styles:grid <scenario> <output.html>');
    const options=buildStyleOptions({primary:input});
    const file=absolute(output);fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,renderAppearanceGrid(options));
    fs.writeFileSync(file.replace(/\.html$/i,'')+'.json',JSON.stringify(options,null,2));
    console.log(JSON.stringify({file,options}));return;
  }
  if (!input) throw new Error("Usage: dawang <ingest|fast:build|outline:check|outline:baseline|make|review:rules|publish:html|patch:project|rules:read|rules:checklist|render:authored|render:brief|render:project|preview:start|export:pptx|export:pdf|qa:project> <file-or-project-directory> [output.html|output.pptx|port]");
  if (["render:authored", "render:brief", "render:project"].includes(mode)) {
    if (!output) throw new Error("Output HTML path required");
    const file = absolute(input), outFile = absolute(output), dir2 = path.dirname(outFile), pf2 = path.join(dir2, "deck-project.json");
    if (mode === "render:project") {
      let p2 = loadProject(file);
      if (file !== pf2) {
        if (fs.existsSync(pf2)) throw new Error("Output project exists; refusing to overwrite edits");
        p2 = stageMedia(p2, path.dirname(file), dir2);
        p2 = saveProject(pf2, p2, null).project;
      }
      renderProject(p2, outFile);
      console.log(JSON.stringify({ outFile, projectFile: pf2, revision: p2.revision }));
      return;
    }
    if (fs.existsSync(pf2)) throw new Error("Project already exists. Re-render saved ProjectV2 instead of importing the initial goal over edits.");
    const source = JSON.parse(fs.readFileSync(file, "utf8"));
    let project;
    if (mode === "render:authored") project = createAuthoredProject(source);
    else project = await createPlannedProjectFromBrief(source, {sourceDir:path.dirname(file)});
    if (mode === "render:authored") project.sources.entries.push({ sourceId: "authored-input:" + hashFile(file), kind: "authored-input", source: file, sha256: hashFile(file) });
    else project.sources.entries[0] = { sourceId: "goal", kind: "input", source: file, sha256: hashFile(file) };
    project = stageMedia(project, path.dirname(file), dir2);
    const result = saveProject(pf2, project, null);
    if (!result.ok) throw new Error(JSON.stringify(result));
    renderProject(result.project, outFile);
    console.log(JSON.stringify({ outFile, projectFile: pf2, revision: result.revision }));
    return;
  }
  const dir = absolute(input), pf = path.join(dir, "deck-project.json");
  if(!fs.existsSync(pf))throw Error('Preview/export needs the internal workspace containing deck-project.json, not the delivery HTML directory. Use workspaceDir from make/publish:html.');
  const p = loadProject(pf);
  renderProject(p, path.join(dir, "index.html"));
  if (mode === "preview:start") {
    const server2 = await createFusionServer({ dir, port: output===undefined?0:Number(output) });
    console.log(`Dawang-PPT http://127.0.0.1:${server2.address().port}/index.html`);
    return;
  }
  if (mode === "export:pptx") {
    const exportsDir = path.join(dir, "exports");
    fs.mkdirSync(exportsDir, { recursive: true });
    const targetFile = output ? absolute(output) : path.join(exportsDir, "presentation.pptx");
    const report = await exportProjectPptxHeadless(p, { fileName: targetFile, baseDir: dir, title: p.requirements.title });
    console.log(JSON.stringify({ ok: true, mode: "ir-headless", revision: p.revision, file: targetFile, report }));
    return;
  }
  const server = await createFusionServer({ dir });
  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    if (mode === "qa:project") {
      const qa = await measureProject(origin + "/index.html", p), content = reviewKeyLines(p), visual = reviewVisualDecisions(p), rules = reviewRuleChecklist(p);
      if (content.issues.length || visual.issues.length || rules.issues.length) qa.ok = false;
      qa.contentReview = content.review;
      qa.visualReview = visual.review;
      qa.ruleReview = rules.review;
      fs.writeFileSync(path.join(dir, "qa-report.json"), JSON.stringify(qa, null, 2));
      console.log(JSON.stringify({ ok: qa.ok, pages: qa.pages.length, issues: [...qa.pages.flatMap((p2) => p2.issues), ...content.issues, ...visual.issues, ...rules.issues], warnings: [...qa.pages.flatMap((p2) => (p2.warnings || []).map((w) => ({ slideId: p2.slideId, ...w }))), ...content.warnings, ...visual.warnings, ...rules.warnings], contentReview: content.review, visualReview: visual.review, ruleReview: rules.review, aestheticAcceptance: qa.aestheticAcceptance }));
      if (!qa.ok) process.exitCode = 1;
    } else if (["export:pptx", "export:pdf"].includes(mode)) {
      const response = await fetch(origin + (mode === "export:pdf" ? "/api/export-pdf" : "/api/export-editable-pptx"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ expectedRevision: p.revision }) });
      const result = await response.json();
      if (!result.ok) throw new Error(JSON.stringify(result.issues));
      const file = path.join(dir, "exports", result.downloadName);
      if (output) fs.copyFileSync(file, absolute(output));
      console.log(JSON.stringify({ ...result, file: output ? absolute(output) : file }));
    } else throw new Error("Unknown command " + mode);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
if (process.argv[1] === import.meta.filename) main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
export {
  createPlannedProjectFromBrief,
  resolveBriefContents, projectFromContents, main
};
