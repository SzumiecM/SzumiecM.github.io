# Third-Party Licenses & Attribution (`chesscrypt/vendor/`)

This directory hosts locally vendored third-party binaries and neural network weights so Chesscrypt runs without runtime CDNs or third-party API calls. Before publishing vendored artifacts to a public repository, copy each upstream license file into `chesscrypt/vendor/licenses/` using the commands in [`README.md`](./README.md).

## Component Register & Corresponding Source

| Component | Upstream Corresponding Source | Copyright / Maintainers | License | Local License File |
| :--- | :--- | :--- | :--- | :--- |
| **Stockfish WASM** (`stockfish-19-lite-single.js` / `.wasm`, `stockfish@19.0.1`) | [nmrugg/stockfish.js v19.0.1](https://github.com/nmrugg/stockfish.js/tree/v19.0.1), [official-stockfish/Stockfish](https://github.com/official-stockfish/Stockfish), and embedded NNUE net [nn-61e7af4bb97d](https://tests.stockfishchess.org/nns?network_name=nn-61e7af4bb97d) | Chess.com, LLC (`Stockfish.js 19`); T. Romstad, M. Costalba, J. Kiiski, G. Linscott & Stockfish contributors; Nathan Rugg; Chris Bao (`sscg13`, NNUE net) | **GPL-3.0** | `vendor/licenses/stockfish-GPL-3.0.txt` |
| **ONNX Runtime Web** (`ort.wasm.min.js`, `ort-wasm-simd-threaded.mjs` / `.wasm`, `onnxruntime-web@1.31.1`) | [microsoft/onnxruntime v1.31.1](https://github.com/microsoft/onnxruntime/tree/v1.31.1) | Microsoft Corporation | **MIT** | `vendor/licenses/onnxruntime-web-MIT.txt` |
| **Maia-3 5M Weights** (`maia3-5m.fp16.onnx`) | [CSSLab/maia3](https://github.com/CSSLab/maia3/tree/1e13597c42d4858b7cfd7cfdae01e297263364b2) & [UofTCSSLab/Maia3-5M](https://huggingface.co/UofTCSSLab/Maia3-5M/tree/b6559de2398d7140b985f28fd2c19fb5e47ddabe) (`maia3-5m.pt`) | University of Toronto Computational Social Science Lab (CSSLab) | **AGPL-3.0** | `vendor/licenses/maia3-AGPL-3.0.txt` |
| **Staunton SVG Chess Pieces** (inline vector paths in `board.js` & `favicon.svg`) | [Wikimedia Commons — Category:SVG chess pieces](https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces) | Colin M.L. Burnett (`User:Cburnett`) | **GPL-2.0-or-later** (elected as **GPL-3.0**; upstream also multi-licensed BSD-3-Clause / CC-BY-SA-3.0 / GFDL-1.2+) | `vendor/licenses/stockfish-GPL-3.0.txt` |
| **Cinzel Display Typeface** (`fonts/cinzel-v26-latin_latin-ext-{regular,600,700}.woff2`) | [Google Fonts — Cinzel](https://fonts.google.com/specimen/Cinzel) / [NDISCOVER/Cinzel](https://github.com/NDISCOVER/Cinzel) | Natanael Gama (The Cinzel Project Authors) | **SIL OFL 1.1** | `fonts/OFL.txt` |

## Compliance Notes

- **AGPL-3.0 Section 13 (Remote Network Interaction) & Section 5(a) (Modification Notice):** Chesscrypt (`chesscrypt/`) is licensed under **AGPL-3.0** ([`../LICENSE`](../LICENSE)) and displays a visible **Source & Licenses (AGPL-3.0)** disclosure directly in both the main app footer and the Settings modal (`index.html`), linking users to this repository's source, the Maia-3 exporter (`tools/export_maia3_onnx.py`), and upstream repositories. `maia3-5m.fp16.onnx` was converted on 2026-12-09 from upstream `UofTCSSLab/Maia3-5M` (`maia3-5m.pt`, rev `b6559de2398d7140b985f28fd2c19fb5e47ddabe`) to FP16 weights with FP32 I/O via `tools/export_maia3_onnx.py`.
- **Stockfish (GPL-3.0 Corresponding Source):** Redistributing unmodified Stockfish WASM binaries requires retaining the GPL-3.0 license text (`vendor/licenses/stockfish-GPL-3.0.txt`), all upstream copyright notices (`Chess.com, LLC`, Stockfish developers, Nathan Rugg, and Chris Bao for `nn-61e7af4bb97d`), and the exact corresponding source links above.
- **ONNX Runtime Web (MIT):** Redistributing `ort.wasm.min.js` and its WASM modules requires retaining Microsoft's MIT license and copyright notice (`vendor/licenses/onnxruntime-web-MIT.txt`).
- **Cburnett Staunton SVG Pieces (GPL-2.0-or-later → GPL-3.0):** The inline piece vector paths in `board.js` and `favicon.svg` are adapted (recolored for dark-theme contrast) from Colin M.L. Burnett's Wikimedia Commons Staunton SVG chess pieces, used here under their GPL-2.0-or-later license option (elected as GPL-3.0) and combined into Chesscrypt under AGPL-3.0 Section 13.
- **Cinzel Typeface (SIL OFL 1.1):** Self-hosted locally (`chesscrypt/fonts/`, `latin` + `latin-ext` subsets, weights 400/600/700) with zero external font requests; full SIL Open Font License 1.1 text is retained in `chesscrypt/fonts/OFL.txt`.
- **License Compatibility:** Under Section 13 of both GPL-3.0 and AGPL-3.0, combining GPL-3.0 and AGPL-3.0 components is permitted when the combined application (`chesscrypt/`) is distributed under AGPL-3.0. MIT and SIL OFL 1.1 are compatible for bundled distribution alongside the application.
- **Official Full License Texts:**
  - GPL-3.0: <https://www.gnu.org/licenses/gpl-3.0.txt>
  - AGPL-3.0: <https://www.gnu.org/licenses/agpl-3.0.txt>
