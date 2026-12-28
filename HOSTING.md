# Host Cuadra with accounts

Use the source checkout for accounts. The 0.11.0 download is an older, standalone demo. No external identity service, payment account or hosted database is needed.

## First run

Use an up-to-date supported Node.js release with [built-in SQLite](https://nodejs.org/api/sqlite.html). Use at least 22.13 on the Node 22 line. A warning about experimental SQLite is expected on that line.

```sh
npm ci --engine-strict
npm run host
```

Open [the sign-in page](http://127.0.0.1:4174) on the same computer. Create a test account with a unique password and save an invented purchase. Sign in from another browser profile to check the total. Open [the demo](http://127.0.0.1:4174/demo/) to try the app without an account. Use the exact loopback address shown. Some browsers require HTTPS even for local secure cookies.

The first run creates the database and schema. Keep one server process per database. The default path is `data/cuadra.sqlite` under the working directory. For an installation you intend to keep, set `CUADRA_DB` to an absolute path on persistent local storage outside the checkout **before** creating accounts. Keep the directory private to the service user.

## Choose sign-in options

These environment variables apply to `npm run host`. Restart after changing them. For a standalone offline demo you can also keep using `npm start`.

| Experience | Configuration |
| --- | --- |
| Local demo at the main address, no sign-in or database access | `CUADRA_ACCOUNTS=off` |
| Usernames and passwords | Default, no Google configuration needed |
| Passwords and Google | Set `CUADRA_GOOGLE_CLIENT_ID` |
| Google only | Set the client ID and `CUADRA_PASSWORD=off` |
| Hide Google without removing the client ID | `CUADRA_GOOGLE=off` |
| Existing users only | `CUADRA_SIGNUP=closed` |

With no enabled sign-in method the main URL opens `/demo/` and account endpoints return 404. Demo saves stay in the visitor's browser. Switching off accounts leaves the database untouched. Existing unexpired sessions may resume if accounts are re-enabled. Check that users have another way to sign in before disabling a provider. Password-only accounts cannot use Google until linked. Google-only accounts need Google to return. Closing registration still permits existing users to link Google.

### Optional Google sign-in

1. Configure the audience, test users if required and branding in [Google Auth Platform](https://console.cloud.google.com/auth/clients). Create a **Web application** OAuth client.
2. Add the exact browser origin to **Authorized JavaScript origins**. For example, use `https://expenses.example.org` without a path or trailing slash. Use a hostname that Google accepts. A private network or internal hostname may need password sign-in instead.
3. Set the Web client ID in your service configuration. This [browser popup flow](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) needs no client secret, redirect URI or Google API access tokens. Do not commit deployment values.

```sh
export CUADRA_ORIGIN=https://expenses.example.org
export CUADRA_GOOGLE_CLIENT_ID='REPLACE_WITH_WEB_CLIENT_ID'
npm run host
```

Open a private browser window and choose **Continue with Google**. A first sign-in creates a new journal when registration is open. To keep an existing journal, sign in with the password first, open **Account → Link Google account**, confirm that password and choose the Google account. Cuadra never merges journals by email. A Google account already attached to another journal cannot be linked again.

Test a second sign-in and verify the same journal opens before disabling passwords. To restore password-only mode, set `CUADRA_GOOGLE=off` and remove `CUADRA_PASSWORD=off`. If the Google button fails, check the browser origin, test-user permissions, popup settings and any extra proxy security headers.


## Access from other devices

Use a dedicated HTTPS hostname at the root of the site. Keep the app bound to loopback. Use a reverse proxy on the same machine and avoid exposing the origin port directly. The origin must match the browser URL exactly, including any nonstandard port, with no trailing slash or path. Restart the app after changing environment variables. The examples below use a POSIX shell.

### Private network with Tailscale Serve

On a machine joined to your tailnet, check `tailscale serve status` for existing routes. On a dedicated unused Serve endpoint, run the following and follow the HTTPS setup prompts. Copy the HTTPS hostname shown by the command.

```sh
tailscale serve --bg 4174
tailscale serve status
```

Replace the example origin with that URL. Stop the first-run process before starting the configured one.

```sh
CUADRA_ORIGIN=https://device.example.ts.net npm run host
```

Restrict access with your tailnet policy. Each person still needs a Cuadra account. [Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) shares the service inside the tailnet. Avoid enabling public Funnel for a private installation.

### Cloudflare Tunnel or another reverse proxy

Forward the dedicated hostname to `http://127.0.0.1:4174`. Preserve the public Host header or rewrite it to the exact loopback host and port. Pass the original Origin header through unchanged. Redirect HTTP to HTTPS at the edge. Disable proxy caching, analytics injection and request body logging. Preserve the app's security headers and the reader's gzip encoding. Keep the database, credentials and source tree outside the static file service.

```sh
CUADRA_ORIGIN=https://expenses.example.org npm run host
```

For a [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/) with trusted client IP headers, also set `CUADRA_PROXY=cloudflare`. Only set this when the trusted proxy controls the connecting IP header. Otherwise rate limits share the loopback address. Protect public signups with edge rate limits and monitor disk space. For private access, restrict the proxy to your users too.

## Account and server controls

- `PORT` defaults to 4174. `CUADRA_ORIGIN` defaults to the matching HTTP loopback URL.
- Registration starts open. Set `CUADRA_SIGNUP=closed` to keep existing logins and the demo while refusing new registrations. Restart after the initial users register.
- Password account usernames are case insensitive, 3–32 ASCII letters, digits, hyphens or underscores. Passwords require 15–128 characters. Keep them in a password manager. There is no password reset by email.
- Under **Account**, export the current journal as unencrypted JSON, change your password to revoke all sessions or delete your account and journal from the live database. **Sign out** ends the current session. Sessions expire after seven days. Other open pages may still display data already loaded.
- Each account owns one journal including its groups. Group participants are labels, independent of logins. There is no shared editing, payment collection or paid plan. The server assigns the free plan on creation.
- Signed-in changes require a network connection. The server accepts a journal request of up to 1 MiB and checks the saved revision. If another device saved first, export unsaved edits before refreshing. There is no automatic merge or JSON reimport. The demo keeps optional browser saves separate and caches only its public shell and assets.
- Passwords use salted scrypt verifiers. Session tokens are random and stored as digests. Journal data is readable by the operator. Use fictional data during evaluation. Restrict file access, use disk encryption and decide how to protect and expire backups before taking real data.
- For a consistent backup, stop the process cleanly and back up the database with any SQLite sidecar files together. Test restores separately on a private machine. A restore may bring back deleted records and unexpired sessions. Invalidate restored sessions before reopening access.
- When distributing reader assets, include their licenses and notices. Set `CUADRA_NOTICES` to a reviewed public plain-text notices file to link it from the sign-in page. This file is public.

## Verify a change

Run `npm test` and `npm run test:hosted` with Chromium installed per the [development instructions](README.md#develop). The hosted checks use disposable databases and invented accounts. Confirm that your HTTPS URL opens the sign-in page, a second browser sees a saved entry only with the same account, and the demo still works offline. A browser with the previous root demo cached may need to reopen the site twice while its old worker retires.
