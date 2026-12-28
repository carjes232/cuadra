import "./reader-pack.js";
import { decodeImage } from "./capture.js";

export const readerReady =
  self.cuadraReaderFiles.length > 0 &&
  !!globalThis.Worker &&
  !!globalThis.WebAssembly &&
  !!globalThis.createImageBitmap;

// Convert locally, normalize dark screenshots, and cap the worker's input size.
function grayscale(image) {
  const canvas = document.createElement("canvas");
  const scale = Math.min(4, 1000 / image.width, 2400 / image.height);
  const width = (canvas.width = Math.max(1, Math.round(image.width * scale)));
  const height = (canvas.height = Math.max(
    1,
    Math.round(image.height * scale),
  ));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  canvas.width = 0;
  const pixels = new Uint8Array(width * height);
  let total = 0;
  for (let i = 0, j = 0; i < pixels.length; i++, j += 4) {
    const gray = (data[j] + 2 * data[j + 1] + data[j + 2]) >> 2;
    total += gray;
    pixels[i] = gray;
  }
  if (total < 127 * pixels.length)
    for (let i = 0; i < pixels.length; i++) pixels[i] = 255 - pixels[i];
  return { width, height, pixels };
}

export async function readImage(file, signal, language = "eng") {
  signal.throwIfAborted();
  const image = await decodeImage(file);
  let input;
  try {
    signal.throwIfAborted();
    input = grayscale(image);
  } finally {
    image.close();
  }
  const worker = new Worker("/reader-worker.js");
  let abort;
  try {
    return await new Promise((resolve, reject) => {
      const fail = () =>
        reject(Error("Could not start the receipt reader. Try manual entry."));
      abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      worker.onerror = fail;
      worker.onmessageerror = fail;
      worker.onmessage = ({ data }) =>
        data.failed ? fail() : resolve(data.text);
      worker.postMessage({ ...input, language }, [input.pixels.buffer]);
    });
  } finally {
    signal.removeEventListener("abort", abort);
    worker.terminate();
  }
}
