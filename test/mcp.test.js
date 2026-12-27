import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { demo, replay } from "../web/replay.js";
import { settle } from "../web/engine.js";
import pkg from "../package.json" with { type: "json" };
test("stdio handshake, read-only discovery and both calls", async () => {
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
    ]);
    for (const t of tools) {
      assert.equal(t.annotations.readOnlyHint, true);
      assert.equal(t.annotations.destructiveHint, false);
      assert.equal(t.annotations.openWorldHint, false);
      assert.deepEqual(t.inputSchema.properties, {});
    }
    async function call(name) {
      return JSON.parse(
        (await client.callTool({ name, arguments: {} })).content[0].text,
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
  } finally {
    await client.close();
  }
});
