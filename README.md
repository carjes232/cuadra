# Cuadra

**Split a group bill and see your share in your personal budget.** Run the offline demo without signing in, or host Cuadra with separate accounts and a SQLite database. No API key is required.

**Want everyone to add expenses?** Sign in and open **Shared groups → Create shared group**. [Invite someone and split a purchase](docs/shared-groups.md). Members can scan receipts locally, claim individual items, confirm repayments and see unread group activity. Spending updates automatically against an optional group budget. Private groups stay in your own journal.

**Want to use multiple devices?** [Set up accounts and your own server](HOSTING.md) from the source checkout. Run `npm ci` and `npm run host` with Node.js 22.13 or later on the Node 22 line. Open [Cuadra](http://127.0.0.1:4174) or [try the demo](http://127.0.0.1:4174/demo/).

[Download the 0.15.0 offline demo](https://github.com/carjes232/cuadra/releases/download/v0.15.0/Cuadra-0.15.0-preview.zip) · [21-second walkthrough (MP4)](https://github.com/carjes232/cuadra/releases/download/v0.11.0/Cuadra-dinner-EN.mp4) · [Run from source](#try-it-locally) · [Contribute](CONTRIBUTING.md)

![Cuadra. I paid $90. I spent $30. A dinner for three leaves each guest with a $30 share.](docs/images/cuadra.png)

**Use fictional details only.** This is a developer preview. In the demo, your journal stays in memory unless you choose **Save on device**. Saved data is unencrypted. Signed-in journals save to the host and are readable by its operator. For password recovery, generate a one-use code in **Account** before losing access. There is no email reset. [Read about privacy and upgrades](#offline-use-and-local-saving).

**Self-hosting options** · Choose passwords, Google sign-in, both, or a demo without accounts. [Configure sign-in](HOSTING.md#choose-sign-in-options). Google sign-in stays hidden until configured.

## A shared weekend in 0.15.0

Two people split a €50 dinner and a €20 taxi. They spent €10 over their budget. The guest owes the host €15. After the guest pays outside Cuadra, the host can confirm or reject the record.

| Shared group | Recipient’s view |
| --- | --- |
| ![Group showing €70 spent and a €15 suggested repayment](docs/images/shared-group.png) | ![Pending repayment with confirmation and rejection options](docs/images/confirm-payment.png) |

[Try it with two accounts](docs/shared-groups.md) or [review receipt photos and bank CSVs](INBOX.md). Shared groups require a hosted account. The offline demo keeps its groups on one device.

## Try it locally

Install [Node.js](https://nodejs.org/) 22.12 or newer. Choose one way to start.

- **Preview ZIP** — Extract the whole archive. Open a terminal in the extracted `cuadra` folder and run `npm start`. The ZIP linked above includes the English and Spanish receipt reader.
- **Source checkout** — Run the commands below. If you already have the source, start in the project folder with `npm ci`.

```sh
git clone https://github.com/carjes232/cuadra.git
cd cuadra
npm ci
npm start
```

Open [Cuadra on this computer](http://127.0.0.1:4173). Press Ctrl+C in the terminal to stop the server. Manual entry and **Load example** also work from source without installing packages.

## Try a shared dinner

Start with an empty journal and USD. You paid for dinner for three. How much of your $60 budget is left?

1. In **My spending**, choose **Set monthly budget** and enter `60`. Add a `Dinner` expense for `90` under **Food**. The dashboard shows $30 over budget.
2. Choose **New group**, name it `Dinner` and enter `Me, Guest 1, Guest 2`. Choose **Me** under **Which person are you?** and create the group.
3. Return to **My spending** using the menu above the title. **Edit** the dinner, choose the group under **Split with** and confirm that **Me** paid and all three people share the bill. Choose **Confirm edit**.
4. The dinner now appears once. **Paid by me** shows $90, spending is $30 and **$30 is left**. Open **View group → Settle up** to see the two $30 repayments. Cuadra never sends money.

| My spending | Dinner and suggested payments |
| --- | --- |
| ![Personal dashboard with a $30 share, $90 paid and $30 left in the budget](docs/images/my-spending.png) | ![A single $30 share of a $90 dinner](docs/images/dinner.png)<br>![Guest 1 and Guest 2 each owe the payer $30](docs/images/settle-up.png) |

## Explore the preview

- [Review overlapping charges](#replay-the-example) in a separate practice journal. Decide whether identical metro fares are a repeated ride or a duplicate.
- [Scan a fictional receipt](#read-a-receipt) in English or Spanish and confirm each draft before posting.
- [Plan a trip in two currencies](#try-a-trip-with-two-currencies) or [record a repayment](#record-a-repayment) without changing your spending.
- [Find recurring expenses](#find-recurring-expenses), [track subscriptions](#track-bills-and-subscriptions) and [budget by category](#set-category-budgets).
- [Try the read-only MCP demo](MCP.md) with fictional drafts. It cannot see your browser journal.

## Try the personal dashboard

1. In **My spending**, choose USD and add income of `250`. Add a purchase called `Groceries` for `30` in the same month. For variations of a merchant name, two consistent categorized purchases in the same journal or group can produce a suggestion. The matcher ignores common payment prefixes, accents and explicit reference suffixes while retaining store numbers. Conflicting categories suppress the suggestion. Correcting or deleting past entries changes the evidence immediately.

Choose **Use Food** when Cuadra suggests it, then confirm the transaction.
2. Set a monthly budget of `80`. Your spending is **$30**, with **$50** of budget left. Income minus spending is **$220**. Select **Food** to see the purchases behind that total. Choose **Clear filter** to see all activity again.
3. Add `Taxi` for EUR 10 on the same day. Switch back to USD. Choose **All in USD → Review rates**. Enter a fictional rate of 1 EUR = 1.20 USD and choose **Save rate**. Combined spending is **$42**, leaving **$38** against the USD limit. **Show USD only** returns to the original $30.
4. Add an expense for last month. Use the arrows or select a bar in the six-month chart to change months. The comparison uses the previous calendar month, even when the selected month is still in progress. A dash means no entries. A question mark means some rates are missing.

**What the totals mean** · Spending counts your expenses and your own share of linked groups. Income minus spending measures the difference between those entries. It does not tell you your bank balance. When **Paid by me** differs from spending, it includes what you covered for others. Refunds reduce spending in the month recorded. Excess refunds appear separately and never increase the budget limit. You can copy last month’s limit while setting a new one.

**Combined view** · Choose a reporting currency, then **All in** that currency. Each entry counts once. If a linked travel group settles in the reporting currency, the report uses your exact settlement share. Other foreign entries use a report rate for the purchase date and pair, in either direction. **Review rates** steps through missing pairs one at a time. Use **Add rate** or **Edit rate** to enter either direction, or opt into a daily lookup for that dialog. Report rates never change a purchase, group settlement or budget. A partial report flags excluded entries and withholds the net and budget comparison. The first linked trip with a foreign expense opens the combined view in its settlement currency unless you already picked a mode. **Save on device** remembers your chosen mode and reporting currency on reload.

## Find recurring expenses

Open **My spending → Bills & subscriptions → Suggested bills**. With an empty journal, choose **See an example**. The app runs the detector on three fictional payments without adding anything to your journal.

To try it yourself, start with a fresh journal.

1. Add three personal purchases called `Movie club` in USD. Use January 31, February 28 and March 31 of 2026 for `10`, `10` and `12`. Confirm each purchase separately.
2. In **Overview**, choose **Review**, then **Review pattern**. Check the three dates, the $2 increase and the proposed monthly subscription. Cuadra suggests the next date from today and leaves missed months out. If the series looks old, check that it still repeats.
3. Adjust the type, name, amount, frequency, start date or category. **Confirm schedule** starts tracking future charges. The estimate is $144 per year at $12 per month. Past purchases, spending and budgets stay unchanged. Each new charge still needs review.

**Hide** dismisses the current suggestion. **Show hidden** restores hidden suggestions. A new purchase or an edit can bring one back. Stopping a schedule hides suggestions from the same history. Paused schedules stay out of review.

**Review price** appears if the latest linked personal payment exceeds the usual amount. Check for fees or a one-time change before choosing **Update estimate**. When a separate purchase matches one open renewal after two equal charges at the usual price, **Link & update** can attach that existing purchase and change the estimate together. Check the dates first. No second expense is posted. An estimate change applies to all unrecorded dates.

### How the detector works

The [on-device detector](web/detection.js) checks posted personal purchases across months. It groups descriptions after normalizing case, accents, punctuation and spaces, keeping numbers and original currencies separate. It fits weekly, fortnightly, monthly, quarterly and yearly calendars to the latest three to six consecutive purchases. It allows one day of variation for short cycles and two for longer ones. It ignores income, refunds, future purchases, drafts and group spending. Existing links, including purchases moved to groups, help prevent duplicate schedules.

A small nearest-neighbor classifier compares English and Spanish words, amount variation and timing with fictional histories of bills, subscriptions and everyday spending. For unfamiliar descriptions it can suggest a regular bill at a stable price. Short cycles with unfamiliar wording need four payments. Changing descriptions, missed dates, duplicate dates and large price swings can hide a real pattern. Regular shopping can resemble a bill. Check every suggestion. There is no model download, bank connection or external AI request.

Run `node test/detection-sample.js` to check 32 fictional histories. It distinguishes a missed pattern, a wrong type and a false alarm. These examples helped refine the detector and do not measure accuracy on real accounts.

## Track bills and subscriptions

1. In **My spending → Bills & subscriptions**, choose **+ Subscription**. Try `Movie night` for `12` USD every month, starting today. Choose **Leisure** and **Save schedule**.
2. Look for **$12/month** and **$144/year**. Spending stays unchanged. Under **Budgets**, set a **Leisure** limit of `20` for this month in USD.
3. Go back to **Bills & subscriptions → Review**. Check the amount and date, then choose **Confirm & post** for the fictional purchase. With no other Leisure spending, you now have **$8 left**. The next renewal appears on **Overview**.

Use **+ Recurring expense** for bills like rent. Or select **Repeat** on a personal expense to use that purchase as the first payment. Choose weekly, every two weeks, monthly, quarterly or yearly. Check the first three dates before saving. A January 31 bill falls on February’s last day, then returns to March 31.

**Review each date.** You can change the amount, category and payment date for one charge. Only record payments that have happened. **Skip** leaves one date out and can be undone. If a personal purchase or receipt in the same currency has a matching amount or name within seven days of the due or payment date, Cuadra asks you to check it. Link the existing purchase to keep its original details, or explicitly confirm a separate charge. Check your journal too. This search can miss matches and excludes group entries.

**Manage the schedule.** Edit the usual price to update unrecorded dates. After a payment or skip, the calendar and currency stay fixed. **Pause** hides outstanding dates and excludes the schedule from estimates. **Resume** brings back all unreviewed dates, including those during the pause. **Unlink** reopens one date and keeps the purchase. **Stop tracking** removes the schedule and its skips, preserving all purchases.

Renewal reminders appear in Cuadra when you open the dashboard. There are no background alerts, automatic postings, payments or provider cancellations. **Left to review** covers the selected month. Subscription costs use current prices and 52, 26, 12, 4 or 1 payment per year depending on the schedule. The monthly estimate divides that amount by 12. Estimates stay in each original currency.

## Set category budgets

In **My spending → Budgets**, choose a month and reporting currency. Choose **Set category budgets**, enter one or more limits and select **Save limits**. You can set limits before you have any purchases. Select a category to see what you spent. **Fill blanks from last month** copies limits for the same currency and keeps amounts already entered. Clear a field and save to remove that limit.

Category limits and the overall monthly budget are independent. Cuadra warns if the limits add up to more than the overall budget. Each uses confirmed purchases and your share of linked group spending, after refunds. The payment date determines the month. Pending bills, income and repayments use none of the budget. In a combined report, finish **Review rates** to see how much is left.

## Create and manage categories

Under **My spending → By category**, choose **Manage**. Enter a name such as `Outings` and choose **Add category**. You can also choose **+ New category…** when entering an expense or reviewing a receipt. The new label is added when you confirm. Canceling a draft leaves the list unchanged.

Custom categories appear in your personal journal, groups, receipt reviews and **Review categories**. Use a name up to 32 characters long. Capitalization and extra spaces do not distinguish names. Built-in labels are fixed. Select a category on the dashboard to filter the chart and activity.

**Rename** updates schedules, limits and past entries across all months and groups, including unlinked groups. **Delete** shows how many entries, schedules and limits will change. Choose where to move any purchases and schedules, including **Uncategorized** if you want to review them later. Deleting a label removes its limits and keeps every transaction. Limits on the destination category stay unchanged.

## Review category suggestions

The local classifier uses the description and receipt item labels. It can suggest Food, Home, Transport, Travel, Shopping, Health or Leisure from English and Spanish text. A matching description in the same journal or group takes priority when previous choices agree, including a custom category. A new custom label needs a previous choice before it can be suggested. Unknown or ambiguous wording may get no suggestion.

For variations of a merchant name, two consistent categorized purchases in the same journal or group can produce a suggestion. The matcher ignores common payment prefixes, accents and explicit reference suffixes while retaining store numbers. Conflicting categories suppress the suggestion. Correcting or deleting past entries changes the evidence immediately.

Choose **Use Food** or another suggested category, change it in the menu, or leave the entry uncategorized. A suggestion never posts an expense. For older entries, choose **Review categories**, select the changes you want and choose **Save categories**. A category change on a linked expense also appears in its group. Income stays outside the spending categories.

The [classifier](web/categories.js) runs offline with a small set of fictional examples. It compares weighted word vectors using cosine similarity and votes across up to five nearest examples. It can misread an unfamiliar merchant or a mixed receipt. It suggests one category for the entire expense. No model download, API key or external AI service is required.

Run `node test/category-sample.js` for a reproducible check against 32 synthetic descriptions, including four deliberately vague ones. It reports wrong guesses separately from missed suggestions and correct abstentions. These examples are a development check. They cannot predict performance on actual bank statements.

## Read a receipt

1. Choose **Upload receipt** and select the included [fictional receipt](examples/receipt.png). You can also open **AI inbox → Add documents** and drop or paste an image.
2. Select **English** under **Receipt language**, then choose **Read receipt**. Cuadra reads the printed text on this device and opens a draft. Check the five lines, including the $2.50 discount, against the $45.76 total.
3. Choose a journal or group, correct any mistakes and confirm the details. Only **Confirm & post** records the purchase. Enable **Keep drafts and photos on this device** in AI inbox to resume after reloading.

A clear, upright English or Spanish receipt works best. A missing date, ambiguous currency or incorrect total requires review. Try **Enter manually** if the reader cannot find a single printed total. No API key, browser AI model or cloud upload is needed.

## Read a Spanish receipt

Choose **Upload receipt** and select the [fictional café bill](examples/recibo-eur.png). Set **Receipt language** to **Español · Spanish** and press **Read receipt**. The date is 24 May 2026. The two items, discount and IVA add up to **EUR 23.54**. The controls stay in English.

Try the [Colombian market receipt](examples/recibo-cop.png) next. Its printed total of `49.900` means **COP 49,900.00**. If a receipt only shows a dollar sign, choose the currency during review. For grouped whole pesos without a printed currency, choose **COP** under **Currency if missing** before reading. Never guess from the language.

## Work in several currencies

Cuadra supports USD, EUR, COP, MXN, PEN, ARS, BRL, CAD and GBP. The journal starts in USD. Select a currency near the month in **My spending** to see that currency’s expenses, income, category totals and budget. Other currencies used that month have their own buttons. Changing the view leaves existing amounts unchanged.

Choose a fixed **Settlement currency** when creating a group. Regular groups accept expenses in that currency. Enable **Travel group** to record purchases in several currencies and settle in one. To update an existing group, choose **Travel mode** next to the member names. The settlement currency stays fixed. Travel mode stays on while the group has foreign expenses.

## Get a daily exchange rate

1. Open a travel group that settles in USD. Choose **+ Add expense** and enter a fictional EUR 10 tram ride dated 7 March 2025. Choose who paid and who shares it.
2. Under **Exchange rate**, turn on **Auto-fill rates**. Check the date, direction, rate and proposed USD shares. Enter your own rate if your bank charged a different amount.
3. Choose **Confirm & post** to keep the expense. Cuadra keeps the original amount and the rate you confirmed. A later lookup cannot change this entry.

Auto-fill starts off. When you turn it on, it applies to this group in this tab until you turn it off or reload. You can change it under **Travel mode** or in the rate box. It also works when reviewing a receipt. Check the date first. With auto-fill enabled, opening a draft or changing its currency, direction or date can start a lookup before you confirm.

For a new rate, Cuadra sends the two currency codes and date to [Frankfurter](https://frankfurter.dev/). No API key is needed. Amounts, names, labels and images stay on the device. See [lookup privacy](SECURITY.md#daily-exchange-rates).

These are blended daily reference rates. Your card charge can include a different rate or fees. **Refresh rate** requests a fresh value for the draft. Changing the purchase date clears a fetched rate and keeps a rate you typed. Only a response matching the exact date and direction is used. If the date is in the future or a rate is unavailable, enter a rate manually.

**Offline** · Cuadra keeps up to 64 recent lookups per group in this tab. With **Save on device**, confirmed daily rates can also be reused after reload. Choose **Use cached rate** for the same group, date and direction without enabling online access. A cached rate is a previous result and can differ from a later lookup.

## Try a trip with two currencies

Use a fresh group and leave **Auto-fill rates** off for this offline walkthrough with fictional rates.

1. Choose **New group**. Enter `Weekend` and `Me, Guest`, set settlement to USD and check **Travel group**. Choose **Include my share** and select **Me**.
2. Upload [the market receipt](examples/recibo-cop.png) and read it in Spanish. Check the three items and COP 49,900 total. Choose **Me** as payer and split everything equally.
3. In **Exchange rate**, switch the left field to **1 USD =** and enter `4000` COP. Check the converted total of **$12.48** and the two **$6.24** shares. Verify the photo, confirm and close the inbox.
4. Choose **+ Add expense**. Enter a EUR 10 meal paid by **Guest** and split equally. Use **1 EUR =** and enter `1.20` USD. Check the $12 total and confirm.
5. **Settle up** now suggests **Guest → Me $0.24**. The group total is $24.48. In **My spending**, the combined USD view includes $6.24 in September 2026 for the market and $6 on the date of the meal. Select a currency below the chart to see the original shares of COP 24,950 or EUR 5. Each view counts an entry only once.

Use either direction of a rate. For the market receipt, `1 COP = 0.00025 USD` gives the same result. Use a decimal point or comma and leave out thousands separators. When a rate like `4.000` has two possible meanings, choose one before confirming. Rates accept up to eight whole digits and ten decimal places. Check the direction and converted total carefully.

Each expense keeps its own rate. A button offers the last recorded rate for the same currency in that group, with the expense date. Select it to reuse it explicitly. Editing a rate changes only that entry. Use the same rate and split for a full reversal. If a refund uses another rate, the group may have a balance left over.

## Try the AI inbox

To continue on another device, sign in and choose **AI inbox → Sync drafts across my devices**. The host stores extracted details and saved corrections, including skipped drafts. Photos stay local. Wait for the saved message, then reload on the other device. [Read about consent, conflict handling and limits](INBOX.md#sync-across-devices).

Choose **Import bank CSV** in the inbox and try the [fictional statement](examples/bank.csv). Select negative spending, preview the amounts, then add drafts for review. See [supported columns and saving options](INBOX.md#bank-csv).

Choose **AI inbox → Try a sample**. Open the $54 receipt, choose **Me** as payer and keep the packed lunch for yourself by unchecking both guests on that line. Link posted charge **C41**, then choose **Post in practice**. Your share is $26. The two guests owe $14 each. Closing the sample clears it.

This example uses an offline replay. **Add documents** also accepts structured responses and offers a separate browser AI option when available. See the [walkthrough, sample JSON and limitations](INBOX.md).

## Personal and group spending

Date each entry and categorize expenses and refunds. Change the month to review activity or set a different budget. Spending includes your own entries plus your share of linked groups. **Paid by me** includes the full charges you covered. Refunds reduce the corresponding figures. Income stays separate. The journal does not reconcile bank balances or calculate available cash. Repayments affect group balances only.

To change which person you are, unlink a group or delete it, open the group and choose **My share** or **Include my share**. Assign matching names under **Shared wallets** to combine balances for settlement. Capitalization and extra spaces are ignored. Your personal share still follows the individual you selected.

Cuadra flags possible repeats within the destination journal or group when the currency, date, description, amount, type, payer and people sharing the cost match another posted entry. It ignores differences in capitalization and spacing. If you really made the purchase twice, check the box to keep both. Changing the purchase or split clears that confirmation. Changing only its category keeps it.

## Record a repayment

Use this for money that has already changed hands outside Cuadra. The app never initiates a payment.

1. Create a USD group with `Me, Guest`. Select **Me** as your share. Enter a $60 expense called `Tickets` paid by **Guest** and shared equally. Choose **+ New category…**, enter `Outings` and confirm, or select it if you already created it.
2. Open **Settle up**. Beside the $30 suggestion, choose **Record repayment**. Check the sender and recipient, enter `12` and the date paid, then choose **Confirm repayment**. The group now shows **$18** left to settle.
3. Return to **My spending**. Your expense share is still **$30**. Try **By category → Manage → Rename** to change `Outings` to `Day trips`.
4. Return to **Settle up** and record the remaining $18. The group shows **All settled**. You can inspect both records under **Repayment history**. To correct one, choose **Remove**, check the new balance and confirm. Removing a record cannot reverse a real payment.

Use the group's settlement currency. Choose the actual people involved when a shared wallet has several members. You can change the suggested pair to another person who owes and another person owed money. The amount cannot exceed either remaining balance. If both people, amount and date match a previous record, confirm that the payment happened again.

Repayments stay attached to the people involved when wallets change. A later refund or expense correction can change who owes whom. **Paid by me**, spending, categories, income and budgets continue to reflect purchases and refunds separately from repayments. Skip repayments in the AI inbox to avoid treating them as expenses or income.

## Offline use and local saving

Wait for **Ready offline** at the bottom of the page. Open the same address in the same browser profile after disconnecting. Where available, use **Install Cuadra**, your browser’s Install option or **Add to Home Screen**. A phone’s loopback address points to the phone itself. The supplied server is for the same device only. Keep it private. The shortcut `/#add` opens a blank draft without accepting any transaction data in the URL.

**Save on device** stores your personal journal, schedules, budgets, custom categories, groups and repayment history in this browser and automatically saves subsequent edits. **Saved locally → Delete saved copy** turns saving off and deletes that copy. The current tab stays open in memory until you reload. Avoid simultaneous edits across tabs. Clearing browser data can erase the journal and offline assets. The local demo has no backup service. Signed-in users can choose **Account → Export journal** to download an unencrypted JSON copy. To replace all personal and shared entries, open **Account → Restore journal**, review the counts and confirm. Export your current journal first.

**Before upgrading**, close older tabs. Cuadra reads journal formats 1–6. Formats 1 and 2 open in USD, including existing budgets. Later formats keep their currencies, travel rates, repayments, custom categories, schedules and limits where available. Existing purchases never create schedules automatically. Opening a journal leaves the original data untouched until a save. **The next save writes format 7. Builds before 0.11.0 cannot read it.** If the older app still appears, let the update download, close all Cuadra tabs and reopen the app.

## Enter from a screenshot

Choose **Upload receipt** and select [up to 10 fictional receipt photos](INBOX.md#read-several-receipts) in PNG, JPEG or WebP format, each up to 8 MB and 16 megapixels. Review and confirm each purchase separately. For a screenshot or handwritten bill choose **Enter manually**. Read it alongside the draft, enlarge it if needed, enter one transaction and confirm. Cancel to discard it. An installed app can also appear in the device share menu on supported browsers. If sharing fails, select the file directly. Sharing opens the preview and waits for your choice. Cuadra has no bank connection or wallet notification access.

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

Enter positive amounts with up to two decimal places, using a point or comma, and select refund for credits. The engine stores integer hundredths for every supported currency. In the original currency, itemized receipts split and round each line independently, including discounts. It divides equally among selected people, giving leftover cents in original group order. Refunds reverse the sign. Each entry rounds independently. Two partial refunds can leave a cent to settle even when they fully cover a purchase. Each wallet adds up purchases paid minus its members’ shares, plus repayments sent and minus repayments received. Payments between people who now share a wallet cancel within it. Cuadra suggests payments between remaining debtors and creditors in group order. This is deterministic and may use more payments than necessary. Unequal weights, real-time trading quotes, synchronization and real payments are outside this slice.

For foreign expenses, Cuadra converts the total using exact integer ratios and rounds to the nearest settlement cent, with ties away from zero. It adds each person’s exact fractions across all items, including discounts, before rounding. Leftover cents go to the largest fractional remainders, with ties broken in group order. Refunds reverse the calculation. This keeps the shares equal to the converted total without multiplying a leftover purchase cent by the exchange rate. The original amount, converted total and each converted share have a magnitude limit of 99,999,999.99. A conversion that rounds the total to zero is blocked.

## Develop

Run `npm ci` to install locked dependencies and `npm test` for engine, server, MCP and release checks. For the browser check, run `npx playwright install chromium --only-shell` then `npm run smoke`. To use an installed compatible browser on a POSIX shell, set `BROWSER_CHANNEL` to its automation channel when running the smoke test. Tests use fictional inputs and temporary loopback ports. The daily rate test intercepts requests and uses simulated replies, so it can run without the public service. The browser suite exercises mobile layouts, a simulated share, opt-in saving, a cold offline launch after stopping the server, the inbox, real offline English and Spanish receipt scans, currency isolation, linked group shares, travel rates, the personal dashboard, recurring purchase detection and price reviews, subscription renewals, bill and receipt linking, category budgets, custom categories, offline category suggestions, refunds, full and partial repayments, shared wallets and a simulated browser AI model. It does not automate the operating system’s install or share menus.

See [MCP setup and boundaries](MCP.md), [security](SECURITY.md) and [dependency inventory](DEPENDENCIES.md). See the [changelog](CHANGELOG.md) and [versioning guide](RELEASING.md) for release checks.

**First contribution idea** — add a test in `test/engine.test.js` for a one-cent purchase shared by three people, then reverse it with a matching refund. Assert all balances are zero and no payments remain. Run `npm test` and explain the rounding rule in the change description. Keep fixtures synthetic and check the staged diff and author metadata.

Read the [contribution guide](CONTRIBUTING.md) before opening a pull request.

## License

Cuadra uses the [MIT License](LICENSE). Third-party packages retain their own [licenses](DEPENDENCIES.md).
