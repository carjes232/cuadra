try {
  if (location.pathname === "/join") {
    const token = location.hash.slice(1);
    if (!/^[a-f0-9]{64}$/.test(token)) throw Error();
    sessionStorage.setItem("cuadra-invite", token);
    location.replace("/");
  } else if (sessionStorage.getItem("cuadra-invite")) {
    document.querySelector("#invite-note").hidden = false;
  }
} catch {
  if (location.pathname === "/join")
    document.querySelector("p").textContent =
      "This invitation could not be opened. Check the link and allow storage in this tab.";
}
