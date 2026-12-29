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
      p.dev
        ? "development"
        : path.includes("tesseract.js")
          ? "receipt reader"
          : path === "node_modules/jose"
            ? "adapter and optional sign-in"
            : "adapter",
    ].join(" | "),
  );
writeFileSync(
  "DEPENDENCIES.md",
  `# Dependency inventory

Generated from npm lock metadata with \`npm run refresh\`. Includes transitive and platform-specific optional packages. Identical rows appear once. Check upstream license files and notices before redistribution. Manual entry and the static server use platform APIs. The receipt reader uses the non-SIMD LSTM WebAssembly build from [tesseract.js-core](https://github.com/naptha/tesseract.js-core) and English and Spanish data from [tessdata](https://github.com/naptha/tessdata). The two language packages declare MIT. The upstream language data has its own [Apache 2.0 license](https://github.com/naptha/tessdata/blob/gh-pages/LICENSE). The inventory lists npm packages. The reader also contains compiled libraries. Retain the engine and model licenses and bundled library notices when redistributing binaries.

The MCP SDK and its Zod peer support stdio. Playwright drives the browser check and Prettier formats sources. Browser binaries and Node are separate local prerequisites. Artwork and sample data are generated here. Optional backup tooling uses separately installed Python (PSF), SQLite (public domain) and age (BSD-3-Clause). These programs are not bundled.

Optional daily exchange rates use the [Frankfurter v2 public API](https://frankfurter.dev/) through a browser worker. No client library or API key is bundled. The app uses blended reference rates. See [lookup privacy](SECURITY.md#daily-exchange-rates).

Package | Version | Declared license | Use
--- | --- | --- | ---
${[...new Set(lines)].sort().join("\n")}
`,
);
