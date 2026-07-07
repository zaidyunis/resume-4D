import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import JSZip from "jszip";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_TEMPLATE_PATH = path.resolve(
  __dirname,
  "../../assets/Resume Templatev1.docx",
);

export const FALLBACK_STYLE = {
  font: "Times New Roman",
  bodyHalfPt: 24,
  nameHalfPt: 48,
  headingHalfPt: 24,
  page: { width: 12240, height: 15840 },
  margins: { top: 720, right: 1080, bottom: 270, left: 1080 },
  bullet: "\u2022",
  bulletIndent: { left: 360, hanging: 360 },
};

let cachedDefaultStyle = null;

function attr(tag, name) {
  const match = tag.match(new RegExp(`${name}="([^"]+)"`));
  return match ? match[1] : null;
}

function intAttr(tag, name, fallback) {
  const value = attr(tag, name);
  if (value == null) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function stripXml(text) {
  return text.replace(/<[^>]+>/g, "").trim();
}

function collectTags(xml, tagName) {
  const pattern = new RegExp(`<w:${tagName}\\b[^>]*(?:/>|>[\\s\\S]*?</w:${tagName}>)`, "g");
  return xml.match(pattern) || [];
}

function runsFromParagraph(paragraphXml) {
  return collectTags(paragraphXml, "r").map((runXml) => {
    const text = collectTags(runXml, "t")
      .map(stripXml)
      .join("");
    const rPr = runXml.match(/<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>/)?.[0] || "";
    const pPr = paragraphXml.match(/<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>/)?.[0] || "";
    return {
      text,
      size: intAttr(rPr, "w:sz", null) ?? intAttr(rPr, "w:szCs", null),
      font:
        attr(rPr, "w:ascii") ||
        attr(rPr, "w:hAnsi") ||
        attr(rPr.match(/<w:rFonts\b[^>]*>/)?.[0] || "", "w:ascii"),
      bold: /<w:b\b/.test(rPr) && !/<w:b w:val="0"/.test(rPr),
      centered: /<w:jc w:val="center"/.test(pPr),
      hasBottomBorder: /<w:bottom\b/.test(pPr),
      isBullet: /<w:numPr\b/.test(pPr),
      indentLeft: intAttr(pPr.match(/<w:ind\b[^>]*>/)?.[0] || "", "w:left", null),
      indentHanging: intAttr(pPr.match(/<w:ind\b[^>]*>/)?.[0] || "", "w:hanging", null),
    };
  });
}

function pickMostCommon(items, fallback) {
  const counts = new Map();
  for (const item of items) {
    if (!item) continue;
    counts.set(item, (counts.get(item) || 0) + 1);
  }
  let winner = fallback;
  let best = 0;
  for (const [key, count] of counts) {
    if (count > best) {
      best = count;
      winner = key;
    }
  }
  return winner;
}

function buildStyleProfile(documentXml, stylesXml = "") {
  const paragraphs = collectTags(documentXml, "p");
  const allRuns = paragraphs.flatMap(runsFromParagraph).filter((run) => run.text);

  const sectPr =
    documentXml.match(/<w:sectPr\b[^>]*>[\s\S]*?<\/w:sectPr>/)?.[0] ||
    documentXml.match(/<w:sectPr\b[^/>]*\/>/)?.[0] ||
    "";
  const pgSz = sectPr.match(/<w:pgSz\b[^>]*>/)?.[0] || "";
  const pgMar = sectPr.match(/<w:pgMar\b[^>]*>/)?.[0] || "";

  const page = {
    width: intAttr(pgSz, "w:w", FALLBACK_STYLE.page.width),
    height: intAttr(pgSz, "w:h", FALLBACK_STYLE.page.height),
  };
  const margins = {
    top: intAttr(pgMar, "w:top", FALLBACK_STYLE.margins.top),
    right: intAttr(pgMar, "w:right", FALLBACK_STYLE.margins.right),
    bottom: intAttr(pgMar, "w:bottom", FALLBACK_STYLE.margins.bottom),
    left: intAttr(pgMar, "w:left", FALLBACK_STYLE.margins.left),
  };

  const docDefaults = stylesXml.match(/<w:docDefaults\b[\s\S]*?<\/w:docDefaults>/)?.[0] || "";
  const defaultRun = docDefaults.match(/<w:rPrDefault\b[\s\S]*?<\/w:rPrDefault>/)?.[0] || "";
  const defaultFont =
    attr(defaultRun.match(/<w:rFonts\b[^>]*>/)?.[0] || "", "w:ascii") || FALLBACK_STYLE.font;
  const defaultSize =
    intAttr(defaultRun, "w:sz", null) ??
    intAttr(defaultRun, "w:szCs", null) ??
    FALLBACK_STYLE.bodyHalfPt;

  const bodySizes = allRuns
    .filter((run) => run.size && run.text.length > 2 && !run.bold)
    .map((run) => run.size);
  const bodyHalfPt = pickMostCommon(bodySizes, defaultSize) || FALLBACK_STYLE.bodyHalfPt;

  const bodyFonts = allRuns
    .filter((run) => run.font && run.text.length > 2)
    .map((run) => run.font);
  const font = pickMostCommon(bodyFonts, defaultFont) || FALLBACK_STYLE.font;

  const nameCandidate = allRuns
    .filter((run) => run.centered && run.text.length > 2)
    .sort((a, b) => (b.size || 0) - (a.size || 0))[0];
  const nameHalfPt = nameCandidate?.size || Math.max(bodyHalfPt * 2, FALLBACK_STYLE.nameHalfPt);

  const headingCandidate = allRuns.find(
    (run) => run.bold && (run.hasBottomBorder || run.text === run.text.toUpperCase()),
  );
  const headingHalfPt = headingCandidate?.size || bodyHalfPt || FALLBACK_STYLE.headingHalfPt;

  const bulletRun = allRuns.find((run) => run.isBullet);
  const bulletIndent = {
    left: bulletRun?.indentLeft ?? FALLBACK_STYLE.bulletIndent.left,
    hanging: bulletRun?.indentHanging ?? FALLBACK_STYLE.bulletIndent.hanging,
  };

  const rightTab = page.width - margins.left - margins.right + margins.left;

  return {
    font,
    bodyHalfPt,
    nameHalfPt,
    headingHalfPt,
    page,
    margins,
    rightTab,
    bullet: FALLBACK_STYLE.bullet,
    bulletIndent,
  };
}

export function computeOnePage(style) {
  const usableHeight = style.page.height - style.margins.top - style.margins.bottom;
  const usableWidth = style.page.width - style.margins.left - style.margins.right;
  const lineHeight = style.bodyHalfPt * 10 * 1.15;
  const maxLines = Math.floor(usableHeight / lineHeight);
  const charsPerLine = Math.floor(usableWidth / (style.bodyHalfPt * 10 * 0.5));
  const targetBullets = Math.round((maxLines - 16) / 1.25);
  return {
    maxLines,
    charsPerLine,
    minBulletChars: Math.round(charsPerLine * 0.85),
    targetBullets,
    targetBulletsRange: {
      min: Math.max(8, targetBullets - 4),
      max: targetBullets + 6,
    },
    fillUpperLines: Math.round(maxLines * 1.06),
  };
}

async function readDocxParts(buffer) {
  if (!buffer?.length) {
    throw new Error("Empty template file.");
  }
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error("Invalid .docx file.");
  }

  const documentFile = zip.file("word/document.xml");
  if (!documentFile) {
    throw new Error("Missing word/document.xml in template.");
  }

  const documentXml = await documentFile.async("string");
  const stylesFile = zip.file("word/styles.xml");
  const stylesXml = stylesFile ? await stylesFile.async("string") : "";
  return { documentXml, stylesXml };
}

export async function extractStyleFromDocx(buffer) {
  const { documentXml, stylesXml } = await readDocxParts(buffer);
  return buildStyleProfile(documentXml, stylesXml);
}

function withRightTab(style) {
  return {
    ...style,
    rightTab: style.page.width - style.margins.left - style.margins.right + style.margins.left,
  };
}

export async function loadDefaultStyleProfile() {
  if (cachedDefaultStyle) return cachedDefaultStyle;
  try {
    const buffer = await fs.readFile(DEFAULT_TEMPLATE_PATH);
    cachedDefaultStyle = withRightTab(await extractStyleFromDocx(buffer));
  } catch {
    cachedDefaultStyle = withRightTab({
      ...FALLBACK_STYLE,
      rightTab:
        FALLBACK_STYLE.page.width -
        FALLBACK_STYLE.margins.left -
        FALLBACK_STYLE.margins.right +
        FALLBACK_STYLE.margins.left,
    });
  }
  return cachedDefaultStyle;
}
