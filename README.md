# Cuadra

Split a dinner, outing, household bill or trip and see who owes whom. This developer preview runs in a browser with fictional data, no account and no API keys.

Try equal splits, shared wallets and refunds in USD. Changes disappear on reload. The optional [read-only MCP demo](MCP.md) uses its own fixed example and cannot see your browser edits.

## Try it locally

Install Node.js 22.12 or newer. Open a terminal in this folder and run `npm start`. Open [Cuadra](http://127.0.0.1:4173) on the same computer. No package install is needed for the browser demo. Press Ctrl+C in the terminal to stop.

**Use fictional details only.** One group lives in the tab. Reloading restores the example. Choose **New group** to replace it with any group of two or more. Add an expense, select who paid and check who shares it. Edit the amount, payer or participants at any time. Assign matching names under **Shared wallets** to combine balances. Capitalization and extra spaces are ignored. **Settle up** suggests payments. It cannot send money.

Each new manual expense or refund asks who paid or received it. Cuadra flags a possible repeat when the description, amount, type, payer and people sharing the cost match another posted entry. It ignores differences in capitalization and spacing. If you really made the purchase twice, check the box to keep both. Changing the draft clears that confirmation.

## Replay the example

Start with **Load example** and open **Review → Compare screenshots**. The two synthetic statement images and the scripted suggestions come from the same fixture. Run `node fixtures.js` to regenerate the images. This is offline replay. There is no upload, OCR, live AI or measured extraction accuracy.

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

When you review B4, the draft uses the current payer and split from A1. Later edits to A1 leave a posted refund unchanged. If A1 is missing, verify the refund manually. Posting a possible duplicate, unclear item or unlinked refund requires an extra check. The walkthrough above should give **$118.90**. Skipped items return only on reset. Custom groups start with an empty queue.

## The math

USD only. Enter positive amounts with up to two decimal places and select refund for credits. The engine uses integer cents. It divides equally among selected people, giving leftover cents in original group order. Refunds reverse the sign. Each entry rounds independently. Two partial refunds can leave a cent to settle even when they fully cover a purchase. Each wallet adds up paid amounts minus shares for its members. Debtors pay creditors in group order until balances reach zero. This is deterministic and may use more payments than necessary. Unequal weights, exchange rates, storage, synchronization and real payments are outside this slice.

## Develop

Run `npm ci` to install locked dependencies and `npm test` for engine, server, MCP and release checks. For the browser check, run `npx playwright install chromium --only-shell` then `npm run smoke`. To use an installed compatible browser on a POSIX shell, set `BROWSER_CHANNEL` to its automation channel when running the smoke test. Tests use fictional inputs and a temporary loopback port.

See [MCP setup and boundaries](MCP.md), [security](SECURITY.md) and [dependency inventory](DEPENDENCIES.md). See the [changelog](CHANGELOG.md) and [versioning guide](RELEASING.md) for release checks.

**First contribution idea** — add a test in `test/engine.test.js` for a one-cent purchase shared by three people, then reverse it with a matching refund. Assert all balances are zero and no payments remain. Run `npm test` and explain the rounding rule in the change description. Keep fixtures synthetic and check the staged diff and author metadata.

Read the [contribution guide](CONTRIBUTING.md) before opening a pull request.

## License

Cuadra uses the [MIT License](LICENSE). Third-party packages retain their own [licenses](DEPENDENCIES.md).
