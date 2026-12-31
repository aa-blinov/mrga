# AGENTS.md: agent context for `MRGA`

Misha's Reddit Great Again: lightweight cross-platform desktop Reddit client built on Electron, React, TypeScript, and `old.reddit.com`.

## Run / build / test

```bash
pnpm install
pnpm dev
pnpm test
pnpm typecheck
pnpm build
pnpm package:mac
pnpm package:win
pnpm package:linux
pnpm package:all
```

House-style check (when `golden-repo` is available locally):

```bash
uv run python ../golden-repo/scripts/housecheck.py --strict .
```

## Where things live

| Path | What it is |
| --- | --- |
| `src/core/` | Pure TypeScript parsers, URL router, network filter, layout math, security guards, settings store, RedGIFs resolver. |
| `src/main/` | Electron main process, `ViewManager`, IPC handlers, session guards, single-instance lock. |
| `src/preload/` | Sandboxed single-file preloads (`shell-preload.ts`, `reddit-preload.ts`). |
| `src/renderer/` | React 19 split-pane UI shell (`TopBar`, `Sidebar`, `FeedPane`, `ThreadPane`, `InboxView`, `QuickSwitcher`, `SettingsDrawer`, `VideoPlayer`). |
| `src/shared/` | Shared IPC channels and bridge contract types. |
| `tests/` | Vitest unit and component tests mirroring `src/`. |
| `scripts/` | Icon and installer artwork generator (`build-icons.py`). |
| `build/` | App icons (`.png`, `.icns`, `.ico`), DMG/NSIS artwork, macOS entitlements. |
| `docs/` | Documentation index, architecture guide, ADRs (`docs/adr/`), specs, and screenshots. |
| `site/` | Static landing page published to GitHub Pages. |

## Traps

- **Keep `"name": "mrga"` in `package.json`.** Electron derives the `userData` directory from `package.json`'s `name`, which holds the authenticated `persist:mrga` session cookies. Renaming it logs users out.
- **Preloads must stay single-file.** Electron sandboxed preloads cannot use split ES module chunks; `electron.vite.config.ts` bundles `shell-preload.js` and `reddit-preload.js` as standalone scripts.
- **Live `old.reddit.com/search/` HTML puts `href` before `class="search-title"`.** Any search parser regex must remain attribute-order-independent. See `src/core/reddit-html-parser.ts`.
- **Single-instance lock vs smoke screenshots.** `src/main/index.ts` skips `app.requestSingleInstanceLock()` only when `MRGA_SMOKE_SCREENSHOT` is set, so automated resolution captures can run alongside a dev instance.
- **Version and metadata live in multiple places.** `package.json`, `electron-builder.yml`, `LICENSE`, `src/main/index.ts`, and `CHANGELOG.md` are checked by `tests/core/app-security.test.ts`.
- **Always use `uv` for Python.** Run `scripts/build-icons.py` via `uv run --with pillow python scripts/build-icons.py`.

## Style / safety rails

- **Comments explain *why*, never *what*.**
- **No emojis**, in any file. The house style bans them and the checker fails the build.
- **No em dashes** in code, docs, or landing copy.
- **Strict TDD for core logic and parsers.** Write or update Vitest coverage alongside any behavior change.
- **Do not add a dependency without a reason written down next to it.**
- **Do not remove functionality that looks intentional** without asking first.
