import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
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
await server.connect(new StdioServerTransport());
