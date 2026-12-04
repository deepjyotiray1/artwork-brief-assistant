import {
  degrees,
  PDFDocument,
  type PDFFont,
  rgb,
  StandardFonts,
} from "pdf-lib";
import type {
  EditableArtworkDocument,
  EditableArtworkElement,
  EditableArtworkPage,
  EditableImageElement,
  EditableShapeElement,
  EditableTextElement,
} from "@/lib/editable-artwork-types";
import {
  resolveFontAvailability,
  wrapTextIntoLines,
} from "@/lib/editable-artwork/design-preservation";

export type AssetBytesMap = Map<
  string,
  { bytes: Uint8Array; mimeType: string; fileName: string }
>;

export interface SvgExportResult {
  svgString: string;
  fileName: string;
  containsFlattenedRegions: boolean;
  warnings: string[];
}

export interface PdfExportResult {
  pdfBytes: Uint8Array;
  fileName: string;
  warnings: string[];
  substitutedFonts: string[];
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function parseHexToRgb01(hex: string | undefined): { r: number; g: number; b: number } {
  const clean = (hex ?? "#000000").replace("#", "").trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16) / 255,
      g: parseInt(clean.slice(2, 4), 16) / 255,
      b: parseInt(clean.slice(4, 6), 16) / 255,
    };
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return {
      r: parseInt(clean[0] + clean[0], 16) / 255,
      g: parseInt(clean[1] + clean[1], 16) / 255,
      b: parseInt(clean[2] + clean[2], 16) / 255,
    };
  }
  return { r: 0.07, g: 0.09, b: 0.14 };
}

function sanitizeWinAnsi(raw: string): string {
  return raw
    .replace(/\u2192/g, "->")
    .replace(/\u2014|\u2013/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, "-")
    .replace(/\u00A0/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "?");
}

function mapStandardPdfFont(el: EditableTextElement): StandardFonts {
  const lower = el.fontFamily.toLowerCase();
  const isBold =
    Number(el.fontWeight) >= 600 || lower.includes("bold");
  const isItalic =
    el.fontStyle === "italic" || lower.includes("italic") || lower.includes("oblique");

  if (lower.includes("courier") || lower.includes("mono")) {
    if (isBold && isItalic) return StandardFonts.CourierBoldOblique;
    if (isBold) return StandardFonts.CourierBold;
    if (isItalic) return StandardFonts.CourierOblique;
    return StandardFonts.Courier;
  }
  if (
    lower.includes("times") ||
    lower.includes("serif") ||
    lower.includes("garamond")
  ) {
    if (isBold && isItalic) return StandardFonts.TimesRomanBoldItalic;
    if (isBold) return StandardFonts.TimesRomanBold;
    if (isItalic) return StandardFonts.TimesRomanItalic;
    return StandardFonts.TimesRoman;
  }
  if (isBold && isItalic) return StandardFonts.HelveticaBoldOblique;
  if (isBold) return StandardFonts.HelveticaBold;
  if (isItalic) return StandardFonts.HelveticaOblique;
  return StandardFonts.Helvetica;
}

/**
 * Generates an editable W3C SVG document directly from a page of EditableArtworkDocument.
 * Embeds independent <text>, vector <path>/<rect>/<ellipse>, and referenced <image> assets,
 * and clearly flags if flattened/scanned raster elements are included.
 */
export function exportEditableArtworkToSvg(params: {
  doc: EditableArtworkDocument;
  pageNumber?: number;
  assets?: AssetBytesMap;
}): SvgExportResult {
  const { doc, pageNumber = 1, assets } = params;
  const page: EditableArtworkPage =
    doc.pages.find((p) => p.pageNumber === pageNumber) ?? doc.pages[0];

  const warnings: string[] = [];
  let containsFlattenedRegions = false;

  const layerHiddenSet = new Set(
    page.layers.filter((l) => !l.visible).map((l) => l.id),
  );

  // Embed @font-face declarations for authorized uploaded brand fonts
  const fontFaceCss: string[] = [];
  for (const bf of doc.brandFonts) {
    const asset = assets?.get(bf.assetId);
    if (asset) {
      const b64 = bytesToBase64(asset.bytes);
      const mime =
        bf.format === "otf"
          ? "font/otf"
          : bf.format === "woff2"
            ? "font/woff2"
            : bf.format === "woff"
              ? "font/woff"
              : "font/ttf";
      fontFaceCss.push(
        `@font-face { font-family: "${escapeXml(bf.fontFamily)}"; src: url("data:${mime};base64,${b64}"); }`,
      );
    }
  }

  const ordered = [...page.elements]
    .filter((el) => el.visible && !layerHiddenSet.has(el.layerId))
    .sort((a, b) => a.zIndex - b.zIndex);

  const svgNodes: string[] = [];
  const defs: string[] = [];
  if (fontFaceCss.length > 0) {
    defs.push(`<style type="text/css"><![CDATA[${fontFaceCss.join("\n")}]]></style>`);
  }

  for (const el of ordered) {
    const transformAttr =
      el.rotation !== 0
        ? ` transform="rotate(${el.rotation} ${(el.x + el.width / 2).toFixed(2)} ${(el.y + el.height / 2).toFixed(2)})"`
        : "";

    if (el.type === "background") {
      svgNodes.push(
        `<rect id="${escapeXml(el.id)}" x="0" y="0" width="${page.widthPt}" height="${page.heightPt}" fill="${escapeXml(el.fillColor)}" />`,
      );
      if (el.isPreservedOriginalRaster && el.assetId) {
        containsFlattenedRegions = true;
        warnings.push(
          `Page ${page.pageNumber} includes a preserved original artwork raster background (scanned or flattened graphics).`,
        );
        const asset = assets?.get(el.assetId);
        if (asset) {
          const b64 = bytesToBase64(asset.bytes);
          svgNodes.push(
            `<image id="${escapeXml(el.id)}-raster" href="data:${escapeXml(asset.mimeType)};base64,${b64}" x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" preserveAspectRatio="none" opacity="${el.opacity}" />`,
          );
        }
      }
      continue;
    }

    if (el.type === "imported_pdf") {
      containsFlattenedRegions = true;
      warnings.push(
        `Element "${el.name}" (${el.id}) is a preserved imported PDF region (${el.conversionMode}).`,
      );
      svgNodes.push(
        `<rect id="${escapeXml(el.id)}" x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" fill="#F8FAFC" stroke="#94A3B8" stroke-dasharray="3 3" opacity="0.6" data-note="${escapeXml(el.preserveNote)}" />`,
      );
      continue;
    }

    if (el.type === "shape") {
      svgNodes.push(renderShapeToSvg(el, transformAttr));
      continue;
    }

    if (el.type === "path") {
      const dielineAttr = el.isDieline ? ` data-dieline="true"` : "";
      svgNodes.push(
        `<path id="${escapeXml(el.id)}" d="${escapeXml(el.d)}" fill="${escapeXml(el.fillColor)}" fill-opacity="${el.fillOpacity}" stroke="${escapeXml(el.strokeColor)}" stroke-width="${el.strokeWidth}" opacity="${el.opacity}"${dielineAttr}${transformAttr} />`,
      );
      continue;
    }

    if (el.type === "image") {
      svgNodes.push(renderImageToSvg(el, assets, defs, transformAttr));
      continue;
    }

    if (el.type === "text") {
      if (el.isOverlayOnScanned) {
        containsFlattenedRegions = true;
      }
      if (el.fontSubstitutionFlag) {
        warnings.push(
          `Text "${el.name}" (${el.id}) references font "${el.originalFontFamily}" which may require an authorized brand font installed on the viewing device.`,
        );
      }

      const nodes: string[] = [];
      const origSnap = el.originalStyleSnapshot;
      if (
        page.backgroundMode !== "solid_color" &&
        origSnap &&
        (Math.abs(el.x - origSnap.x) > 0.5 || Math.abs(el.y - origSnap.y) > 0.5)
      ) {
        nodes.push(
          `<rect x="${origSnap.x.toFixed(2)}" y="${origSnap.y.toFixed(2)}" width="${origSnap.width.toFixed(2)}" height="${origSnap.height.toFixed(2)}" fill="${escapeXml(el.backgroundPatchColor ?? "#FFFFFF")}" />`,
        );
      }
      if (el.backgroundPatchColor && (el.isOverlayOnScanned || el.editMetadata?.isModifiedByAi || el.editMetadata?.isModifiedByUser)) {
        nodes.push(
          `<rect x="${el.x.toFixed(2)}" y="${el.y.toFixed(2)}" width="${el.width.toFixed(2)}" height="${el.height.toFixed(2)}" fill="${escapeXml(el.backgroundPatchColor)}" opacity="${el.opacity}" />`,
        );
      }

      const wrapped = wrapTextIntoLines({
        text: el.content,
        maxWidthPt: el.width,
        fontFamily: el.fontFamily,
        fontSizePt: el.fontSizePt,
        fontWeight: el.fontWeight,
        fontStyle: el.fontStyle,
        letterSpacing: el.letterSpacing,
      });
      const anchor =
        el.alignment === "center"
          ? "middle"
          : el.alignment === "right"
            ? "end"
            : "start";
      const anchorX =
        el.alignment === "center"
          ? el.x + el.width / 2
          : el.alignment === "right"
            ? el.x + el.width
            : el.x;
      const lineStep = el.fontSizePt * el.lineHeight;
      const firstBaselineY = el.y + el.fontSizePt * 0.88;

      const tspans = wrapped.lines
        .map(
          (line, idx) =>
            `<tspan x="${anchorX.toFixed(2)}" y="${(firstBaselineY + idx * lineStep).toFixed(2)}">${escapeXml(line || " ")}</tspan>`,
        )
        .join("");

      nodes.push(
        `<text id="${escapeXml(el.id)}" data-name="${escapeXml(el.name)}" font-family="${escapeXml(el.fontFamily)}, Helvetica, sans-serif" font-size="${el.fontSizePt}" font-weight="${escapeXml(el.fontWeight)}" font-style="${escapeXml(el.fontStyle)}" fill="${escapeXml(el.textColor)}" text-anchor="${anchor}" letter-spacing="${el.letterSpacing}" opacity="${el.opacity}"${transformAttr}>${tspans}</text>`,
      );

      svgNodes.push(`<g data-element-id="${escapeXml(el.id)}">${nodes.join("")}</g>`);
    }
  }

  const safeSku = doc.sku.replace(/[^a-zA-Z0-9_-]/g, "_");
  const fileName = `${safeSku}-${doc.versionLabel}-page-${page.pageNumber}.svg`;
  const svgString = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${page.widthPt}pt" height="${page.heightPt}pt" viewBox="0 0 ${page.widthPt} ${page.heightPt}" data-document-id="${escapeXml(doc.documentId)}" data-version="${escapeXml(doc.versionLabel)}" data-contains-flattened="${containsFlattenedRegions}">`,
    `  <metadata>PackChange AI Editable Artwork | Doc: ${escapeXml(doc.documentId)} | Version: ${escapeXml(doc.versionLabel)} | Conversion: ${doc.conversionState}</metadata>`,
    defs.length > 0 ? `  <defs>${defs.join("\n")}</defs>` : "",
    ...svgNodes.map((n) => `  ${n}`),
    `</svg>`,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    svgString,
    fileName,
    containsFlattenedRegions,
    warnings: Array.from(new Set(warnings)),
  };
}

function renderShapeToSvg(
  el: EditableShapeElement,
  transformAttr: string,
): string {
  const baseAttrs = `id="${escapeXml(el.id)}" fill="${escapeXml(el.fillColor)}" fill-opacity="${el.fillOpacity}" stroke="${escapeXml(el.strokeColor)}" stroke-width="${el.strokeWidth}" opacity="${el.opacity}"${transformAttr}`;
  if (el.shapeKind === "ellipse") {
    return `<ellipse ${baseAttrs} cx="${(el.x + el.width / 2).toFixed(2)}" cy="${(el.y + el.height / 2).toFixed(2)}" rx="${(el.width / 2).toFixed(2)}" ry="${(el.height / 2).toFixed(2)}" />`;
  }
  if (el.shapeKind === "line") {
    return `<line ${baseAttrs} x1="${el.x.toFixed(2)}" y1="${(el.y + el.height / 2).toFixed(2)}" x2="${(el.x + el.width).toFixed(2)}" y2="${(el.y + el.height / 2).toFixed(2)}" />`;
  }
  if (el.shapeKind === "polygon" && el.points && el.points.length >= 3) {
    const pts = el.points
      .map((p) => `${(el.x + p.x).toFixed(2)},${(el.y + p.y).toFixed(2)}`)
      .join(" ");
    return `<polygon ${baseAttrs} points="${pts}" />`;
  }
  return `<rect ${baseAttrs} x="${el.x.toFixed(2)}" y="${el.y.toFixed(2)}" width="${el.width.toFixed(2)}" height="${el.height.toFixed(2)}" rx="${el.cornerRadius}" />`;
}

function renderImageToSvg(
  el: EditableImageElement,
  assets: AssetBytesMap | undefined,
  defs: string[],
  transformAttr: string,
): string {
  const asset = assets?.get(el.assetId);
  if (!asset) {
    return `<rect id="${escapeXml(el.id)}" x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" fill="#F1F5F9" stroke="#94A3B8" stroke-dasharray="4 2" />`;
  }
  const b64 = bytesToBase64(asset.bytes);
  const preserve = el.preserveAspectRatio ? "xMidYMid meet" : "none";
  if (el.cropRect) {
    const clipId = `clip-${el.id}`;
    const cx = el.x + el.cropRect.x * el.width;
    const cy = el.y + el.cropRect.y * el.height;
    const cw = el.cropRect.width * el.width;
    const ch = el.cropRect.height * el.height;
    defs.push(
      `<clipPath id="${escapeXml(clipId)}"><rect x="${cx.toFixed(2)}" y="${cy.toFixed(2)}" width="${cw.toFixed(2)}" height="${ch.toFixed(2)}" /></clipPath>`,
    );
    return `<image id="${escapeXml(el.id)}" href="data:${escapeXml(asset.mimeType)};base64,${b64}" x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" preserveAspectRatio="${preserve}" opacity="${el.opacity}" clip-path="url(#${escapeXml(clipId)})"${transformAttr} />`;
  }
  return `<image id="${escapeXml(el.id)}" href="data:${escapeXml(asset.mimeType)};base64,${b64}" x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" preserveAspectRatio="${preserve}" opacity="${el.opacity}"${transformAttr} />`;
}

/**
 * Generates a print-ready PDF directly from the saved EditableArtworkDocument state,
 * preserving page dimensions, PDF geometry boxes, dielines, images, and flags any
 * font substitutions explicitly.
 */
export async function exportEditableArtworkToPdf(params: {
  doc: EditableArtworkDocument;
  assets?: AssetBytesMap;
}): Promise<PdfExportResult> {
  const { doc, assets } = params;
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`${doc.title} (${doc.versionLabel})`);
  pdfDoc.setSubject(
    `PackChangeEditableDoc:${doc.documentId}:${doc.versionLabel}`,
  );
  pdfDoc.setProducer("PackChange AI Internal Artwork Engine");

  const fontCache = new Map<StandardFonts, PDFFont>();
  const getStdFont = async (key: StandardFonts): Promise<PDFFont> => {
    const cached = fontCache.get(key);
    if (cached) return cached;
    const f = await pdfDoc.embedFont(key);
    fontCache.set(key, f);
    return f;
  };

  const warnings: string[] = [];
  const substitutedFonts = new Set<string>();

  for (const editablePage of doc.pages) {
    const page = pdfDoc.addPage([editablePage.widthPt, editablePage.heightPt]);
    page.setMediaBox(
      editablePage.mediaBox.x,
      editablePage.mediaBox.y,
      editablePage.mediaBox.width,
      editablePage.mediaBox.height,
    );
    page.setCropBox(
      editablePage.cropBox.x,
      editablePage.cropBox.y,
      editablePage.cropBox.width,
      editablePage.cropBox.height,
    );
    if (editablePage.trimBox) {
      page.setTrimBox(
        editablePage.trimBox.x,
        editablePage.trimBox.y,
        editablePage.trimBox.width,
        editablePage.trimBox.height,
      );
    }
    if (editablePage.bleedBox) {
      page.setBleedBox(
        editablePage.bleedBox.x,
        editablePage.bleedBox.y,
        editablePage.bleedBox.width,
        editablePage.bleedBox.height,
      );
    }

    const layerHidden = new Set(
      editablePage.layers.filter((l) => !l.visible).map((l) => l.id),
    );
    const ordered: EditableArtworkElement[] = [...editablePage.elements]
      .filter((el) => el.visible && !layerHidden.has(el.layerId))
      .sort((a, b) => a.zIndex - b.zIndex);

    for (const el of ordered) {
      const pdfYFromTop = (y: number, h: number) =>
        editablePage.heightPt - (y + h);

      if (el.type === "background") {
        const bgRgb = parseHexToRgb01(el.fillColor);
        page.drawRectangle({
          x: 0,
          y: 0,
          width: editablePage.widthPt,
          height: editablePage.heightPt,
          color: rgb(bgRgb.r, bgRgb.g, bgRgb.b),
        });
        if (el.isPreservedOriginalRaster && el.assetId) {
          const asset = assets?.get(el.assetId);
          if (asset) {
            const img = asset.mimeType.includes("jpg") || asset.mimeType.includes("jpeg")
              ? await pdfDoc.embedJpg(asset.bytes)
              : await pdfDoc.embedPng(asset.bytes);
            page.drawImage(img, {
              x: el.x,
              y: pdfYFromTop(el.y, el.height),
              width: el.width,
              height: el.height,
              opacity: el.opacity,
            });
          }
        }
        continue;
      }

      if (el.type === "shape") {
        const hasFill = el.fillColor !== "none" && el.fillOpacity > 0;
        const hasStroke = el.strokeColor !== "none" && el.strokeWidth > 0;
        const fillRgb = hasFill ? parseHexToRgb01(el.fillColor) : undefined;
        const strokeRgb = hasStroke ? parseHexToRgb01(el.strokeColor) : undefined;

        if (el.shapeKind === "ellipse") {
          page.drawEllipse({
            x: el.x + el.width / 2,
            y: editablePage.heightPt - (el.y + el.height / 2),
            xScale: el.width / 2,
            yScale: el.height / 2,
            color: fillRgb ? rgb(fillRgb.r, fillRgb.g, fillRgb.b) : undefined,
            borderColor: strokeRgb
              ? rgb(strokeRgb.r, strokeRgb.g, strokeRgb.b)
              : undefined,
            borderWidth: hasStroke ? el.strokeWidth : 0,
            opacity: el.fillOpacity * el.opacity,
          });
        } else if (el.shapeKind === "line") {
          const midY = editablePage.heightPt - (el.y + el.height / 2);
          page.drawLine({
            start: { x: el.x, y: midY },
            end: { x: el.x + el.width, y: midY },
            thickness: Math.max(0.5, el.strokeWidth),
            color: strokeRgb
              ? rgb(strokeRgb.r, strokeRgb.g, strokeRgb.b)
              : rgb(0, 0, 0),
            opacity: el.opacity,
          });
        } else {
          page.drawRectangle({
            x: el.x,
            y: pdfYFromTop(el.y, el.height),
            width: el.width,
            height: el.height,
            color: fillRgb ? rgb(fillRgb.r, fillRgb.g, fillRgb.b) : undefined,
            borderColor: strokeRgb
              ? rgb(strokeRgb.r, strokeRgb.g, strokeRgb.b)
              : undefined,
            borderWidth: hasStroke ? el.strokeWidth : 0,
            opacity: el.opacity,
            rotate: el.rotation ? degrees(-el.rotation) : undefined,
          });
        }
        continue;
      }

      if (el.type === "path") {
        const hasFill = el.fillColor !== "none" && el.fillOpacity > 0;
        const hasStroke = el.strokeColor !== "none" && el.strokeWidth > 0;
        const fillRgb = hasFill ? parseHexToRgb01(el.fillColor) : undefined;
        const strokeRgb = hasStroke ? parseHexToRgb01(el.strokeColor) : undefined;
        try {
          page.drawSvgPath(el.d, {
            x: 0,
            y: editablePage.heightPt,
            color: fillRgb ? rgb(fillRgb.r, fillRgb.g, fillRgb.b) : undefined,
            borderColor: strokeRgb
              ? rgb(strokeRgb.r, strokeRgb.g, strokeRgb.b)
              : undefined,
            borderWidth: hasStroke ? el.strokeWidth : 0,
            opacity: el.opacity,
          });
        } catch {
          warnings.push(
            `Vector path "${el.name}" (${el.id}) used fallback bounding box stroke during PDF export.`,
          );
        }
        continue;
      }

      if (el.type === "image") {
        const asset = assets?.get(el.assetId);
        if (!asset) {
          warnings.push(
            `Image asset missing for "${el.name}" (${el.id}) during PDF export.`,
          );
          continue;
        }
        try {
          const img =
            asset.mimeType.includes("jpg") || asset.mimeType.includes("jpeg")
              ? await pdfDoc.embedJpg(asset.bytes)
              : await pdfDoc.embedPng(asset.bytes);
          page.drawImage(img, {
            x: el.x,
            y: pdfYFromTop(el.y, el.height),
            width: el.width,
            height: el.height,
            opacity: el.opacity,
            rotate: el.rotation ? degrees(-el.rotation) : undefined,
          });
        } catch {
          warnings.push(
            `Could not embed image "${el.fileName}" (${el.mimeType}) into PDF.`,
          );
        }
        continue;
      }

      if (el.type === "text") {
        // Mask original baked location if text moved away on a preserved raster/hybrid page
        const origSnap = el.originalStyleSnapshot;
        if (
          editablePage.backgroundMode !== "solid_color" &&
          origSnap &&
          (Math.abs(el.x - origSnap.x) > 0.5 || Math.abs(el.y - origSnap.y) > 0.5)
        ) {
          const origPatchRgb = parseHexToRgb01(
            el.backgroundPatchColor ?? "#FFFFFF",
          );
          page.drawRectangle({
            x: origSnap.x,
            y: pdfYFromTop(origSnap.y, origSnap.height),
            width: origSnap.width,
            height: origSnap.height,
            color: rgb(origPatchRgb.r, origPatchRgb.g, origPatchRgb.b),
          });
        }

        // Draw opaque patch when text edits sit over a preserved raster/hybrid page or background patch color
        if (
          el.backgroundPatchColor &&
          (el.isOverlayOnScanned ||
            el.editMetadata?.isModifiedByUser ||
            el.editMetadata?.isModifiedByAi)
        ) {
          const patchRgb = parseHexToRgb01(el.backgroundPatchColor);
          page.drawRectangle({
            x: el.x,
            y: pdfYFromTop(el.y, el.height),
            width: el.width,
            height: el.height,
            color: rgb(patchRgb.r, patchRgb.g, patchRgb.b),
          });
        }

        const fontKey = mapStandardPdfFont(el);
        const font = await getStdFont(fontKey);
        const avail = resolveFontAvailability(el.fontFamily, doc.brandFonts);
        if (!avail.isStandardPdfFont) {
          substitutedFonts.add(`${el.fontFamily} -> ${fontKey}`);
          warnings.push(
            `Font substitution on "${el.name}": "${el.fontFamily}" mapped to PDF StandardFont "${fontKey}" because direct OTF/TTF binary embedding requires fontkit.`,
          );
        }

        const safeText = sanitizeWinAnsi(el.content);
        const wrapped = wrapTextIntoLines({
          text: safeText,
          maxWidthPt: el.width,
          fontFamily: el.fontFamily,
          fontSizePt: el.fontSizePt,
          fontWeight: el.fontWeight,
          fontStyle: el.fontStyle,
          letterSpacing: el.letterSpacing,
        });
        const textRgb = parseHexToRgb01(el.textColor);
        const lineStep = el.fontSizePt * el.lineHeight;
        const topOriginY = editablePage.heightPt - el.y - el.fontSizePt * 0.88;

        for (let idx = 0; idx < wrapped.lines.length; idx++) {
          const line = wrapped.lines[idx];
          const lineY = topOriginY - idx * lineStep;
          if (lineY < editablePage.heightPt - (el.y + el.height) - el.fontSizePt) {
            warnings.push(
              `Overflow warning on "${el.name}" (${el.id}): line ${idx + 1} approaches bottom bounding edge.`,
            );
            break;
          }
          const lw = font.widthOfTextAtSize(line || " ", el.fontSizePt);
          const drawX =
            el.alignment === "center"
              ? el.x + Math.max(0, (el.width - lw) / 2)
              : el.alignment === "right"
                ? el.x + Math.max(0, el.width - lw)
                : el.x;
          page.drawText(line, {
            x: drawX,
            y: lineY,
            size: el.fontSizePt,
            font,
            color: rgb(textRgb.r, textRgb.g, textRgb.b),
            opacity: el.opacity,
            rotate: el.rotation ? degrees(-el.rotation) : undefined,
          });
        }
      }
    }
  }

  const pdfBytes = await pdfDoc.save();
  const safeSku = doc.sku.replace(/[^a-zA-Z0-9_-]/g, "_");
  return {
    pdfBytes,
    fileName: `${safeSku}-editable-${doc.versionLabel}.pdf`,
    warnings: Array.from(new Set(warnings)),
    substitutedFonts: Array.from(substitutedFonts),
  };
}

export function exportEditableArtworkToJson(doc: EditableArtworkDocument): {
  jsonString: string;
  fileName: string;
} {
  const safeSku = doc.sku.replace(/[^a-zA-Z0-9_-]/g, "_");
  return {
    jsonString: JSON.stringify(doc, null, 2),
    fileName: `${safeSku}-editable-model-${doc.versionLabel}.json`,
  };
}
