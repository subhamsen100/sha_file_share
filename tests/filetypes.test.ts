import { describe, expect, it } from "vitest";
import { extOf, isAllowedName, matchesSignature } from "@/lib/filetypes";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? Array.from(p, (c) => c.charCodeAt(0)) : p)));

const OLE2 = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const zipEntry = (name: string) => bytes(ZIP, new Array(26).fill(0), name);

describe("allowlist", () => {
  it("accepts listed types case-insensitively", () => {
    for (const n of ["a.JPG", "b.heic", "c.pdf", "d.docx", "e.xls", "f.odp", "g.csv", "h.svg", "आधार.pdf"]) {
      expect(isAllowedName(n), n).toBe(true);
    }
  });
  it("rejects archives, executables and macro-enabled Office", () => {
    for (const n of ["a.zip", "b.rar", "c.7z", "d.exe", "e.docm", "f.xlsm", "g.pptm", "noext", "x.pdf.exe", "h.html"]) {
      expect(isAllowedName(n), n).toBe(false);
    }
  });
  it("extOf takes the last extension", () => {
    expect(extOf("x.tar.gz")).toBe("gz");
    expect(extOf("README")).toBe("");
  });
});

describe("matchesSignature", () => {
  const cases: [string, Uint8Array, boolean][] = [
    ["jpg", bytes([0xff, 0xd8, 0xff, 0xe0]), true],
    ["jpeg", bytes("GIF89a"), false],
    ["png", bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), true],
    ["png", bytes([0xff, 0xd8, 0xff]), false],
    ["gif", bytes("GIF87a"), true],
    ["webp", bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 "), true],
    ["webp", bytes("RIFF", [0, 0, 0, 0], "WAVEfmt "), false],
    ["heic", bytes([0, 0, 0, 0x18], "ftypheic"), true],
    ["avif", bytes([0, 0, 0, 0x1c], "ftypavif"), true],
    ["heic", bytes([0xff, 0xd8, 0xff]), false],
    ["bmp", bytes("BM"), true],
    ["tiff", bytes([0x49, 0x49, 0x2a, 0x00]), true],
    ["tif", bytes([0x4d, 0x4d, 0x00, 0x2a]), true],
    ["svg", bytes('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg">'), true],
    ["svg", bytes([0xef, 0xbb, 0xbf], "  <svg>"), true],
    ["svg", bytes("<html><body>hi</body></html>"), false],
    ["pdf", bytes("%PDF-1.7\n"), true],
    ["pdf", bytes([0xef, 0xbb, 0xbf], "%PDF-1.4"), true],
    ["pdf", bytes("MZ\x90\x00"), false],
    ["doc", bytes(OLE2), true],
    ["doc", bytes("{\\rtf1\\ansi"), true],
    ["xls", bytes(OLE2), true],
    ["ppt", bytes(OLE2), true],
    ["xls", bytes(ZIP), false],
    ["docx", zipEntry("[Content_Types].xml"), true],
    ["xlsx", zipEntry("_rels/.rels"), true],
    ["pptx", zipEntry("ppt/slides/slide1.xml"), true],
    ["docx", zipEntry("holiday-photos/IMG_001.jpg"), false],
    ["docx", bytes(OLE2), false],
    ["odt", zipEntry("mimetypeapplication/vnd.oasis.opendocument.text"), true],
    ["ods", zipEntry("evil/payload.exe"), false],
    ["rtf", bytes("{\\rtf1"), true],
    ["rtf", bytes("hello"), false],
    ["csv", bytes("name,phone\nA,1\n"), true],
    ["csv", bytes("MZ", [0, 0]), false],
    ["csv", new Uint8Array(), false],
    ["exe", bytes("MZ"), false],
    ["png", new Uint8Array(), false],
  ];
  it.each(cases)("%s %#", (ext, b, want) => {
    expect(matchesSignature(ext, b)).toBe(want);
  });
});
