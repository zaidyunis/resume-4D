import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import dns from "node:dns/promises";
import net from "node:net";

import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import * as cheerio from "cheerio";
import cors from "cors";
import {
  AlignmentType,
  BorderStyle,
  Document,
  LevelFormat,
  Packer,
  Paragraph,
  TabStopType,
  TextRun,
} from "docx";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import mammoth from "mammoth";
import multer from "multer";
import { PDFParse } from "pdf-parse";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

// Production limits. Mirrors client/src/lib/limits.js and the DB triggers.
const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB per file
const MAX_FILES = 10;
const MAX_JOB_TEXT_CHARS = 1_000_000; // ~1 MB of job posting text

const app = express();
app.set("trust proxy", 1);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_BYTES,
    files: MAX_FILES,
  },
});

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Server-side Supabase client used only to validate access tokens.
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
const supabase =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

if (!supabase) {
  console.warn(
    "SUPABASE_URL / SUPABASE_ANON_KEY are not set. API auth will reject all requests until they are configured.",
  );
}

// Verifies the Supabase access token sent by the client and attaches the user.
async function requireAuth(req, res, next) {
  try {
    if (!supabase) {
      return res
        .status(503)
        .json({ error: "Server auth is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY." });
    }
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) {
      return res.status(401).json({ error: "Authentication required." });
    }
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser(token);
    if (error || !user) {
      return res.status(401).json({ error: "Invalid or expired session." });
    }
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
});

const generateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many resume generations. Try again later." },
});

// Blocks Server-Side Request Forgery: only public HTTP(S) hosts are allowed.
function isBlockedIp(ip) {
  if (net.isIP(ip) === 0) return false;
  const v = ip.toLowerCase();
  if (v === "127.0.0.1" || v === "::1" || v.startsWith("::ffff:127.")) return true;
  if (v.startsWith("10.") || v.startsWith("192.168.")) return true;
  if (v.startsWith("169.254.") || v.startsWith("fe80:")) return true; // link-local
  if (v.startsWith("fc") || v.startsWith("fd")) return true; // unique local IPv6
  const m = v.match(/^172\.(\d+)\./);
  if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return true;
  if (v === "0.0.0.0") return true;
  return false;
}

async function assertSafeUrl(parsed) {
  const host = parsed.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost")) {
    throw httpError(400, "That host is not allowed.");
  }
  let addresses = [];
  if (net.isIP(host) !== 0) {
    addresses = [host];
  } else {
    const records = await dns.lookup(host, { all: true });
    addresses = records.map((record) => record.address);
  }
  if (!addresses.length || addresses.some(isBlockedIp)) {
    throw httpError(400, "That host is not allowed.");
  }
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// Fixed house style derived from assets/Resume Template.docx. All values are in
// twips (1 inch = 1440) or half-points for run sizes, matching the DOCX format.
const STYLE = {
  font: "Times New Roman",
  bodyHalfPt: 24, // 12pt
  nameHalfPt: 48, // 24pt
  headingHalfPt: 24, // 12pt bold
  page: { width: 12240, height: 15840 },
  margins: { top: 720, right: 1080, bottom: 270, left: 1080 },
  rightTab: 10080, // page width minus left/right margins
  bullet: "\u2022",
  bulletIndent: { left: 360, hanging: 360 },
};

// Rough one-page capacity used to budget content toward a full page and trim
// only on genuine overflow. The goal is to FILL the page, not stay well under.
const ONE_PAGE = (() => {
  const usableHeight = STYLE.page.height - STYLE.margins.top - STYLE.margins.bottom;
  const usableWidth = STYLE.page.width - STYLE.margins.left - STYLE.margins.right;
  const lineHeight = STYLE.bodyHalfPt * 10 * 1.15; // half-pt -> twips is *10, plus leading
  const maxLines = Math.floor(usableHeight / lineHeight);
  const charsPerLine = Math.floor(usableWidth / (STYLE.bodyHalfPt * 10 * 0.5));
  // Capacity-based bullet target so the resume aims to fill the page.
  const targetBullets = Math.round((maxLines - 16) / 1.25);
  const targetBulletsRange = {
    min: Math.max(8, targetBullets - 4),
    max: targetBullets + 6,
  };
  // Allow a small overflow before trimming, so we err toward a full page.
  const fillUpperLines = Math.round(maxLines * 1.06);
  // Bullets should span nearly the full line so the page does not look empty.
  const minBulletChars = Math.round(charsPerLine * 0.85);
  return {
    maxLines,
    charsPerLine,
    minBulletChars,
    targetBullets,
    targetBulletsRange,
    fillUpperLines,
  };
})();

const allowedOrigin = process.env.CLIENT_ORIGIN;
app.use(
  cors(
    allowedOrigin
      ? { origin: allowedOrigin.split(",").map((value) => value.trim()) }
      : undefined,
  ),
);
app.use(helmet());
app.use(express.json({ limit: "2mb" }));
app.use("/api/", apiLimiter);

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/extract", requireAuth, (req, res, next) => {
  upload.array("files")(req, res, async (err) => {
    if (err) return next(err);
    try {
      if (!req.files?.length) {
        return res.status(400).json({ error: "Upload at least one file." });
      }

      const files = await Promise.all(req.files.map(extractUploadedFile));
      res.json({ files });
    } catch (error) {
      next(error);
    }
  });
});

app.post("/api/fetch-url", requireAuth, async (req, res, next) => {
  try {
    const { url } = req.body;
    if (!url || typeof url !== "string") {
      return res.status(400).json({ error: "URL is required." });
    }

    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return res.status(400).json({ error: "Enter a valid URL." });
    }
    if (!["http:", "https:"].includes(parsed.protocol)) {
      return res.status(400).json({ error: "Only HTTP and HTTPS URLs are supported." });
    }

    await assertSafeUrl(parsed);

    const response = await fetch(parsed, {
      redirect: "error",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; Resume4D/1.0; +https://localhost)",
      },
    });

    if (!response.ok) {
      return res
        .status(400)
        .json({ error: `Unable to fetch posting. HTTP ${response.status}.` });
    }

    const html = await response.text();
    const text = htmlToReadableText(html);

    if (!text) {
      return res.status(400).json({ error: "No readable text found at that URL." });
    }

    res.json({ text });
  } catch (error) {
    next(error);
  }
});

app.post("/api/generate", requireAuth, generateLimiter, async (req, res, next) => {
  try {
    const { contentFiles, jobPosting } = req.body;
    if (!process.env.ANTHROPIC_API_KEY) {
      return res.status(500).json({
        error: "ANTHROPIC_API_KEY is missing. Add it to the server .env file.",
      });
    }

    if (!Array.isArray(contentFiles) || !contentFiles.length) {
      return res.status(400).json({ error: "Profile content files are required." });
    }

    if (contentFiles.length > MAX_FILES) {
      return res.status(400).json({ error: `At most ${MAX_FILES} content files are allowed.` });
    }

    if (typeof jobPosting !== "string" || !jobPosting.trim()) {
      return res.status(400).json({ error: "A job posting is required." });
    }

    if (jobPosting.length > MAX_JOB_TEXT_CHARS) {
      return res.status(400).json({ error: "The job posting is too long." });
    }

    const claudeResult = await generateTailoredResume({ contentFiles, jobPosting });
    const normalized = normalizeClaudeResult(claudeResult);
    normalized.resume = fitToOnePage(normalized.resume);
    normalized.previewText = buildPreviewText(normalized.resume);

    const docxBuffer = await buildResumeDocx(normalized.resume);

    res.json({
      hardKeywords: normalized.hardKeywords,
      softKeywords: normalized.softKeywords,
      previewText: normalized.previewText,
      filename: "tailored-resume.docx",
      docxBase64: docxBuffer.toString("base64"),
    });
  } catch (error) {
    next(error);
  }
});

app.use((error, _req, res, _next) => {
  console.error(error);

  if (error instanceof multer.MulterError) {
    const message =
      error.code === "LIMIT_FILE_SIZE"
        ? `Each file must be ${MAX_FILE_BYTES / (1024 * 1024)} MB or smaller.`
        : error.code === "LIMIT_FILE_COUNT"
          ? `Upload at most ${MAX_FILES} files at a time.`
          : "Upload failed. Check your files and try again.";
    return res.status(413).json({ error: message });
  }

  const status = error.status || 500;
  res.status(status).json({
    error:
      status === 500
        ? "Something went wrong while processing the request."
        : error.message,
  });
});

async function extractUploadedFile(file) {
  const extension = file.originalname.split(".").pop()?.toLowerCase();
  let text = "";

  try {
    if (file.mimetype === "application/pdf" || extension === "pdf") {
      const parser = new PDFParse({ data: file.buffer });
      try {
        const parsed = await parser.getText();
        text = parsed.text;
      } finally {
        await parser.destroy();
      }
    } else if (
      file.mimetype ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      extension === "docx"
    ) {
      const parsed = await mammoth.extractRawText({ buffer: file.buffer });
      text = parsed.value;
    } else if (
      file.mimetype?.startsWith("text/") ||
      ["txt", "md", "markdown"].includes(extension)
    ) {
      text = file.buffer.toString("utf8");
    } else {
      const error = new Error(
        `${file.originalname} is not supported. Upload PDF, DOCX, TXT, or Markdown files.`,
      );
      error.status = 400;
      throw error;
    }
  } catch (error) {
    if (error.status) throw error;
    const wrapped = new Error(`Could not read ${file.originalname}. Try another file format.`);
    wrapped.status = 400;
    throw wrapped;
  }

  return {
    name: file.originalname,
    type: extension || file.mimetype || "unknown",
    text: normalizeWhitespace(text),
  };
}

function htmlToReadableText(html) {
  const $ = cheerio.load(html);
  $("script, style, noscript, svg, nav, footer, header, form").remove();
  const mainText = $("main").text() || $("body").text();
  return normalizeWhitespace(mainText);
}

function normalizeWhitespace(text = "") {
  return text
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

async function generateTailoredResume({ contentFiles, jobPosting }) {
  const contentPool = contentFiles
    .map((file, index) => `SOURCE FILE ${index + 1}: ${file.name}\n${file.text}`)
    .join("\n\n---\n\n");

  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 6000,
    temperature: 0.2,
    system: [
      "You are Resume Tailor, an expert resume writer.",
      "The application renders your JSON into a fixed, professional one-page Word format, so you control the CONTENT and STRUCTURE, not visual styling, fonts, or spacing.",
      "Absolute rule: never invent, embellish, or assume. Use only facts explicitly present in the candidate's content pool. Do not fabricate employers, job titles, dates, locations, metrics, numbers, degrees, GPAs, awards, certifications, tools, or outcomes.",
      "You may reframe, condense, reorder, and re-emphasize the candidate's real material so that it naturally surfaces the job posting's keywords.",
      "You decide which sections exist, what they are named, and their order, based on what the candidate actually has and what the job values.",
      "Return strict JSON only: no markdown, no code fences, no commentary.",
    ].join(" "),
    messages: [
      {
        role: "user",
        content: `
Produce a tailored, one-page resume for the job posting below, using ONLY the candidate's content pool.

Return a single JSON object with EXACTLY this shape:
{
  "hardKeywords": ["..."],
  "softKeywords": ["..."],
  "resume": {
    "name": "Candidate full name (from the content pool)",
    "contact": "Single line such as: City, ST | (555) 555-5555 | email@example.com (include only parts present in the content pool, joined by ' | ')",
    "sections": [
      {
        "heading": "SECTION HEADING IN THE STYLE YOU CHOOSE",
        "layout": "entries",
        "entries": [
          {
            "organization": "Employer / school / project name",
            "location": "City, ST (omit if unknown)",
            "title": "Role / degree / position (omit if not applicable)",
            "group": "Team or group (optional, omit if unknown)",
            "dateRange": "e.g. 2021 - 2023 (omit if unknown)",
            "summary": "Optional single summary line (omit if not useful)",
            "bullets": ["Achievement-oriented line", "..."]
          }
        ]
      },
      {
        "heading": "SKILLS, ACTIVITIES & INTERESTS",
        "layout": "list",
        "items": [
          { "label": "Technical Skills", "value": "..." },
          { "label": "Languages", "value": "..." }
        ]
      }
    ]
  }
}

WHAT TO DO:
- Extract hardKeywords (tools, technologies, methods, certifications, domain nouns) and softKeywords (collaboration, leadership, communication, ownership traits) from the job posting.
- Choose, name, and order the sections to best fit THIS candidate and THIS job. For example, if the candidate has many projects but little leadership, include a "PROJECTS" section instead of "LEADERSHIP". Add or omit sections freely. Common choices: EDUCATION, EXPERIENCE, PROJECTS, LEADERSHIP, SKILLS.
- Use "layout": "entries" for sections built from organizations/roles/projects (education, experience, projects, leadership). Each entry uses organization + optional location/title/group/dateRange/summary + bullets.
- Use "layout": "list" for compact label/value sections (skills, activities, interests, languages).
- Reframe and reorder the candidate's real content so the most relevant, keyword-aligned material comes first.
- Naturally weave the posting's keywords into the candidate's own voice. Do NOT copy phrases or sentences verbatim from the job posting; paraphrase so the writing reads naturally while still surfacing the keywords.
- Write bullets in an achievement-oriented style (action -> what you did -> result) ONLY when the source supports the result; otherwise describe the real work without inventing outcomes.

FILL ONE FULL PAGE:
- Produce a COMPLETE one-page resume that FILLS the page. Aim for roughly ${ONE_PAGE.targetBullets} bullet points total across all sections (about ${ONE_PAGE.targetBulletsRange.min}-${ONE_PAGE.targetBulletsRange.max}), typically 3-5 bullets per role.
- Include all of the candidate's relevant roles, projects, leadership, and skills that fit on one page; do not leave large empty space in the lower half of the page.
- Write each bullet long enough to span nearly the full width of its line(s): aim for about ${ONE_PAGE.charsPerLine} characters on a single-line bullet (at least ${ONE_PAGE.minBulletChars}), and roughly fill the second line when a bullet wraps. Never exceed two lines. Avoid short bullets that leave large empty space at the end of a line, since that makes the resume look unfinished.
- Prioritize the most relevant, keyword-aligned content first, but keep including real supporting content until the page is full.
- It is better to fill the page than to under-fill it; a slight overflow is acceptable and the app will trim if needed.
- Do NOT pad with invented or embellished content to fill space. If the candidate genuinely lacks enough real material, a shorter resume is acceptable.

WHAT NOT TO DO:
- Do not invent or embellish any fact, number, date, or outcome.
- Do not fabricate contact details; omit any contact part not present in the content pool.
- Do not include a keyword in the resume unless the content pool genuinely supports it.
- Do not use em dashes or en dashes anywhere in the text; write naturally using commas, periods, or "and".
- Do not end bullet descriptions with a period; they are fragments, not full sentences.
- Do not output anything except the JSON object.

JOB POSTING:
${jobPosting}

CANDIDATE CONTENT POOL:
${contentPool}
        `.trim(),
      },
    ],
  });

  const text = message.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n");

  return parseClaudeJson(text);
}

function parseClaudeJson(text) {
  const trimmed = text.trim();
  const withoutFence = trimmed
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const start = withoutFence.indexOf("{");
  const end = withoutFence.lastIndexOf("}");

  if (start === -1 || end === -1) {
    throw new Error("Claude did not return valid JSON.");
  }

  return JSON.parse(withoutFence.slice(start, end + 1));
}

function cleanString(value) {
  return typeof value === "string" ? value.trim() : "";
}

// Remove em/en dashes (and the horizontal bar) from generated prose, replacing
// them with natural punctuation. Date ranges use a plain hyphen ("-"), which is
// a different character and is intentionally left untouched.
function sanitizeProse(value) {
  return cleanString(value)
    .replace(/\s*[\u2013\u2014\u2015]\s*/g, ", ")
    .replace(/\s*,\s*,+/g, ", ")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s,]+|[\s,]+$/g, "");
}

function stripTrailingPeriod(value) {
  // Bullets are fragments, not full sentences, so drop a single trailing period
  // (but leave ellipses and other terminal punctuation alone).
  return value.replace(/(?<!\.)\.\s*$/, "");
}

function normalizeBullets(bullets) {
  if (!Array.isArray(bullets)) return [];
  return bullets
    .map((bullet) =>
      stripTrailingPeriod(
        sanitizeProse(cleanString(bullet).replace(/^[-*\u2022]\s*/, "")),
      ),
    )
    .filter(Boolean);
}

function normalizeEntry(entry) {
  if (!entry || typeof entry !== "object") return null;
  const normalized = {
    organization: cleanString(entry.organization),
    location: cleanString(entry.location),
    title: cleanString(entry.title),
    group: cleanString(entry.group),
    dateRange: cleanString(entry.dateRange),
    summary: sanitizeProse(entry.summary),
    bullets: normalizeBullets(entry.bullets),
  };

  const hasContent =
    normalized.organization ||
    normalized.title ||
    normalized.summary ||
    normalized.bullets.length;
  return hasContent ? normalized : null;
}

function normalizeListItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => {
      if (typeof item === "string") {
        return { label: "", value: sanitizeProse(item) };
      }
      return {
        label: cleanString(item?.label),
        value: sanitizeProse(item?.value),
      };
    })
    .filter((item) => item.label || item.value);
}

export function normalizeClaudeResult(result) {
  const resume = result.resume || {};
  const sections = Array.isArray(resume.sections)
    ? resume.sections
        .map((section) => {
          const heading = cleanString(section.heading) || "SECTION";
          const entries = (Array.isArray(section.entries) ? section.entries : [])
            .map(normalizeEntry)
            .filter(Boolean);
          const items = normalizeListItems(section.items);
          const layout =
            section.layout === "list" || (!entries.length && items.length)
              ? "list"
              : "entries";
          return { heading, layout, entries, items };
        })
        .filter((section) => section.entries.length || section.items.length)
    : [];

  const normalized = {
    hardKeywords: normalizeKeywords(result.hardKeywords),
    softKeywords: normalizeKeywords(result.softKeywords),
    resume: {
      name: cleanString(resume.name) || "Your Name",
      contact: cleanString(resume.contact),
      sections,
    },
  };

  normalized.previewText = buildPreviewText(normalized.resume);
  return normalized;
}

function normalizeKeywords(keywords) {
  if (!Array.isArray(keywords)) return [];
  return keywords
    .map((keyword) => cleanString(keyword))
    .filter(Boolean)
    .slice(0, 30);
}

function buildPreviewText(resume) {
  const lines = [resume.name];
  if (resume.contact) lines.push(resume.contact);
  lines.push("");

  resume.sections.forEach((section) => {
    lines.push(section.heading.toUpperCase());

    if (section.layout === "list") {
      section.items.forEach((item) => {
        lines.push(item.label ? `${item.label}: ${item.value}` : item.value);
      });
    } else {
      section.entries.forEach((entry) => {
        const orgLine = [entry.organization, entry.location]
          .filter(Boolean)
          .join("  -  ");
        if (orgLine) lines.push(orgLine);

        const titleLine = [
          [entry.title, entry.group].filter(Boolean).join(", "),
          entry.dateRange,
        ]
          .filter(Boolean)
          .join("  -  ");
        if (titleLine) lines.push(titleLine);

        if (entry.summary) lines.push(entry.summary);
        entry.bullets.forEach((bullet) => lines.push(`- ${bullet}`));
      });
    }

    lines.push("");
  });

  return lines.join("\n").trim();
}

function estimateLines(resume) {
  const charsPerLine = ONE_PAGE.charsPerLine;
  let lines = 1.5; // name
  if (resume.contact) lines += 1;
  lines += 0.5;

  resume.sections.forEach((section) => {
    lines += 1.5; // heading + rule
    if (section.layout === "list") {
      section.items.forEach((item) => {
        const len = `${item.label}: ${item.value}`.length;
        lines += Math.max(1, Math.ceil(len / charsPerLine));
      });
    } else {
      section.entries.forEach((entry) => {
        if (entry.organization || entry.location) lines += 1;
        if (entry.title || entry.group || entry.dateRange) lines += 1;
        if (entry.summary) lines += Math.max(1, Math.ceil(entry.summary.length / charsPerLine));
        entry.bullets.forEach((bullet) => {
          lines += Math.max(1, Math.ceil(bullet.length / charsPerLine));
        });
        lines += 0.3;
      });
    }
    lines += 0.3;
  });

  return lines;
}

function trimOneBullet(resume) {
  // Remove the last bullet from the entry that currently has the most bullets.
  let target = null;
  let mostBullets = 1;
  resume.sections.forEach((section) => {
    section.entries.forEach((entry) => {
      if (entry.bullets.length > mostBullets) {
        mostBullets = entry.bullets.length;
        target = entry;
      }
    });
  });
  if (!target) return false;
  target.bullets.pop();
  return true;
}

export function fitToOnePage(originalResume) {
  const resume = {
    name: originalResume.name,
    contact: originalResume.contact,
    sections: originalResume.sections.map((section) => ({
      heading: section.heading,
      layout: section.layout,
      entries: (section.entries || []).map((entry) => ({
        ...entry,
        bullets: [...(entry.bullets || [])],
      })),
      items: [...(section.items || [])],
    })),
  };

  let guard = 0;
  while (estimateLines(resume) > ONE_PAGE.fillUpperLines && guard < 300) {
    if (!trimOneBullet(resume)) break;
    guard += 1;
  }

  return resume;
}

function headingParagraph(text) {
  return new Paragraph({
    spacing: { before: 160, after: 40 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 4, space: 1, color: "000000" },
    },
    children: [
      new TextRun({
        text: text.toUpperCase(),
        bold: true,
        size: STYLE.headingHalfPt,
        font: STYLE.font,
      }),
    ],
  });
}

function rightTabParagraph(leftRuns, rightText, spacingBefore = 80) {
  const children = [...leftRuns];
  if (rightText) {
    children.push(new TextRun({ text: `\t${rightText}`, size: STYLE.bodyHalfPt, font: STYLE.font }));
  }
  return new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: STYLE.rightTab }],
    spacing: { before: spacingBefore, after: 0 },
    children,
  });
}

function bodyParagraph(text, options = {}) {
  return new Paragraph({
    spacing: { before: 0, after: 0 },
    children: [
      new TextRun({ text, size: STYLE.bodyHalfPt, font: STYLE.font, ...options }),
    ],
  });
}

function bulletParagraph(text) {
  return new Paragraph({
    numbering: { reference: "resume-bullets", level: 0 },
    spacing: { before: 0, after: 0 },
    children: [new TextRun({ text, size: STYLE.bodyHalfPt, font: STYLE.font })],
  });
}

function renderEntry(entry) {
  const paragraphs = [];

  if (entry.organization || entry.location) {
    paragraphs.push(
      rightTabParagraph(
        [
          new TextRun({
            text: entry.organization,
            bold: true,
            size: STYLE.bodyHalfPt,
            font: STYLE.font,
          }),
        ],
        entry.location,
      ),
    );
  }

  const titleText = [entry.title, entry.group].filter(Boolean).join(", ");
  if (titleText || entry.dateRange) {
    paragraphs.push(
      rightTabParagraph(
        titleText
          ? [
              new TextRun({
                text: titleText,
                italics: true,
                size: STYLE.bodyHalfPt,
                font: STYLE.font,
              }),
            ]
          : [],
        entry.dateRange,
        20,
      ),
    );
  }

  if (entry.summary) {
    paragraphs.push(bodyParagraph(entry.summary));
  }

  entry.bullets.forEach((bullet) => paragraphs.push(bulletParagraph(bullet)));
  return paragraphs;
}

function renderListItem(item) {
  const children = [];
  if (item.label) {
    children.push(
      new TextRun({
        text: `${item.label}: `,
        bold: true,
        size: STYLE.bodyHalfPt,
        font: STYLE.font,
      }),
    );
  }
  children.push(
    new TextRun({ text: item.value, size: STYLE.bodyHalfPt, font: STYLE.font }),
  );
  return new Paragraph({ spacing: { before: 0, after: 0 }, children });
}

export async function buildResumeDocx(resume) {
  const children = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 0 },
      children: [
        new TextRun({ text: resume.name, size: STYLE.nameHalfPt, font: STYLE.font }),
      ],
    }),
  ];

  if (resume.contact) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [
          new TextRun({ text: resume.contact, size: STYLE.bodyHalfPt, font: STYLE.font }),
        ],
      }),
    );
  }

  resume.sections.forEach((section) => {
    children.push(headingParagraph(section.heading));
    if (section.layout === "list") {
      section.items.forEach((item) => children.push(renderListItem(item)));
    } else {
      section.entries.forEach((entry) => {
        renderEntry(entry).forEach((paragraph) => children.push(paragraph));
      });
    }
  });

  const doc = new Document({
    styles: {
      default: {
        document: { run: { font: STYLE.font, size: STYLE.bodyHalfPt } },
      },
    },
    numbering: {
      config: [
        {
          reference: "resume-bullets",
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: STYLE.bullet,
              alignment: AlignmentType.LEFT,
              style: {
                paragraph: {
                  indent: {
                    left: STYLE.bulletIndent.left,
                    hanging: STYLE.bulletIndent.hanging,
                  },
                },
              },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: STYLE.page.width, height: STYLE.page.height },
            margin: { ...STYLE.margins },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}

const port = process.env.PORT || 3001;
app.listen(port, () => {
  console.log(`Resume 4D API listening on http://localhost:${port}`);
});
