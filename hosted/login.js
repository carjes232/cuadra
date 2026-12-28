const $ = (s) => document.querySelector(s);
const form = $("form"),
  toggle = $("#switch"),
  error = form.querySelector("[role=alert]");
let signup = false;
$("#closed").hidden = !document.documentElement.hasAttribute("data-closed");
toggle.onclick = () => {
  signup = !signup;
  error.textContent = "";
  $("#terms").hidden = !signup;
  form.elements.password.autocomplete = signup
    ? "new-password"
    : "current-password";
  form.elements.password.value = "";
  $("h2").textContent = form.querySelector("button[type=submit]").textContent =
    signup ? "Create account" : "Sign in";
  toggle.textContent = signup
    ? "Already registered? Sign in"
    : "Create a free account";
  form.elements.name.focus();
};
form.onsubmit = async (e) => {
  e.preventDefault();
  error.textContent = "";
  toggle.disabled = form.querySelector("button[type=submit]").disabled = true;
  try {
    const r = await fetch(signup ? "/api/signup" : "/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    if (r.ok) {
      new BroadcastChannel("cuadra-account").postMessage("signed-in");
      location.replace("/app");
      return;
    }
    error.textContent =
      {
        400: "Check your username and password format.",
        401: "Incorrect username or password.",
        409: "That username is taken. Try another.",
        429: "Too many attempts. Try again in a few minutes.",
        403: "Registration or access is restricted.",
      }[r.status] || "Could not sign in. Try again.";
  } catch {
    error.textContent = "Connection lost. Try again.";
  } finally {
    toggle.disabled = form.querySelector("button[type=submit]").disabled =
      false;
  }
};
