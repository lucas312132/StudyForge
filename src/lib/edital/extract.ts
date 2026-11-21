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

export type Extracted = { pages: string[]; ocrUsed: boolean; scanned: boolean };

export async function extractText(buf: Buffer, kind: FileKind): Promise<Extracted> {
  switch (kind) {
    case "pdf": {
      const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
      const doc = await getDocumentProxy(new Uint8Array(buf));
      const { text } = await pdfText(doc, { mergePages: false });
      // NFC: há PDF que grava "Í" como "I" + acento solto, e aí "LÍNGUA" não bate com nenhuma regra.
      const pages = (text as string[]).map((t) => t.normalize("NFC").replace(/[ \t]+/g, " "));
      const chars = pages.join("").replace(/\s/g, "").length;
      // PDF digitalizado: quase nenhum texto por página.
      return { pages, ocrUsed: false, scanned: chars < 80 * pages.length };
    }
    case "docx": {
      const mammoth = await import("mammoth");
      const { value } = await mammoth.extractRawText({ buffer: buf });
      return { pages: [value], ocrUsed: false, scanned: false };
    }
    case "txt":
      return { pages: [buf.toString("utf8")], ocrUsed: false, scanned: false };
    case "png":
    case "jpeg": {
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
