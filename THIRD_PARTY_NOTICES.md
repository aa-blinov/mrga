# Third-Party Notices

This application bundles or downloads the following third-party software and translation models.

## @anylang/bergamot-wasm

- License: Mozilla Public License 2.0 (MPL-2.0)
- License text: https://www.mozilla.org/en-US/MPL/2.0/
- Source: https://github.com/translate-tools/core (package path `packages/bergamot-wasm`)
- Upstream engine: https://github.com/browsermt/bergamot-translator

MRGA ships the unmodified WebAssembly binary (`bergamot-translator-worker.wasm`) from `@anylang/bergamot-wasm` and bundles the package's JavaScript worker glue into `out/main/translation-worker.js` using `electron-vite`. Per MPL-2.0 Section 3.2, the source code of Covered Software is available from the upstream repositories listed above.

## Mozilla Firefox Translation Models (en-ru, ru-en)

- License: Mozilla Public License 2.0 (MPL-2.0) / Creative Commons Attribution 4.0 International (CC-BY-4.0), per model release metadata
- MPL-2.0 text: https://www.mozilla.org/en-US/MPL/2.0/
- CC-BY-4.0 text: https://creativecommons.org/licenses/by/4.0/
- Source: https://github.com/mozilla/firefox-translations-models
- Download host: https://firefox-settings-attachments.cdn.mozilla.net/

The `en-ru` model (`model.enru.intgemm.alphas.bin`, `lex.50.50.enru.s2t.bin`, `vocab.enru.spm`) is bundled unmodified inside application resources. The `ru-en` model is downloaded unmodified on demand into the user data directory and verified against pinned SHA-256 checksums.
