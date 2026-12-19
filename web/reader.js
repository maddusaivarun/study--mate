import { createWorker } from "tesseract.js";
let engine;
async function scan(page) {
  const home = location.origin;
  engine ??= await createWorker("eng", 1, {
    workerPath: home + "/worker.min.js",
    workerBlobURL: false,
    corePath: home + "/tesseract-core-lstm.wasm.js",
    langPath: home,
    errorHandler: () => {},
  });
  const canvas = document.createElement("canvas");
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({
    scale: Math.min(3, 2000 / Math.max(base.width, base.height)),
  });
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  try {
    await page.render({ canvasContext: canvas.getContext("2d"), viewport })
      .promise;
    const result = await engine.recognize(canvas);
    return result.data.text.trim();
  } finally {
    canvas.width = canvas.height = 0;
  }
}
export async function release() {
  if (engine) await engine.terminate().catch(() => {});
  engine = null;
}
export async function readPage(doc, n, notify, force) {
  let page,
    source = "Text",
    text = "";
  try {
    page = await doc.getPage(n);
    const content = await page.getTextContent().catch(() => ({ items: [] }));
    text = content.items
      .map((x) => (x.str || "") + (x.hasEOL ? "\n" : " "))
      .join("")
      .trim();
    const letters = text.match(/\p{L}/gu)?.length || 0;
    if (force || letters < 15 || text.includes("\ufffd")) {
      notify();
      try {
        const scanned = await scan(page);
        if (scanned && (force || scanned.length > text.length)) {
          text = scanned;
          source = "OCR";
        }
      } catch {
        source = text ? "Partial text" : "OCR failed";
      }
    }
    if (!text && source !== "OCR failed") source = "No text detected";
  } catch {
    source = "Page error";
  } finally {
    page?.cleanup();
  }
  return {
    text: text
      .replace(/(\p{L})-\s*\n\s*(\p{Ll})/gu, "$1$2")
      .replace(/[ \t]+/g, " ")
      .trim(),
    source,
  };
}
