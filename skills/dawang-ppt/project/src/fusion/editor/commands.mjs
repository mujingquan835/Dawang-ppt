import { boundMetrics, metricDraft, updateMetrics } from './metric-data.mjs';
import { splitValUnitText } from './semantic-sync.mjs';
import { metricField } from '../authoring/metric-fields.mjs';
import { boundBar, updateBar } from './bar-data.mjs';
import { updateTable, boundTable } from "./table-data.mjs";
import { boundLineChart } from './chart-selection.mjs';
import { guardChartGeometry } from './chart-view.mjs';
import { reviewCopy, copyLocked } from './chart-review.mjs';
import { updateChart, updateChartView } from './chart-data.mjs';
import { hasPageDesignContract } from '../authoring/content-model.mjs';
import {validImageCrop} from '../scene/image-crop.mjs';
import { validateTextRuns, runsText } from '../authoring/text-runs.mjs';
import { clone, revision } from "../project/schema.mjs";
import { layoutObject, deriveSlideElements } from "../objects/index.mjs";
import { resolveStyle, resolveSlideStyle } from "../styles/registry.mjs";
import { syncCompositionTextState } from "../scene/model.mjs";
import { changeSlideAppearance } from "../styles/appearance.mjs";
import { applyPaletteToProject } from "./palette-switch.mjs";
import {
  syncTextEditAcrossSlide,
  syncImageEditAcrossSlide,
  extractUserInsertedElements,
  stripUserInsertedElements,
} from "./semantic-sync.mjs";
const boundsValid = (b) => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) && b[2] > 0 && b[3] > 0;
function applyEditCommand(project, command) {
  const p = clone(project);
  if (command.type === "switch-palette") {
    // Whole-deck changes use the existing full snapshot history format.
    const before = clone(project);
    delete before.editorState.history;
    delete before.editorState.redo;
    const info = applyPaletteToProject(p, command.paletteId);
    p.editorState.history.push(before);
    if (p.editorState.history.length > 80) p.editorState.history.shift();
    p.editorState.redo = [];
    p.revision = revision();
    syncCompositionTextState(p);
    return { ok: true, project: p, ...info };
  }
  if (command.type === "add-slide" || command.type === "duplicate-slide") {
    if (copyLocked(p, {})) return {ok:false, conflicts:[{kind:"locked-copy",message:"原稿已锁定，不能新增页面"}]};
    const afterIdx = command.afterSlideId
      ? p.slides.findIndex((x) => x.slideId === command.afterSlideId)
      : p.slides.length - 1;
    const insertAt = afterIdx >= 0 ? afterIdx + 1 : p.slides.length;
    const newId = command.newSlideId || `slide-${revision().slice(0, 8)}`;
    let newSlide;
    if (command.type === "duplicate-slide") {
      const src = p.slides.find((x) => x.slideId === command.slideId);
      if (!src) return { ok: false, conflicts: [{ kind: "missing-slide" }] };
      newSlide = clone(src);
      newSlide.slideId = newId;
      newSlide.label = (src.label || src.title || "页面") + " 副本";
    } else {
      const bg = p.designChoice?.appearance?.palette?.bg || "#FFFFFF";
      const accent = p.designChoice?.appearance?.palette?.primary || p.designChoice?.appearance?.palette?.accent || "#23338B";
      const ink = p.designChoice?.appearance?.palette?.ink || "#14213D";
      newSlide = {
        slideId: newId,
        mode: "composition",
        styleId: p.slides[0]?.styleId || p.designChoice?.styleId || "authored/custom",
        authoring: clone(p.slides[0]?.authoring || { engine: "dawang-authored-v1" }),
        label: "新建空白页",
        objects: [],
        elements: [
          { id: `${newId}-bg`, type: "shape", bounds: [0, 0, 1920, 1080], style: { fill: bg } },
          { id: `${newId}-title`, type: "text", text: "双击输入本页核心结论标题", bounds: [96, 80, 1728, 72], style: { fontFamily: "Source Han Sans SC", fontSize: 44, fontWeight: 900, color: ink, lineHeight: 1.2 } },
          { id: `${newId}-rule`, type: "shape", bounds: [96, 166, 120, 5], style: { fill: accent, radius: 3 } },
          { id: `${newId}-body`, type: "text", text: "双击编辑正文内容，或使用顶部工具栏插入文本框、色块与图片。", bounds: [96, 220, 1728, 120], style: { fontFamily: "Source Han Sans SC", fontSize: 24, fontWeight: 300, color: ink, lineHeight: 1.5 } },
        ],
      };
    }
    p.slides.splice(insertAt, 0, newSlide);
    const baseOrder = p.editorState?.slideOrder?.length ? [...p.editorState.slideOrder] : p.slides.filter((x) => x.slideId !== newId).map((x) => x.slideId);
    const orderIdx = command.afterSlideId ? baseOrder.indexOf(command.afterSlideId) : baseOrder.length - 1;
    baseOrder.splice(orderIdx >= 0 ? orderIdx + 1 : baseOrder.length, 0, newId);
    p.editorState = p.editorState || {};
    p.editorState.slideOrder = baseOrder;
    p.revision = revision();
    command.newSlideId = newId;
    return { ok: true, project: p, newSlideId: newId };
  }
  const s = p.slides.find((s2) => s2.slideId === command.slideId);
  if (!s) return { ok: false, conflicts: [{ kind: "missing-slide" }] };
  if (s.mode !== "composition") return { ok: false, conflicts: [{ kind: "use-original-template-controls" }] };
  const style = resolveSlideStyle(s, p);
  const o = s.objects?.find((o2) => o2.objectId === command.objectId) || s.objects?.find((o2) => command.elementId?.startsWith(o2.objectId + "/"));
  const e = deriveSlideElements(s, style).find((e2) => e2.id === command.elementId);
  const beforeSlide = clone(s), beforeNodes = clone(p.contentPlan.nodes), beforeEdits = p.sources.userEdits.length;
  try {
    let chartRegion, reviewPlan;
    if (copyLocked(p,s) && ['text','text-runs','semantic','replace-slide-composition',
      'add-element','add-elements','duplicate-element','delete-element','batch-delete','batch-duplicate'].includes(command.type))
      throw Error('原稿已锁定，不能修改文案或增删内容');
    if (['batch-geometry','geometry'].includes(command.type) && s.semanticPage?.lineChart) {
      command = clone(command);
      guardChartGeometry(p, s, command);
    }
    if (e && ['text','text-runs'].includes(command.type) && boundMetrics(p,s,s.elements)?.ids.has(e.id)) {
      const key=metricField(e.id,s.elements,s.semanticPage);
      if (!key || command.type==='text-runs') throw Error('请双击指标卡编辑数据，内部编辑可调整样式');
      if (e.runs && !command.resetRuns) throw Error('请通过数据面板修改富文本');
      const draft=metricDraft(s.semanticPage.data);
      const row=draft.rows[key.index];
      if (key.field==='label') row[0]=String(command.text??'');
      else {
        const {value,unit}=splitValUnitText(command.text);
        row[1]=value;
        row[2]=unit;
      }
      command={type:'metric-data',slideId:s.slideId,...draft};
    }
    if (["metric-data","metric-review","bar-data","bar-review","table-data","table-review"].includes(command.type)) {
      const plan = p.contentPlan.slides.find(page=>page.slideId===s.slideId);
      const previous = clone(plan);
      (command.type.startsWith('metric-') ? updateMetrics : command.type.startsWith('bar-') ? updateBar : updateTable)(p,s,command);
      reviewPlan = {previous,current:clone(plan)};
    } else if (command.type === "chart-review") {
      const plan = p.contentPlan.slides.find(page=>page.slideId===s.slideId);
      const previous = clone(plan);
      reviewCopy(p,s,command);
      reviewPlan = {previous,current:clone(plan)};
    } else if (command.type === "chart-view") {
      updateChartView(p, s, command);
    } else if (command.type === "chart-data") {
      chartRegion = updateChart(p, s, command);
    } else if (command.type === "batch-geometry") {
      const updates = Array.isArray(command.updates) ? command.updates : [];
      for (const u of updates) {
        if (!boundsValid(u.bounds)) continue;
        const base = s.elements.find((x) => x.id === u.elementId);
        if (base) { base.bounds = clone(u.bounds); base.manualBounds = true; }
      }
    } else if (command.type === "batch-duplicate") {
      const ids = Array.isArray(command.elementIds) ? command.elementIds : [];
      const dx = command.dx ?? 24, dy = command.dy ?? 24;
      const newIds = [];
      const groupMap = new Map();
      let topLayer = Math.max(0, ...(s.elements || []).map((t) => t.layer || 0), ...(s.objects || []).map((t) => t.layer || 0));
      for (const id of ids) {
        const srcEl = (s.elements || []).find((x) => x.id === id);
        if (!srcEl) continue;
        const copy = clone(srcEl);
        delete copy.parentId;
        delete copy.contentRef;
        delete copy.sourceContentRef;
        if (srcEl.groupId) {
          if (!groupMap.has(srcEl.groupId)) groupMap.set(srcEl.groupId, `grp-${revision().slice(0, 8)}`);
          copy.groupId = groupMap.get(srcEl.groupId);
        }
        copy.id = `user-${copy.type}-${revision().slice(0, 8)}`;
        copy.bounds = [
          Math.min(1920 - copy.bounds[2], Math.max(0, copy.bounds[0] + dx)),
          Math.min(1080 - copy.bounds[3], Math.max(0, copy.bounds[1] + dy)),
          copy.bounds[2],
          copy.bounds[3],
        ];
        copy.layer = ++topLayer;
        s.elements.push(copy);
        newIds.push(copy.id);
      }
      command.newElementIds = newIds;
    } else if (command.type === "batch-delete") {
      const drop = new Set(Array.isArray(command.elementIds) ? command.elementIds : []);
      s.elements = (s.elements || []).filter((x) => !drop.has(x.id));
    } else if (command.type === "slide-bg") {
      s.elements = s.elements || [];
      const bgEl = s.elements.find((x) => x.type === "shape" && Array.isArray(x.bounds) && x.bounds[0] <= 2 && x.bounds[1] <= 2 && x.bounds[2] >= 1916 && x.bounds[3] >= 1076);
      if (bgEl) {
        bgEl.style = { ...(bgEl.style || {}), fill: command.fill };
      } else {
        const minLayer = Math.min(0, ...s.elements.map((t) => t.layer || 0)) - 1;
        s.elements.unshift({ id: `${s.slideId}-custom-bg`, type: "shape", bounds: [0, 0, 1920, 1080], layer: minLayer, style: { fill: command.fill } });
      }
    } else if (command.type === "duplicate-element") {
      if (!e) return { ok: false, conflicts: [{ kind: "missing-element" }] };
      const copy = clone(s.elements.find((x) => x.id === e.id) || e);
      delete copy.parentId;
      delete copy.contentRef;
      delete copy.sourceContentRef;
      copy.id = `user-${copy.type}-${revision().slice(0, 8)}`;
      const dx = command.dx ?? 24, dy = command.dy ?? 24;
      copy.bounds = [
        Math.min(1920 - copy.bounds[2], Math.max(0, copy.bounds[0] + dx)),
        Math.min(1080 - copy.bounds[3], Math.max(0, copy.bounds[1] + dy)),
        copy.bounds[2],
        copy.bounds[3],
      ];
      const targets = [...(s.elements || []), ...(s.objects || [])];
      copy.layer = Math.max(0, ...targets.map((t) => t.layer || 0)) + 1;
      s.elements = s.elements || [];
      s.elements.push(copy);
      command.elementId = copy.id;
    } else if (command.type === "appearance") {
      delete s.appearance;
      Object.assign(s, changeSlideAppearance(s, style, resolveStyle(command.styleId)));
    } else if (command.type === "semantic") {
      if (!o) throw new Error("Object missing");
      const candidate = { ...o, ...command.relationships !== void 0 ? { relationshipPolicy: "explicit" } : {}, data: clone(command.data), relationships: clone(command.relationships ?? o.relationships) };
      const nextElements = layoutObject(candidate, style), ids = new Set(nextElements.map((e2) => e2.id));
      const orphan = Object.keys(o.overrides || {}).filter((id) => !ids.has(id));
      if (orphan.length && !command.confirmDiscardOverrides) return { ok: false, conflicts: orphan.map((id) => ({ kind: "override-orphan", elementId: id, message: "结构修改将移除已手工调整的元素；需要明确取舍。" })) };
      for (const id of orphan) delete candidate.overrides[id];
      Object.assign(o, candidate);
      o.nodeIds = (o.data.nodes || []).map((n) => n.nodeId);
    } else if (command.type === "object-geometry") {
      if (!o || !boundsValid(command.bounds)) throw new Error("Invalid object bounds");
      if (o.layoutVersion === 3 && command.bounds[3] < Math.max(...o.data.measuredNodes.map(n => n.bounds[1]+n.bounds[3]))) throw new Error('流程组高度低于文字实测下限，请保留可读高度或重新排版');
      if(o.layoutVersion===4&&o.kind==='timeline'&&command.bounds[3]<o.data.measuredTimeline.headerH+o.data.measuredTimeline.rows.reduce((a,b)=>a+b,0))throw new Error('时间轴高度低于文字实测下限，请保留可读高度或重新排版');
      const old = o.bounds, next = command.bounds;
      for (const over of Object.values(o.overrides || {})) if (over.bounds) {
        const b = over.bounds;
        over.bounds = [next[0] + (b[0] - old[0]) * next[2] / old[2], next[1] + (b[1] - old[1]) * next[3] / old[3], b[2] * next[2] / old[2], b[3] * next[3] / old[3]];
      }
      o.bounds = clone(next);
    } else if (command.type === "layer") {
      const targets = [...(s.elements || []).filter((e2) => !e2.parentId), ...s.objects || []];
      const target = o || s.elements.find((e2) => e2.id === command.elementId);
      if (!target) throw new Error("Layer target missing");
      target.layer = command.direction === "front" ? Math.max(0, ...targets.map((t) => t.layer || 0)) + 1 : Math.min(0, ...targets.map((t) => t.layer || 0)) - 1;
    } else if (command.type === "switch-layout") {
      const variants = Array.isArray(s.layoutVariants) ? s.layoutVariants : [];
      const next = variants.find((v) => v.id === command.layoutId);
      if (!next || !Array.isArray(next.elements)) throw new Error("未找到目标版式：" + command.layoutId);
      const userEls = extractUserInsertedElements(s.elements);
      // Save current edits back to current active variant so switching back preserves user tweaks
      const curId = s.activeLayoutId || variants[0]?.id;
      const curVariant = variants.find((v) => v.id === curId);
      if (curVariant) curVariant.elements = clone(stripUserInsertedElements(s.elements));
      s.elements = [...clone(stripUserInsertedElements(next.elements)), ...clone(userEls)];
      s.activeLayoutId = next.id;
      if (s.semanticPage) {
        if (next.id === "dark-spotlight") s.semanticPage.stage = "dark";
        else if (curId === "dark-spotlight") delete s.semanticPage.stage;
      }
      command.layoutName = next.name || next.id;
    } else if (command.type === "replace-slide-composition") {
      if (!Array.isArray(command.elements) || !command.elements.length) throw new Error("重排结果为空");
      const userEls = extractUserInsertedElements(s.elements);
      s.elements = [...clone(command.elements), ...clone(userEls)];
      if (Array.isArray(command.layoutVariants) && command.layoutVariants.length) {
        s.layoutVariants = clone(command.layoutVariants);
      }
      s.activeLayoutId = command.activeLayoutId || "classic";
      if (command.semanticPage) {
        s.semanticPage = clone(command.semanticPage);
      }
      if (command.headlineText && p.contentPlan?.nodes?.[`${s.slideId}:title`]) {
        p.contentPlan.nodes[`${s.slideId}:title`].text = String(command.headlineText);
      }
    } else if (command.type === "add-elements") {
      const incoming = Array.isArray(command.elements) ? command.elements : [];
      if (!incoming.length) throw new Error("No elements to add");
      let topLayer = Math.max(0, ...(s.elements || []).map((t) => t.layer || 0), ...(s.objects || []).map((t) => t.layer || 0));
      const newIds = [];
      const grpId = command.groupId || (incoming.length > 1 ? `grp-${revision().slice(0, 8)}` : undefined);
      s.elements = s.elements || [];
      const existingIds = new Set(s.elements.map((x) => x.id));
      for (const rawEl of incoming) {
        const el = clone(rawEl || {});
        if (!el.type || !boundsValid(el.bounds)) continue;
        let eid = el.id || `ui-${el.type}-${revision().slice(0, 8)}`;
        while (existingIds.has(eid)) eid = `${eid}-${revision().slice(0, 4)}`;
        existingIds.add(eid);
        el.id = eid;
        if (grpId && !el.groupId) el.groupId = grpId;
        el.layer = ++topLayer;
        s.elements.push(el);
        newIds.push(eid);
      }
      command.newElementIds = newIds;
    } else if (command.type === "add-element") {
      const el = clone(command.element || {});
      if (!el.type || !boundsValid(el.bounds)) throw new Error("Invalid element to add");
      el.id = el.id || `user-${el.type}-${revision().slice(0, 8)}`;
      if (el.type === "image" && el.src) {
        let media = p.media.entries.find((m) => m.src === el.src);
        if (!media) {
          media = { mediaId: "upload/" + revision(), src: el.src, kind: "user-image" };
          p.media.entries.push(media);
        }
        el.mediaRef = media.mediaId;
        delete el.src;
      }
      const targets = [...(s.elements || []), ...(s.objects || [])];
      el.layer = Math.max(0, ...targets.map((t) => t.layer || 0)) + 1;
      s.elements = s.elements || [];
      s.elements.push(el);
      command.elementId = el.id;
    } else if (command.type === "delete-element") {
      if (o && command.objectId) {
        s.objects = (s.objects || []).filter((x) => x.objectId !== o.objectId);
      } else {
        const beforeLen = (s.elements || []).length;
        s.elements = (s.elements || []).filter((x) => x.id !== command.elementId);
        if (s.elements.length === beforeLen) throw new Error("无法删除该组合内子元素，请切换为整组删除");
      }
    } else {
      if (!e) return { ok: false, conflicts: [{ kind: "missing-element" }] };
      const base = s.elements.find((x) => x.id === e.id);
      const target = base || (o.overrides[e.id] = o.overrides[e.id] || {});
      if (command.type === "text" || command.type === "text-runs") {
        if (e.type !== 'text') throw new Error('Text command requires a text element');
        if (command.type === 'text' && e.runs && command.resetRuns !== true) return {ok:false,conflicts:[{kind:'rich-text-reset-required',elementId:e.id}]};
        const oldText = e.runs ? runsText(e.runs) : String(e.text ?? '');
        let text=String(command.text??'');
        if(command.type==='text-runs'){
          const issues=validateTextRuns(command.runs);
          if(issues.length)throw new Error(issues.join('\n'));
          target.runs=clone(command.runs);text=runsText(command.runs);
        }else delete target.runs;
        target.text=text;
        if (hasPageDesignContract(p)) {
          const pagePlan = p.contentPlan.slides?.find(page => page.slideId === s.slideId);
          const refs = (pagePlan?.regions || []).flatMap(region => (region.bindings || []).filter(binding => binding.elementIds?.includes(e.id)).map(binding => binding.ref));
          s.semanticDirtyRefs = [...new Set([...(s.semanticDirtyRefs || []), ...refs])];
        }
        if (e.contentRef) {
          const old = p.contentPlan.nodes[e.contentRef];
          const id = command.global ? e.contentRef : `edit:${s.slideId}:${e.id}`;
          p.contentPlan.nodes[id] = { ...clone(old || {}), text, kind: "user-edit", sourceRef: old?.sourceRef || e.contentRef };
          if (hasPageDesignContract(p) && !command.global) p.contentPlan.nodes[id].importance = 'optional';
          target.sourceContentRef = e.sourceContentRef || e.contentRef;
          target.contentRef = id;
        } else if (e.dataPath && o) {
          let node = o.data;
          for (const key of e.dataPath.slice(0, -1)) node = node[key];
          node[e.dataPath.at(-1)] = text;
        } else target.text = text;
        // Internal text edits are display overrides. Never feed a month or a
        // legend back through the generic semantic string replacement.
        if (boundBar(p,s,s.elements)?.marks.has(e.id))
          throw Error("请双击柱状图修改源数据，内部编辑可调整样式");
        if (boundTable(p,s,s.elements)?.frame.tableGrid.cells.flat().includes(e.id))
          throw Error("请双击表格修改源数据，内部编辑可调整样式");
        if (boundLineChart(p, s, s.elements)?.ids.has(e.id)) {
          for (const v of s.layoutVariants || []) {
            const label = v.elements.find(item => item.id === e.id);
            if (!label) continue;
            label.text = text;
            if (target.runs) label.runs = clone(target.runs);
            else delete label.runs;
          }
        } else syncTextEditAcrossSlide(s, e.id, oldText, text);
      } else if (command.type === "image") {
        if (e.type !== 'image') throw new Error('Image command requires an image');
        const oldSrc = e.src || e.mediaRef || '';
        if ('crop' in command) {
          if(command.crop===null)delete target.crop;
          else if(!validImageCrop(command.crop))throw new Error('Invalid image crop');
          else target.crop=clone(command.crop);
        }
        if(command.bounds){if(!boundsValid(command.bounds))throw new Error('Invalid crop bounds');target.bounds=clone(command.bounds);}
        if (!command.src) throw new Error("Image source required");
        let media = p.media.entries.find((m) => m.src === command.src);
        if (!media) {
          media = { mediaId: "upload/" + revision(), src: command.src, kind: "user-image" };
          p.media.entries.push(media);
        }
        target.sourceMediaRef = e.sourceMediaRef || e.mediaRef;
        target.src = void 0;
        target.mediaRef = media.mediaId;
        if (command.fit) target.fit = command.fit;
        if (command.focal) target.focal = command.focal;
        syncImageEditAcrossSlide(s, e.id, oldSrc, {
          src: command.src,
          mediaRef: media.mediaId,
          ...('crop' in command ? { crop: command.crop } : {}),
          ...(command.fit ? { fit: command.fit } : {}),
          ...(command.focal ? { focal: command.focal } : {}),
        });
      } else if (command.type === "geometry") {
        if (e.relationshipId) throw new Error("连接线位置由端点决定；请移动节点或整个关系组，避免连接脱离");
        if (!boundsValid(command.bounds)) throw new Error("Invalid element bounds");
        target.bounds = clone(command.bounds);
        target.manualBounds = true;
      } else if (command.type === "style") {
        target.style = { ...target.style || e.style, ...command.style };
        target.manualStyle = { ...target.manualStyle, ...command.style };
        if (e.type === 'text' && command.textScope === 'all-runs' && e.runs) {
          const patch = Object.fromEntries(Object.entries(command.style).filter(([key]) => ['color','fontFamily','fontSize','fontWeight','fontStyle','textDecoration','letterSpacing'].includes(key)));
          const runs = e.runs.map(run => ({...clone(run), style:{...run.style,...patch}}));
          const issues = validateTextRuns(runs);
          if (issues.length) throw new Error(issues.join('\n'));
          target.runs = runs;
        }
      }
      else throw new Error("Unsupported command " + command.type);
    }
    const result = deriveSlideElements(s, resolveSlideStyle(s, p));
    if (result.some((e2) => !e2.bounds.every(Number.isFinite))) throw new Error("Invalid derived bounds");
    p.sources.userEdits.push({ slideId: s.slideId, elementId: command.elementId, objectId: o?.objectId, type: command.type });
    const changedNodes = Object.keys({ ...beforeNodes, ...p.contentPlan.nodes }).filter((id) => JSON.stringify(beforeNodes[id]) !== JSON.stringify(p.contentPlan.nodes[id]));
    p.editorState.history.push({ kind: "edit-patch-v1", ...(reviewPlan ? {reviewPlan} : {}), ...(chartRegion ? { chartRegion } : {}), slideId: s.slideId, before: { slide: beforeSlide, nodes: Object.fromEntries(changedNodes.map((id) => [id, beforeNodes[id] ?? null])), editCount: beforeEdits }, after: { slide: clone(s), nodes: Object.fromEntries(changedNodes.map((id) => [id, p.contentPlan.nodes[id] ?? null])), editCount: p.sources.userEdits.length }, userEdit: clone(p.sources.userEdits.at(-1)) });
    if (p.editorState.history.length > 80) p.editorState.history.shift();
    p.editorState.redo = [];
    p.revision = revision();
    syncCompositionTextState(p);
    return { ok: true, project: p, ...(command.layoutName ? { layoutName: command.layoutName } : {}) };
  } catch (error) {
    return { ok: false, conflicts: [{ kind: "layout", message: error.message }] };
  }
}
function restorePatch(p, record, direction) {
  const value = record[direction];
  if (record.reviewPlan) {
    const index=p.contentPlan.slides.findIndex(s=>s.slideId===record.slideId);
    p.contentPlan.slides[index]=clone(record.reviewPlan[direction==='before'?'previous':'current']);
  }
  if (record.chartRegion) {
    const regions = p.contentPlan.slides.find(s => s.slideId === record.slideId).regions;
    regions[regions.findIndex(r => r.zoneId === 'lineChart')] = clone(record.chartRegion[direction === 'before' ? 'previous' : 'current']);
  }
  p.slides[p.slides.findIndex((s) => s.slideId === record.slideId)] = clone(value.slide);
  for (const [id, node] of Object.entries(value.nodes)) {
    if (node === null) delete p.contentPlan.nodes[id];
    else p.contentPlan.nodes[id] = clone(node);
  }
  if (direction === "before") p.sources.userEdits.length = value.editCount;
  else {
    p.sources.userEdits.length = record.before.editCount;
    p.sources.userEdits.push(clone(record.userEdit));
  }
  p.revision = revision();
  return syncCompositionTextState(p);
}
function undoProject(project) {
  const p = clone(project), record = p.editorState.history.pop();
  if (!record) return { ok: false, conflicts: [{ kind: "no-history" }] };
  if (record.kind === "edit-patch-v1") {
    p.editorState.redo.push(record);
    return { ok: true, project: restorePatch(p, record, "before") };
  }
  const current = clone(p);
  delete current.editorState.history;
  delete current.editorState.redo;
  record.editorState.history = p.editorState.history;
  record.editorState.redo = [...p.editorState.redo, current];
  record.revision = revision();
  return { ok: true, project: syncCompositionTextState(record) };
}
function redoProject(project) {
  const p = clone(project), record = p.editorState.redo.pop();
  if (!record) return { ok: false, conflicts: [{ kind: "no-redo" }] };
  if (record.kind === "edit-patch-v1") {
    p.editorState.history.push(record);
    return { ok: true, project: restorePatch(p, record, "after") };
  }
  const current = clone(p);
  delete current.editorState.history;
  delete current.editorState.redo;
  record.editorState.history = [...p.editorState.history, current];
  record.editorState.redo = p.editorState.redo;
  record.revision = revision();
  return { ok: true, project: syncCompositionTextState(record) };
}
export {
  applyEditCommand,
  redoProject,
  undoProject
};
