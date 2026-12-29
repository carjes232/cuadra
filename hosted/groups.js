import { randomBytes, createHash } from "node:crypto";
import { supported, cents, itemCents } from "../web/money.js";
import { validDate } from "../web/calendar.js";
import { allocation, settle } from "../web/engine.js";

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
  return value.trim().replace(/\s+/gu, " ").normalize("NFC");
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
 CREATE TABLE IF NOT EXISTS expense_items(
 expense TEXT PRIMARY KEY REFERENCES expenses(id) ON DELETE CASCADE, lines TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS group_payments(
 id TEXT PRIMARY KEY, space TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
 sender INTEGER NOT NULL, recipient INTEGER NOT NULL, amount INTEGER NOT NULL, day TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS confirmations(
 payment TEXT PRIMARY KEY REFERENCES group_payments(id) ON DELETE CASCADE, at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS group_reads(
 seat INTEGER PRIMARY KEY REFERENCES seats(id) ON DELETE CASCADE, seen INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS payments_space ON group_payments(space);
 CREATE TABLE IF NOT EXISTS group_events(
 seq INTEGER PRIMARY KEY, space TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
 actor INTEGER NOT NULL, event TEXT NOT NULL, amount INTEGER, target INTEGER, at INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS events_space ON group_events(space,seq);
 CREATE INDEX IF NOT EXISTS expenses_space ON expenses(space);`);
  const query = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const members = (space) =>
    query(
      "SELECT id,alias,account FROM seats WHERE space=? ORDER BY id",
      space,
    );
  const salt = id();
  const token = (...values) => digest(salt + JSON.stringify(values));
  const paymentToken = (r) =>
    token(r.space, r.id, r.sender, r.recipient, r.amount, r.day);
  function record(space, actor, event, amount = null, target = null) {
    run(
      "INSERT INTO group_events(space,actor,event,amount,target,at) VALUES(?,?,?,?,?,?)",
      space,
      actor,
      event,
      amount,
      target,
      Date.now(),
    );
    // Reserve space for financial and membership events even during repeated toggles.
    if (["joined a receipt item", "withdrew an item claim"].includes(event))
      run(
        `DELETE FROM group_events WHERE space=? AND event IN ('joined a receipt item','withdrew an item claim')
          AND seq <= (SELECT seq FROM group_events WHERE space=? AND event IN ('joined a receipt item','withdrew an item claim') ORDER BY seq DESC LIMIT 1 OFFSET 25)`,
        space,
        space,
      );
    run(
      "DELETE FROM group_events WHERE space=? AND seq <= (SELECT seq FROM group_events WHERE space=? ORDER BY seq DESC LIMIT 1 OFFSET 100)",
      space,
      space,
    );
  }
  function unique(space, name) {
    const seats = members(space);
    check(
      seats.length < 50 &&
        !seats.some(
          (m) =>
            m.alias.replace(/\s+/gu, " ").toLowerCase() === name.toLowerCase(),
        ),
      409,
    );
  }
  function handle(user, b) {
    const { action, space } = b;
    run("DELETE FROM invitations WHERE expires<=?", Date.now());
    if (action === "list")
      return {
        groups: query(
          `SELECT s.id,title,currency,
          (SELECT count(*) FROM group_events e WHERE e.space=s.id AND e.actor<>m.id AND e.seq>coalesce(r.seen,0)) unread,
          (SELECT count(*) FROM invitations i WHERE i.space=s.id AND s.owner=m.account AND i.applicant IS NOT NULL) requests
          FROM spaces s JOIN seats m ON s.id=m.space LEFT JOIN group_reads r ON r.seat=m.id WHERE m.account=? ORDER BY s.rowid DESC`,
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
      record(target, members(target)[0].id, "created the group");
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
    const index = (key) => seats.findIndex((m) => m.id === key);
    const active = (key) =>
      seats.some((m) => m.id === key && m.account !== null);
    const price = (value) => {
      try {
        return cents(value, group.currency);
      } catch {
        check(false);
      }
    };
    const log = (event, amount, target) =>
      record(space, me.id, event, amount, target);
    if (action === "read") {
      const marker = query(
        "SELECT seq FROM group_events WHERE space=?",
        space,
      ).find((e) => token(space, e.seq) === b.cursor);
      check(marker, 409);
      run(
        "INSERT INTO group_reads VALUES(?,?) ON CONFLICT(seat) DO UPDATE SET seen=max(seen,excluded.seen)",
        me.id,
        marker.seq,
      );
      return {};
    }
    if (action === "view") {
      const seen =
        query("SELECT seen FROM group_reads WHERE seat=?", me.id)[0]?.seen ?? 0;
      const activity = query(
        "SELECT seq,actor,event,amount,target,at FROM group_events WHERE space=? ORDER BY seq DESC",
        space,
      ).map((e) => ({
        event: e.event,
        at: e.at,
        amount: e.amount,
        cursor: token(space, e.seq),
        unread: e.actor !== me.id && e.seq > seen,
        actor: index(e.actor),
        target: e.target === null ? null : index(e.target),
      }));
      const repayments = query(
        "SELECT p.*,c.at FROM group_payments p LEFT JOIN confirmations c ON p.id=c.payment WHERE p.space=? ORDER BY p.rowid DESC",
        space,
      ).map((r) => ({
        id: r.id,
        revision: paymentToken(r),
        from: index(r.sender),
        to: index(r.recipient),
        amount: r.amount,
        date: r.day,
        confirmed: r.at,
        mine: r.sender === me.id,
      }));
      const purchases = query(
        "SELECT e.*,i.lines FROM expenses e LEFT JOIN expense_items i ON e.id=i.expense WHERE e.space=? ORDER BY e.rowid",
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
          activity,
          repayments,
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
        receiptRevision: e.lines
          ? token(space, e.id, e.author, e.lines)
          : undefined,
        items: e.lines
          ? JSON.parse(e.lines).map((i, line) => ({
              revision: token(space, e.id, e.author, line, i),
              label: i.label,
              amount: i.amount,
              open: !!i.open && active(e.author),
              claimed: i.claims?.includes(me.id) ?? false,
              participants: i.participants.map(index),
            }))
          : undefined,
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
        activity,
        repayments,
        entries,
        ...settle({
          people,
          wallets: people.map(() => ""),
          entries,
          repayments,
          currency: group.currency,
        }),
      };
    }
    if (["claim", "release", "closeClaims"].includes(action)) {
      check(typeof b.id === "string");
      const [expense] = query(
        "SELECT e.author,e.payer,e.amount,i.lines FROM expenses e JOIN expense_items i ON i.expense=e.id WHERE e.space=? AND e.id=?",
        space,
        b.id,
      );
      check(expense, 404);

      const lines = JSON.parse(expense.lines);
      check(active(expense.author) && lines.some((i) => i.open), 409);
      if (action === "closeClaims") {
        check(expense.author === me.id, 403);
        check(
          token(space, b.id, expense.author, expense.lines) === b.revision,
          409,
        );
        for (const line of lines) {
          delete line.open;
          delete line.claims;
        }
        log("closed receipt claims", expense.amount);
      } else {
        check(Number.isInteger(b.line));
        const line = lines[b.line];
        check(
          token(space, b.id, expense.author, b.line, line) === b.revision,
          409,
        );
        check(
          line?.open && line.amount > 0 && line.participants.every(active),
          409,
        );
        if (action === "claim") {
          check(!line.participants.includes(me.id), 409);
          line.participants.push(me.id);
          line.claims.push(me.id);
        } else {
          check(line.claims.includes(me.id), 403);
          line.participants = line.participants.filter((k) => k !== me.id);
          line.claims = line.claims.filter((k) => k !== me.id);
        }
        log(
          action === "claim"
            ? "joined a receipt item"
            : "withdrew an item claim",
          line.amount,
        );
      }
      const ids = [...new Set(lines.flatMap((i) => i.participants))];
      const shares = allocation(seats.length, {
        payer: index(expense.payer),
        amount: expense.amount,
        participants: ids.map(index),
        items: lines.map((i) => ({
          ...i,
          participants: i.participants.map(index),
        })),
      });
      check(
        shares.every((v) => v >= 0),
        422,
      );
      run(
        "UPDATE expense_items SET lines=? WHERE expense=?",
        JSON.stringify(lines),
        b.id,
      );
      run(
        "UPDATE expenses SET participants=? WHERE id=?",
        JSON.stringify(ids),
        b.id,
      );
      return {};
    }
    if (action === "confirm" || action === "reject") {
      check(typeof b.id === "string");
      const [payment] = query(
        "SELECT * FROM group_payments WHERE space=? AND id=? AND recipient=?",
        space,
        b.id,
        me.id,
      );
      check(payment, 404);
      check(paymentToken(payment) === b.revision, 409);
      if (action === "reject") {
        check(
          run(
            "DELETE FROM group_payments WHERE id=? AND NOT EXISTS(SELECT 1 FROM confirmations WHERE payment=?)",
            b.id,
            b.id,
          ).changes,
          409,
        );
        log("rejected a repayment from", payment.amount, payment.sender);
        return {};
      }
      check(
        run("INSERT OR IGNORE INTO confirmations VALUES(?,?)", b.id, Date.now())
          .changes,
        409,
      );
      log("confirmed receipt from", payment.amount, payment.sender);
      return {};
    }
    if (action === "repay") {
      check(
        typeof b.id === "string" &&
          /^[a-f0-9-]{36}$/.test(b.id) &&
          validDate(b.date) &&
          // The furthest local calendar ahead of UTC is UTC+14.
          b.date <=
            new Date(Date.now() + 14 * 3600000).toISOString().slice(0, 10) &&
          active(b.to) &&
          b.to !== me.id,
      );
      const amount = price(b.amount);
      const current = handle(user, { action: "view", space });
      check(current.revision === b.revision, 409);
      check(
        current.transfers.some(
          (t) =>
            t.from === me.alias &&
            t.to === seats[index(b.to)].alias &&
            amount <= t.amount,
        ),
      );
      check(current.repayments.length < 2000, 409);
      check(
        run(
          "INSERT OR IGNORE INTO group_payments VALUES(?,?,?,?,?,?)",
          b.id,
          space,
          me.id,
          b.to,
          amount,
          b.date,
        ).changes,
        409,
      );
      log("recorded a repayment to", amount, b.to);
      return {};
    }
    if (action === "reverse") {
      check(typeof b.id === "string");
      const [payment] = query(
        "DELETE FROM group_payments WHERE space=? AND id=? AND sender=? AND NOT EXISTS(SELECT 1 FROM confirmations c WHERE c.payment=group_payments.id) RETURNING amount,recipient",
        space,
        b.id,
        me.id,
      );
      check(payment, 404);
      log("removed a repayment to", payment.amount, payment.recipient);
      return {};
    }
    if (action === "add") {
      check(
        typeof b.id === "string" &&
          /^[a-f0-9-]{36}$/.test(b.id) &&
          validDate(b.date),
      );

      check(
        active(b.payer) &&
          Array.isArray(b.participants) &&
          b.participants.length &&
          b.participants.every(active) &&
          new Set(b.participants).size === b.participants.length,
      );
      const amount = price(b.amount);
      let items;
      if (b.items !== undefined) {
        check(
          Array.isArray(b.items) && b.items.length > 0 && b.items.length <= 50,
        );
        items = b.items.map((i) => {
          check(Array.isArray(i?.participants) && i.participants.every(active));
          return {
            label: label(i.label, 120),
            amount: i.amount,
            ...(b.allowClaims === true ? { open: true, claims: [] } : {}),
            participants: i.participants,
          };
        });
        try {
          for (const item of items)
            item.amount = itemCents(item.amount, group.currency);
          const shares = allocation(seats.length, {
            amount,
            payer: index(b.payer),
            participants: b.participants.map(index),
            items: items.map((i) => ({
              ...i,
              participants: i.participants.map(index),
            })),
          });
          check(shares.every((v) => v >= 0));
        } catch {
          check(false);
        }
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
      if (items)
        run(
          "INSERT INTO expense_items VALUES(?,?)",
          b.id,
          JSON.stringify(items),
        );
      log(items ? "added an itemized expense" : "added an expense", amount);
      return {};
    }
    if (action === "undo") {
      check(typeof b.id === "string");
      const [removed] = query(
        "DELETE FROM expenses WHERE space=? AND id=? AND author=? RETURNING amount",
        space,
        b.id,
        me.id,
      );
      check(removed, 404);
      log("removed an expense", removed.amount);
      return {};
    }
    if (action === "leave") {
      check(!owner, 403);
      log("left the group");
      run("UPDATE seats SET account=NULL WHERE id=?", me.id);
      return {};
    }
    check(owner, 403);
    if (action === "budget") {
      if (b.amount === null) {
        run("DELETE FROM group_budgets WHERE space=?", space);
        log("removed the budget");
      } else {
        const amount = price(b.amount);
        log("set the budget", amount);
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
      log("removed member", null, b.member);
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
      log("approved member", null, members(space).at(-1).id);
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
