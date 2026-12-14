// Shared by client (UX only) and server (enforced). Keep it dependency-free.

export type Kind = "image" | "pdf" | "doc" | "sheet" | "slides";

export const ALLOWED: Record<string, Kind> = {
  jpg: "image", jpeg: "image", png: "image", gif: "image", webp: "image",
  heic: "image", heif: "image", bmp: "image", tif: "image", tiff: "image",
  avif: "image", svg: "image",
  pdf: "pdf",
  doc: "doc", docx: "doc", odt: "doc", rtf: "doc",
  ppt: "slides", pptx: "slides", odp: "slides",
  xls: "sheet", xlsx: "sheet", ods: "sheet", csv: "sheet",
};

export const ACCEPT_ATTR = Object.keys(ALLOWED).map((e) => "." + e).join(",");

export function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i < 0 ? "" : name.slice(i + 1).toLowerCase();
}

export function isAllowedName(name: string): boolean {
  return extOf(name) in ALLOWED;
}

/** Bytes to read from the start of an object for the signature check. */
export const SNIFF_BYTES = 8192;

const OLE2 = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ZIP = [0x50, 0x4b, 0x03, 0x04];

function at(b: Uint8Array, sig: number[], off = 0): boolean {
  if (b.length < off + sig.length) return false;
  for (let i = 0; i < sig.length; i++) if (b[off + i] !== sig[i]) return false;
  return true;
}

function ascii(b: Uint8Array, s: string, off = 0): boolean {
  return at(b, Array.from(s, (c) => c.charCodeAt(0)), off);
}

function latin1(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
}

function hasNul(b: Uint8Array): boolean {
  return b.indexOf(0) !== -1;
}

function stripBom(s: string): string {
  return s.startsWith("ï»¿") ? s.slice(3) : s;
}

// ZIP-based formats: check the plaintext entry names in the local headers so a
// renamed .zip is rejected. Real OOXML / ODF files name these near the start.
const OOXML_MARKERS = ["[Content_Types].xml", "_rels/", "word/", "xl/", "ppt/", "docProps/"];
const ODF_MARKERS = ["mimetype", "META-INF/", "content.xml"];

function zipWith(b: Uint8Array, markers: string[]): boolean {
  if (!at(b, ZIP)) return false;
  const s = latin1(b);
  return markers.some((m) => s.includes(m));
}

/** True when the first bytes of the file match the format its extension claims. */
export function matchesSignature(ext: string, b: Uint8Array): boolean {
  switch (ext) {
    case "jpg":
    case "jpeg":
      return at(b, [0xff, 0xd8, 0xff]);
    case "png":
      return at(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "gif":
      return ascii(b, "GIF87a") || ascii(b, "GIF89a");
    case "webp":
      return ascii(b, "RIFF") && ascii(b, "WEBP", 8);
    case "heic":
    case "heif":
    case "avif":
      return ascii(b, "ftyp", 4);
    case "bmp":
      return ascii(b, "BM");
    case "tif":
    case "tiff":
      return (
        at(b, [0x49, 0x49, 0x2a, 0x00]) || at(b, [0x4d, 0x4d, 0x00, 0x2a]) ||
        at(b, [0x49, 0x49, 0x2b, 0x00]) || at(b, [0x4d, 0x4d, 0x00, 0x2b])
      );
    case "svg": {
      if (hasNul(b)) return false;
      const s = stripBom(latin1(b)).trimStart();
      return s.startsWith("<") && /<svg[\s>]/i.test(s);
    }
    case "pdf":
      // The spec tolerates junk before the header; Acrobat looks in the first 1 KB.
      return latin1(b.subarray(0, 1024)).includes("%PDF-");
    case "doc":
      // Many old ".doc" files are really RTF.
      return at(b, OLE2) || ascii(b, "{\\rtf");
    case "xls":
    case "ppt":
      return at(b, OLE2);
    case "docx":
    case "xlsx":
    case "pptx":
      return zipWith(b, OOXML_MARKERS);
    case "odt":
    case "ods":
    case "odp":
      return zipWith(b, ODF_MARKERS);
    case "rtf":
      return ascii(b, "{\\rtf");
    case "csv":
      return b.length > 0 && !hasNul(b);
    default:
      return false;
  }
}

/** MIME used only when an admin previews a file. Never trusted from the client. */
export const PREVIEW_MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif",
  webp: "image/webp", avif: "image/avif", bmp: "image/bmp", pdf: "application/pdf",
};
