# Proposal for private invitations

This is a proposal for individual expenses. [Shared groups](shared-groups.md) already support collaborative purchases. Private group participants remain local labels. Account inbox sync is private to one account.

## Share a dinner

1. Open a confirmed expense and choose **Share**. Check the recipient’s share and the preview. Show the expense title, date, amount, currency, payer’s display name and the recipient’s share. Exclude bank references, receipt photos, notes, unrelated participants, drafts and journal history.
2. Pick a previous contact or choose **Invite someone**. Offer the device share sheet, a copyable link and a QR code representing the same invitation. Explain who can see the selection before creating it. No address book permission or public username search is needed.
3. The recipient opens the link and sees an invitation without financial details. Offer sign-in or account creation when enabled. Keep the invitation through sign-in, show the signed-in account and allow switching. Ask for a friendly display name. Require **Request access**.
4. The sender verifies the request with the intended person, matches it to the correct participant and approves. Use a short shared verification phrase for in-person confirmation. Never match people by display name alone.
5. The expense appears under **Shared with me**, initially read-only and excluded from personal totals. A recipient can decline or leave. The sender can revoke access. Explain that already viewed or copied information cannot be recalled.

## Boundaries for a first implementation

- Use a separate access table and stable participant and expense identifiers. Keep access out of journal exports and restores. Do not send the whole journal and filter it in the recipient browser.
- Issue a random, single-use invitation that expires after 24 hours. Store only its digest, keep the secret out of logs and query strings, and redeem only through an authenticated, rate-limited action. Opening a link, including by a messaging app preview, never consumes it.
- Reject expired, revoked, reused and self invitations. Test two simultaneous claims, forwarded links, duplicate names, account switching and closed registration. The sender can reject an unexpected request and issue a new invite.
- Test the exact fields returned to another account. Recheck permission on every read. Deleting the owner or expense ends access. Restoring a journal must never reinstate a revoked grant.
- Offer previously approved contacts for reuse with consent. Adding a contact grants no access to future expenses. Consider collaborative groups only after testing this narrower flow.
