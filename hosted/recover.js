const form = document.querySelector("form"),
  status = document.querySelector("[role=alert]");
form.onsubmit = async (e) => {
  e.preventDefault();
  form.querySelector("button").disabled = true;
  status.textContent = "Checking code…";
  try {
    const r = await fetch("/api/recover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    if (r.ok) {
      form.reset();
      form.hidden = true;
      status.textContent = "Password reset. Sign in with your new password.";
      new BroadcastChannel("cuadra-account").postMessage("signed-out");
    } else
      status.textContent =
        r.status === 429
          ? "Too many attempts. Try again in ten minutes."
          : "Check your username, recovery code and new password.";
  } catch {
    status.textContent =
      "Connection lost. Try signing in with your new password before retrying.";
  } finally {
    form.querySelector("button").disabled = false;
  }
};
