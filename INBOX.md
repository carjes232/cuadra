# AI inbox

The inbox turns receipt photos or a set of card rows into drafts. Only a person can post a draft. You can try the whole review without an account or network connection once the app is ready offline.

## Bank CSV

1. Open **AI inbox → Import bank CSV**. Choose the [fictional statement](examples/bank.csv) and select **Negative** for spending. For your own fictional files, select the matching sign and date format. Reuse the same account nickname across overlapping statements.
2. Choose **Preview** and verify each date, spending amount and credit. **Add drafts** places the rows in the inbox. Nothing is posted. Skip transfers and repayments, classify credits and check possible duplicates individually.
3. Assign the first two sample purchases to Food and confirm each. Open the third to see a merchant suggestion. The fourth repeats a reference. Once you record one copy, the other is blocked. The credit needs classification and the pending fare cannot post.

Use UTF-8 with a header and a comma, semicolon or tab separator. The limit is 256 KB and 100 transactions, subject to remaining inbox space. Quoted values can include commas. Extra columns are ignored. Use **Date**, **Description** and **Amount**, or replace Amount with **Debit** and **Credit** (positive values, only one nonzero per row). Examples of Spanish headers include Fecha, Descripción, Importe, Débito, Crédito, Moneda, Referencia and Estado. Currency, Reference and Status are optional. Use supported three-letter currencies or choose a fallback. Use posted or pending for status. Missing status requires manual verification. Unrecognized status, invalid dates and malformed rows stop the entire import.

## Sync across devices

Sign in to a hosted account and open **AI inbox → Sync drafts across my devices**. This option starts off. If you have local inbox saving on, turn that off first. Your drafts remain in the current tab. Confirm only if you want to send the current queue and future drafts to the host. The operator can read them. Use fictional data.

- Wait for **Account inbox saved**, then reload the app on another device signed into the same account. Changes sync on save and load on refresh. This does not share anything with other users.
- The synced inbox includes extracted receipt and statement details, references, nicknames, skipped drafts and explicitly saved corrections. Original photos and CSV files, scans waiting for retry, raw responses and approvals stay out. If a draft came from a photo, compare against the original before confirming. Keep the original available separately.
- Account sync and local inbox saving are separate modes. If another device already had a saved local queue, it remains paused while sync is on. No automatic merging occurs. Turning sync off deletes the account inbox for all devices. Drafts stay in the current tab. If the tab is empty, the saved device inbox resumes immediately. Otherwise choose **Keep drafts and photos on this device** to combine both queues after reviewing the privacy prompt. Reloading without saving discards temporary drafts and returns to the saved queue.
- Save from one device at a time. The journal and inbox share a revision. Confirming a purchase saves the journal and removes consumed drafts together. A stale device cannot overwrite the newer version. Copy your unsaved corrections before reloading. Journal exports and imports exclude the inbox.
- Up to 100 drafts and 768 KiB of structured inbox data can sync. Clear completed copies or skipped drafts if necessary. Turning sync off removes the live account copy. Host backups may retain older copies.

## Keep drafts on one device

**Keep drafts and photos on this device** is off by default. It saves the inbox, including skipped drafts and photos waiting for retry, in unencrypted browser storage. It is separate from journal saving and exports. Anyone with access to this browser profile could read the data. Use fictional examples. Wait for **Saved on this device** before leaving. Sign back into the same account in this browser to resume. The demo has its own inbox.

Use **Save corrections for later** to keep edited descriptions, dates, references, amounts, currency, an existing category and item text. Select the destination, splits and exchange rate again when returning. Confirmation, verification and duplicate decisions are never remembered. Turning off inbox saving deletes that saved copy and leaves the current tab open. Clear site data on each device to remove all local copies. Clearing site data also removes the local journal and offline cache.

## A $54 dinner in two minutes

1. Choose **AI inbox → Try a sample**. This is a recorded reading of three fictional images. It opens a temporary group, separate from your journal. [Receipt](web/C.svg) · [Card activity](web/D.svg) · [Unclear receipt](web/E.svg)
2. Open the **CAFE TERMINAL** receipt, reference **T07**. Choose **Me** under **Paid by**. With everything shared, your share is $18.
3. For **Packed lunch**, uncheck both guests. Leave the meal, coupon, tax and tip shared. You paid $54. Your spending is $26. Each guest owes $14.
4. At the bottom, choose **Link posted C41** and **Post in practice**. The receipt and posted charge become one entry. The $54 pending hold stays out of spending. Open it to see why.
5. Leave the $14 credit undecided. A matching amount alone cannot show whether someone repaid you. Open **KIOSK 3** and check its $1 discrepancy. The date and currency are also uncertain. Skip it or come back later.
6. Close the inbox or choose **End practice** to discard this session. The sample cannot change your journal.

## Upload a fictional receipt

From a personal journal or group choose **Upload receipt**. To drag or paste an image, open **AI inbox → Add documents**. Either path accepts up to 10 PNG, JPEG or WebP photos at once, each up to 8 MB and 16 megapixels. Create a group first to share a purchase. Use the same account nickname for overlapping documents and avoid card numbers.

### Read several receipts

Choose one photo per receipt, check the file names and choose the language and optional account nickname for this set. Select **Read** to start the local reader. Cuadra reads one photo at a time. Each printed currency is checked separately. Choose missing currencies in review. For whole pesos without a clear currency, retry the individual photo with COP selected.

**Stop and review** keeps completed drafts and lists remaining photos under **Photos needing attention**. An unreadable photo does not interrupt the others. Choose **Retry photo** to change its settings or **Remove** to discard it. Review each draft and any overlaps before posting. Clearing drafts removes pending photos. Reloading clears them unless inbox saving is enabled. The inbox limit of 100 includes these photos and skipped drafts.

### Read one receipt

1. Select the [included receipt](examples/receipt.png) and check the preview. Choosing or sharing an image never starts recognition on its own.
2. Select **English** and choose **Read receipt** to run the local text reader. It uses WebAssembly in a temporary worker in this browser. The reader runs offline after setup. Use **Stop** to cancel a scan. Use **Enter manually** if you prefer to type a single transaction with the image alongside.
3. If the reader finds text but misses the items or total, **Correct the scanned text** may appear. Compare it with the photo, fix any misread digits or line breaks and select **Review corrected text**. Keep one price per line and a single printed total. This runs locally. The transcript is discarded when you leave the upload screen or replace the photo. A recognized currency still applies. For statements, mixed currencies or unreadable photos, use manual entry.
4. Compare the proposed items, date and reference with the original. Use **Enlarge** to inspect small print. Look for five lines, including a negative $2.50 voucher and a $45.76 total. Fix mistakes, check the verification box and choose **Confirm & post**. Changing the purchase, split or exchange rate resets the check.

The item sum updates as you type and shows how far it is above or below the total. Check for missed tax, tips or discounts. A matching sum alone cannot verify a scan. Use the prompts beside **Confirm & post** to jump to missing fields. Choose **View journal** after posting. Exact copies move to **Already recorded** and no longer count toward the inbox badge. They remain available for inspection until you clear drafts or reload.

The reader works best with a clear, upright English or Spanish receipt, prices at the right, at least one item and a single labeled total. It uses the last price on a line with multiple amounts. It can miss discounts, confuse similar characters, misread dates or skip lines. It never invents a balancing item. A missing decimal may leave a mismatch that you need to correct. Numeric dates with four-digit years can be filled when the order is clear. Check all dates and currencies. A dollar sign alone does not select USD.

After reading, a separate [local category classifier](README.md#review-category-suggestions) can suggest a category based on the description and item labels. Choose an existing category or **+ New category…**. Changing only the category preserves your photo check and duplicate decision. A new label enters your list only when you confirm the transaction. Leaving the account nickname blank uses the default duplicate-check group. It retains the old internal identifier `Card 1` so older references still match. This is not a claim about how the receipt was paid.

For [Spanish samples](README.md#read-a-spanish-receipt), choose **Español · Spanish**. The initial choice follows the browser language. Cuadra remembers changes until reload. It recognizes labels such as `Factura`, `Boleta`, `Importe total` and `Total a pagar`. Check whether IVA is included and compare any discount or tip with the original. A suggested tip is not proof of payment.

Leave **Currency if missing** on **Ask during review** unless you know which currency the receipt uses. A conflicting printed currency stops the scan. The chosen currency applies only to this photo and a replacement resets it. If a detected code is wrong, discard the draft and try a clearer photo or enter it manually. Choose **My spending**, a group with the same currency or a [travel group](README.md#try-a-trip-with-two-currencies). Unsupported currencies cannot post.

In travel mode, keep the receipt currency. Enter your own exchange rate or turn on [Auto-fill rates](README.md#get-a-daily-exchange-rate). When enabled for this group, a draft can send the currency pair and purchase date to Frankfurter during review. Changing the destination, currency or direction clears the previous rate. Changing the date clears a fetched rate. Check the date, direction, total and proposed shares before posting. A new rate resets the photo check.

The photo reader and assistant responses cannot supply a rate. The original amount and currency are used for matching. A converted total alone cannot link a card charge in another currency. Check the source and skip duplicate spending manually.

A source checkout needs `npm ci` before `npm start` to include the reader. If you installed it later, restart the server, close older tabs and reopen the app online to refresh the offline files. When the reader is unavailable, the manual and response options still work.

## Other ways to add documents

- **Read with browser AI** is a separate option for receipts or card screenshots. It appears only if an image-capable `LanguageModel` reports availability. That option sends the selected image and [instructions](web/capture.js) to the installed browser model. There is no cloud fallback or model installer. This experimental API depends on the browser, device and installed model. Automated tests simulate that API. The local text reader has its own real browser test.
- **Import an assistant’s response** lets you copy a generic prompt without journal data. If you choose to use a separate assistant, give it the instructions and fictional documents yourself. Review its data policy first. Paste the response or choose a JSON file and press **Review response**. Imported text has no attached image. Keep the original nearby for comparison.

Check the signed amount and source evidence. Choose where to record the purchase, correct fields, choose the payer and assign people to each item. Changing the destination resets people and splits. Every item needs at least one person. Include tax and tip once, use a minus sign for discounts and reconcile the items to the printed total. **Confirm & post** records one entry. Back or Close discards unsaved edits. Skip hides a draft until **Restore skipped**. **Clear all drafts** removes both visible and skipped drafts. Reloading loses temporary drafts.

### What the checks mean

- A card reference is scoped to an account nickname. For receipts, the merchant and date must also match. A recorded exact reference blocks a second posting, even in a different group. Check the original posting if a source reused a reference. A missing or incorrect reference can defeat this check.
- The same description, signed amount, date and supported currency suggest a match. A repeated fare can be a separate purchase. Compare the time and reference. Link matching posted charges from the receipt **before** recording either draft. If one was already recorded, inspect that entry and skip the duplicate. There is no automatic merge or retroactive linking.
- Pending authorizations cannot post. An unknown status needs explicit verification. Only classify a credit as a refund or personal income if you have evidence. Skip transfers and repayments. To record a completed group repayment, use [Settle up](README.md#record-a-repayment). An inbox draft cannot change repayment history.
- Check the original even when all fields look valid. An assistant can omit items, invent details or misread a currency. Automated checks catch only some inconsistencies. A contradictory sign or invalid response requires correcting the response or entering the transaction manually.

## Version 1 response

Here is a complete fictional example for **Paste response**. It creates one unposted draft.

```json
{
  "version": 1,
  "documents": [{
    "id": "A",
    "kind": "card",
    "merchant": null,
    "dateText": "2026-06-07",
    "date": "2026-06-07",
    "currency": "USD",
    "rows": [{
      "label": "Metro",
      "amountText": "2.80 debit",
      "cents": 280,
      "status": "posted",
      "time": "09:15",
      "ref": "M1"
    }]
  }]
}
```

Use every key shown. Unknown keys are rejected. Use a unique short document ID per image or date. Each document has one date. Use null for unknown merchant, printed date, ISO date, currency, reference or 24-hour time. An ambiguous date must be resolved during review. Use a [supported currency](README.md#work-in-several-currencies) to post. Use integer hundredths in `cents`, including whole peso amounts. Credits and discounts are negative. Keep the original punctuation in `amountText`. The importer accepts ordinary decimal points, an optional dollar sign and a credit or debit suffix. It also accepts two-digit decimals like `3,25`, `1,120.00` or `1.120,00`. A grouped whole amount such as `12.500` or `12,500` requires explicit COP and means 1250000 hundredths. Editable amounts accept a decimal point or comma. The import format always describes the original transaction. Travel rates are a separate manual choice during review.

For a receipt, put the printed receipt time and reference on the total row. Compare the reference with the source before posting. You can correct a misread character or fill in a missing reference during review. Both the extracted and corrected references are checked against posted entries. Missing or incorrect references weaken duplicate checks. Zero-value items are visible during review and excluded from splits and storage. Include at least one nonzero item. Receipt totals and card rows must be nonzero.

For a `receipt`, put the store in `merchant`. Supply 1–50 rows with status `item` and one `total`. For `card`, put the merchant or description in each row's `label` and use `posted`, `pending` or `unknown`. See the [complete recorded example](web/inbox-example.js). Each response accepts up to 64 KiB of UTF-8 JSON, 10 documents and 100 rows. The inbox holds up to 100 unfinished drafts, including skipped ones.

The [read-only MCP preview](MCP.md) accepts this same format as text. It checks only the supplied batch. All posting, matching against the journal and human decisions remain in the browser.
