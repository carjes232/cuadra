# Contributing to Cuadra

Start with Node.js 22.12 or newer and run `npm start` to try the [example](README.md#replay-the-example). Use invented participants and transactions throughout, including in bug reports and screenshots. See [security reporting](SECURITY.md) for sensitive issues.

## Make your first contribution

Browse [good first issues](https://github.com/carjes232/cuadra/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22). For a split or duplicate test, open `test/engine.test.js` and run `node --test test/engine.test.js`. Use integer cents, show the expected result and explain why it matters to someone sharing a bill.

To report a problem without writing code, describe the steps with a fictional example, your browser, the expected result and what happened. Keep private data out of screenshots and logs.

## Check a change

1. Run `npm ci --engine-strict` and `npx playwright install chromium --only-shell`.
2. Add a regression test for changed behavior. For settlement changes, explain who receives any leftover cents and verify that the balances sum to zero.
3. Run `npm test` and `npm run smoke`. Replay the example and verify the $118.90 total. Try the [inbox practice](INBOX.md) and verify the $26 personal share.
4. Run `npm run refresh` and inspect the diff. Include intentional fixture or dependency inventory changes. Never commit local configuration or credentials.

Open a focused pull request explaining the problem, the behavior you changed and the checks you ran. For UI changes, include a narrow-screen example using fictional data. Discuss changes to rounding, wallet grouping or the MCP contract before starting a large patch.
