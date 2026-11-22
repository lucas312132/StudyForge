import { inflateRawSync } from "node:zlib";
import { UserError } from "../errors";

export type FileKind = "pdf" | "docx" | "txt" | "png" | "jpeg";

export const MIME: Record<FileKind, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  png: "image/png",
  jpeg: "image/jpeg",
};

/** Identifica o tipo pelo conteúdo (magic bytes), não pela extensão declarada. */
export function sniff(buf: Buffer, filename: string): FileKind | null {
  if (buf.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  if (buf[0] === 0x89 && buf.subarray(1, 4).toString("latin1") === "PNG") return "png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf[0] === 0x50 && buf[1] === 0x4b && /\.docx$/i.test(filename) && buf.includes("word/")) return "docx";
  if (/\.txt$/i.test(filename) && !buf.includes(0)) {
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(buf);
      return "txt";
    } catch {
      return null;
    }
  }
  return null;
}

// Limites contra arquivos "bomba": 20 MB compactados podem virar gigabytes na memória e derrubar o servidor de todos.
const MAX_UNZIPPED = 100 * 1024 * 1024;
const MAX_PDF_PAGES = 500;
const MAX_PIXELS = 40_000_000;

/** Descompacta de verdade cada entrada do DOCX com teto de saída (o tamanho declarado no zip pode mentir). */
export function checkZipSize(buf: Buffer, budget = MAX_UNZIPPED) {
  const bad = () => new UserError("Arquivo DOCX inválido ou corrompido.");
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0 || eocd + 22 > buf.length) throw bad();
  let off = buf.readUInt32LE(eocd + 16);
  for (let i = buf.readUInt16LE(eocd + 10); i > 0; i--) {
    if (off + 46 > buf.length || buf.readUInt32LE(off) !== 0x02014b50) throw bad();
    const method = buf.readUInt16LE(off + 10);
    const csize = buf.readUInt32LE(off + 20);
    const local = buf.readUInt32LE(off + 42);
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw bad();
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + csize);
    let size: number;
    try {
      size = method === 0 ? data.length : method === 8 ? inflateRawSync(data, { maxOutputLength: budget + 1 }).length : NaN;
    } catch (e) {
      if (e instanceof RangeError) throw new UserError("O DOCX descompactado é grande demais. Envie em PDF ou divida o arquivo.");
      throw bad();
    }
    if (Number.isNaN(size)) throw bad();
    budget -= size;
    if (budget < 0) throw new UserError("O DOCX descompactado é grande demais. Envie em PDF ou divida o arquivo.");
    off += 46 + buf.readUInt16LE(off + 28) + buf.readUInt16LE(off + 30) + buf.readUInt16LE(off + 32);
  }
}

/** Largura × altura lidas do cabeçalho PNG/JPEG, sem decodificar a imagem. */
export function imagePixels(buf: Buffer, kind: "png" | "jpeg"): number | null {
  if (kind === "png") return buf.length >= 24 ? buf.readUInt32BE(16) * buf.readUInt32BE(20) : null;
  for (let i = 2; i + 9 < buf.length; ) {
    if (buf[i] !== 0xff) return null;
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return buf.readUInt16BE(i + 5) * buf.readUInt16BE(i + 7);
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}

export type Extracted = { pages: string[]; ocrUsed: boolean; scanned: boolean };

export async function extractText(buf: Buffer, kind: FileKind): Promise<Extracted> {
  switch (kind) {
    case "pdf": {
      const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
      const doc = await getDocumentProxy(new Uint8Array(buf));
      // shortcut: só limita páginas; um fluxo comprimido gigante numa página ainda roda no processo principal. Se virar problema, extrair num worker_thread com resourceLimits.
      if (doc.numPages > MAX_PDF_PAGES) throw new UserError(`O PDF tem ${doc.numPages} páginas (limite ${MAX_PDF_PAGES}). Envie só a parte do edital com o conteúdo programático.`);
      const { text } = await pdfText(doc, { mergePages: false });
      // NFC: há PDF que grava "Í" como "I" + acento solto, e aí "LÍNGUA" não bate com nenhuma regra.
      const pages = (text as string[]).map((t) => t.normalize("NFC").replace(/[ \t]+/g, " "));
      const chars = pages.join("").replace(/\s/g, "").length;
      // PDF digitalizado: quase nenhum texto por página.
      return { pages, ocrUsed: false, scanned: chars < 80 * pages.length };
    }
    case "docx": {
      checkZipSize(buf);
      const mammoth = await import("mammoth");
      const { value } = await mammoth.extractRawText({ buffer: buf });
      return { pages: [value], ocrUsed: false, scanned: false };
    }
    case "txt":
      return { pages: [buf.toString("utf8")], ocrUsed: false, scanned: false };
    case "png":
    case "jpeg": {
      const px = imagePixels(buf, kind);
      if (px == null) throw new UserError("Imagem inválida ou corrompida.");
      if (px > MAX_PIXELS) throw new UserError("Imagem grande demais (acima de 40 megapixels). Reduza a resolução e envie de novo.");
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("por");
      try {
        const { data } = await worker.recognize(buf);
        return { pages: [data.text], ocrUsed: true, scanned: false };
      } finally {
        await worker.terminate();
      }
    }
  }
}
