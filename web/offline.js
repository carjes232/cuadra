const $ = (s) => document.querySelector(s);
const maxBytes = 8 * 1024 * 1024;
export function receiptDraft(dialog, file) {
  const panel = $("#receipt");
  const confirm = $("#confirm");
  confirm.disabled = true;
  function reject() {
    panel.textContent =
      "Choose one valid PNG, JPEG or WebP image up to 8 MB. Cancel to choose another file.";
    panel.setAttribute("role", "alert");
  }
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    !file.size ||
    file.size > maxBytes
  )
    return reject();
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.alt = "Selected screenshot for manual entry";
  const zoom = document.createElement("button");
  zoom.type = "button";
  zoom.textContent = "Enlarge";
  zoom.onclick = () => {
    const large = image.classList.toggle("large");
    zoom.textContent = large ? "Fit image" : "Enlarge";
  };
  const frame = document.createElement("div");
  frame.append(image);
  panel.textContent =
    "Enter one transaction by hand. The image is discarded when you close this draft.";
  panel.append(frame, zoom);
  const dispose = () => {
    image.onload = image.onerror = null;
    image.removeAttribute("src");
    URL.revokeObjectURL(url);
    panel.remove();
  };
  dialog.addEventListener("close", dispose, { once: true });
  image.onload = () => {
    if (panel.isConnected && dialog.open) confirm.disabled = false;
  };
  image.onerror = () => {
    URL.revokeObjectURL(url);
    reject();
  };
  image.src = url;
}

function takeShare(worker, token) {
  return new Promise((resolve) => {
    if (!worker) return resolve(null);
    const channel = new MessageChannel();
    const finish = (file) => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(file);
    };
    const timer = setTimeout(() => finish(null), 3000);
    channel.port1.onmessage = (event) => finish(event.data);
    worker.postMessage({ pickup: token }, [channel.port2]);
  });
}

export function setupOffline(openReceipt, add) {
  const status = $("#offline");
  const install = $("#install");
  let prompt;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    prompt = event;
    install.textContent = "Install Cuadra";
  });
  install.onclick = async () => {
    if (!prompt) {
      $("#install-help").hidden = !$("#install-help").hidden;
      return;
    }
    const request = prompt;
    prompt = null;
    install.textContent = "How to install";
    await request.prompt();
  };
  status.textContent = "Offline access unavailable";
  if ("serviceWorker" in navigator) {
    status.textContent = "Preparing offline access…";
    navigator.serviceWorker
      .register(location.pathname === "/demo/" ? "/demo/sw.js" : "/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then(() => {
        status.textContent = "Ready offline";
      })
      .catch(() => {
        status.textContent = "Offline access unavailable";
      });
  }
  function handleShortcut() {
    const fragment = location.hash;
    if (fragment !== "#add" && !fragment.startsWith("#receipt-")) return;
    history.replaceState(null, "", location.pathname);
    if (fragment === "#add") {
      if (!$("dialog[open]")) add();
      return;
    }
    takeShare(navigator.serviceWorker?.controller, fragment.slice(9)).then(
      (file) => {
        if (file && !$("dialog[open]")) openReceipt(file);
        else
          $("#share-error").textContent =
            "Could not open the shared file. Use Upload receipt to select one image.";
      },
    );
  }
  window.addEventListener("hashchange", handleShortcut);
  handleShortcut();
}
