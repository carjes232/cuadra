// The provider UI is simulated. Token signature verification is exercised separately.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { hosted } from "../hosted/server.js";
import { randomBytes } from "node:crypto";

const server = hosted({
  file: ":memory:",
  origin: "http://127.0.0.1",
  googleClient: "12345-example.apps.googleusercontent.com",
  verifyIdentity: async (credential, client, nonce) => {
    assert.equal(credential, "sample-" + nonce);
    assert.equal(client, "12345-example.apps.googleusercontent.com");
    return "sample-account";
  },
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || undefined,
  });
  const page = await browser.newPage({ viewport: { width: 360, height: 720 } });
  page.setDefaultTimeout(8000);
  let scripts = 0;
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://accounts.google.com/gsi/client", (route) => {
    scripts++;
    return route.fulfill({
      contentType: "text/javascript",
      body: `window.google={accounts:{id:{
    initialize(config){this.config=config},
    renderButton(parent){
      const button=document.createElement("button");
      button.textContent="Simulate identity";
      button.onclick=()=>this.config.callback({credential:"sample-"+this.config.nonce});
      parent.append(button);
    }
   }}}`,
    });
  });
  await page.goto(base + "/");
  await page.waitForSelector("#google button");
  await page.click(".privacy summary");
  await page.getByText(/Already have a journal/).waitFor();
  await page.click("#switch");
  const password = randomBytes(20).toString("hex");
  await page.fill("[name=name]", "sample");
  await page.fill("[name=password]", password);
  await page.click("[type=submit]");
  await page.click("#storage");
  assert.equal(scripts, 1);
  await page.getByText("Link Google account", { exact: true }).click();
  await page.fill("#link-password", password);
  await page.click("#link-google");
  await page.click("#google button");
  await page.waitForURL(base + "/app");
  await page.click("#logout");
  await page.waitForSelector("#google button");
  assert.equal(page.url(), base + "/");
  await page.click("#google button");
  await page.waitForURL(base + "/app");
  await page.click("#storage");
  await page.getByText("Signed in as sample").waitFor();
  await page.getByText("Google account linked").waitFor();
  assert.equal(scripts, 3);
  assert.deepEqual(errors, []);
  console.log(
    "Simulated Google button, password-confirmed link and repeat sign-in passed.",
  );
} finally {
  await browser?.close();
  server.close();
}
