# Security and privacy

Use generated examples only. Keep private receipts, screenshots, conversations, names, credentials, environment details and real financial records outside this project, including issues, logs and Git history. Check staged changes, author and committer identities before every push.

## Report a vulnerability

On GitHub, open the repository’s **Security** tab and choose **Report a vulnerability** when available. Include the version, expected behavior, impact and steps to reproduce with invented data. If the button is missing, request a private contact method from the maintainer without disclosing the vulnerability. Keep details out of public issues and pull requests.

## Optional account server

The [hosted mode](HOSTING.md) uses one SQLite journal per account. The operator can read this database. Only use invented data during testing. Do not expose the database directory or the standalone demo server through a proxy. Use a dedicated HTTPS origin, restrictive access controls and encrypted storage. Registration is open by default in hosted mode. It can be closed independently of login.

Signed-in journal writes require the configured origin, a valid session and a session-specific guard. Registration and login check origin and apply in-memory rate limits. Sessions use secure, HTTP-only host cookies. Password changes and account deletion invalidate all sessions. Exported files and backups may retain data after deletion. Password recovery requires the username and a previously generated random 256-bit code. The database stores a SHA-256 digest. Attempts are rate limited. Replacing or using the code invalidates it. Keep it out of logs, screenshots and issue reports. A reset signs out all sessions and leaves any linked Google sign-in in place. There is no password reset by email or end-to-end encryption.

Google sign-in is optional. When enabled, the sign-in page and Google link and deletion confirmations load Google Identity Services, even before a button click. Google receives browser requests on these pages. The journal and demo do not load the provider script. Cuadra verifies signed credentials against Google's signing keys, checks issuer, audience and time limits, and ties a one-use nonce to the browser and action for five minutes. The server stores the Google subject identifier. It does not retain the ID token, email address, name or photo. No journal or receipt is sent as part of sign-in. A Google-only account requires a fresh matching Google credential to delete the journal. Protect this integration like any third-party script running on your origin. See [sign-in options](HOSTING.md#choose-sign-in-options).

The browser storage and offline behavior below describe the standalone app and demo. The signed-in app saves confirmed journal changes to its server. Original files stay outside the account database. Optional [account inbox sync](INBOX.md#sync-across-devices) stores unconfirmed structured drafts and saved corrections with the same access and backup considerations as the journal. The server rebuilds draft fields through import validation. Journal and inbox changes commit under one account revision. Session guards prevent a stale tab from writing after an account switch.

## Shared groups

Invitations use one-time random tokens in URL fragments. The browser keeps the token in tab storage through sign-in. Only a digest is stored on the server. A signed-in request consumes the invitation. The owner must verify the displayed code independently and approve before the requester can read or add expenses. Treat the link as private. An unintended recipient could consume it and request access. Use a new invitation if this happens.

All shared group operations require a session, matching origin and session guard. The host can read group records. Membership is checked for every group read and write. Group responses omit personal journal data and login names. Revocation cannot erase previously viewed or copied details. Review restored memberships before reopening an older database backup.

## Local access

The static server binds to IPv4 loopback and serves an allowlist. It has no login. Other local processes can request those assets. Do not forward the port. Browser extensions, autofill, history or device monitoring may still retain information. There is no application analytics. Daily exchange rates are optional.

## Browser data

Bill names, subscription prices, due dates, skipped dates, links to purchases and monthly category limits stay in memory until you enable local saving. They then share the journal’s unencrypted storage. Scheduling runs in the open app. It sends no reminders outside Cuadra, contacts no billing provider and has no authority to pay or cancel anything.

Recurring expense detection runs locally on confirmed purchases. It recalculates suggestions when you open the dashboard. Hiding a suggestion marks the latest purchase, and an accepted schedule keeps its original matching description even if you rename it. With saving enabled, these details persist in the journal. Stopping the schedule removes its saved matching description. The original purchases remain. A suggested pattern or higher payment cannot verify a contract, a price change or the cause of a charge.

The service worker caches only the static application shell, installed reader assets and example fixtures. It has same-origin network access to install that shell. The page blocks network connections through its content security policy. Service workers and storage are scoped to the browser origin. Keep this origin dedicated to the demo. Never run unrelated software on it while saved data is present.

Edits stay in memory by default. If enabled, saving uses one unencrypted local storage key, `cuadra.journal`. It includes the personal journal, selected currency, combined view preference, currency-specific budgets, groups, wallet labels, transactions, custom category names, repayment records (people, date and amount) and any confirmed exchange rates. Anyone with access to this browser profile or code running at this origin may read them. Use **Saved locally → Delete saved copy**, close all tabs and clear the site’s browser data to remove local state and offline caches. Browser eviction, data clearing or a device change can lose the journal. Multiple tabs can conflict. This preview is unsuitable for sensitive financial data.

Manual screenshot entry uses a temporary browser object URL and discards it when the draft closes. Where supported, an OS share submits a file to the local share target. The service worker handles this in memory and allows one pickup using a random URL fragment. An interrupted worker can lose that draft. The static server rejects POST requests. A hosting server could receive the request if the worker is absent. Never forward this demo, rely on this path for private images or send receipt details in a URL. The app does not put selected images into the journal or service worker cache.

The [inbox](INBOX.md) defaults to temporary drafts. With explicit opt-in, IndexedDB stores unencrypted drafts, corrections and original image files, including skipped and failed photos. This applies to the demo and signed-in app separately. The host supplies a random account-specific storage identifier. This separates inboxes in the interface but anyone with browser profile access can inspect the local data. Sign-out retains it. Turn off inbox saving on each device or clear site data. Account deletion attempts local cleanup only in the current browser. Browser storage limits and eviction can lose drafts. The CSV file stays local and only parsed draft fields are retained. Clear all drafts to remove saved and temporary drafts. Closing a review revokes its preview URL. Confirming stores the reviewed fields, item splits, account nickname and source reference with the transaction. A referenced receipt can retain the original merchant and date for duplicate checks. Linked charges keep a second reference. Local saving includes these fields. Raw responses, files and unfinished drafts are excluded.

**Read receipt** sends a bounded grayscale copy to a dedicated browser worker. Only the worker has permission to compile WebAssembly. It loads the reader and the selected English or Spanish language data from this same origin. The page keeps network connections disabled. No image, filename or recognized text goes to the server. Worker execution ends after each scan, on cancellation or after a timeout. The original stays with its draft, including in device storage if enabled. Raw text is never cached or saved. A selected file, pasted image or OS share requires a separate action to start reading.

**Read with browser AI** is an independent, opt-in option. Only the selected image and generic instructions are submitted to that browser API. Browser implementations and extensions are outside the app's controls. Copying instructions puts the prompt on the system clipboard. Using an external assistant is a separate disclosure under its own policies. Use synthetic images only. Even a correct-looking response can contain fabricated or malicious text. Treat references and imported labels as data. Never put secrets in a prompt.

## Category suggestions and reports

The category classifier runs in this browser. It uses the description, receipt line labels and previous category choices in the same journal or group. Cuadra sends none of these to a model provider. Suggestions are temporary. Only categories you confirm are recorded. Changing a category for a linked expense updates the original group entry. Renaming or removing a custom category affects the entire local journal, including unlinked groups.

Repayment records come only from your confirmations in **Settle up**. The inbox, receipt reader, category suggestions and MCP tools cannot create repayments. No money moves. The app cannot verify whether an outside payment happened.

Combined reports use existing group rates and optional report rates. A report rate applies to one day and currency pair. If saving is on, the journal includes these rates. Opening a dashboard makes no external requests. Enabling **Auto-fill rates** in a report rate dialog allows lookup for that dialog only, independently of any group setting.

## Daily exchange rates

**Auto-fill rates** is off by default. Enabling it allows a dedicated worker to request a reference rate from `https://api.frankfurter.dev/v2/rate/` for this group in this tab. The request contains the two currency codes and date. It can happen while you edit a date, review a draft or switch destinations, before posting. Canceling a draft cannot retract a request. Uncheck the option or reload to stop future requests. Manual entry and **Use cached rate** work with lookup off.

The provider and its network infrastructure can see connection details such as your IP address, browser headers and origin. See [Frankfurter’s privacy FAQ](https://frankfurter.dev/). The worker uses HTTPS without cookies, credentials, redirects or a referring page URL. No amount, label, participant, receipt image or free text is included. The worker checks the response size, currency direction, date and decimal rate. A matching rate may still be inaccurate. Verify it before you confirm.

The service worker never caches provider responses. Recent results stay in tab memory. A confirmed rate, including its source when applicable, stays with the expense. If local saving is enabled, it is available after reload. Anyone with access to this browser profile can alter that data.

## Local MCP

Local MCP uses the launching user's OS permissions with no separate authentication. Run reviewed code only. Tool output and prompts may be sent to the chosen AI provider under its policies. Review the requested access and consent before enabling a connector. Remove the configuration and restart to disconnect. Treat statement text and model suggestions as untrusted. Verify every item manually, including payer, amount, sign and split. There is no automatic posting or payment mechanism.
