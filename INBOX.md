# AI inbox

The inbox turns one receipt or a set of card rows into drafts. Only a person can post a draft. You can try the whole review without an account, an installed model or a network connection once the app is ready offline.

## A $54 dinner in two minutes

1. Choose **AI inbox → Try a sample**. This is a recorded reading of three fictional images. It opens a temporary group, separate from your journal. [Receipt](web/C.svg) · [Card activity](web/D.svg) · [Unclear receipt](web/E.svg)
2. Open the **CAFE TERMINAL** receipt, reference **T07**. Choose **Me** under **Paid by**. With everything shared, your share is $18.
3. For **Packed lunch**, uncheck both guests. Leave the meal, coupon, tax and tip shared. You paid $54. Your spending is $26. Each guest owes $14.
4. At the bottom, choose **Link posted C41** and **Post in practice**. The receipt and posted charge become one entry. The $54 pending hold stays out of spending. Open it to see why.
5. Leave the $14 credit undecided. A matching amount alone cannot show whether someone repaid you. Open **KIOSK 3** and check its $1 discrepancy. The date and currency are also uncertain. Skip it or come back later.
6. Close the inbox or choose **End practice** to discard this session. The sample cannot change your journal.

## Bring a fictional document

In a personal journal or group, choose **AI inbox → Add documents**. Use the same nickname for screenshots from the same account. Avoid card numbers. Create a group first if you plan to split a purchase.

- **Read on device** appears only if the browser reports an available image-capable `LanguageModel`. Choose one fictional PNG, JPEG or WebP file up to 8 MB and 16 megapixels. Selecting the file alone does nothing. The button requests a reading from that browser model using just the selected image and [instructions](web/capture.js). Cuadra has no cloud fallback or model installer. This experimental API depends on the browser, device and installed model. The automated test uses a stand-in. No live recognition accuracy or mobile support is claimed.
- **Copy instructions** copies a generic prompt without journal data. If you choose to use a separate assistant, give it the instructions and fictional documents yourself. Review its data policy first. Paste the response or choose a JSON file and press **Review response**. Imported text has no attached image. Keep the original nearby for comparison.
- **Use screenshot** on the journal remains available for manual entry. Shared files open there too. Nothing automatically runs an extraction.

Check the signed amount and source evidence. Choose where to record the purchase, correct fields, choose the payer and assign people to each item. Changing the destination resets people and splits. Every item needs at least one person. Include tax and tip once, use a minus sign for discounts and reconcile the items to the printed total. **Confirm & post** records one entry. Back or Close discards edits to the draft and leaves the original draft available. Skip hides a draft until **Restore skipped**. **Clear all drafts** removes both visible and skipped drafts. Reloading loses unfinished drafts.

### What the checks mean

- A card reference is scoped to an account nickname. For receipts, the merchant and date must also match. A recorded exact reference blocks a second posting, even in a different group. Check the original posting if a source reused a reference. A missing or incorrect reference can defeat this check.
- The same description, signed amount, date and USD currency suggest a match. A repeated fare can be a separate purchase. Compare the time and reference. Link matching posted charges from the receipt **before** recording either draft. If one was already recorded, inspect that entry and skip the duplicate. There is no automatic merge or retroactive linking.
- Pending authorizations cannot post. An unknown status needs explicit verification. Only classify a credit as a refund or personal income if you have evidence. Skip transfers and repayments. The app never moves money or marks a debt paid.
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

Use every key shown. Unknown keys are rejected. Use a unique short document ID per image or date. Each document has one date. Use null for unknown merchant, printed date, ISO date, currency, reference or 24-hour time. An ambiguous date must be resolved during review. Only confirmed USD posts. Use integer cents. Credits and discounts are negative. Keep the original punctuation in `amountText`. The importer accepts ordinary decimal points, an optional dollar sign and a credit or debit suffix. It also accepts two-digit decimals like `3,25`, `1,120.00` or `1.120,00`. Ambiguous formats like `1,120` are rejected. The editable amounts still use a decimal point. Foreign currencies stay blocked. There is no currency conversion.

For a receipt, put the printed receipt time and reference on the total row. Compare the reference with the source before posting. You can correct a misread character or fill in a missing reference during review. Both the extracted and corrected references are checked against posted entries. Missing or incorrect references weaken duplicate checks. Zero-value items are visible during review and excluded from splits and storage. Include at least one nonzero item. Receipt totals and card rows must be nonzero.

For a `receipt`, put the store in `merchant`. Supply 1–50 rows with status `item` and one `total`. For `card`, put the merchant or description in each row's `label` and use `posted`, `pending` or `unknown`. See the [complete recorded example](web/inbox-example.js). Each response accepts up to 64 KiB of UTF-8 JSON, 10 documents and 100 rows. The inbox holds up to 100 unfinished drafts, including skipped ones.

The [read-only MCP preview](MCP.md) accepts this same format as text. It checks only the supplied batch. All posting, matching against the journal and human decisions remain in the browser.
