/**
 * Lightweight zero-dependency PDF 1.4 generator for filled legal contracts.
 * Uses standard Type1 Helvetica + WinAnsiEncoding so Portuguese diacritics
 * (`á, é, í, ó, ú, ã, õ, â, ê, ô, ç, º, ª, –, —`) render cleanly across viewers.
 */

const PAGE_WIDTH = 595; // A4 pt
const PAGE_HEIGHT = 842; // A4 pt
const MARGIN_X = 54;
const MARGIN_TOP = 64;
const MARGIN_BOTTOM = 60;
const LINE_HEIGHT = 15;
const MAX_CHARS_PER_LINE = 82;

function normalizeTextForPdf(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/\uFB00/g, "ff")
    .replace(/\uFB01/g, "fi")
    .replace(/\uFB02/g, "fl")
    .replace(/\uFB03/g, "ffi")
    .replace(/\uFB04/g, "ffl")
    .replace(/\u20AC/g, "EUR")
    .replace(/\u00A0/g, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "");
}

function toWinAnsiHex(text: string): string {
  const bytes: number[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 32;
    if (code >= 0x20 && code <= 0x7e) {
      bytes.push(code);
    } else if (code >= 0xa0 && code <= 0xff) {
      bytes.push(code);
    } else if (code === 0x2013) {
      bytes.push(0x96); // en-dash
    } else if (code === 0x2014) {
      bytes.push(0x97); // em-dash
    } else if (code === 0x2018) {
      bytes.push(0x91);
    } else if (code === 0x2019) {
      bytes.push(0x92);
    } else if (code === 0x201c) {
      bytes.push(0x93);
    } else if (code === 0x201d) {
      bytes.push(0x94);
    } else if (code === 0x2022) {
      bytes.push(0x95);
    } else if (code === 0x2026) {
      bytes.push(0x85);
    } else {
      bytes.push(0x3f); // '?' fallback for unsupported emoji/glyphs
    }
  }
  return `<${Buffer.from(bytes).toString("hex").toUpperCase()}>`;
}

function wrapParagraph(paragraph: string, maxChars: number): string[] {
  const trimmed = paragraph.replace(/\r/g, "");
  if (!trimmed.trim()) return [""];
  const words = trimmed.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function generateSimpleContractPdf(title: string, bodyText: string): Buffer {
  const cleanTitle = normalizeTextForPdf(title);
  const rawParagraphs = normalizeTextForPdf(bodyText).replace(/\r\n/g, "\n").split("\n");
  const allLines: Array<{ text: string; bold: boolean; size: number }> = [
    { text: cleanTitle.trim().toUpperCase(), bold: true, size: 13 },
    { text: "", bold: false, size: 10 },
  ];

  for (const p of rawParagraphs) {
    const isHeading =
      /^(CL[ÁA]USULA\b|CONTRATANTE:|CONTRATADO:|OBJETO:|TESTEMUNHAS:)/i.test(p.trim()) &&
      p.trim().length <= 100;
    const wrapped = wrapParagraph(p, isHeading ? 74 : MAX_CHARS_PER_LINE);
    for (const line of wrapped) {
      allLines.push({ text: line, bold: isHeading, size: isHeading ? 10.5 : 10 });
    }
  }

  const linesPerPage = Math.floor((PAGE_HEIGHT - MARGIN_TOP - MARGIN_BOTTOM) / LINE_HEIGHT);
  const pages: Array<typeof allLines> = [];
  for (let i = 0; i < allLines.length; i += linesPerPage) {
    pages.push(allLines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) {
    pages.push([{ text: title, bold: true, size: 13 }]);
  }

  // Build PDF objects:
  // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold, then pairs of (Page, ContentStream)
  const objects: string[] = [];
  const pageObjNums: number[] = [];

  const firstPageObj = 5;
  for (let idx = 0; idx < pages.length; idx++) {
    pageObjNums.push(firstPageObj + idx * 2);
  }

  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pages.length} >>\nendobj\n`,
  );
  objects.push(
    "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n",
  );
  objects.push(
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n",
  );

  for (let idx = 0; idx < pages.length; idx++) {
    const pageNum = firstPageObj + idx * 2;
    const contentNum = pageNum + 1;
    const pageLines = pages[idx] ?? [];

    const streamOps: string[] = ["BT"];
    let y = PAGE_HEIGHT - MARGIN_TOP;
    for (const line of pageLines) {
      if (line.text) {
        const fontRef = line.bold ? "/F2" : "/F1";
        streamOps.push(`${fontRef} ${line.size} Tf`);
        streamOps.push(`1 0 0 1 ${MARGIN_X} ${y} Tm`);
        streamOps.push(`${toWinAnsiHex(line.text)} Tj`);
      }
      y -= LINE_HEIGHT;
    }
    // Footer page number
    streamOps.push("/F1 8 Tf");
    streamOps.push(`1 0 0 1 ${PAGE_WIDTH - 110} 28 Tm`);
    streamOps.push(`${toWinAnsiHex(`Página ${idx + 1} de ${pages.length}`)} Tj`);
    streamOps.push("ET");

    const streamStr = streamOps.join("\n");
    const streamLen = Buffer.byteLength(streamStr, "latin1");

    objects.push(
      `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNum} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentNum} 0 obj\n<< /Length ${streamLen} >>\nstream\n${streamStr}\nendstream\nendobj\n`,
    );
  }

  let body = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, "latin1"));
    body += obj;
  }

  const xrefOffset = Buffer.byteLength(body, "latin1");
  body += `xref\n0 ${objects.length + 1}\n`;
  body += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i++) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(body, "latin1");
}
