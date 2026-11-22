import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { checkZipSize, imagePixels } from "../src/lib/edital/extract";
import { UserError } from "../src/lib/errors";

const docx = (bytes: number) =>
  new JSZip().file("word/document.xml", "a".repeat(bytes)).generateAsync({ type: "nodebuffer", compression: "DEFLATE" });

describe("limites de upload", () => {
  it("aceita DOCX dentro do limite descompactado", async () => {
    expect(() => checkZipSize(Buffer.from([]) as Buffer)).toThrow(UserError);
    const ok = await docx(10_000);
    expect(() => checkZipSize(ok, 1_000_000)).not.toThrow();
  });

  it("recusa DOCX que descompacta além do limite (bomba de zip)", async () => {
    const bomb = await docx(5_000_000); // ~5 KB compactado, 5 MB aberto
    expect(bomb.length).toBeLessThan(100_000);
    expect(() => checkZipSize(bomb, 1_000_000)).toThrow(/grande demais/);
  });

  it("lê largura × altura de PNG e JPEG pelo cabeçalho", () => {
    const png = Buffer.alloc(24);
    png.writeUInt32BE(50_000, 16);
    png.writeUInt32BE(50_000, 20);
    expect(imagePixels(png, "png")).toBe(2_500_000_000);
    // SOI, APP0 (len 4), SOF0 com altura 3000 e largura 4000
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x0b, 0xb8, 0x0f, 0xa0, 0x03]);
    expect(imagePixels(jpg, "jpeg")).toBe(12_000_000);
    expect(imagePixels(Buffer.from([0xff, 0xd8, 0x00]), "jpeg")).toBeNull();
  });
});
