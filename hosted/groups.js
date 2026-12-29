import { randomBytes, createHash } from "node:crypto";
import { supported, cents } from "../web/money.js";
import { validDate } from "../web/calendar.js";
import { settle } from "../web/engine.js";

const id = () => randomBytes(16).toString("hex");
const digest = (value) => createHash("sha256").update(value).digest("hex");
function check(ok, status = 400) {
  if (!ok) throw Object.assign(Error("Group request rejected"), { status });
}
function label(value, max = 40) {
  check(
    typeof value === "string" &&
      value.trim() &&
      value.length <= max &&
      !/[\p{Cc}\p{Cf}]/u.test(value),
  );
  return value.trim().normalize("NFC");
}
export function sharedGroups(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS spaces(
 id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL,currency TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS group_budgets(
 space TEXT PRIMARY KEY REFERENCES spaces(id) ON DELETE CASCADE, amount INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS seats(
 id INTEGER PRIMARY KEY AUTOINCREMENT, space TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
 account INTEGER REFERENCES users(id) ON DELETE SET NULL, alias TEXT NOT NULL,
 UNIQUE(space,account));
 CREATE TABLE IF NOT EXISTS invitations(
 id TEXT PRIMARY KEY, space TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
 hash TEXT UNIQUE, expires INTEGER NOT NULL, applicant INTEGER REFERENCES users(id) ON DELETE CASCADE,
 alias TEXT, code TEXT, UNIQUE(space,applicant));
 CREATE TABLE IF NOT EXISTS expenses(
 id TEXT PRIMARY KEY, space TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
 author INTEGER NOT NULL, payer INTEGER NOT NULL, participants TEXT NOT NULL,
 label TEXT NOT NULL,amount INTEGER NOT NULL,day TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS expenses_space ON expenses(space);`);
  const query = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const members = (space) =>
    query(
      "SELECT id,alias,account FROM seats WHERE space=? ORDER BY id",
      space,
    );
  function unique(space, name) {
    const seats = members(space);
    check(
      seats.length < 50 &&
        !seats.some((m) => m.alias.toLowerCase() === name.toLowerCase()),
      409,
    );
  }
  function handle(user, b) {
    const { action, space } = b;
    run("DELETE FROM invitations WHERE expires<=?", Date.now());
    if (action === "list")
      return {
        groups: query(
          "SELECT s.id,title,currency FROM spaces s JOIN seats m ON s.id=m.space WHERE m.account=? ORDER BY s.rowid DESC",
          user,
        ),
        waiting: query(
          "SELECT id,alias,code FROM invitations WHERE applicant=?",
          user,
        ),
      };
    if (action === "create") {
      const target = id();
      check(supported(b.currency));
      check(
        query("SELECT id FROM spaces WHERE owner=?", user).length < 50,
        409,
      );
      run(
        "INSERT INTO spaces VALUES(?,?,?,?)",
        target,
        user,
        label(b.title, 80),
        b.currency,
      );
      run(
        "INSERT INTO seats(space,account,alias) VALUES(?,?,?)",
        target,
        user,
        label(b.alias),
      );
      return { space: target };
    }
    if (action === "request") {
      check(typeof b.token === "string" && /^[a-f0-9]{64}$/.test(b.token));
      const [invite] = query(
        "SELECT id,space FROM invitations WHERE hash=?",
        digest(b.token),
      );
      check(invite, 404);
      const name = label(b.alias);
      check(
        !members(invite.space).some((m) => m.account === user) &&
          !query(
            "SELECT id FROM invitations WHERE space=? AND applicant=?",
            invite.space,
            user,
          ).length,
        409,
      );
      unique(invite.space, name);
      const code = randomBytes(4).toString("hex");
      run(
        "UPDATE invitations SET hash=NULL, applicant=?,alias=?,code=? WHERE id=?",
        user,
        name,
        code,
        invite.id,
      );
      return { code };
    }
    if (action === "withdraw") {
      check(typeof b.invite === "string");
      run("DELETE FROM invitations WHERE applicant=? AND id=?", user, b.invite);
      return {};
    }
    check(typeof space === "string");
    const [group] = query("SELECT * FROM spaces WHERE id=?", space);
    const seats = members(space),
      me = seats.find((m) => m.account === user);
    check(group && me, 404);
    const owner = group.owner === user;
    if (action === "view") {
      const index = (key) => seats.findIndex((m) => m.id === key);
      const purchases = query(
        "SELECT * FROM expenses WHERE space=? ORDER BY rowid",
        space,
      );
      const budget =
        query("SELECT amount FROM group_budgets WHERE space=?", space)[0]
          ?.amount ?? null;
      const invites = owner
        ? query(
            "SELECT id,alias,code,expires FROM invitations WHERE space=?",
            space,
          )
        : [];
      const revision = digest(
        JSON.stringify([
          space,
          me.id,
          seats.map((m) => [m.id, m.account !== null]),
          budget,
          invites,
          purchases,
        ]),
      );
      if (b.known === revision) return { unchanged: true };
      const entries = purchases.map((e) => ({
        id: e.id,
        currency: group.currency,
        label: e.label,
        date: e.day,
        amount: e.amount,
        payer: index(e.payer),
        author: index(e.author),
        participants: JSON.parse(e.participants).map(index),
        mine: e.author === me.id,
      }));
      const people = seats.map((m) => m.alias);
      return {
        space,
        title: group.title,
        currency: group.currency,
        owner,
        me: me.id,
        members: seats.map((m) => ({
          id: m.id,
          name: m.alias,
          active: m.account !== null,
        })),
        invites,
        budget,
        revision,
        entries,
        ...settle({
          people,
          wallets: people.map(() => ""),
          entries,
          currency: group.currency,
        }),
      };
    }
    if (action === "add") {
      check(
        typeof b.id === "string" &&
          /^[a-f0-9-]{36}$/.test(b.id) &&
          validDate(b.date),
      );
      const active = (k) => seats.some((m) => m.id === k && m.account !== null);
      check(
        active(b.payer) &&
          Array.isArray(b.participants) &&
          b.participants.length &&
          b.participants.every(active) &&
          new Set(b.participants).size === b.participants.length,
      );
      let amount;
      try {
        amount = cents(b.amount, group.currency);
      } catch {
        check(false);
      }
      check(
        query("SELECT count(*) n FROM expenses WHERE space=?", space)[0].n <
          2000,
        409,
      );
      check(
        run(
          "INSERT OR IGNORE INTO expenses VALUES(?,?,?,?,?,?,?,?)",
          b.id,
          space,
          me.id,
          b.payer,
          JSON.stringify(b.participants),
          label(b.label, 120),
          amount,
          b.date,
        ).changes,
        409,
      );
      return {};
    }
    if (action === "undo") {
      check(typeof b.id === "string");
      check(
        run(
          "DELETE FROM expenses WHERE space=? AND id=? AND author=?",
          space,
          b.id,
          me.id,
        ).changes,
        404,
      );
      return {};
    }
    if (action === "leave") {
      check(!owner, 403);
      run("UPDATE seats SET account=NULL WHERE id=?", me.id);
      return {};
    }
    check(owner, 403);
    if (action === "budget") {
      if (b.amount === null)
        run("DELETE FROM group_budgets WHERE space=?", space);
      else {
        let amount;
        try {
          amount = cents(b.amount, group.currency);
        } catch {
          check(false);
        }
        run("INSERT OR REPLACE INTO group_budgets VALUES(?,?)", space, amount);
      }
      return {};
    }
    if (action === "delete") {
      run("DELETE FROM spaces WHERE id=?", space);
      return {};
    }
    if (action === "remove") {
      check(Number.isSafeInteger(b.member) && b.member !== me.id);
      check(
        run(
          "UPDATE seats SET account=NULL WHERE space=? AND id=? AND account IS NOT NULL",
          space,
          b.member,
        ).changes,
        404,
      );
      return {};
    }
    if (action === "invite") {
      check(
        query("SELECT id FROM invitations WHERE space=?", space).length < 20,
        409,
      );
      const token = id() + id(),
        invite = id();
      run(
        "INSERT INTO invitations(id,space,hash,expires) VALUES(?,?,?,?)",
        invite,
        space,
        digest(token),
        Date.now() + 86400000,
      );
      return { token, invite };
    }
    check(typeof b.invite === "string");
    const [invite] = query(
      "SELECT * FROM invitations WHERE space=? AND id=?",
      space,
      b.invite,
    );
    check(invite, 404);
    if (action === "approve") {
      check(invite.applicant && invite.code === b.code);
      unique(space, invite.alias);
      run(
        "INSERT INTO seats(space,account,alias) VALUES(?,?,?)",
        space,
        invite.applicant,
        invite.alias,
      );
    } else check(action === "revoke");
    run("DELETE FROM invitations WHERE id=?", invite.id);
    return {};
  }
  return (user, body) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = handle(user, body);
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
}
