import zlib from "node:zlib";

const MAX_INFLATED_DOCX_XML_BYTES = 10 * 1024 * 1024; // 10 MB anti-Zip-Bomb cap
const ZIP_LOCAL_SIGNATURE = 0x04034b50;
const ZIP_CENTRAL_SIGNATURE = 0x02014b50;
const ZIP_EOCD_SIGNATURE = 0x06054b50;
const OLE_LEGACY_DOC_SIGNATURE = 0xe011cfd0; // Little-endian 0xD0CF11E0 (.doc Word 97-2003)

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export function docxXmlToPlainText(xml: string): string {
  const withBreaks = xml
    .replace(/<w:tab\b[^>]*\/>/gi, "\t")
    .replace(/<w:(?:br|cr)\b[^>]*\/>/gi, "\n")
    .replace(/<\/w:p>/gi, "\n")
    .replace(/<\/w:tr>/gi, "\n")
    .replace(/<\/w:tc>/gi, "\t");

  const stripped = withBreaks.replace(/<[^>]+>/g, "");
  return decodeXmlEntities(stripped)
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function findEndOfCentralDirectory(buf: Buffer): number {
  const minPos = Math.max(0, buf.length - 65_557);
  for (let pos = buf.length - 22; pos >= minPos; pos--) {
    if (buf.readUInt32LE(pos) === ZIP_EOCD_SIGNATURE) {
      return pos;
    }
  }
  return -1;
}

/**
 * Extracts UTF-8 plain text from a `.docx` (OOXML ZIP) buffer using native `node:zlib`.
 * Supports Word, LibreOffice, and Google Docs `.docx` exports (including streaming data descriptors)
 * while enforcing a strict 10 MB anti-decompression-bomb limit.
 */
export function extractTextFromDocxBuffer(buf: Buffer): string {
  if (buf.length < 22) {
    throw new Error("Invalid .docx file: file is too small or truncated");
  }
  const magic = buf.readUInt32LE(0);
  if (magic === OLE_LEGACY_DOC_SIGNATURE) {
    throw new Error(
      "Legacy Word 97-2003 (.doc) binary format is not supported. Save the file as .docx or .pdf.",
    );
  }
  if (magic !== ZIP_LOCAL_SIGNATURE) {
    throw new Error("Invalid .docx file: expected valid OOXML ZIP header");
  }

  const eocdOffset = findEndOfCentralDirectory(buf);
  if (eocdOffset < 0) {
    throw new Error("Invalid .docx file: ZIP central directory not found");
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buf.readUInt32LE(eocdOffset + 16);

  let ptr = centralDirOffset;
  for (let i = 0; i < totalEntries && ptr + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(ptr) !== ZIP_CENTRAL_SIGNATURE) break;
    const compressionMethod = buf.readUInt16LE(ptr + 10);
    const compressedSize = buf.readUInt32LE(ptr + 20);
    const uncompressedSize = buf.readUInt32LE(ptr + 24);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localHeaderOffset = buf.readUInt32LE(ptr + 42);

    const entryName = buf.subarray(ptr + 46, ptr + 46 + nameLen).toString("utf8");
    ptr += 46 + nameLen + extraLen + commentLen;

    if (entryName !== "word/document.xml") continue;

    if (uncompressedSize > MAX_INFLATED_DOCX_XML_BYTES) {
      throw new Error(
        `DOCX XML exceeds maximum allowed uncompressed size (${MAX_INFLATED_DOCX_XML_BYTES} bytes)`,
      );
    }
    if (
      localHeaderOffset + 30 > buf.length ||
      buf.readUInt32LE(localHeaderOffset) !== ZIP_LOCAL_SIGNATURE
    ) {
      throw new Error("Invalid .docx file: corrupted local header for word/document.xml");
    }

    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buf.length) {
      throw new Error("Invalid .docx file: compressed entry exceeds buffer bounds");
    }

    const rawSlice = buf.subarray(dataStart, dataEnd);
    let xmlBuffer: Buffer;
    if (compressionMethod === 0) {
      xmlBuffer = rawSlice;
    } else if (compressionMethod === 8) {
      xmlBuffer = zlib.inflateRawSync(rawSlice, {
        maxOutputLength: MAX_INFLATED_DOCX_XML_BYTES,
      });
    } else {
      throw new Error(`Unsupported ZIP compression method in .docx: ${compressionMethod}`);
    }

    return docxXmlToPlainText(xmlBuffer.toString("utf8"));
  }

  throw new Error("Invalid .docx file: word/document.xml entry not found in archive");
}
