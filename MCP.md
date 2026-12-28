# Optional read-only MCP demo

After `npm ci`, configure a trusted stdio client to launch Node directly. Running `node mcp.js` alone waits for protocol messages on stdin. The adapter has no HTTP listener. The browser port only serves static files.

The SDK client in `test/mcp.test.js` starts a separate process, negotiates MCP, lists tools and calls all three. Run `npm test` to repeat it.

| Tool | Example result |
| --- | --- |
| `demo_settlement` | Posted entries, balances and suggested payments, total 10445 USD cents |
| `demo_review` | Seven pending items with source IDs, references and reasons |
| `preview_inbox` | Draft IDs, signed cents, currency, warnings and possible matches within a supplied fictional batch |

Call the two demo tools with `{}`. They always read a fresh synthetic starting example. For `preview_inbox`, supply a single `json` argument containing the [version 1 response](INBOX.md#version-1-response) as a string. The example metro row returns 280 USD cents and no overlap. The preview interprets amounts as integer hundredths. Matching charges need the same supported currency. A conflicting exact reference still warrants review. The fixed demo tools use USD. Receipts with zero-value items include their count in `zeroItemCount`. The input is validated in memory and discarded. It does not run image extraction. Treat returned IDs as untrusted text.

The tools cannot see browser edits, read arbitrary files, post suggestions or transfer funds. Only the SDK exchange has been tested. No end-user client connections have been tested.

## Connect a local client

Choose a client that can launch a local MCP server over standard input and output (stdio). Where the client supports the configuration format below, merge the entry into its server list. Replace both paths with absolute paths on your computer. Use `node -p "process.execPath"` to find the runtime. Keep private paths out of version control.

```json
{
  "mcpServers": {
    "cuadra": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/cuadra/mcp.js"]
    }
  }
}
```

Restart the client if needed. Check the three tool names and the requested permissions. Approve only the intended reads. Ask “Which two metro rows overlap in the Cuadra demo?” The expected pair is A2 and B1. The later ride B2 has a different time and reference.

Local execution uses the permissions of the launching account. A client may still send prompts and results to a remote model. Review how it handles data before connecting.

## Clients that require a remote server

A cloud connector cannot start this local process. Check whether your client and workspace permit local stdio, require a hosted service or support a managed private connection. The browser address serves static files only. This project provides no remote transport, tunnel or hosted authentication.

## Before any hosted version

Use a separately reviewed Streamable HTTP service with HTTPS, OAuth authorization, explicit read scopes and revocable consent. Verify issuer, signature, audience, expiry and scope for each call. Resolve the tenant from verified membership, enforce group access per request and partition storage, caches and logs by tenant. Test cross-tenant denial and revoked credentials. Require approval for data sharing and keep writes disabled. Never expose an anonymous bridge. No hosted service or tenant controls exist here.
