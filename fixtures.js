import { sources } from "./web/replay.js";
import { writeFileSync } from "node:fs";
const xml = (value) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
sources.forEach((rows, s) => {
  const id = "AB"[s];
  writeFileSync(
    "web/" + id + ".svg",
    `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="${64 + rows.length * 36}" viewBox="0 0 420 ${64 + rows.length * 36}">
<rect width="100%" height="100%" fill="#143d34"/>
<g font-family="monospace" font-size="15" fill="white">
<text x="16" y="29">SYNTHETIC   /   VIEW ${id}   /   USD</text>
${rows.map(([time, title, amount, ref], i) => `<text y="${65 + i * 36}"><tspan x="16">${xml(time)}</tspan><tspan x="86">${xml(title)}</tspan><tspan x="258">${xml(ref)}</tspan><tspan x="402" text-anchor="end">${(amount / 100).toFixed(2)}</tspan></text>`).join("\n")}
</g></svg>\n`,
  );
});
