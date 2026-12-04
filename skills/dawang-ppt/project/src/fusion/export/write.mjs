import JSZip from "jszip";
const xmlEscape = (v) => String(v).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
async function writeEditablePackage(pptx, collection, { type = "uint8array" } = {}) {
  const bytes = await pptx.write({ outputType: "arraybuffer" });
  const Zip = JSZip.default || JSZip;
  const zip = await Zip.loadAsync(bytes);
  for (let i = 0; i < collection.slides.length; i++) {
    const file = `ppt/slides/slide${i + 1}.xml`;
    let xml = await zip.file(file).async("string");
    const rels = await zip.file(`ppt/slides/_rels/slide${i + 1}.xml.rels`).async("string");
    const decorations = new Map(collection.slides[i].objects.filter((o) => o.type === "decoration").map((o) => [xmlEscape(o.id), o]));
    for (const pic of xml.matchAll(/<p:pic>[\s\S]*?<\/p:pic>/g)) {
      const name = /<p:cNvPr[^>]*name="([^"]+)"/.exec(pic[0])?.[1], decoration = decorations.get(name);
      if (!decoration) continue;
      const rid = /<a:blip[^>]*r:embed="([^"]+)"/.exec(pic[0])?.[1];
      const relation = [...rels.matchAll(/<Relationship\b[^>]*\/>/g)].find((r) => r[0].includes(`Id="${rid}"`))?.[0];
      const target = /Target="([^"]+)"/.exec(relation || "")?.[1];
      if (!target || !decoration.preview.startsWith("data:image/png;base64,")) throw new Error("Decoration preview missing: " + name);
      zip.file("ppt/" + target.replace("../", ""), Uint8Array.from(atob(decoration.preview.split(",")[1]), (c) => c.charCodeAt(0)));
    }
    const images = new Map(collection.slides[i].objects.filter((o) => o.type === "image").map((o) => [xmlEscape(o.id), o]));
    xml = xml.replace(/<p:pic>[\s\S]*?<\/p:pic>/g, (pic) => {
      const name = /<p:cNvPr[^>]*name="([^"]+)"/.exec(pic)?.[1];
      const o = images.get(name);
      if (!o) return pic;
      if (o.crop) {
        const [x,y,w,h]=o.crop;
        const l=Math.round(x*1e5),r=Math.round(Math.max(0,1-x-w)*1e5),t=Math.round(y*1e5),b=Math.round(Math.max(0,1-y-h)*1e5);
        pic=pic.replace(/<a:srcRect[^>]*\/>/g,'').replace(/<a:stretch>/,`<a:srcRect l="${l}" r="${r}" t="${t}" b="${b}"/><a:stretch>`);
      } else if (o.fit === "cover") {
        const [, , w, h] = o.bounds;
        const nw = o.naturalWidth, nh = o.naturalHeight;
        const scale = Math.max(w / nw, h / nh), dw = nw * scale, dh = nh * scale;
        const raw = (o.focal || "50% 50%").trim().split(/\s+/);
        const pct = (v) => v === "left" || v === "top" ? 0 : v === "right" || v === "bottom" ? 1 : v === "center" ? 0.5 : Math.max(0, Math.min(1, parseFloat(v) / 100 || 0));
        const fx = pct(raw[0]), fy = pct(raw[1] || raw[0]);
        const l = Math.round((dw - w) * fx / dw * 1e5), r = Math.round((dw - w) * (1 - fx) / dw * 1e5), t = Math.round((dh - h) * fy / dh * 1e5), b = Math.round((dh - h) * (1 - fy) / dh * 1e5);
        pic = pic.replace(/<a:srcRect[^>]*\/>/g, "").replace(/<a:stretch>/, `<a:srcRect l="${l}" r="${r}" t="${t}" b="${b}"/><a:stretch>`);
      }
      const radius = o.style?.radius || 0;
      if (o.clipShape === "ellipse") pic = pic.replace(/<a:prstGeom[\s\S]*?<\/a:prstGeom>/, '<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>');
      else if (radius > 0) {
        const adj = Math.round(Math.min(0.5, radius / Math.min(o.bounds[2], o.bounds[3])) * 1e5);
        pic = pic.replace(/<a:prstGeom[\s\S]*?<\/a:prstGeom>/, `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${adj}"/></a:avLst></a:prstGeom>`);
      }
      return pic;
    });
    const invisibleText = new Set(collection.slides[i].objects.filter((o) => o.type === "text" && o.style?.textTransparency === 100 && !o.style.textGradient).map((o) => xmlEscape(o.id)));
    const vectors = new Map(collection.slides[i].objects.filter((o) => o.type === "vector").map((o) => [xmlEscape(o.id), o]));
    const gradients = new Map(collection.slides[i].objects.filter((o) => o.style?.gradient).map((o) => [xmlEscape(o.id), o]));
    const texts = new Map(collection.slides[i].objects.filter((o) => o.type === "text" && (o.style.textStroke || o.style.textGradient)).map((o) => [xmlEscape(o.id), o]));
    xml = xml.replace(/<p:sp>[\s\S]*?<\/p:sp>/g, (sp) => {
      const name = /<p:cNvPr[^>]*name="([^"]+)"/.exec(sp)?.[1], o = vectors.get(name), t = texts.get(name), g = gradients.get(name);
      if (g) {
        const color = (v) => {
          const m = /rgb[a]?\(([^)]+)\)/.exec(String(v || ""));
          if (m) return m[1].split(",").slice(0, 3).map((n) => Math.max(0, Math.min(255, Math.round(Number(n) || 0))).toString(16).padStart(2, "0")).join("").toUpperCase();
          const raw = String(v || "").trim().replace(/^#/, "");
          if (/^[0-9a-fA-F]{6}$/.test(raw)) return raw.toUpperCase();
          if (/^[0-9a-fA-F]{3}$/.test(raw)) return raw.split("").map((c) => c + c).join("").toUpperCase();
          return "111111";
        };
        const normAng = ((Math.round((Number(g.style.gradient.angle) || 0) * 6e4) % 21600000) + 21600000) % 21600000;
        const stops = g.style.gradient.stops.map((stop) => `<a:gs pos="${Math.round(Math.max(0, Math.min(1, stop.offset)) * 1e5)}"><a:srgbClr val="${color(stop.color)}"><a:alpha val="${Math.round(Math.max(0, Math.min(1, stop.opacity ?? 1)) * 1e5)}"/></a:srgbClr></a:gs>`).join("");
        const fill = `<a:gradFill rotWithShape="1"><a:gsLst>${stops}</a:gsLst>${g.style.gradient.kind === "radial" ? '<a:path path="circle"><a:fillToRect l="50000" t="50000" r="50000" b="50000"/></a:path>' : `<a:lin ang="${normAng}" scaled="1"/>`}</a:gradFill>`;
        sp = sp.replace(/(<p:spPr[^>]*>)([\s\S]*?)(<\/p:spPr>)/, (whole, start, body, end) => start + body.replace(/<a:solidFill>[\s\S]*?<\/a:solidFill>/, fill) + end);
      }
      if (o) {
        const pts = Array.isArray(o.points) ? o.points : [];
        const hasPointClose = pts.some((p) => p.close);
        const coords = pts.map((p, index) => `${index === 0 || p.move ? "<a:moveTo>" : "<a:lnTo>"}<a:pt x="${Math.round(p.x * 6350)}" y="${Math.round(p.y * 6350)}"/>${index === 0 || p.move ? "</a:moveTo>" : "</a:lnTo>"}${p.close ? "<a:close/>" : ""}`).join("");
        const tailClose = pts.length > 0 && !hasPointClose && o.closed ? "<a:close/>" : "";
        const geom = `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${Math.round(o.bounds[2] * 6350)}" h="${Math.round(o.bounds[3] * 6350)}" fill="${o.style?.fill ? "norm" : "none"}">${coords}${tailClose}</a:path></a:pathLst></a:custGeom>`;
        sp = sp.replace(/<a:prstGeom[\s\S]*?<\/a:prstGeom>/, geom);
        if (!o.style?.fill && !o.style?.gradient) {
          sp = sp.replace(/(<p:spPr[^>]*>)([\s\S]*?)(<a:ln\b|<\/p:spPr>)/, (whole, start, body, end) => start + body.replace(/<a:solidFill>[\s\S]*?<\/a:solidFill>/, "<a:noFill/>") + end);
        }
        if (!o.style?.stroke) {
          sp = sp.replace(/<a:ln\b[^>]*>[\s\S]*?<\/a:ln>/, "<a:ln><a:noFill/></a:ln>");
        } else {
          if (o.style.strokeLinecap === "round") {
            sp = sp.replace(/<a:ln\b(?![^>]*\bcap=)/, '<a:ln cap="rnd"');
          }
          if (o.style.strokeLinejoin === "round" && !/<a:round\s*\/>/.test(sp)) {
            sp = sp.replace(/(<a:headEnd\b|<a:tailEnd\b|<a:extLst\b|<\/a:ln>)/, "<a:round/>$1");
          }
        }
      }
      if (t?.style.textStroke) {
        const stroke = t.style.textStroke;
        sp = sp.replace(/(<a:rPr[^>]*>)/g, `$1<a:ln w="${Math.round(stroke.width * 6350)}"><a:solidFill><a:srgbClr val="${stroke.color.replace("#", "")}"><a:alpha val="${Math.round(Math.max(0, Math.min(1, stroke.opacity ?? 1)) * 1e5)}"/></a:srgbClr></a:solidFill></a:ln>`);
      }
      if (invisibleText.has(name)) sp = sp.replace(/<a:rPr[^>]*>[\s\S]*?<\/a:rPr>/g, (r) => r.replace(/<a:solidFill>(?:(?!<a:solidFill>)[\s\S])*?<\/a:solidFill>(?=<a:latin)/, "<a:noFill/>"));
      if (t?.style.textGradient) {
        const g2 = t.style.textGradient;
        const normAng2 = ((Math.round((Number(g2.angle) || 0) * 6e4) % 21600000) + 21600000) % 21600000;
        const stops = g2.stops.map((s) => `<a:gs pos="${Math.round(Math.max(0, Math.min(1, s.offset)) * 1e5)}"><a:srgbClr val="${s.color.replace("#", "")}"><a:alpha val="${Math.round(Math.max(0, Math.min(1, s.opacity ?? 1)) * 1e5)}"/></a:srgbClr></a:gs>`).join("");
        const fill = `<a:gradFill rotWithShape="1"><a:gsLst>${stops}</a:gsLst><a:lin ang="${normAng2}" scaled="1"/></a:gradFill>`;
        sp = sp.replace(/<a:rPr[^>]*>[\s\S]*?<\/a:rPr>/g, (r) => r.replace(/<a:solidFill>[\s\S]*?<\/a:solidFill>/, fill));
      }
      // Enable clean East-Asian line-breaking rules & gentle normAutofit shrink fallback on wrapped text boxes in PowerPoint/WPS
      if (sp.includes("<p:txBody>")) {
        sp = sp.replace(/<a:pPr\b(?![^>]*\beaLnBrk=)/g, '<a:pPr eaLnBrk="1" latinLnBrk="0"');
        if (!sp.includes('wrap="none"')) {
          sp = sp.replace(/<a:noAutofit\s*\/>/g, "<a:normAutofit/>");
        }
      }
      return sp;
    });
    zip.file(file, xml);
  }
  // PptxGenJS may leave overrides for masters that it did not write. Remove
  // only absent-part declarations; relationship integrity is still checked on disk.
  const types=zip.file('[Content_Types].xml');
  if(types)zip.file('[Content_Types].xml',(await types.async('string')).replace(/<Override\b[^>]*\/>/g,entry=>{
    const part=/PartName="([^"]+)"/.exec(entry)?.[1];return part&&!zip.file(part.replace(/^\//,''))?'':entry;
  }));
  return zip.generateAsync({ type, compression: "DEFLATE" });
}
export {
  writeEditablePackage
};
