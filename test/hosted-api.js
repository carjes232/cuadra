import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { hosted } from "../hosted/server.js";

const origin = "https://preview.example";
const password = () => randomBytes(20).toString("hex");
async function start(t, file = ":memory:", signup = true, settings = {}) {
  const server = hosted({ origin, file, signup, ...settings });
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
    if (action === "google/start")
      return { ...data, challenge: r.headers.get("set-cookie").split(";")[0] };
    if (
      action === "login" ||
      action === "signup" ||
      (action === "google/finish" && body.action !== "delete")
    ) {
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

import { generateKeyPair, SignJWT } from "jose";
import { verifyGoogle } from "../hosted/google.js";
const googleClient = "123456789-test.apps.googleusercontent.com";
const { privateKey, publicKey } = await generateKeyPair("RS256");
const verifyIdentity = (jwt, id, nonce) =>
  verifyGoogle(jwt, id, nonce, publicKey);
const googleConfig = { googleClient, verifyIdentity };
const sign = (nonce, sub = "example-1", extra = {}) =>
  new SignJWT({
    nonce,
    sub,
    iss: "https://accounts.google.com",
    aud: googleClient,
    ...extra,
  })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuedAt()
    .setExpirationTime("2m")
    .sign(privateKey);

async function google(api, action, who = {}, pass, subject, status = 200) {
  const { challenge, nonce } = await api(
    "google/start",
    200,
    { action, password: pass },
    who,
  );
  const session = {
    ...who,
    cookie: [who.cookie, challenge].filter(Boolean).join("; "),
  };
  const body = { action, credential: await sign(nonce, subject) };
  const result = await api("google/finish", status, body, session);
  await api(
    "google/finish",
    status === 200 && action !== "login" ? 403 : 401,
    body,
    session,
  );
  return result;
}
test("Google credential verification checks client, issuer, nonce and expiry", async () => {
  assert.equal(
    await verifyIdentity(await sign("n"), googleClient, "n"),
    "example-1",
  );
  for (const extra of [
    { aud: "wrong" },
    { iss: "https://other.example" },
    { azp: "other" },
    { nonce: "wrong" },
  ]) {
    await assert.rejects(
      verifyIdentity(await sign("n", "sample", extra), googleClient, "n"),
    );
  }
  const bad = await new SignJWT({
    nonce: "n",
    sub: "sample",
    iss: "accounts.google.com",
    aud: googleClient,
  })
    .setIssuedAt()
    .setExpirationTime(1)
    .setProtectedHeader({ alg: "RS256" })
    .sign(privateKey);
  await assert.rejects(verifyIdentity(bad, googleClient, "n"));
});
test("Disabled methods disappear from both HTML and HTTP routes", async (t) => {
  const normal = await start(t);
  assert.doesNotMatch(await (await fetch(normal.base)).text(), /google/i);
  assert.equal((await fetch(normal.base + "/identity.js")).status, 404);
  await normal.api("google/start", 404, { action: "login" });
  const demo = await start(t, ":memory:", true, {
    ...googleConfig,
    enabled: false,
  });
  const r = await fetch(demo.base);
  assert.equal(r.url, demo.base + "/demo/");
  assert.doesNotMatch(await r.text(), /Back to Cuadra|Sign in|Google/i);
  for (const path of [
    "/api/journal",
    "/app",
    "/api/login",
    "/login.js",
    "/google/login",
    "/api/google/start",
    "/account.js",
  ])
    assert.equal((await fetch(demo.base + path)).status, 404);
  const only = await start(t, ":memory:", true, {
    ...googleConfig,
    passwords: false,
  });
  const html = await (await fetch(only.base)).text();
  assert.match(html, /Continue with Google/);
  assert.match(html, /src="\/identity.js"/);
  assert.doesNotMatch(html, /href="\/google\/login"/);
  assert.equal((await fetch(only.base + "/google/login")).url, only.base + "/");
  const demoPage = await fetch(only.base + "/demo/");
  assert.doesNotMatch(
    demoPage.headers.get("content-security-policy"),
    /google/,
  );
  assert.doesNotMatch(await demoPage.text(), /identity.js/);
  assert.doesNotMatch(html, /type="password"|login.js/);
  await only.api("login", 404, {});
  const a = await google(only.api, "login");
  assert.ok(a.linked && !a.password);
  await google(only.api, "delete", a, undefined, "other", 403);
  await google(only.api, "delete", a);
  await only.api("journal", 401, null, a);
});
test("Linking requires a password, retains the account and works after signup closes", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "cuadra-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "db.sqlite");
  const { api, close } = await start(t, file, true, googleConfig);
  const pass = password();
  const a = await api("signup", 200, { name: "existing", password: pass });
  await api("google/start", 403, { action: "link", password: "incorrect" }, a);
  const linked = await google(api, "link", a, pass);
  assert.equal(linked.name, a.name);
  const other = await api("signup", 200, { name: "second", password: pass });
  await google(api, "link", other, pass, undefined, 409);
  await close();
  const closed = await start(t, file, false, googleConfig);
  const again = await google(closed.api, "login");
  assert.equal(again.name, a.name);
  await google(closed.api, "login", {}, null, "unknown", 403);
});

test("Upgrading the original sessions table keeps a password session and journal", async (t) => {
  const { DatabaseSync } = await import("node:sqlite");
  const root = mkdtempSync(join(tmpdir(), "cuadra-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "test.sqlite");
  const local = await start(t, file);
  const owner = await local.api("signup", 200, {
    name: "before",
    password: password(),
  });
  await local.close();
  const old = new DatabaseSync(file);
  old.exec("ALTER TABLE sessions DROP COLUMN method");
  old.close();
  const updated = await start(t, file, true, googleConfig);
  const kept = await updated.api("journal", 200, null, owner);
  assert.equal(kept.journal, owner.journal);
  assert.equal(kept.name, "before");
  await updated.close();
  const restricted = await start(t, file, true, {
    ...googleConfig,
    passwords: false,
  });
  await restricted.api("journal", 401, null, owner);
});

test("Recovery codes rotate, reset once and revoke only the owner's sessions", async (t) => {
  const { api, base } = await start(t);
  const credentials = { name: "sample1", password: password() };
  const user = await api("signup", 200, credentials);
  const second = await api("login", 200, credentials);
  const other = await api("signup", 200, {
    name: "sample2",
    password: password(),
  });
  assert.equal(second.sessions, 2);
  await api("revoke", 403, {}, { ...user, guard: other.guard });
  await api("revoke", 200, {}, user);
  await api("journal", 401, null, second);
  await api("recovery-code", 403, { password: password() }, user);
  const create = async () =>
    (await api("recovery-code", 200, credentials, user)).code;
  const next = password(),
    old = await create(),
    code = await create();
  const reset = { name: credentials.name, code, next };
  await api("recover", 403, { ...reset, code: old });
  await api("recover", 403, { ...reset, name: "sample2" });
  await api("recover", 400, { ...reset, next: "short" });
  await api("recover", 403, reset, {}, "https://other.example");
  const results = await Promise.all(
    [1, 2].map(() =>
      fetch(base + "/api/recover", {
        method: "POST",
        headers: { origin, "Content-Type": "application/json" },
        body: JSON.stringify(reset),
      }),
    ),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 403]);
  await api("recover", 403, reset);
  await api("journal", 401, null, user);
  await api("journal", 200, null, other);
  await api("login", 401, credentials);
  const fresh = await api("login", 200, { name: reset.name, password: next });
  assert.equal(fresh.journal, user.journal);
  const rotated = await api("recovery-code", 200, { password: next }, fresh);
  await api("password", 200, { password: next, next: password() }, fresh);
  await api("recover", 403, { ...reset, code: rotated.code });
  const only = await start(t, ":memory:", true, {
    ...googleConfig,
    passwords: false,
  });
  await only.api("recover", 404, reset);
  await only.api("recovery-code", 404, {});
  assert.equal((await fetch(only.base + "/recover")).status, 404);
});

test("Synced drafts are owner-only, bounded and consumed with the journal revision", async (t) => {
  const { api } = await start(t);
  const a = await api("signup", 200, { name: "sync-a", password: password() });
  const b = await api("signup", 200, { name: "sync-b", password: password() });
  const draft = {
    kind: "card",
    label: "Store",
    date: "2026-05-01",
    dateText: "2026-05-01",
    currency: "USD",
    amount: 250,
    amountText: "2.50",
    scope: "Card 1",
    status: "posted",
    time: null,
    ref: "row1",
    dismissed: true,
    approved: true,
    file: "private",
  };
  const body = { revision: 0, journal: a.journal, inbox: [draft] };
  await api("journal", 422, { ...body, inbox: [{ ...draft, amount: 99 }] }, a);
  await api("journal", 422, { ...body, inbox: Array(101).fill(draft) }, a);
  await api("journal", 403, body, { ...a, guard: b.guard });
  await api("journal", 200, body, a);
  assert.equal((await api("journal", 200, null, b)).inbox, null);
  const result = await api("journal", 200, null, a);
  assert.equal(result.inbox[0].dismissed, true);
  assert.equal(result.inbox[0].checkOriginal, true);
  assert.equal(result.inbox[0].file, undefined);
  assert.equal(result.inbox[0].approved, undefined);
  await api("journal", 409, { ...body, inbox: null }, a);
  assert.equal((await api("journal", 200, null, a)).inbox.length, 1);
  await api("journal", 200, { revision: 1, journal: a.journal }, a);
  assert.equal((await api("journal", 200, null, a)).inbox.length, 1);
  await api("journal", 200, { ...body, revision: 2, inbox: null }, a);
  assert.equal((await api("journal", 200, null, a)).inbox, null);
});

test("Shared groups isolate private data, require consent and preserve historical splits", async (t) => {
  const { api } = await start(t);
  const register = (name) => api("signup", 200, { name, password: password() });
  const a = await register("private_a"),
    b = await register("private_b"),
    c = await register("private_c");
  const call = (who, action, data = {}, status = 200) =>
    api("groups", status, { action, ...data }, who);
  const { space } = await call(a, "create", {
    title: "Outing",
    currency: "EUR",
    alias: "First",
  });
  const view = (who) => call(who, "view", { space });
  await call({ ...b, guard: a.guard }, "view", { space }, 403);
  await call(b, "view", { space }, 404);
  const revoked = await call(a, "invite", { space });
  await call(a, "revoke", { space, invite: revoked.invite });
  await call(b, "request", { token: revoked.token, alias: "Guest" }, 404);
  const { invite, token } = await call(a, "invite", { space });
  await call(a, "request", { token, alias: "Owner" }, 409);
  const { code } = await call(b, "request", { token, alias: "Second" });
  await call(c, "request", { token, alias: "Third" }, 404);
  await call(b, "view", { space }, 404);
  assert.doesNotMatch(JSON.stringify(await call(b, "list")), /Outing/);
  await call(a, "approve", { space, invite, code: "wrong" }, 400);
  await call(a, "approve", { space, invite, code });
  const g = await view(b);
  assert.equal(g.members.length, 2);
  assert.equal(g.budget, null);
  assert.deepEqual(await call(b, "view", { space, known: g.revision }), {
    unchanged: true,
  });
  await call(b, "budget", { space, amount: "12" }, 403);
  for (const amount of ["0", "-2", "4.666", 123])
    await call(a, "budget", { space, amount }, 400);
  await call(a, "budget", { space, amount: "60,01" });
  assert.equal(
    (await call(b, "view", { space, known: g.revision })).budget,
    6001,
  );
  await call(b, "budget", { space, amount: null }, 403);
  await call(a, "budget", { space, amount: null });
  assert.equal((await view(b)).budget, null);
  assert.doesNotMatch(
    JSON.stringify(g),
    /private_|journal|inbox|account|guard/,
  );
  await call(b, "invite", { space }, 403);
  await call(b, "delete", { space }, 403);
  const base = {
    space,
    amount: "10,01",
    date: "2026-01-31",
    label: "Meal",
    payer: g.me,
    participants: g.members.map((m) => m.id),
    id: crypto.randomUUID(),
  };
  await call(b, "add", { ...base, participants: [g.me, g.me] }, 400);
  await call(b, "add", { ...base, payer: -1 }, 400);
  const first = g.members[0].id;
  const items = [
    { label: "Meal", amount: "8.00", participants: [first] },
    { label: "Tip", amount: "2.01", participants: [first, g.me] },
  ];
  for (const participants of [[], [-1], [first, first], [first]])
    await call(
      b,
      "add",
      { ...base, items: [items[0], { ...items[1], participants }] },
      400,
    );
  await call(b, "add", { ...base, items, amount: "10.02" }, 400);
  const discount = { label: "Discount", amount: "-1.00", participants: [g.me] };
  await call(
    b,
    "add",
    { ...base, items: [{ ...items[0], amount: "11.01" }, discount] },
    400,
  );
  await call(b, "add", { ...base, items, allowClaims: true });
  const mutation = async (who, action, status = 200) =>
    call(
      who,
      action,
      {
        space,
        id: base.id,
        line: 0,
        revision:
          action === "closeClaims"
            ? (await view(who)).entries.at(-1).receiptRevision
            : (await view(who)).entries.at(-1).items[0].revision,
      },
      status,
    );
  await mutation(a, "release", 403);
  await mutation(a, "closeClaims", 403);
  const firstLine = (await view(b)).entries[0].items[0].revision;
  await call(a, "budget", { space, amount: "80" });
  await call(b, "claim", { space, id: base.id, line: 0, revision: firstLine });
  await call(
    b,
    "claim",
    { space, id: base.id, line: 0, revision: firstLine },
    409,
  );
  assert.equal((await view(b)).rows[1].share, 500);
  await mutation(b, "claim", 409);
  await mutation(b, "release");
  await mutation(b, "closeClaims");
  await mutation(b, "claim", 409);
  const latest = (await view(a)).activity[0];
  assert.ok(latest.unread);
  await call(a, "read", { space, cursor: latest.cursor });
  assert.equal((await call(a, "list")).groups[0].unread, 0);
  assert.ok(!(await view(a)).activity.some((e) => e.unread));
  const bill = await view(a);
  assert.equal(bill.rows[0].share, 901);
  assert.equal(bill.rows[1].share, 100);
  assert.ok(bill.activity.some((e) => e.event === "added an itemized expense"));
  const pay = {
    space,
    id: crypto.randomUUID(),
    amount: "4.01",
    date: base.date,
    revision: bill.revision,
    to: g.me,
  };
  await call(c, "repay", pay, 404);
  await call(b, "repay", pay, 400);
  await call(a, "repay", { ...pay, amount: "9.02" }, 400);
  await call(a, "repay", { ...pay, date: "9999-12-31" }, 400);
  await call(a, "repay", pay);
  await call(a, "repay", { ...pay, id: crypto.randomUUID() }, 409);
  const partial = await view(b);
  assert.equal(partial.transfers[0].amount, 500);
  assert.equal(partial.total, 1001);
  assert.equal(partial.repayments[0].mine, false);
  await call(b, "reverse", { space, id: pay.id }, 404);
  await call(a, "reverse", { space, id: pay.id });
  assert.equal((await view(b)).transfers[0].amount, 901);
  await call(b, "undo", { space, id: base.id });
  assert.equal((await view(a)).activity[0].event, "removed an expense");
  await call(b, "add", base);
  await call(b, "add", base, 409);
  await call(a, "undo", { space, id: base.id }, 404);
  await Promise.all(
    [a, b].map((who) => call(who, "add", { ...base, id: crypto.randomUUID() })),
  );
  const results = await view(a);
  assert.equal(results.total, 3003);
  assert.equal(results.transfers[0].amount, 1503);
  await call(b, "undo", { space, id: base.id });
  const paid = {
    ...pay,
    id: crypto.randomUUID(),
    revision: (await view(a)).revision,
  };
  await call(a, "repay", paid);
  await call(a, "confirm", paid, 404);
  const confirmation = {
    ...paid,
    revision: (await view(b)).repayments[0].revision,
  };
  await call(b, "confirm", confirmation);
  await call(b, "reject", confirmation, 409);
  await call(a, "reverse", paid, 404);
  assert.ok((await view(a)).repayments[0].confirmed);
  await call(b, "add", {
    ...base,
    payer: first,
    participants: [first],
    allowClaims: true,
    items: [{ label: "Meal", amount: base.amount, participants: [first] }],
  });
  const unpaid = {
    ...paid,
    id: crypto.randomUUID(),
    revision: (await view(a)).revision,
  };
  await call(a, "repay", unpaid);
  await call(b, "reject", {
    ...unpaid,
    revision: (await view(b)).repayments[0].revision,
  });
  assert.equal((await view(a)).repayments.length, 1);
  await call(a, "remove", { space, member: g.me });
  assert.equal((await view(a)).entries.at(-1).items[0].open, false);
  await mutation(a, "release", 409);
  await call(b, "view", { space }, 404);
  await call(b, "add", { ...base, id: crypto.randomUUID() }, 404);
  await call(a, "add", { ...base, id: crypto.randomUUID() }, 400);
  assert.equal((await view(a)).total, 3003);
  assert.equal((await api("journal", 200, null, a)).journal, a.journal);
  // A sender cannot make a disputed payment permanent by leaving the group.
  const other = await call(a, "create", {
    title: "Dinner",
    currency: "EUR",
    alias: "Seat One",
  });
  const link = await call(a, "invite", other);
  await call(b, "request", { token: link.token, alias: "Seat   One" }, 409);
  const request = await call(b, "request", {
    token: link.token,
    alias: "Seat Two",
  });
  await call(a, "approve", {
    ...other,
    invite: link.invite,
    code: request.code,
  });
  const host = (await call(a, "view", other)).me;
  const guest = (await call(b, "view", other)).me;
  await call(a, "add", {
    ...base,
    ...other,
    id: crypto.randomUUID(),
    participants: [guest],
    payer: host,
  });
  const payment = {
    ...other,
    id: crypto.randomUUID(),
    to: host,
    amount: "10.01",
    date: base.date,
    revision: (await call(b, "view", other)).revision,
  };
  await call(b, "repay", payment);
  const pending = await call(a, "view", other);
  assert.equal(pending.transfers.length, 0);
  await call(b, "leave", other);
  await call(a, "reject", {
    ...payment,
    revision: pending.repayments[0].revision,
  });
  assert.equal((await call(a, "view", other)).transfers[0].amount, 1001);
  await call(a, "delete", other);
  await call(a, "delete", { space });
  await call(a, "view", { space }, 404);
});
