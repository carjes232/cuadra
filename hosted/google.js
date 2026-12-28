import { createRemoteJWKSet, jwtVerify } from "jose";
import { randomBytes } from "node:crypto";
const keys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
const random = () => randomBytes(32).toString("hex");
export async function verifyGoogle(credential, client, nonce, jwks = keys) {
  const { payload } = await jwtVerify(credential, jwks, {
    algorithms: ["RS256"],
    issuer: ["accounts.google.com", "https://accounts.google.com"],
    audience: client,
    requiredClaims: ["sub", "iat", "exp", "nonce"],
    maxTokenAge: "10m",
    clockTolerance: 5,
  });
  if (
    payload.nonce !== nonce ||
    typeof payload.sub !== "string" ||
    !payload.sub ||
    payload.sub.length > 255 ||
    (payload.azp !== undefined && payload.azp !== client)
  )
    throw Error("Invalid Google identity");
  return payload.sub;
}

// Bind each short-lived, one-use nonce to this browser, action and account session.
export function googleFlow(client, verify = verifyGoogle) {
  const pending = new Map();
  const key = "__Host-cuadra-google";
  function begin(res, action, guard) {
    const now = Date.now();
    for (const [id, value] of pending)
      if (value.until <= now) pending.delete(id);
    if (pending.size >= 4096)
      throw Object.assign(new Error("Busy"), { status: 429 });
    const id = random(),
      nonce = random();
    pending.set(id, { nonce, guard, action, until: now + 300000 });
    res.setHeader(
      "Set-Cookie",
      `${key}=${id}; Path=/; Max-Age=300; Secure; HttpOnly; SameSite=Strict`,
    );
    return { client, nonce, action };
  }
  function state(req) {
    const id = req.headers.cookie?.match(
      /(?:^|; *)__Host-cuadra-google=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
    const value = pending.get(id);
    return value?.until > Date.now() ? { id, ...value } : null;
  }
  async function finish(req, credential, guard, action) {
    const entry = state(req);
    if (
      !entry ||
      entry.guard !== guard ||
      entry.action !== action ||
      typeof credential !== "string"
    )
      throw Error("Expired");
    pending.delete(entry.id);
    return verify(credential, client, entry.nonce);
  }
  return { begin, state, finish };
}
