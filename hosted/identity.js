const { action, client } = document.documentElement.dataset;
const error = document.querySelector("#identity-error");
async function request(step, credential) {
  const result = await fetch("/api/google/" + step, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, credential }),
  });
  if (!result.ok) {
    if (result.status === 409)
      throw Error(
        "That Google account is already linked. No journals were merged.",
      );
    if (result.status === 403 && action === "login")
      throw Error(
        "Registration is closed or your session changed. Go back and sign in again.",
      );
    if (result.status === 429)
      throw Error("Too many requests. Try again in a few minutes.");
    throw Error(
      "Could not verify your Google account. Reload this page and try again.",
    );
  }
  return result.json();
}
async function complete({ credential }) {
  try {
    const result = await request("finish", credential);
    if (action === "delete" && result.inboxKey) {
      try {
        await (await import("./drafts.js")).removeInbox(result.inboxKey);
      } catch {
        alert("Clear site data to remove local drafts.");
      }
    }
    new BroadcastChannel("cuadra-account").postMessage("changed");
    location.replace("/");
  } catch (e) {
    error.textContent = e.message;
  }
}
try {
  const { nonce } = await request(action === "login" ? "start" : "pending");
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.onload = resolve;
    script.onerror = () =>
      reject(
        Error(
          "Google sign-in is unavailable. Check your connection or return to Cuadra.",
        ),
      );
    document.head.append(script);
  });
  google.accounts.id.initialize({
    client_id: client,
    nonce,
    callback: complete,
    auto_select: false,
  });
  google.accounts.id.renderButton(document.querySelector("#google"), {
    width: Math.min(400, document.querySelector("#google").clientWidth),
    theme: "outline",
    size: "large",
    text: "continue_with",
  });
} catch (e) {
  error.textContent = e.message;
}
