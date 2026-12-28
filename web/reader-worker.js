// One image per worker. Its only dependencies are fixed, same-origin assets.
// The page terminates this worker on completion, timeout or cancellation.
importScripts("/reader-core.js");

self.onmessage = async ({ data: { width, height, pixels, language } }) => {
  try {
    const code = language === "spa" ? "spa" : "eng";
    const [core, model] = await Promise.all([
      TesseractCore({
        locateFile: () => "/reader-core.wasm",
        print: () => {},
        printErr: () => {},
      }),
      fetch(
        code === "spa" ? "/reader-spanish.bin" : "/reader-english.bin",
      ).then((response) => {
        if (!response.ok) throw Error();
        return response.arrayBuffer();
      }),
    ]);
    core.FS.writeFile("/" + code + ".traineddata", new Uint8Array(model));
    const api = new core.TessBaseAPI();
    if (api.Init("/", code, 1) !== 0) throw Error();
    // A photo with uneven background benefits from local contrast. Leave
    // already clean screenshots alone, including faint but uniform scans.
    const uneven = unevenPaper(pixels, width, height);
    if (uneven) straighten(pixels, width, height);
    const pointer = core._malloc(pixels.length);
    if (!pointer) throw Error();
    core.HEAPU8.set(pixels, pointer);
    // Treat the receipt as a single block to keep prices on their item lines.
    if (uneven) {
      api.SetVariable("thresholding_method", "2");
      api.SetVariable("thresholding_kfactor", "0.22");
    }
    api.SetPageSegMode(6);
    api.SetImage(pointer, width, height, 1, width);
    api.SetSourceResolution(240);
    const text = api.GetUTF8Text();
    api.End();
    core._free(pointer);
    core.destroy(api);
    self.postMessage({ text });
  } catch {
    self.postMessage({ failed: true });
  }
};

// Estimate a small camera tilt by finding the slope that best aligns
// horizontal strokes. Only resample if the improvement is substantial.
function straighten(pixels, w, h) {
  const xList = [],
    yList = [];
  for (let y = 2; y < h - 2; y += 2) {
    for (let x = 2; x < w - 2; x += 2) {
      const i = y * w + x;
      if (pixels[i - 2 * w] - pixels[i] > 35) {
        xList.push(x);
        yList.push(y);
      }
    }
  }
  if (xList.length < 100 || xList.length > 100000) return;
  const pad = Math.ceil(w * 0.1);
  const bins = new Uint32Array(h + pad * 2);
  function score(slope) {
    bins.fill(0);
    for (let i = 0; i < xList.length; i++)
      bins[Math.round(yList[i] - slope * xList[i]) + pad]++;
    let result = 0;
    for (let y = 2; y < bins.length; y++)
      result += (bins[y] + bins[y - 1] + bins[y - 2]) ** 2;
    return result;
  }
  let best = score(0) * 1.2,
    angle = 0;
  for (let k = -40; k <= 40; k++) {
    const tilt = k / 400;
    const s = score(tilt);
    if (s > best) {
      best = s;
      angle = tilt;
    }
  }
  if (!angle) return;
  const input = pixels.slice();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const row = y + angle * (x - w / 2);
      const top = Math.floor(row);
      const f = row - top;
      pixels[y * w + x] =
        top < 0 || top + 1 >= h
          ? 255
          : (1 - f) * input[top * w + x] + f * input[(top + 1) * w + x];
    }
}

// Compare light pixels in tiles rather than letting printed text dominate.
function unevenPaper(pixels, width, height) {
  let low = 255,
    high = 0;
  for (let y = 0; y + 40 < height; y += 40) {
    for (let x = 0; x + 40 < width; x += 40) {
      let light = 0;
      for (let dy = 0; dy < 40; dy += 4)
        for (let dx = 0; dx < 40; dx += 4)
          light = Math.max(light, pixels[(y + dy) * width + x + dx]);
      low = Math.min(low, light);
      high = Math.max(high, light);
    }
  }
  return high - low > 32;
}
