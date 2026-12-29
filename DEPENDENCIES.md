# Dependency inventory

Generated from npm lock metadata with `npm run refresh`. Includes transitive and platform-specific optional packages. Identical rows appear once. Check upstream license files and notices before redistribution. Manual entry and the static server use platform APIs. The receipt reader uses the non-SIMD LSTM WebAssembly build from [tesseract.js-core](https://github.com/naptha/tesseract.js-core) and English and Spanish data from [tessdata](https://github.com/naptha/tessdata). The two language packages declare MIT. The upstream language data has its own [Apache 2.0 license](https://github.com/naptha/tessdata/blob/gh-pages/LICENSE). The inventory lists npm packages. The reader also contains compiled libraries. Retain the engine and model licenses and bundled library notices when redistributing binaries.

The MCP SDK and its Zod peer support stdio. Playwright drives the browser check and Prettier formats sources. Browser binaries and Node are separate local prerequisites. Artwork and sample data are generated here. Optional backup tooling uses separately installed Python (PSF), SQLite (public domain) and age (BSD-3-Clause). These programs are not bundled.

Optional daily exchange rates use the [Frankfurter v2 public API](https://frankfurter.dev/) through a browser worker. No client library or API key is bundled. The app uses blended reference rates. See [lookup privacy](SECURITY.md#daily-exchange-rates).

Package | Version | Declared license | Use
--- | --- | --- | ---
@hono/node-server | 2.2.0 | MIT | adapter
@modelcontextprotocol/sdk | 1.32.3 | MIT | adapter
@tesseract.js-data/eng | 1.0.0 | MIT | receipt reader
@tesseract.js-data/spa | 1.0.0 | MIT | receipt reader
accepts | 2.0.0 | MIT | adapter
ajv | 8.21.0 | MIT | adapter
ajv-formats | 3.0.1 | MIT | adapter
body-parser | 2.4.0 | MIT | adapter
bytes | 3.1.2 | MIT | adapter
call-bind-apply-helpers | 1.0.2 | MIT | adapter
call-bound | 1.0.4 | MIT | adapter
content-disposition | 2.0.1 | MIT | adapter
content-type | 1.0.5 | MIT | adapter
content-type | 2.1.0 | MIT | adapter
cookie | 0.7.2 | MIT | adapter
cookie-signature | 1.2.2 | MIT | adapter
cors | 2.8.6 | MIT | adapter
cross-spawn | 7.1.2 | MIT | adapter
debug | 4.4.3 | MIT | adapter
depd | 2.0.0 | MIT | adapter
dunder-proto | 1.0.1 | MIT | adapter
ee-first | 1.1.1 | MIT | adapter
encodeurl | 2.0.3 | MIT | adapter
es-define-property | 1.0.1 | MIT | adapter
es-errors | 1.3.0 | MIT | adapter
es-object-atoms | 1.1.2 | MIT | adapter
escape-html | 1.0.3 | MIT | adapter
etag | 1.8.1 | MIT | adapter
eventsource | 3.0.7 | MIT | adapter
eventsource-parser | 3.1.2 | MIT | adapter
express | 5.3.0 | MIT | adapter
express-rate-limit | 8.7.6 | MIT | adapter
fast-deep-equal | 3.1.5 | MIT | adapter
fast-uri | 3.1.9 | BSD-3-Clause | adapter
finalhandler | 2.1.1 | MIT | adapter
forwarded | 0.2.0 | MIT | adapter
fresh | 2.0.0 | MIT | adapter
function-bind | 1.1.2 | MIT | adapter
get-intrinsic | 1.3.0 | MIT | adapter
get-proto | 1.0.1 | MIT | adapter
gopd | 1.2.0 | MIT | adapter
has-symbols | 1.1.0 | MIT | adapter
hasown | 2.0.4 | MIT | adapter
hono | 4.13.28 | MIT | adapter
http-errors | 2.0.1 | MIT | adapter
iconv-lite | 0.7.3 | MIT | adapter
inherits | 2.0.4 | ISC | adapter
ip-address | 10.7.8 | MIT | adapter
ipaddr.js | 1.9.1 | MIT | adapter
is-promise | 4.0.0 | MIT | adapter
isexe | 2.0.0 | ISC | adapter
jose | 6.3.1 | MIT | adapter and optional sign-in
json-schema-traverse | 1.0.0 | MIT | adapter
json-schema-typed | 8.0.2 | BSD-2-Clause | adapter
math-intrinsics | 1.1.0 | MIT | adapter
media-typer | 1.1.1 | MIT | adapter
merge-descriptors | 2.0.0 | MIT | adapter
mime-db | 1.54.0 | MIT | adapter
mime-types | 3.0.2 | MIT | adapter
ms | 2.1.3 | MIT | adapter
negotiator | 1.1.0 | MIT | adapter
object-assign | 4.1.1 | MIT | adapter
object-inspect | 1.14.0 | MIT | adapter
on-finished | 2.4.2 | MIT | adapter
once | 1.4.0 | ISC | adapter
parseurl | 1.3.3 | MIT | adapter
path-key | 3.1.1 | MIT | adapter
path-to-regexp | 8.4.2 | MIT | adapter
pkce-challenge | 5.0.2 | MIT | adapter
playwright | 1.66.1 | Apache-2.0 | development
playwright-core | 1.66.1 | Apache-2.0 | development
prettier | 3.10.3 | MIT | development
proxy-addr | 2.0.8 | MIT | adapter
qs | 6.17.2 | BSD-3-Clause | adapter
range-parser | 1.3.0 | MIT | adapter
raw-body | 3.0.2 | MIT | adapter
require-from-string | 2.0.2 | MIT | adapter
router | 2.3.0 | MIT | adapter
safer-buffer | 2.1.2 | MIT | adapter
send | 1.2.1 | MIT | adapter
serve-static | 2.2.1 | MIT | adapter
setprototypeof | 1.2.0 | ISC | adapter
shebang-command | 2.0.0 | MIT | adapter
shebang-regex | 3.0.0 | MIT | adapter
side-channel | 1.1.1 | MIT | adapter
side-channel-list | 1.0.1 | MIT | adapter
side-channel-map | 1.0.1 | MIT | adapter
side-channel-weakmap | 1.0.2 | MIT | adapter
statuses | 2.0.2 | MIT | adapter
tesseract.js-core | 6.1.2 | Apache-2.0 | receipt reader
toidentifier | 1.0.1 | MIT | adapter
type-is | 2.1.0 | MIT | adapter
unpipe | 1.0.0 | MIT | adapter
vary | 1.1.2 | MIT | adapter
which | 2.0.2 | ISC | adapter
wrappy | 1.0.2 | ISC | adapter
zod | 4.6.7 | MIT | adapter
zod-to-json-schema | 3.25.2 | ISC | adapter
