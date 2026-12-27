# Cuadra

Track your own spending and split a dinner, household bill or trip. See how much you paid, how much was yours and who owes whom. The browser demo uses fictional data, with no account or API keys.

Start with a personal journal in USD. Add groups when you need them. Local saving is optional. The optional [read-only MCP demo](MCP.md) can check fictional drafts and explain a fixed example. It cannot see your browser edits.

## Try it locally

Install Node.js 22.12 or newer. Open a terminal in this folder and run `npm start`. Open [Cuadra](http://127.0.0.1:4173) on the same computer. No package install is needed for the browser demo. Press Ctrl+C in the terminal to stop.

**Use fictional details only.** This preview has no account recovery, encryption or sync. Your journal starts empty and stays in memory unless you choose **Save on device**. To try a prefilled group, choose **Load example**. It stays separate from your journal.

## Try the AI inbox

Choose **AI inbox → Try a sample**. Open the $54 receipt, choose **Me** as payer and keep the packed lunch for yourself by unchecking both guests on that line. Link posted charge **C41**, then choose **Post in practice**. Your share is $26. The two guests owe $14 each. Closing the sample clears it.

This is an offline replay. To review new fictional documents, choose **Add documents** and paste a structured response or use a ready on-device image model where supported. No model is required to run Cuadra. See the [walkthrough, sample JSON and limitations](INBOX.md).

## Try a shared dinner

1. In **My spending**, choose **Set monthly budget** and enter $60. Add a $90 dinner under **Food**. Your spending is $30 over budget.
2. Choose **New group** and enter a title and three different fictional participants separated by commas. Choose **Include my share**, select the first participant and save.
3. Return to **My spending** using the menu above the title. Edit the dinner and select the new group under **Split with**. Check the payer and the people sharing it, then confirm. The transaction moves to the group.
4. You paid $90. Your share is $30. You now have $30 of your budget left. Open **View group → Settle up** to see two suggested payments of $30 each. Cuadra cannot move money.

Add personal expenses, refunds and income with a date and category. Change the month to review activity or set a different budget. Spending includes your own entries plus your share of linked groups. **Paid by me** includes the full charges you covered. Refunds reduce the corresponding figures. Income stays separate. The journal tracks reported expenses and income only. It does not reconcile bank balances, track repayment completion or calculate how much cash is available.

To change which person you are, unlink a group or delete it, open the group and choose **My share** or **Include my share**. Assign matching names under **Shared wallets** to combine balances for settlement. Capitalization and extra spaces are ignored. Your personal share still follows the individual you selected.

Cuadra flags possible repeats within the destination journal or group when the date, description, amount, type, payer and people sharing the cost match another posted entry. It ignores differences in capitalization and spacing. If you really made the purchase twice, check the box to keep both. Changing the draft clears that confirmation.

## Offline use and local saving

Wait for **Ready offline** at the bottom of the page. Open the same address in the same browser profile after disconnecting. Where available, use **Install Cuadra**, your browser’s Install option or **Add to Home Screen**. A phone’s loopback address points to the phone itself. The supplied server is for the same device only. Keep it private. The shortcut `/#add` opens a blank draft without accepting any transaction data in the URL.

**Save on device** stores your personal journal, budgets and groups in this browser and automatically saves subsequent edits. **Saved locally → Delete saved copy** turns saving off and deletes that copy. The current tab stays open in memory until you reload. Avoid simultaneous edits across tabs. Clearing browser data can erase the journal and offline assets. There is no backup service. Version 0.3 reads saved version 1 journals. The next save writes version 2, including confirmed item splits and source references. Close older tabs before upgrading. Previous versions cannot open the new format.

## Enter from a screenshot

Choose **Use screenshot** and select one fictional PNG, JPEG or WebP image up to 8 MB. Read it alongside the draft, enlarge it if needed, enter one transaction and confirm. Cancel to discard it. An installed app can also appear in the device share menu on supported browsers. If sharing fails, select the file directly. The preview is temporary. This manual workflow keeps image reading separate from the AI inbox. Cuadra has no bank connection or wallet notification access.

## Replay the example

Start with **Load example → Open example** and open **Review → Compare screenshots**. The two synthetic statement images and the scripted suggestions come from the same fixture. Run `node fixtures.js` to regenerate the images. This is offline replay. It does not analyze the screenshots you choose. No extraction accuracy is claimed.

The posted lunch and museum total $104.45. Try this review, keeping the default payer and equal splits.

| Row | Decision | Evidence |
| --- | --- | --- |
| A1 | Post $12.50 | Bakery purchase |
| A2 | Post $2.80 | Morning metro ride |
| B1 | Skip | The overlap repeats A2 at 09:15 with reference M1 |
| B2 | Post $2.80 | Same fare, later time and new reference M2 |
| B3 | Post $0.35 | Separate fee, shared for this example |
| B4 | Post −$4.00 | Partial bakery refund to the original payer |
| B5 | Skip | Unclear merchant and missing reference |

Each decision requires confirmation. Cancel leaves the item pending. Post B1 first and A2 will flag the overlap with B1. Skipping one copy clears the overlap warning on the other. B2 has a different reference and stays separate.

When you review B4, the draft uses the current payer and split from A1. Later edits to A1 leave a posted refund unchanged. If A1 is missing, verify the refund manually. Posting a possible duplicate, unclear item or unlinked refund requires an extra check. The walkthrough above should give **$118.90**. Use **Undo skip** in Review to restore skipped items in reverse order. Reloading or resetting the example discards its edits. Custom groups start with an empty queue.

## The math

USD only. Enter positive amounts with up to two decimal places and select refund for credits. The engine uses integer cents. Itemized receipts split and round each line independently, including discounts. It divides equally among selected people, giving leftover cents in original group order. Refunds reverse the sign. Each entry rounds independently. Two partial refunds can leave a cent to settle even when they fully cover a purchase. Each wallet adds up paid amounts minus shares for its members. Debtors pay creditors in group order until balances reach zero. This is deterministic and may use more payments than necessary. Unequal weights, exchange rates, synchronization and real payments are outside this slice.

## Develop

Run `npm ci` to install locked dependencies and `npm test` for engine, server, MCP and release checks. For the browser check, run `npx playwright install chromium --only-shell` then `npm run smoke`. To use an installed compatible browser on a POSIX shell, set `BROWSER_CHANNEL` to its automation channel when running the smoke test. Tests use fictional inputs and temporary loopback ports. The browser suite exercises mobile layouts, a simulated share, opt-in saving, a cold offline launch after stopping the server, the inbox and a simulated browser model. It does not automate the operating system’s install or share menus.

See [MCP setup and boundaries](MCP.md), [security](SECURITY.md) and [dependency inventory](DEPENDENCIES.md). See the [changelog](CHANGELOG.md) and [versioning guide](RELEASING.md) for release checks.

**First contribution idea** — add a test in `test/engine.test.js` for a one-cent purchase shared by three people, then reverse it with a matching refund. Assert all balances are zero and no payments remain. Run `npm test` and explain the rounding rule in the change description. Keep fixtures synthetic and check the staged diff and author metadata.

Read the [contribution guide](CONTRIBUTING.md) before opening a pull request.

## License

Cuadra uses the [MIT License](LICENSE). Third-party packages retain their own [licenses](DEPENDENCIES.md).
