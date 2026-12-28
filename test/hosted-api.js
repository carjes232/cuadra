import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { hosted } from "../hosted/server.js";

const origin = "https://preview.example";
const password = () => randomBytes(20).toString("hex");
async function start(t, file = ":memory:", signup = true) {
  const server = hosted({ origin, file, signup });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const close = () => new Promise((resolve) => server.close(resolve));
  t.after(() => server.listening && close());
  async function api(action, status = 200, body, who = {}, from = origin) {
    const r = await fetch(base + "/api/" + action, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        origin: from,
        cookie: who.cookie || "",
        "X-Journal-Session": who.guard || "",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(
      r.status,
      status,
      action + " expected " + status + " got " + r.status,
    );
    assert.match(r.headers.get("cache-control"), /no-store/);
    if (!r.ok) return;
    const data = await r.json();
    if (action === "login" || action === "signup") {
      const cookie = r.headers.get("set-cookie");
      assert.match(
        cookie,
        /^__Host-cuadra=.*; Path=\/;.*Secure; HttpOnly; SameSite=Lax/,
      );
      return {
        cookie: cookie.split(";")[0],
        ...(await api("journal", 200, null, { cookie: cookie.split(";")[0] })),
      };
    }
    return data;
  }
  return { api, close, base };
}
test("Account ownership, request origin, session binding and conflicting saves", async (t) => {
  const { api } = await start(t);
  const first = { name: "Example_1", password: password() };
  await api("journal", 401);
  await api("signup", 403, first, {}, "https://other.example");
  await api("signup", 400, { ...first, password: "short" });
  const a = await api("signup", 200, first);
  assert.equal(a.plan, "free");
  await api("signup", 409, { ...first, name: "example_1" });
  const b = await api("signup", 200, {
    name: "example_2",
    password: password(),
  });
  const journal = JSON.parse(a.journal);
  journal.books[0].budgets["2026-03:USD"] = 3400;
  const update = { revision: 0, journal: JSON.stringify(journal), owner: 999 };
  await api("journal", 403, update, { cookie: b.cookie, guard: a.guard });
  await api("journal", 403, update, a, "https://other.example");
  await api("journal", 422, { revision: 0, journal: "{}" }, a);
  await api("journal", 200, update, a);
  await api("journal", 409, update, a);
  assert.equal((await api("journal", 200, null, b)).journal, b.journal);
  const reopened = await api("login", 200, first);
  assert.equal(
    JSON.parse(reopened.journal).books[0].budgets["2026-03:USD"],
    3400,
  );
  await api("logout", 200, {}, a);
  await api("journal", 401, null, a);
  await api("journal", 200, null, reopened);
});
test("Database persists, signup can close, password changes and deletion revoke sessions", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "cuadra-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "test.sqlite");
  const app = await start(t, file);
  const user = { name: "sample", password: password() };
  const a = await app.api("signup", 200, user);
  await app.close();
  const { api } = await start(t, file, false);
  await api("signup", 403, user);
  await api("journal", 200, null, a);
  const b = await api("login", 200, user);
  const next = password();
  await api("password", 403, { password: password(), next }, a);
  await api("password", 200, { password: user.password, next }, a);
  await api("journal", 401, null, a);
  await api("journal", 401, null, b);
  await api("login", 401, user);
  const c = await api("login", 200, { ...user, password: next });
  await api("delete", 403, { password: user.password }, c);
  await api("delete", 200, { password: next }, c);
  await api("journal", 401, null, c);
  await api("login", 401, { ...user, password: next });
});
test("Anonymous browsing stays outside the account and database", async (t) => {
  const { base, api } = await start(t);
  for (const route of [
    "/data/cuadra.sqlite",
    "/accounts.js",
    "/mcp",
    "/.env",
    "/server.js",
  ]) {
    assert.equal((await fetch(base + route)).status, 404);
  }
  assert.equal((await fetch(base + "/app")).url, base + "/");
  assert.equal((await fetch(base + "/demo")).url, base + "/demo/");
  for (let i = 0; i < 8; i++) await api("signup", 400, {});
  await api("signup", 429, {});
});
