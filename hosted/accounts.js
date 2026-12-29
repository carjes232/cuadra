import { sharedGroups } from "./groups.js";
import { syncDrafts } from "../web/sync.js";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash, timingSafeEqual, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { journalVersion, personalBook, restore } from "../web/journal.js";

const derive = promisify(scrypt);
const token = () => randomBytes(32).toString("hex");
const digest = (value) => createHash("sha256").update(value).digest("hex");
const lifetime = 7 * 86400;
const initial = JSON.stringify({
  version: journalVersion,
  books: [personalBook()],
});
const cookie = "__Host-cuadra";
const fail = (status) => {
  throw Object.assign(new Error("Request failed"), { status });
};

async function read(req, max) {
  if (req.headers["content-type"] !== "application/json") fail(415);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > max) fail(413);
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString());
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {}
  fail(400);
}

export function accounts(
  file,
  origin,
  { google, signup = true, passwords = true } = {},
) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA foreign_keys=ON;
    PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL,
      salt TEXT NOT NULL, verifier BLOB NOT NULL,
      journal TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0,
      plan TEXT NOT NULL DEFAULT 'free');
    CREATE TABLE IF NOT EXISTS google_users (
      subject TEXT PRIMARY KEY, owner INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS inbox_ids(
      owner INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, namespace TEXT UNIQUE NOT NULL);
    CREATE TABLE IF NOT EXISTS synced_inbox(
      owner INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, drafts TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS recovery (
      owner INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, code_hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      guard TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS expires_at ON sessions(expires);`);
  // Older sessions were issued by the password flow. Retire disabled methods on restart.
  if (
    !db
      .prepare("PRAGMA table_info(sessions)")
      .all()
      .some((column) => column.name === "method")
  )
    db.exec(
      "ALTER TABLE sessions ADD COLUMN method TEXT NOT NULL DEFAULT 'password'",
    );
  if (!passwords) db.exec("DELETE FROM sessions WHERE method='password'");
  if (!google) db.exec("DELETE FROM sessions WHERE method='google'");
  const rates = new Map();
  let busy = 0;
  const groups = sharedGroups(db);
  function limit(key, max) {
    const window = Math.floor(Date.now() / 600000);
    if (rates.get(key)?.window !== window) {
      if (rates.size >= 10000) {
        for (const [k, v] of rates) if (v.window !== window) rates.delete(k);
        if (rates.size >= 10000) fail(429);
      }
      rates.set(key, { window, count: 0 });
    }
    if (++rates.get(key).count > max) fail(429);
  }
  async function password(pass, salt) {
    if (busy >= 2) fail(429);
    busy++;
    try {
      return await derive(pass, salt, 64, {
        N: 32768,
        r: 8,
        p: 3,
        maxmem: 48 * 1024 * 1024,
      });
    } finally {
      busy--;
    }
  }
  function replacePassword(owner, previous, salt, verifier, hash) {
    db.exec("BEGIN IMMEDIATE");
    try {
      if (
        hash &&
        !db
          .prepare("DELETE FROM recovery WHERE owner=? AND code_hash=?")
          .run(owner, hash).changes
      )
        fail(403);
      db.prepare("DELETE FROM recovery WHERE owner=?").run(owner);
      if (
        !db
          .prepare("UPDATE users SET salt=?,verifier=? WHERE id=? AND salt=?")
          .run(salt, verifier, owner, previous).changes
      )
        fail(409);
      db.prepare("DELETE FROM sessions WHERE owner=?").run(owner);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  function session(req) {
    const value = req.headers.cookie?.match(
      /(?:^|; *)__Host-cuadra=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
    if (!value) return;
    return db
      .prepare(
        "SELECT owner,guard,hash,name,plan FROM sessions JOIN users ON users.id=owner WHERE hash=? AND expires>?",
      )
      .get(digest(value), Date.now());
  }
  function set(res, value) {
    res.setHeader(
      "Set-Cookie",
      `${cookie}=${value}; Path=/; Max-Age=${value ? lifetime : 0}; Secure; HttpOnly; SameSite=Lax`,
    );
  }
  async function api(req, res, path) {
    const send = (data) => res.end(JSON.stringify(data));
    const write = req.method === "POST";
    const expected =
      origin === "http://127.0.0.1"
        ? origin + ":" + req.socket.localPort
        : origin;
    if (write && req.headers.origin !== expected) fail(403);
    if (!write && req.method !== "GET") fail(405);
    const current = session(req);
    const ip = req.headers["cf-connecting-ip"] || req.socket.remoteAddress;
    function signIn(id, method = "password") {
      const value = token();
      db.prepare("DELETE FROM sessions WHERE expires<=? OR hash=?").run(
        Date.now(),
        current?.hash ?? "",
      );
      db.prepare(
        "INSERT INTO sessions(hash,owner,guard,expires,method) VALUES(?,?,?,?,?)",
      ).run(digest(value), id, token(), Date.now() + lifetime * 1000, method);
      set(res, value);
      return send({ ok: true });
    }
    if (google && path.startsWith("/api/google/")) {
      if (!write) fail(405);
      limit("google:" + ip, 50);
      const { action, credential, password: pass } = await read(req, 8192);
      if (!["login", "link", "delete"].includes(action)) fail(400);
      if (action === "login" ? current : !current) fail(403);
      if (path === "/api/google/start") {
        if (current && req.headers["x-journal-session"] !== current.guard)
          fail(403);
        if (action === "link") {
          if (!passwords || typeof pass !== "string" || pass.length > 128)
            fail(403);
          limit("link:" + ip, 10);
          const u = db
            .prepare("SELECT salt, verifier FROM users WHERE id=?")
            .get(current.owner);
          if (
            !u ||
            !u.salt ||
            !timingSafeEqual(u.verifier, await password(pass, u.salt)) ||
            session(req)?.guard !== current.guard
          )
            fail(403);
        }
        return send(google.begin(res, action, current?.guard));
      }
      if (path === "/api/google/pending") {
        const state = google.state(req);
        if (!state || state.guard !== current?.guard || state.action !== action)
          fail(403);
        return send({ nonce: state.nonce, action });
      }
      if (path !== "/api/google/finish") fail(404);
      let sub;
      try {
        sub = await google.finish(req, credential, current?.guard, action);
      } catch {
        fail(401);
      }
      if (current && session(req)?.guard !== current.guard) fail(401);
      const linked = db
        .prepare("SELECT owner FROM google_users WHERE subject=?")
        .get(sub);
      if (action === "delete") {
        if (linked?.owner !== current.owner) fail(403);
        const inboxKey = db
          .prepare("SELECT namespace FROM inbox_ids WHERE owner=?")
          .get(current.owner)?.namespace;
        db.prepare("DELETE FROM users WHERE id=?").run(current.owner);
        set(res, "");
        return send({ ok: true, inboxKey });
      }
      if (action === "link") {
        if (
          !db
            .prepare(
              "INSERT OR IGNORE INTO google_users(subject,owner) VALUES(?,?)",
            )
            .run(sub, current.owner).changes
        )
          fail(409);
        return signIn(current.owner);
      }
      if (linked) return signIn(linked.owner, "google");
      if (!signup) fail(403);
      limit("register:" + ip, 8);
      db.exec("BEGIN IMMEDIATE");
      let id;
      try {
        id = db
          .prepare(
            "INSERT INTO users(name,salt,verifier,journal) VALUES(?,?,?,?)",
          )
          .run(
            "member-" + token().slice(0, 14),
            "",
            randomBytes(64),
            initial,
          ).lastInsertRowid;
        db.prepare("INSERT INTO google_users(subject,owner) VALUES(?,?)").run(
          sub,
          id,
        );
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      return signIn(id, "google");
    }
    if (
      !passwords &&
      [
        "/api/login",
        "/api/signup",
        "/api/password",
        "/api/delete",
        "/api/recovery-code",
        "/api/recover",
      ].includes(path)
    )
      fail(404);
    if (write && ["/api/signup", "/api/login"].includes(path)) {
      const signup = path === "/api/signup";
      limit("ip:" + ip, 30);
      if (signup) limit("register:" + ip, 8);
      const body = await read(req, 2048);
      const name =
        typeof body.name === "string" ? body.name.trim().toLowerCase() : "";
      const pass = body.password;
      if (
        !/^[a-z0-9_-]{3,32}$/.test(name) ||
        typeof pass !== "string" ||
        pass.length < 15 ||
        pass.length > 128 ||
        !pass.trim()
      )
        fail(400);
      limit("name:" + name, 15);
      const user = db
        .prepare("SELECT id,salt,verifier FROM users WHERE name=?")
        .get(name);
      const salt = user?.salt ?? token();
      const key = await password(pass, salt);
      let id = user?.id;
      if (signup) {
        const insert = db
          .prepare(
            "INSERT OR IGNORE INTO users(name,salt,verifier,journal) VALUES(?,?,?,?)",
          )
          .run(name, salt, key, initial);
        if (!insert.changes) fail(409);
        id = insert.lastInsertRowid;
      } else if (
        !user ||
        !user.salt ||
        !timingSafeEqual(user.verifier, key) ||
        !db.prepare("SELECT 1 FROM users WHERE id=? AND salt=?").get(id, salt)
      )
        fail(401);
      return signIn(id);
    }
    if (write && path === "/api/recover") {
      limit("recover:" + ip, 10);
      const { name, code, next } = await read(req, 2048);
      if (
        typeof name !== "string" ||
        typeof code !== "string" ||
        typeof next !== "string" ||
        next.length < 15 ||
        next.length > 128 ||
        !next.trim()
      )
        fail(400);
      const hash = digest(code.trim());
      const user = db
        .prepare(
          "SELECT id,salt FROM users JOIN recovery ON owner=id WHERE name=? AND code_hash=? AND salt<>''",
        )
        .get(name.trim().toLowerCase(), hash);
      if (!user) fail(403);
      const salt = token();
      replacePassword(
        user.id,
        user.salt,
        salt,
        await password(next, salt),
        hash,
      );
      return send({ ok: true });
    }
    if (!current) fail(401);
    const { owner, name, plan, guard } = current;
    if (!write && path === "/api/journal") {
      const row = db
        .prepare("SELECT revision,journal FROM users WHERE id=?")
        .get(owner);
      const linked = !!db
        .prepare("SELECT 1 FROM google_users WHERE owner=?")
        .get(owner);
      const hasPassword = !!db
        .prepare("SELECT salt FROM users WHERE id=?")
        .get(owner).salt;
      db.prepare(
        "INSERT OR IGNORE INTO inbox_ids(owner,namespace) VALUES(?,?)",
      ).run(owner, token());
      return send({
        inbox: JSON.parse(
          db.prepare("SELECT drafts FROM synced_inbox WHERE owner=?").get(owner)
            ?.drafts ?? "null",
        ),
        inboxKey: db
          .prepare("SELECT namespace FROM inbox_ids WHERE owner=?")
          .get(owner).namespace,
        name,
        plan,
        guard,
        google: !!google,
        linked,
        sessions: db
          .prepare(
            "SELECT count(*) AS n FROM sessions WHERE owner=? AND expires>?",
          )
          .get(owner, Date.now()).n,
        password: passwords && hasPassword,
        ...row,
      });
    }
    if (!write) fail(404);
    // A tab opened before another login must never write into that new session.
    if (req.headers["x-journal-session"] !== guard) fail(403);
    if (path === "/api/groups") {
      const body = await read(req, 65536);
      if (session(req)?.guard !== guard) fail(401);
      if (body?.action === "view" || body?.action === "list")
        limit("group-read:" + owner, 600);
      else limit("groups:" + owner, 300);
      if (body.action === "request") limit("join:" + owner, 25);
      return send(groups(owner, body));
    }
    if (path === "/api/revoke") {
      db.prepare("DELETE FROM sessions WHERE owner=? AND hash<>?").run(
        owner,
        current.hash,
      );
      return send({ ok: true });
    }
    if (path === "/api/logout") {
      db.prepare("DELETE FROM sessions WHERE hash=?").run(current.hash);
      set(res, "");
      return send({ ok: true });
    }
    if (
      path === "/api/recovery-code" ||
      path === "/api/delete" ||
      path === "/api/password"
    ) {
      limit("delete:" + ip, 10);
      const { password: pass, next } = await read(req, 2048);
      if (typeof pass !== "string" || pass.length > 128) fail(400);
      const u = db
        .prepare("SELECT salt,verifier FROM users WHERE id=?")
        .get(owner);
      if (
        !u ||
        !u.salt ||
        !timingSafeEqual(u.verifier, await password(pass, u.salt))
      )
        fail(403);
      if (session(req)?.guard !== guard) fail(401);
      if (path === "/api/recovery-code") {
        const code = token();
        db.prepare(
          "INSERT OR REPLACE INTO recovery(owner,code_hash) VALUES(?,?)",
        ).run(owner, digest(code));
        return send({ code });
      }
      if (path === "/api/password") {
        if (
          typeof next !== "string" ||
          next.length < 15 ||
          next.length > 128 ||
          !next.trim() ||
          next === pass
        )
          fail(400);
        const salt = token(),
          verifier = await password(next, salt);
        if (session(req)?.guard !== guard) fail(401);
        replacePassword(owner, u.salt, salt, verifier);
      } else db.prepare("DELETE FROM users WHERE id=?").run(owner);
      set(res, "");
      return send({ ok: true });
    }
    if (path !== "/api/journal") fail(404);
    limit("write:" + owner, 300);
    const { revision, journal, inbox } = await read(req, 2 * 1024 * 1024);
    if (Buffer.byteLength(JSON.stringify({ revision, journal })) > 1024 * 1024)
      fail(413);
    if (session(req)?.guard !== guard) fail(401);
    if (!Number.isSafeInteger(revision) || typeof journal !== "string")
      fail(400);
    let cleaned;
    try {
      const books = restore(journal);
      cleaned = JSON.stringify({ version: journalVersion, books });
    } catch {
      fail(422);
    }
    let drafts;
    if (inbox !== undefined && inbox !== null) {
      try {
        drafts = JSON.stringify(syncDrafts(inbox));
      } catch {
        fail(422);
      }
      if (Buffer.byteLength(drafts) > 768 * 1024) fail(413);
    }
    // Consume the draft and post its transaction under the same revision.
    db.exec("BEGIN IMMEDIATE");
    try {
      if (
        !db
          .prepare(
            "UPDATE users SET journal=?,revision=revision+1 WHERE id=? AND revision=?",
          )
          .run(cleaned, owner, revision).changes
      )
        fail(409);
      if (inbox === null)
        db.prepare("DELETE FROM synced_inbox WHERE owner=?").run(owner);
      else if (drafts)
        db.prepare(
          "INSERT OR REPLACE INTO synced_inbox(owner,drafts) VALUES(?,?)",
        ).run(owner, drafts);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    send({ revision: revision + 1 });
  }
  return { session, api, close: () => db.close() };
}
