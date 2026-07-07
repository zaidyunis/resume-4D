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

export function estimateLines(resume, onePage) {
  const charsPerLine = onePage.charsPerLine;
  let lines = 1.5;
  if (resume.contact) lines += 1;
  lines += 0.5;

  resume.sections.forEach((section) => {
    lines += 1.5;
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

export function fitToOnePage(originalResume, onePage) {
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
  while (estimateLines(resume, onePage) > onePage.fillUpperLines && guard < 300) {
    if (!trimOneBullet(resume)) break;
    guard += 1;
  }

  return resume;
}

function headingParagraph(text, style) {
  return new Paragraph({
    spacing: { before: 160, after: 40 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 4, space: 1, color: "000000" },
    },
    children: [
      new TextRun({
        text: text.toUpperCase(),
        bold: true,
        size: style.headingHalfPt,
        font: style.font,
      }),
    ],
  });
}

function rightTabParagraph(style, leftRuns, rightText, spacingBefore = 80) {
  const children = [...leftRuns];
  if (rightText) {
    children.push(
      new TextRun({ text: `\t${rightText}`, size: style.bodyHalfPt, font: style.font }),
    );
  }
  return new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: style.rightTab }],
    spacing: { before: spacingBefore, after: 0 },
    children,
  });
}

function bodyParagraph(style, text, options = {}) {
  return new Paragraph({
    spacing: { before: 0, after: 0 },
    children: [
      new TextRun({ text, size: style.bodyHalfPt, font: style.font, ...options }),
    ],
  });
}

function bulletParagraph(style, text) {
  return new Paragraph({
    numbering: { reference: "resume-bullets", level: 0 },
    spacing: { before: 0, after: 0 },
    children: [new TextRun({ text, size: style.bodyHalfPt, font: style.font })],
  });
}

function renderEntry(style, entry) {
  const paragraphs = [];

  if (entry.organization || entry.location) {
    paragraphs.push(
      rightTabParagraph(
        style,
        [
          new TextRun({
            text: entry.organization,
            bold: true,
            size: style.bodyHalfPt,
            font: style.font,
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
        style,
        titleText
          ? [
              new TextRun({
                text: titleText,
                italics: true,
                size: style.bodyHalfPt,
                font: style.font,
              }),
            ]
          : [],
        entry.dateRange,
        20,
      ),
    );
  }

  if (entry.summary) {
    paragraphs.push(bodyParagraph(style, entry.summary));
  }

  entry.bullets.forEach((bullet) => paragraphs.push(bulletParagraph(style, bullet)));
  return paragraphs;
}

function renderListItem(style, item) {
  const children = [];
  if (item.label) {
    children.push(
      new TextRun({
        text: `${item.label}: `,
        bold: true,
        size: style.bodyHalfPt,
        font: style.font,
      }),
    );
  }
  children.push(
    new TextRun({ text: item.value, size: style.bodyHalfPt, font: style.font }),
  );
  return new Paragraph({ spacing: { before: 0, after: 0 }, children });
}

export async function buildResumeDocx(resume, style) {
  const children = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 0 },
      children: [
        new TextRun({ text: resume.name, size: style.nameHalfPt, font: style.font }),
      ],
    }),
  ];

  if (resume.contact) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [
          new TextRun({ text: resume.contact, size: style.bodyHalfPt, font: style.font }),
        ],
      }),
    );
  }

  resume.sections.forEach((section) => {
    children.push(headingParagraph(section.heading, style));
    if (section.layout === "list") {
      section.items.forEach((item) => children.push(renderListItem(style, item)));
    } else {
      section.entries.forEach((entry) => {
        renderEntry(style, entry).forEach((paragraph) => children.push(paragraph));
      });
    }
  });

  const doc = new Document({
    styles: {
      default: {
        document: { run: { font: style.font, size: style.bodyHalfPt } },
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
              text: style.bullet,
              alignment: AlignmentType.LEFT,
              style: {
                paragraph: {
                  indent: {
                    left: style.bulletIndent.left,
                    hanging: style.bulletIndent.hanging,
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
            size: { width: style.page.width, height: style.page.height },
            margin: { ...style.margins },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
