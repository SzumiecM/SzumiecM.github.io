# Chess Crypt

Soulslike chess built with zero-build vanilla JS, inline Cburnett Staunton SVG pieces, procedural Web Audio synthesis, bilingual **English / Polish (`EN / PL`)** localization, local **Maia-3** neural bosses, and an impartial **Stockfish WASM** blunder judge.

## Key Features

- **Human-Like Bosses (Local Maia-3 ONNX):** Play against a single unified neural model (`UofTCSSLab/Maia3-5M`, self-exported to FP16 ONNX) across named Elo boss tiers (`600` to `2000`) with coherent human plans instead of erratic computer blunders.
- **Two Death Rule Modes:**
  - **Souls:** Stockfish judges every move; blunders (configurable **Standard ~2.5p** or **Strict ~1.8p**, plus forced mates) trigger `YOU FELL`, replay the exact refutation and missed best line on the board, and let you spend an **Hourglass** to rewind (at the cost of `NO-HIT`) or **Restart Fight** to refill Hourglasses. Includes configurable **Missed Win Review** (`Pause` / `Hint` / `Off`), **Slow Bleed (`BLED OUT`)** with `Continue` / `Rewind` / `Restart Fight`, and a compact Souls **Vitality** bar.
  - **Checkmate:** Play uninterrupted; `YOU FELL` triggers only on checkmate or resignation.
- **Live English / Polish (`EN / PL`) Localization:** Zero-dependency `i18n.js` with automatic browser-language detection, live language toggle in Settings and How to Play, full Polish piece declensions (`Hetman` for Queen), and standard international algebraic SAN/PGN export.
- **No-Hit Runs & Boss Ledger:** Tracks consecutive clean moves, best streak, and kills/deaths per Boss Elo in `localStorage`, plus automatic mid-game resume across refreshes.
- **Self-Contained Runtime & Privacy:** Custom zero-dep chess rules (`chess.js`), custom SVG board (`board.js`), procedural Web Audio (`audio.js`), and all WASM/ONNX binaries vendored locally in `./vendor/` (see [`vendor/THIRD_PARTY_LICENSES.md`](./vendor/THIRD_PARTY_LICENSES.md)). Hosted Cloudflare deployments use cookieless Cloudflare Web Analytics (`static.cloudflareinsights.com`).

## Controls

- **Drag or Click** to move pieces (desktop & mobile touch).
- **`Space` / `Enter` / `Esc`** on splash overlay → Dismiss into unobstructed post-mortem board review.
- **`Space`** / **`←` `→` `Home` `End`** in post-mortem → Play/pause or step through the refutation, best line, mistakes, or full game log.
- **`Esc`** in non-lethal review / `BLED OUT` → Continue playing.
- **`R`** in post-mortem → Restart Fight (refills Hourglasses).
- **`M`** → Toggle sound mute · **`?`** → Open How to Play.

## Setting Up Official Local Engines

See [`vendor/README.md`](./vendor/README.md) for the exact commands to vendor official Stockfish WASM, official Microsoft `onnxruntime-web`, and locally compile official `UofTCSSLab/Maia3-5M` via `tools/export_maia3_onnx.py`.

## Credits

- **Maia-3 (Chessformer):** University of Toronto CSSLab ([`CSSLab/maia3`](https://github.com/CSSLab/maia3), AGPL-3.0)
- **Stockfish WASM:** Stockfish Team ([`official-stockfish/Stockfish`](https://github.com/official-stockfish/Stockfish)), Chess.com, LLC, Nathan Rugg ([`nmrugg/stockfish.js`](https://github.com/nmrugg/stockfish.js)), & Chris Bao (`nn-61e7af4bb97d`) (GPL-3.0)
- **ONNX Runtime Web:** Microsoft (`microsoft/onnxruntime`, MIT)
- **Staunton SVG Chess Pieces:** Colin M.L. Burnett (`User:Cburnett`, Wikimedia Commons; used under GPL-2.0-or-later → GPL-3.0)

## Bug Reports & Contributions

Pull requests are not currently accepted, but bug reports are welcome and actively monitored via [GitHub Issues](https://github.com/SzumiecM/SzumiecM.github.io/issues).

## License & Brand Notice

- **Source Code:** Licensed under **AGPL-3.0** (see [`LICENSE`](./LICENSE)). Third-party engine licenses (Stockfish, Maia-3, ONNX Runtime) are listed in [`vendor/THIRD_PARTY_LICENSES.md`](./vendor/THIRD_PARTY_LICENSES.md).
- **Brand & Assets:** Copyright © 2026 SzumiecM. The AGPL-3.0 license covers the source code only and does not grant rights to the **Chess Crypt** name, logo, custom artwork, domain, or official branding. Forks and hosted modifications are welcome under AGPL-3.0, provided they use a distinct name and visual identity and do not imply official endorsement.
