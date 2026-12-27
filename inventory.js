import { readFileSync, writeFileSync } from "node:fs";
const lock = JSON.parse(readFileSync("package-lock.json"));
const { packages } = lock;
// Exclude optional donation profile links. Keep licenses, integrity and resolution.
for (const item of Object.values(packages)) delete item.funding;
writeFileSync("package-lock.json", JSON.stringify(lock, null, 2) + "\n");
const lines = Object.entries(packages)
  .filter(([path]) => path)
  .map(([path, p]) =>
    [
      path.split("node_modules/").at(-1),
      p.version,
      p.license || "CHECK",
      p.dev ? "development" : "adapter",
    ].join(" | "),
  );
writeFileSync(
  "DEPENDENCIES.md",
  `# Dependency inventory

Generated from npm lock metadata with \`npm run refresh\`. Includes transitive and platform-specific optional packages. Identical rows appear once. Check upstream license files and notices before redistribution. The browser and static server use only platform APIs. The MCP SDK and its Zod peer support stdio. Playwright drives the browser check and Prettier formats sources. Browser binaries and Node are separate local prerequisites. Artwork and sample data are generated here.

Package | Version | Declared license | Use
--- | --- | --- | ---
${[...new Set(lines)].sort().join("\n")}
`,
);
