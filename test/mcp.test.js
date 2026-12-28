import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { example } from "../web/inbox-example.js";
import { previewImport } from "../web/imports.js";
import { demo, replay } from "../web/replay.js";
import { settle } from "../web/engine.js";
import pkg from "../package.json" with { type: "json" };
test("stdio handshake, read-only discovery and inbox preview", async () => {
  const client = new Client({ name: "test", version: "1" });
  try {
    await client.connect(
      new StdioClientTransport({ command: process.execPath, args: ["mcp.js"] }),
    );
    assert.equal(client.getServerVersion().version, pkg.version);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), [
      "demo_review",
      "demo_settlement",
      "preview_inbox",
    ]);
    for (const t of tools) {
      assert.equal(t.annotations.readOnlyHint, true);
      assert.equal(t.annotations.destructiveHint, false);
      assert.equal(t.annotations.openWorldHint, false);
      if (t.name === "preview_inbox")
        assert.deepEqual(t.inputSchema.required, ["json"]);
      else assert.deepEqual(t.inputSchema.properties, {});
    }
    async function call(name, args = {}) {
      return JSON.parse(
        (await client.callTool({ name, arguments: args })).content[0].text,
      );
    }
    assert.deepEqual(await call("demo_settlement"), {
      group: demo(),
      ...settle(demo()),
    });
    assert.deepEqual(await call("demo_review"), {
      people: demo().people,
      pending: replay(),
    });
    const json = JSON.stringify(example);
    assert.deepEqual(
      await call("preview_inbox", { json }),
      previewImport(json),
    );
    const mixed = structuredClone(example);
    mixed.documents[0].currency = "EUR";
    const [receipt] = await call("preview_inbox", {
      json: JSON.stringify(mixed),
    });
    assert.equal(receipt.currency, "EUR");
    assert.deepEqual(receipt.holds, []);
    assert.deepEqual(receipt.possibleMatches, []);
    const bad = await client.callTool({
      name: "preview_inbox",
      arguments: { json: '{"approve":true}' },
    });
    assert.equal(bad.isError, true);
    assert.doesNotMatch(bad.content[0].text, /approve/);
    assert.equal((await call("demo_settlement")).total, 10445);
  } finally {
    await client.close();
  }
});
