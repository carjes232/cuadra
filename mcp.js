import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { maxInput, previewImport } from "./web/imports.js";
import { demo, replay } from "./web/replay.js";
import { settle } from "./web/engine.js";
import pkg from "./package.json" with { type: "json" };
const server = new McpServer({ name: pkg.name, version: pkg.version });
function register(name, description, get) {
  server.registerTool(
    name,
    {
      description:
        description +
        " Synthetic starting data only, amounts in USD cents. Independent of browser edits.",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async () => ({ content: [{ type: "text", text: JSON.stringify(get()) }] }),
  );
}
register(
  "demo_settlement",
  "Explain posted balances and proposed payments.",
  () => ({ group: demo(), ...settle(demo()) }),
);
register(
  "demo_review",
  "List unposted suggestions with overlap evidence. Participant indices start at zero.",
  () => ({ people: demo().people, pending: replay() }),
);
server.registerTool(
  "preview_inbox",
  {
    description:
      "Validate a version 1 fictional inbox response. Return draft IDs, signed cents, currency, warnings and possible overlaps. No journal access or writes.",
    inputSchema: {
      json: z
        .string()
        .max(maxInput)
        .describe("Version 1 JSON text with documents, up to 64 KB"),
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
    },
  },
  async ({ json }) => {
    try {
      return {
        content: [{ type: "text", text: JSON.stringify(previewImport(json)) }],
      };
    } catch (error) {
      return {
        isError: true,
        content: [{ type: "text", text: error.message }],
      };
    }
  },
);
await server.connect(new StdioServerTransport());
