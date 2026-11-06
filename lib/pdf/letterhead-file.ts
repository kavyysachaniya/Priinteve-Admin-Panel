// Turns an uploaded letterhead (PNG, JPG or PDF) into one A4 JPEG, in the browser. The server then
// only ever handles a plain image, so it never has to read a PDF.

const A4_WIDTH = 1654; // 200 dpi
const A4_HEIGHT = 2339;
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;

export interface PreparedLetterhead {
  file: File;
  /** Set when the upload needs a word of explanation, such as only its first page being used. */
  notice: string | null;
}

async function pdfFirstPage(file: File): Promise<{ canvas: HTMLCanvasElement; pageCount: number }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();

  const loading = pdfjs.getDocument({ data: await file.arrayBuffer() });
  try {
    const pdf = await loading.promise;
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(A4_WIDTH / base.width, A4_HEIGHT / base.height) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport, background: "#ffffff" }).promise;
    return { canvas, pageCount: pdf.numPages };
  } finally {
    await loading.destroy();
  }
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't prepare the image."))), "image/jpeg", quality);
  });
}

/** Throws an Error with a message for the user if the file can't be used. */
export async function prepareLetterhead(file: File): Promise<PreparedLetterhead> {
  if (file.size > MAX_SOURCE_BYTES) throw new Error("Letterhead files must be 25 MB or smaller.");
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (!isPdf && file.type !== "image/png" && file.type !== "image/jpeg") throw new Error("Use a PNG, JPG or PDF file.");

  let source: CanvasImageSource;
  let width: number;
  let height: number;
  let pageCount = 1;
  try {
    if (isPdf) {
      const rendered = await pdfFirstPage(file);
      source = rendered.canvas;
      ({ width, height } = rendered.canvas);
      pageCount = rendered.pageCount;
    } else {
      const bitmap = await createImageBitmap(file);
      source = bitmap;
      ({ width, height } = bitmap);
    }
  } catch (err) {
    if (err instanceof Error && err.name === "PasswordException") throw new Error("This PDF is password-protected. Remove the password and try again.");
    throw new Error(`We couldn't read this file. Check that it's a working ${isPdf ? "PDF" : "image"}.`);
  }

  // Fitted, never stretched. White shows through a transparent PNG and around a non-A4 file.
  const canvas = document.createElement("canvas");
  canvas.width = A4_WIDTH;
  canvas.height = A4_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser couldn't prepare this file.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, A4_WIDTH, A4_HEIGHT);
  const scale = Math.min(A4_WIDTH / width, A4_HEIGHT / height);
  const [drawWidth, drawHeight] = [width * scale, height * scale];
  context.drawImage(source, (A4_WIDTH - drawWidth) / 2, (A4_HEIGHT - drawHeight) / 2, drawWidth, drawHeight);

  let blob = await toJpeg(canvas, 0.9);
  for (const quality of [0.8, 0.65, 0.5]) {
    if (blob.size <= MAX_OUTPUT_BYTES) break;
    blob = await toJpeg(canvas, quality);
  }
  if (blob.size > MAX_OUTPUT_BYTES) throw new Error("This design is too detailed to store. Try a simpler or smaller file.");

  const notices: string[] = [];
  if (pageCount > 1) notices.push(`Only page 1 of ${pageCount} was used.`);
  if (Math.abs(width / height - A4_WIDTH / A4_HEIGHT) > 0.03) notices.push("It isn't A4-shaped, so it was fitted with white space around it.");

  return { file: new File([blob], "letterhead.jpg", { type: "image/jpeg" }), notice: notices.join(" ") || null };
}
