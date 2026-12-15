function pickFont(stack, text, weight) {
  if (/Archivo/.test(stack || "")) return Number(weight) >= 850 ? "Archivo SemiBold Black" : Number(weight) >= 750 ? "Archivo SemiBold ExtraBold" : "Archivo SemiBold";
  const fonts = (stack || "Source Han Sans SC").split(",").map((f) => f.replaceAll('"', "").replaceAll("'", "").trim());
  const aliases = {
    "Songti SC": "宋体-简",
    "PingFang SC": "苹方-简",
    "Hiragino Sans GB": "冬青黑体简体中文",
    // Installed SC family alias shared by PowerPoint Mac and LibreOffice.
    "Source Han Sans SC": "思源黑体",
    "YouSheBiaoTiHei": "优设标题黑",
  };
  const chosen = /[\u3400-\u9fff]/.test(text)
    ? fonts.find((f) => /YouShe|Source\s*Han|SC|CJK|MiSans|OPPO|SimSun|SimHei|Microsoft YaHei|DengXian|KaiTi|思源|优设/i.test(f)) || fonts[0]
    : fonts[0];
  return aliases[chosen] || chosen;
}
function pptxFontOptions(style, text, parent = {}) {
  const family = style.fontFamily || parent.fontFamily;
  const weight = style.fontWeight ?? parent.fontWeight ?? 400;
  // A display face does not request synthetic bold. Only Archivo already
  // encodes the requested heavy weight in a separate face selected above.
  const heavyFace = /Archivo/.test(family) && Number(weight) >= 750;
  return {
    fontFace: pickFont(family, text, weight),
    bold: !heavyFace && (Number(weight) >= 600 || weight === "bold"),
  };
}
const VALID_ARROW_TYPES = new Set(["triangle", "stealth", "diamond", "oval", "arrow"]);
function normalizeArrowType(v) {
  if (!v || v === "false" || v === "none") return undefined;
  if (v === true || v === "true") return "triangle";
  const s = String(v).trim().toLowerCase();
  return VALID_ARROW_TYPES.has(s) ? s : "triangle";
}
function normalizeHexColor(v, fallback = "111111") {
  if (!v) return fallback;
  const raw = String(v).trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return raw.toUpperCase();
  if (/^[0-9a-fA-F]{3}$/.test(raw)) return raw.split("").map((c) => c + c).join("").toUpperCase();
  if (/^[0-9a-fA-F]{8}$/.test(raw)) return raw.slice(0, 6).toUpperCase();
  return fallback;
}
function sanitizeXmlText(v) {
  return String(v ?? "").replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");
}
function composeEditablePptx(PptxGenJS, collection, { title = "Dawang-PPT" } = {}) {
  const issues = collection.slides.flatMap((s) => s.issues || []);
  const unsupported=[];
  for(const slide of collection.slides)for(const object of slide.objects){
    if(!['text','image','shape','vector','line','decoration'].includes(object.type))unsupported.push({id:object.id,kind:'unsupported-element',type:object.type});
    if(!Array.isArray(object.bounds)||object.bounds.length!==4||!object.bounds.every(Number.isFinite))issues.push({id:object.id,kind:'non-finite-bounds'});
  }
  if(issues.length||unsupported.length){const error=new Error('Export blocked: '+JSON.stringify([...issues,...unsupported]));error.report={revision:collection.revision,fonts:collection.fonts||[],unsupported,rasterized:[],issues};throw error;}
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: "DAWANG", width: 13.3333333333, height: 7.5 });
  pptx.layout = "DAWANG";
  pptx.title = sanitizeXmlText(title);
  pptx.subject = sanitizeXmlText(`ProjectV2 revision ${collection.revision}`);
  pptx.author = "Dawang-PPT";
  pptx.lang = "zh-CN";
  const color = (v, fallback) => normalizeHexColor(v, fallback);
  const report = { revision: collection.revision, texts: 0, images: 0, shapes: 0, lines: 0, decorations: [], issues: [], fonts:collection.fonts||[], unsupported:[], rasterized:collection.slides.flatMap(slide=>slide.objects.filter(o=>o.type==='decoration').map(o=>({id:o.id,classification:o.classification,scope:'compatibility-preview',includesText:false}))) };
  for (const s of collection.slides) {
    const slide = pptx.addSlide();
    // Speaker notes carry what to check before presenting (model-drafted content); the page itself never shows it.
    if (s.notes) slide.addNotes(sanitizeXmlText(s.notes));
    for (const o of s.objects) {
      const [x, y, w, h] = o.bounds.map((v) => v / 144);
      if (w <= 0 || h <= 0) continue;
      const st = o.style || {};
      const box = { x, y, w, h };
      if (o.type === "decoration") {
        if (o.classification !== "background-decoration" || !o.svg || !o.preview) throw new Error("Unclassified or incomplete decoration: " + o.id);
        const encoded = btoa(Array.from(new TextEncoder().encode(o.svg), (n) => String.fromCharCode(n)).join(""));
        slide.addImage({ ...box, data: "data:image/svg+xml;base64," + encoded, rotate: o.rotate || 0, objectName: o.id });
        report.decorations.push({ id: o.id, representation: "svg", classification: o.classification, compatibilityPreview: true });
      } else if (o.type === "text") {
        const align = ["left", "right", "center", "justify"].includes(st.textAlign) ? st.textAlign : "left";
        const isSingle = Boolean(st.singleLine || st.wrap === false);
        // Multi-line boxes get a tiny right-side fallback font width cushion on Windows/WPS (Microsoft YaHei Bold is ~6% wider than Source Han Sans)
        const extraPxW = !isSingle && align === "left" ? Math.min(12, Math.max(0, 1912 - (o.bounds[0] + o.bounds[2]))) : 0;
        const textBox = { x, y, w: (o.bounds[2] + extraPxW) / 144, h };
        const lhMult = st.lineHeight ? Math.max(0.95, Math.min(1.85, Number(st.lineHeight) * 0.92)) : undefined;
        const runs = o.runs?.map((run) => ({
          text: sanitizeXmlText(run.text),
          options: {
            ...pptxFontOptions(run.style, run.text, st),
            fontSize: (run.style.fontSize || st.fontSize || 34) / 2,
            italic: run.style.fontStyle === "italic",
            underline: run.style.textDecoration?.includes("underline") || false,
            strike: run.style.textDecoration?.includes("line-through") || false,
            color: color(run.style.color || st.color, "111111"),
            charSpacing: (run.style.letterSpacing || 0) / 2,
          },
        }));
        slide.addText(runs || sanitizeXmlText(o.text), {
          ...textBox,
          margin: 0,
          wrap: !isSingle,
          ...(!isSingle ? { fit: "shrink" } : {}),
          ...(lhMult && !isSingle ? { lineSpacingMultiple: Number(lhMult.toFixed(2)) } : {}),
          breakLine: false,
          ...pptxFontOptions(st, o.text),
          // PptxGenJS 4 treats false as missing when inheriting box options.
          // Runs already resolve inheritance, so keep the box neutral for them.
          ...(runs?.length ? { bold: false } : {}),
          fontSize: (st.fontSize || 34) / 2,
          italic: st.fontStyle === "italic",
          color: color(st.color, "111111"),
          align,
          valign: "top",
          paraSpaceAfter: 0,
          charSpacing: (st.letterSpacing || 0) / 2,
          transparency: st.textTransparency || 0,
          objectName: o.id,
        });
        report.texts++;
      } else if (o.type === "image") {
        const opts = o.src.startsWith("data:") ? { data: o.src } : { path: o.src };
        const ratio = o.naturalWidth / o.naturalHeight;
        if (!Number.isFinite(ratio) || ratio <= 0) throw new Error("Image intrinsic dimensions missing: " + o.id);
        if (o.fit === "cover" || o.crop) {
          slide.addImage({ ...opts, x, y, w, h, objectName: o.id });
        } else {
          const iw = Math.min(w, h * ratio), ih = iw / ratio;
          slide.addImage({ ...opts, x: x + (w - iw) / 2, y: y + (h - ih) / 2, w: iw, h: ih, objectName: o.id });
        }
        report.images++;
      } else if (o.type === "shape" || o.type === "vector") {
        slide.addShape(o.shape === "ellipse" ? pptx.ShapeType.ellipse : st.radius > 0 ? pptx.ShapeType.roundRect : pptx.ShapeType.rect, { ...box, objectName: o.id, ...o.shape !== "ellipse" && st.radius > 0 ? { rectRadius: Math.min(st.radius, Math.min(o.bounds[2], o.bounds[3]) / 2) / 144 } : {}, rotate: st.rotate || 0, fill: { color: color(st.fill, "FFFFFF"), transparency: st.fill ? st.fillTransparency || 0 : 100 }, line: { color: color(st.stroke, "FFFFFF"), transparency: st.stroke ? st.strokeTransparency || 0 : 100, width: (st.strokeWidth || 0) / 2, ...(st.strokeDash === "dash" ? { dashType: "dash" } : {}) } });
        report.shapes++;
        if (o.type === "vector") report.decorations.push({ id: o.id, representation: "editable-freeform", samplingTolerance: o.samplingTolerance });
      } else if (o.type === "line") {
        const pts = o.points || [0, 0, o.bounds[2], o.bounds[3]];
        const beginArrow = normalizeArrowType(o.startArrow);
        const endArrow = normalizeArrowType(o.endArrow);
        slide.addShape(pptx.ShapeType.line, { objectName: o.id, x: x + Math.min(pts[0], pts[2]) / 144, y: y + Math.min(pts[1], pts[3]) / 144, w: Math.abs(pts[2] - pts[0]) / 144, h: Math.abs(pts[3] - pts[1]) / 144, flipH: pts[2] < pts[0], flipV: pts[3] < pts[1], line: { color: color(st.stroke, "111111"), transparency: st.strokeTransparency || 0, width: (st.strokeWidth || 3) / 2, ...(st.strokeDash === "dash" ? { dashType: "dash" } : {}), ...(beginArrow ? { beginArrowType: beginArrow } : {}), ...(endArrow ? { endArrowType: endArrow } : {}) } });
        report.lines++;
      } else throw new Error("Unsupported core object " + o.type);
    }
  }
  return { pptx, report };
}
export {
  composeEditablePptx
};
