# Changes

## 0.15.0

- Invite people to a shared expense group, approve requests with a verification code and track spending against a group budget. Each group uses one currency. Members see its full history, including earlier purchases.
- Scan English and Spanish receipts locally. Split by item, open lines for claims and close claims when everyone agrees. Photos stay on the scanning device.
- Record payments made outside Cuadra. Pending records affect balances immediately. Recipients can reject a payment or confirm and lock it. Cuadra never moves money.
- Follow recent activity and unread counts in the app. Updates use polling while the app is open. There are no push notifications.
- Review multiple photos and bank CSVs in the inbox. Save drafts on a device or opt in to syncing structured drafts across signed-in devices. Check merchant suggestions before posting.
- Self-hosters should back up SQLite before upgrading. Startup adds inbox and group tables. Existing journal exports exclude shared groups and pending drafts. The offline demo has no accounts or collaboration.

## 0.14.0

- Hosted accounts can preview and replace a journal from an export, check session counts and sign out other sessions.
- Password users can generate a single-use recovery code under Account. Set it up before losing access. Changing a password invalidates the code and signs out all sessions.
- Added a preview privacy notice, automated checks and optional encrypted SQLite snapshots. Operators must configure and test backups separately. Restores exclude sessions and recovery codes.
- Existing hosted databases gain a recovery table at startup. The browser journal format is unchanged.

## 0.13.1

- Open the Google account chooser directly from the sign-in page when enabled. Privacy and linking instructions are available below the form. Confirmation screens remain for linking and deleting accounts.

## 0.13.0

- Enable Google sign-in with a Web client ID. Existing users can link Google after confirming their password.
- Choose Google-only, password-only or demo-only hosting. Turning accounts off keeps the database and hides sign-in and account controls.

## 0.12.0

- Run an optional account server with SQLite, sign-in, per-account journals, export, password changes and account deletion. Refresh to see changes from another device. Stale saves are refused.
- Keep the local-first demo at `/demo/` in hosted mode. Existing browser saves remain there. The standalone `npm start` workflow is unchanged.
- Configure a private or public HTTPS origin and close signup independently. See the [hosting guide](HOSTING.md).

## 0.11.0

- Review possible recurring expenses and subscriptions from personal purchase history. The on-device classifier shows the dates, amounts and estimated next date. Hide suggestions or confirm an editable schedule without changing past purchases.
- Check higher charges against the usual price. Link an existing purchase and update the estimate only after review.
- Journal format 7 keeps hidden suggestions, original descriptions for matched schedules and month-end billing days. It reads formats 1–6. Older builds cannot open a journal saved in format 7.

## 0.10.0

- Schedule personal expenses and track subscriptions, renewals and estimated monthly and yearly costs by currency. Review each charge, link an existing expense or skip one date.
- Set monthly category limits, copy last month’s limits and compare them with your share of spending after refunds.
- Journal format 6 includes schedules, links and category budgets. It reads formats 1–5. Older versions cannot read journals saved in format 6.

## 0.9.0

- Record full or partial repayments under **Settle up**. Choose the actual people, review matching payments and remove incorrect records. Balances reflect repayments without changing purchases or budgets. Cuadra never moves money.
- Create custom categories on the dashboard, during manual entry or while reviewing a receipt. Rename them across all months and groups, or move their entries to another category before deleting.
- Saved journals now use format 5 for repayment history and custom categories. Versions 1–4 open in this build. Older builds cannot open format 5.

## 0.8.0

- Explore six months of personal spending, compare income and expenses, see refunds and filter activity by category.
- Combine currencies using linked group settlements and separate daily report rates. Missing rates are flagged. Budgets stay in the original currency.
- Get optional on-device category suggestions in English and Spanish. Review uncategorized expenses and approve changes in one place.
- Choose your share when creating a group. Temporary journals offer saving after a post. Journal format 4 now includes optional report rates and the combined view preference.

## 0.7.0

- Optional **Auto-fill rates** gets a daily reference rate for a travel expense or receipt. It shares the currency pair and date with Frankfurter for that group until reload or until switched off. It starts off.
- See the source and date, refresh a quote or type your bank’s rate. Confirmed expenses keep their own rate. Matching cached rates work offline.
- The journal stays at version 4. Saved reference rates include an optional source label. Version 0.6.0 keeps the amounts but loses the label on save.

## 0.6.0

- Enable travel mode for a new or existing group. Add purchases and refunds in different currencies, enter a rate in either direction and settle in the group's fixed currency. Reuse a prior rate explicitly or enter a new one for each expense.
- Compare original and converted amounts before posting. Personal budgets and repeat checks keep using the original currency. Rates are manual and work offline.
- Saved journals from versions 1–3 open with travel mode off. The next save uses version 4. Close older tabs before upgrading. Older versions cannot read this format.

## 0.5.0

- Read English or Spanish receipts offline. Check dates, comma decimals, discounts and whole Colombian peso amounts against the photo.
- Keep personal spending, income and budgets separate for each currency. Each group settles in its own fixed currency. No exchange rates or currency conversion.
- Open saved version 1 and 2 journals as USD. The next save uses version 3. Close older tabs before updating. Earlier releases cannot open a version 3 journal.

## 0.4.0

- Choose, drop, paste or share a fictional receipt image. Read it locally with the installed English text reader, compare the proposed items with the photo and confirm before posting.
- Keep the receipt reader available offline after setup. Manual entry works without installing it. Only the optional browser model can read card screenshots directly.
- Use the included receipt image to try an actual scan. Small, faint or angled print can still require corrections.

## 0.3.1

- Keep receipt times and references on the total row in the extraction instructions. Warn when a reference is absent. Allow corrections before posting and check both references for duplicates.
- Read printed amounts with clear decimal and grouping separators. Show zero-value receipt items as evidence only. A foreign currency still blocks posting. A malformed row now points to its document and position.

## 0.3.0

- Review receipt and statement drafts in an AI inbox. Try the isolated offline sample, import a structured response or select an image for an already available browser model.
- Compare matching charges and receipts before posting. Split individual items, discounts, tax and tips. Keep pending authorizations out of spending.
- Check fictional batches with the read-only `preview_inbox` MCP tool.
- Open existing version 1 journals. Saving now writes version 2 for itemized entries and source references.

## 0.2.0

- Start with a personal journal. Enter income, expenses and refunds by month. Connect your share of a group without counting the same payment twice.
- Keep multiple groups, opt into browser storage and delete the saved copy at any time. The example stays separate. Undo skipped suggestions in Review.
- Install the app where supported and reopen it offline after setup. Read a fictional screenshot alongside a manual draft. Shared images require browser support. No automatic extraction, notification access or payments.

## 0.1.2

- Choose a payer for each new manual entry and confirm possible repeats. Pressing Enter in the amount field leaves the draft open.
- Overlap warnings follow posted and pending items in either order. Different ride references stay separate.
- Keep dialog actions visible on small screens. Cancelling a skip preserves draft edits. Editing or removing a purchase points out its posted refund.

## 0.1.1

- Review dialogs and posted expenses keep the source row, time and reference. Comparing screenshots stays open across decisions. Custom groups have an empty review screen.
- Refund drafts copy the original purchase's current payer and split. Missing purchases, possible duplicates and unclear items require an extra check before posting.
- Numbered example participants, neutral integration instructions and a lockfile without funding profiles.
- More forgiving amount entry, normalized wallet and participant labels, visible wallet assignments and larger touch targets.
- Consistent application and adapter versions, stronger tests and a minimum runtime of Node.js 22.12 for the full development setup.

## 0.1.0

Initial demo with equal splits, shared wallets, offline statement replay, settlement suggestions and read-only MCP tools.
