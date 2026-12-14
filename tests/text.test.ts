import { describe, expect, it } from "vitest";
import { CODE_ALPHABET, CODE_LENGTH, contentDisposition, formatBytes, generateCode, sanitizeFilename } from "@/lib/text";
import { timeLeft } from "@/lib/time";

describe("sanitizeFilename", () => {
  it("drops paths, control and bidi characters", () => {
    expect(sanitizeFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFilename("C:\\Users\\a\\scan.pdf")).toBe("scan.pdf");
    expect(sanitizeFilename("invoice\u202Efdp.exe")).toBe("invoicefdp.exe");
    expect(sanitizeFilename("a\u0000b.png")).toBe("ab.png");
    expect(sanitizeFilename("...hidden.pdf")).toBe("hidden.pdf");
    expect(sanitizeFilename("")).toBe("file");
  });
  it("keeps Bengali and Hindi names", () => {
    expect(sanitizeFilename("আধার কার্ড.pdf")).toBe("আধার কার্ড.pdf");
    expect(sanitizeFilename("मार्कशीट.jpg")).toBe("मार्कशीट.jpg");
  });
  it("truncates long names but keeps the extension", () => {
    const s = sanitizeFilename("x".repeat(400) + ".docx");
    expect(s.length).toBe(150);
    expect(s.endsWith(".docx")).toBe(true);
  });
});

describe("contentDisposition", () => {
  it("has an ASCII fallback and a UTF-8 name", () => {
    const h = contentDisposition('আধার "card".pdf', "attachment");
    expect(h).toMatch(/^attachment; filename="[\x20-\x7e]+"; filename\*=UTF-8''/);
    expect(h).not.toContain('""');
    expect(decodeURIComponent(h.split("UTF-8''")[1])).toBe("আধার _card_.pdf");
  });
});

describe("generateCode", () => {
  it("uses only unambiguous characters", () => {
    for (let i = 0; i < 500; i++) {
      const c = generateCode();
      expect(c).toHaveLength(CODE_LENGTH);
      for (const ch of c) expect(CODE_ALPHABET).toContain(ch);
    }
  });
});

describe("formatting", () => {
  it("formatBytes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(50 * 1024 * 1024)).toBe("50 MB");
  });
  it("timeLeft", () => {
    const now = Date.UTC(2026, 0, 1);
    expect(timeLeft(new Date(now - 1), now)).toBe("expired");
    expect(timeLeft(new Date(now + 90 * 60e3), now)).toBe("1h 30m");
    expect(timeLeft(new Date(now + 26 * 3600e3), now)).toBe("1d 2h");
    expect(timeLeft(null, now)).toBe("–");
  });
});
