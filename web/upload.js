import { canRead, decodeImage, extract, promptText } from "./capture.js";
import { maxInput, parseImport } from "./imports.js";
import { readImage, readerReady } from "./reader.js";
import { parseReceipt } from "./receipt.js";
import { currencyOptions } from "./money.js";

// Remember the reader language only until reload. A currency hint belongs
// to one image and is never reused for a replacement.
let lastLanguage;
export const uploadPanel = `
  <small>Use fictional receipts only. Your photo stays in this browser.</small>
  <div id="reader-options" class="inbox-pair">
    <label>Receipt language
      <select id="read-language"><option value="eng">English</option><option value="spa" lang="es">Español · Spanish</option></select>
    </label>
    <label>Currency if missing<select id="read-currency"><option value="">Ask during review</option>${currencyOptions()}</select></label>
  </div>
  <small id="reader-help"></small>
  <input id="scan-file" type="file" multiple hidden accept="image/png,image/jpeg,image/webp">
  <div id="drop-zone">
    <div id="photo-preview" hidden><img alt="Selected receipt"></div>
    <button id="choose-photo">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 16V3M6 9l6-6 6 6M4 15v5h16v-5" stroke-linejoin="round" stroke-linecap="round"/></svg>
      <span>Choose photos</span>
    </button>
    <small>Drop or paste up to 10 photos · PNG, JPEG or WebP<br>8 MB and 16 megapixels each</small>
  </div>
  <section id="batch-preview" hidden>
    <strong id="batch-title"></strong>
    <small>One receipt per photo. The language and account apply to all. Check missing currencies individually during review.</small>
    <ol id="batch-files"></ol>
  </section>
  <div id="scan-controls" hidden>
    <button id="scan">Read with browser AI</button>
    <small id="availability" role="status">Checking for an installed image model…</small>
  </div>
  <p id="reading" role="status"></p>
  <p id="import-error" role="alert"></p>
  <section id="repair" class="inbox-highlight" hidden>
    <label>Correct the scanned text<textarea id="transcript" rows="7" maxlength="24000" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea></label>
    <small>Compare with the photo. Keep one item and price per line, followed by the printed total, such as TOTAL 12.50. Leave out payment details. Only confirmed entries are saved.</small>
    <button id="retry-text">Review corrected text</button>
  </section>
  <details id="account-options"><summary>Account for duplicate checks</summary>
    <label>Account nickname (optional)<input id="scope" maxlength="32" placeholder="Default" autocomplete="off"></label>
    <small>Keep the same nickname for overlapping images. A blank uses the default matching group, previously called Card 1. Never enter a card number.</small>
  </details>
  <details id="assistant-import">
    <summary>Import an assistant’s response</summary>
    <small>Give these instructions to an assistant with fictional images. Anything you share there follows its privacy rules. Cuadra sends nothing.</small>
    <details id="instructions"><summary>View instructions</summary><textarea readonly id="prompt" aria-label="Instructions" rows="6"></textarea></details>
    <button id="copy">Copy instructions</button>
    <label>Paste response<textarea autocomplete="off" spellcheck="false" rows="4" id="response" placeholder="Paste JSON here"></textarea></label>
    <label>Or choose a JSON file<input type="file" id="response-file" accept=".json,application/json"></label>
    <small>Version 1 · up to 64 KB, 10 documents and 100 rows.</small>
    <button class="primary" id="import">Review response</button>
  </details>`;
export const uploadActions = `<button id="inbox-back">Back</button>
  <button id="manual" hidden>Enter manually</button>
  <button id="read-receipt" class="primary" disabled>Read receipt</button>`;

// Own a preview URL and one read at a time. Replacing an image invalidates
// the previous decode, and leaving this view cancels the worker or model.
export function startUpload({
  dialog,
  initial,
  back,
  manual,
  deliver,
  startBatch,
  nickname,
}) {
  const $ = (s) => dialog.querySelector(s);
  const lifetime = new AbortController();
  const drop = $("#drop-zone"),
    preview = $("#photo-preview"),
    chooser = $("#scan-file");
  const error = $("#import-error"),
    status = $("#reading"),
    photo = $("#choose-photo");
  const scan = $("#scan"),
    ocr = $("#read-receipt"),
    enter = $("#manual"),
    submit = $("#import");
  const response = $("#response"),
    picker = $("#response-file");
  const repair = $("#repair"),
    transcript = $("#transcript"),
    retry = $("#retry-text");
  let printed;
  function clearText() {
    repair.hidden = true;
    transcript.value = "";
    printed = null;
  }
  let filesToRead = [];
  let image,
    url,
    active,
    selection = 0;
  function clear() {
    selection++;
    clearText();
    filesToRead = [];
    $("#batch-preview").hidden = true;
    $("#batch-files").replaceChildren();
    image = null;
    preview.hidden = true;
    $("#photo-preview img").removeAttribute("src");
    if (url) URL.revokeObjectURL(url);
    url = null;
    $("#choose-photo span").textContent = "Choose photos";
  }
  function controls() {
    const many = filesToRead.length > 0;
    scan.disabled = !image || !!active;
    $("#scan-controls").hidden = many || !modelReady;
    $("#assistant-import").hidden = many;
    ocr.disabled = (!image && !many) || !!active;
    ocr.textContent = many
      ? "Read " + filesToRead.length + " receipts"
      : "Read receipt";
    currency.closest("label").hidden = many;
    $("#reader-help").hidden = many;
    enter.hidden = !image;
    retry.disabled =
      transcript.disabled =
      photo.disabled =
      enter.disabled =
      submit.disabled =
        !!active;
    $("#scope").disabled =
      language.disabled =
      currency.disabled =
      picker.disabled =
      response.disabled =
        !!active;
    $("#inbox-back").textContent = active ? "Stop" : "Back";
  }
  function showError(message) {
    error.textContent = message;
    error.scrollIntoView({ block: "nearest" });
  }
  async function choose(files) {
    if (active || !files.length) return;
    if (image || files.length > 1) currency.value = "";
    clear();
    controls();
    error.textContent = status.textContent = "";
    if (nickname && files.length > 1)
      return showError("Retry one photo at a time.");
    if (files.length > 10)
      return showError("Choose up to 10 photos at a time.");
    if (files.length > 1) {
      if (!readerReady)
        return showError(
          "Multiple photos require the local receipt reader. Choose one for manual entry.",
        );
      filesToRead = files;
      $("#choose-photo span").textContent = "Replace photos";
      $("#batch-preview").hidden = false;
      $("#batch-title").textContent = files.length + " photos selected";
      for (const file of files) {
        const row = document.createElement("li");
        row.textContent = file.name;
        $("#batch-files").append(row);
      }
      controls();
      return;
    }
    const file = files[0],
      token = selection;
    try {
      const bitmap = await decodeImage(file);
      bitmap.close();
      if (token !== selection || !dialog.open) return;
      image = file;
      url = URL.createObjectURL(file);
      $("#photo-preview img").src = url;
      preview.hidden = false;
      $("#choose-photo span").textContent = "Replace photo";
      controls();
    } catch (err) {
      if (token === selection) showError(err.message);
    }
  }
  photo.onclick = () => chooser.click();
  chooser.onchange = () => {
    choose([...chooser.files]);
    chooser.value = "";
  };
  drop.ondragover = (e) => {
    e.preventDefault();
    if (!active) drop.classList.add("over");
  };
  drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    choose([...e.dataTransfer.files]);
  };
  dialog.addEventListener(
    "paste",
    (e) => {
      if (e.clipboardData?.files.length) {
        e.preventDefault();
        choose([...e.clipboardData.files]);
      }
    },
    { signal: lifetime.signal },
  );
  const language = $("#read-language");
  const currency = $("#read-currency");
  language.value =
    lastLanguage ?? (navigator.language?.startsWith("es") ? "spa" : "eng");
  language.onchange = () => (lastLanguage = language.value);
  ocr.hidden = $("#reader-options").hidden = !readerReady;
  $("#reader-help").textContent = readerReady
    ? "A $ sign can mean several currencies. For whole pesos like $12.500, choose COP before reading."
    : "The local receipt reader is unavailable. Choose a photo for manual entry. For a source checkout, install dependencies and restart.";
  const availability = $("#availability");
  let modelReady = false;
  canRead().then((ready) => {
    if (!availability.isConnected) return;
    availability.textContent = ready
      ? "Optional for receipts or card activity. Only the image and instructions go to the installed browser model."
      : "No installed browser model.";
    modelReady = ready;
    controls();
  });
  $("#inbox-back").onclick = () => {
    if (active) {
      active.abort();
      active = null;
      status.textContent = "Reading stopped.";
      controls();
    } else back();
  };
  enter.onclick = () => manual(image);
  $("#prompt").value = promptText;
  $("#copy").onclick = async (event) => {
    const button = event.currentTarget;
    try {
      await navigator.clipboard.writeText(promptText);
      button.textContent = "Copied";
    } catch {
      if (!button.isConnected) return;
      $("#instructions").open = true;
      $("#prompt").select();
      button.textContent = "Select and copy manually";
    }
  };
  response.oninput = () => (picker.value = "");
  picker.onchange = () => {
    if (picker.files.length) response.value = "";
  };

  retry.onclick = () => {
    if (active || !image || repair.hidden) return;
    try {
      const scope = $("#scope").value.trim() || "Card 1";
      if (printed && currency.value && printed !== currency.value)
        throw Error(
          "The photo shows " + printed + ". Check the currency choice.",
        );
      const draft = parseReceipt(
        transcript.value,
        scope,
        printed || currency.value,
      );
      if (printed) delete draft.chosenCurrency;
      draft.file = image;
      draft.via = "Corrected receipt text";
      deliver([draft], true);
    } catch (err) {
      showError(err.message);
    }
  };
  async function read(mode) {
    if (active) return;
    const controller = (active = new AbortController());
    const { signal } = controller;
    const timer = setTimeout(() => controller.abort(), 60000);
    const scope = $("#scope").value.trim() || "Card 1";
    error.textContent = "";
    status.textContent =
      mode === "import" ? "Checking response…" : "Reading on this device…";
    controls();
    status.scrollIntoView({ block: "nearest" });
    try {
      let drafts;
      if (mode === "receipt") {
        const text = await readImage(image, signal, language.value);
        signal.throwIfAborted();
        clearText();
        try {
          drafts = [parseReceipt(text, scope, currency.value)];
        } catch (err) {
          if (err.repair) {
            printed = err.repair.printed;
            transcript.value = text;
            repair.hidden = false;
            throw Error(
              "Check the scanned items and printed total below, or try a clearer photo.",
            );
          }
          throw err;
        }
      } else if (mode === "model") {
        drafts = parseImport(await extract(image, signal), scope);
      } else {
        const file = picker.files[0];
        if (file?.size > maxInput)
          throw Error("Choose a JSON file up to 64 KB.");
        drafts = parseImport(file ? await file.text() : response.value, scope);
      }
      signal.throwIfAborted();
      if (!dialog.open || !status.isConnected) return;
      for (const d of drafts) {
        d.via =
          mode === "receipt"
            ? "Receipt reader"
            : mode === "model"
              ? "On-device reading"
              : "Imported response";
        if (mode !== "import") d.file = image;
      }
      deliver(drafts, mode === "receipt");
    } catch (err) {
      if (active !== controller || !status.isConnected) return;
      showError(
        signal.aborted
          ? "Reading timed out. Try a smaller photo or enter it manually."
          : err.message,
      );
    } finally {
      clearTimeout(timer);
      if (active === controller && status.isConnected) {
        active = null;
        status.textContent = "";
        controls();
      }
    }
  }
  submit.onclick = () => read("import");
  scan.onclick = () => read("model");
  ocr.onclick = () => {
    if (!filesToRead.length) return read("receipt");
    try {
      startBatch(
        filesToRead,
        language.value,
        $("#scope").value.trim() || "Card 1",
      );
    } catch (err) {
      showError(err.message);
    }
  };
  if (nickname && nickname !== "Card 1") $("#scope").value = nickname;
  if (nickname) {
    chooser.multiple = false;
    $("#drop-zone small").textContent =
      "Choose a single replacement photo to retry this receipt.";
  }
  controls();
  if (initial) choose(Array.isArray(initial) ? initial : [initial]);
  return () => {
    lifetime.abort();
    active?.abort();
    clear();
  };
}
