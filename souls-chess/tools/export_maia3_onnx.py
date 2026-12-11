#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
"""
Souls Chess — Self-Compile Official UofTCSSLab/Maia3-5M to Browser ONNX (FP16)
==============================================================================
Build-time utility ONLY (never deployed or executed in the browser).

Chain of custody (100% official):
  1. Code:    https://github.com/CSSLab/maia3
  2. Weights: https://huggingface.co/UofTCSSLab/Maia3-5M

Usage (run locally on your machine, outside any browser):
  WORKDIR="$(mktemp -d)"
  python3 -m venv "$WORKDIR/venv" && source "$WORKDIR/venv/bin/activate"
  pip install -r souls-chess/tools/requirements-export.txt
  # Pin a verified 40-char commit SHA from https://github.com/CSSLab/maia3/commits/main
  pip install --no-deps "git+https://github.com/CSSLab/maia3.git@<40-CHAR-COMMIT-SHA>"
  python3 souls-chess/tools/export_maia3_onnx.py \
    --revision <40-CHAR-HF-COMMIT-SHA> \
    --expected-sha256 <64-CHAR-CHECKPOINT-SHA256> \
    --out souls-chess/vendor

Outputs:
  - souls-chess/vendor/maia3-5m.fp16.onnx   (~10.5 MiB FP16 weights, FP32 I/O)
  - souls-chess/vendor/maia3-meta.json      (exact tensor contract + 4352 move map + SHA-256)
"""

import argparse
from datetime import datetime, timezone
import hashlib
import json
import re
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import torch
from huggingface_hub import snapshot_download
from onnxconverter_common import float16


SHA40_RE = re.compile(r"^[0-9a-fA-F]{40}$")
SHA64_RE = re.compile(r"^[0-9a-fA-F]{64}$")
WEIGHT_EXTS = (".safetensors", ".pt", ".pth", ".bin", ".ckpt")
PICKLE_EXTS = (".pt", ".pth", ".bin", ".ckpt")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def load_official_maia3(ckpt_path: Path, model_preset: str):
    """
    Loads the official CSSLab/maia3 MAIA3Model using its exact model_registry
    + uci.load_model pipeline (weights_only=True) and returns (model, cfg, moves).
    """
    import maia3.uci as maia3_uci
    from maia3.model_registry import apply_model_config, resolve_model_spec
    from maia3.utils import get_all_possible_moves

    spec = resolve_model_spec(model_preset)

    # Start from maia3.uci defaults if available, otherwise populate a clean Namespace
    cfg = None
    for parser_fn in ("parse_args", "build_parser", "get_arg_parser", "create_parser"):
        fn = getattr(maia3_uci, parser_fn, None)
        if not callable(fn):
            continue
        try:
            res = fn(["--checkpoint-path", str(ckpt_path), "--model", model_preset, "--device", "cpu"])
            if isinstance(res, argparse.Namespace):
                cfg = res
                break
            if isinstance(res, argparse.ArgumentParser):
                cfg = res.parse_args(["--checkpoint-path", str(ckpt_path), "--model", model_preset, "--device", "cpu"])
                break
        except SystemExit:
            pass
        except Exception:
            pass

    if cfg is None:
        cfg = argparse.Namespace(
            device="cpu",
            checkpoint_path=str(ckpt_path),
            trust_checkpoint=False,
            history=8,
            include_time_info=False,
            use_padding=False,
        )
        apply_model_config(cfg, spec)

    # Always force CPU + our verified local checkpoint path + weights_only=True
    cfg.device = "cpu"
    cfg.checkpoint_path = str(ckpt_path)
    cfg.trust_checkpoint = False

    model = maia3_uci.load_model(cfg)
    model.eval().cpu()

    moves = list(get_all_possible_moves())
    return model, cfg, moves


class Maia3OnnxWrapper(torch.nn.Module):
    """
    Wraps MAIA3Model so ONNX takes clean float32 inputs:
      - tokens:   [batch, 64, 12 * history]
      - elo_self: [batch]
      - elo_oppo: [batch]
    and emits clean float32 outputs:
      - logits_move:  [batch, 4352]
      - logits_value: [batch, 3]
    If the checkpoint expects time info channels, neutral rapid clock channels
    (600s base, 0s inc, 300s left) are appended inside the graph so browser
    inference stays clock-free.
    """

    def __init__(self, core: torch.nn.Module, cfg):
        super().__init__()
        self.core = core
        self.include_time_info = bool(getattr(cfg, "include_time_info", False))

    def forward(self, tokens: torch.Tensor, elo_self: torch.Tensor, elo_oppo: torch.Tensor):
        if self.include_time_info:
            b = tokens.shape[0]
            base = torch.full((b, 64, 1), 6.0, dtype=tokens.dtype, device=tokens.device)
            inc = torch.full((b, 64, 1), 0.0, dtype=tokens.dtype, device=tokens.device)
            clk = torch.full((b, 64, 1), 3.0, dtype=tokens.dtype, device=tokens.device)
            ponder = torch.full((b, 64, 1), 0.0, dtype=tokens.dtype, device=tokens.device)
            tokens = torch.cat([tokens, base, inc, clk, ponder], dim=-1)

        out = self.core(tokens, elo_self, elo_oppo)
        if isinstance(out, (tuple, list)):
            return out[0], out[1]
        return out, torch.zeros((tokens.shape[0], 3), dtype=tokens.dtype, device=tokens.device)


class ExportableRMSNorm(torch.nn.Module):
    """Exact opset-17 decomposition of torch.nn.RMSNorm (PyTorch legacy exporter lacks aten::rms_norm)."""

    def __init__(self, orig: torch.nn.Module):
        super().__init__()
        self.normalized_shape = tuple(orig.normalized_shape)
        self.eps = orig.eps
        self.weight = orig.weight

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        dims = tuple(range(-len(self.normalized_shape), 0))
        eps = float(self.eps) if self.eps is not None else float(torch.finfo(x.dtype).eps)
        rms = torch.sqrt(torch.mean(x * x, dim=dims, keepdim=True) + eps)
        out = x / rms
        if self.weight is not None:
            out = out * self.weight
        return out


def replace_rms_norm_for_onnx(module: torch.nn.Module) -> int:
    """Recursively replace torch.nn.RMSNorm modules with ExportableRMSNorm."""
    rms_cls = getattr(torch.nn, "RMSNorm", None)
    if rms_cls is None:
        return 0
    replaced = 0
    for name, child in list(module.named_children()):
        if isinstance(child, rms_cls):
            setattr(module, name, ExportableRMSNorm(child))
            replaced += 1
        else:
            replaced += replace_rms_norm_for_onnx(child)
    return replaced


def fetch_and_verify_snapshot(repo_id: str, revision: str, expected_sha256: str | None, allow_unverified_pickle: bool):
    """
    Download a pinned Hugging Face commit revision locally and verify checkpoint
    SHA-256 BEFORE invoking PyTorch (prevents unverified pickle deserialization).
    """
    if not SHA40_RE.match(revision):
        raise ValueError(
            f"--revision must be a full 40-character Hugging Face commit SHA (got: {revision!r})."
        )

    local_dir = Path(snapshot_download(repo_id=repo_id, revision=revision))
    weight_files = sorted(
        p for p in local_dir.rglob("*") if p.is_file() and p.suffix.lower() in WEIGHT_EXTS
    )
    if not weight_files:
        raise RuntimeError(f"No weight files found in {local_dir}")

    hashes = {}
    has_pickle = False
    for wf in weight_files:
        rel = wf.relative_to(local_dir).as_posix()
        digest = sha256_file(wf)
        hashes[rel] = digest
        print(f"  checkpoint file: {rel}  sha256={digest}")
        if wf.suffix.lower() in PICKLE_EXTS:
            has_pickle = True

    selected_wf = weight_files[0]
    if expected_sha256:
        if not SHA64_RE.match(expected_sha256):
            raise ValueError("--expected-sha256 must be a 64-character hex SHA-256 digest.")
        expected_lower = expected_sha256.lower()
        matched = [
            wf for wf in weight_files
            if hashes[wf.relative_to(local_dir).as_posix()].lower() == expected_lower
        ]
        if not matched:
            raise RuntimeError(
                f"SHA-256 mismatch! Expected {expected_sha256}, got: {hashes}"
            )
        selected_wf = matched[0]
        print(f"  checkpoint SHA-256 verified OK ({selected_wf.name}).")
    elif has_pickle and not allow_unverified_pickle:
        raise RuntimeError(
            "Refusing to torch.load() an unverified pickle checkpoint (.pt/.pth/.bin).\n"
            "Verify the SHA-256 printed above against the official UofTCSSLab/Maia3-5M LFS digest "
            "and re-run with --expected-sha256 <sha256> (or pass --allow-unverified-pickle to override)."
        )

    return local_dir, selected_wf, hashes


def main():
    parser = argparse.ArgumentParser(description="Export official UofTCSSLab/Maia3-5M to FP16 ONNX")
    parser.add_argument("--repo", default="UofTCSSLab/Maia3-5M", help="Official Hugging Face model ID")
    parser.add_argument("--preset", default="maia3-5m", help="maia3 model_registry preset name")
    parser.add_argument("--revision", required=True, help="Pinned 40-char Hugging Face commit SHA")
    parser.add_argument("--expected-sha256", default=None,
                        help="Expected SHA-256 hex digest of the downloaded checkpoint file (required for pickle files)")
    parser.add_argument("--allow-unverified-pickle", action="store_true",
                        help="Explicitly override pre-load SHA-256 enforcement for pickle checkpoints")
    parser.add_argument("--out", default="souls-chess/vendor", help="Output directory")
    parser.add_argument("--opset", type=int, default=17, help="ONNX opset version")
    args = parser.parse_args()

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    fp32_path = out_dir / "maia3-5m.fp32.tmp.onnx"
    fp16_path = out_dir / "maia3-5m.fp16.onnx"
    meta_path = out_dir / "maia3-meta.json"

    print(f"[1/4] Fetching & verifying pinned HF snapshot: {args.repo}@{args.revision}")
    _, ckpt_path, ckpt_hashes = fetch_and_verify_snapshot(
        args.repo, args.revision, args.expected_sha256, args.allow_unverified_pickle
    )
    core_model, cfg, moves = load_official_maia3(ckpt_path, args.preset)
    history_slots = int(getattr(cfg, "history", 1))
    include_time_info = bool(getattr(cfg, "include_time_info", False))
    print(f"  loaded {args.preset}: history={history_slots}, include_time_info={include_time_info}, moves={len(moves)}")

    wrapped = Maia3OnnxWrapper(core_model, cfg).eval()

    # Build a real startpos tensor via maia3.dataset.tokenize_board for export + parity check
    import chess as pychess
    from maia3.dataset import tokenize_board

    start_tok = tokenize_board(pychess.Board())  # (64, 12)
    sample_tokens = start_tok.repeat(1, history_slots).unsqueeze(0)  # (1, 64, 12 * history)
    sample_elo_self = torch.tensor([1500.0], dtype=torch.float32)
    sample_elo_oppo = torch.tensor([1500.0], dtype=torch.float32)

    channels = history_slots * 12
    print(f"[2/4] Exporting FP32 ONNX (tokens=[1, 64, {channels}], opset={args.opset})…")
    with torch.no_grad():
        ref_move, ref_val = wrapped(sample_tokens, sample_elo_self, sample_elo_oppo)

    n_rms = replace_rms_norm_for_onnx(core_model)
    if n_rms:
        print(f"  decomposed {n_rms} RMSNorm modules into standard opset-{args.opset} ops")

    # Also patch F.rms_norm during export in case any layer calls the functional API directly
    orig_f_rms_norm = getattr(torch.nn.functional, "rms_norm", None)

    def _exportable_f_rms_norm(x, normalized_shape, weight=None, eps=None):
        dims = tuple(range(-len(normalized_shape), 0))
        eps_val = float(eps) if eps is not None else float(torch.finfo(x.dtype).eps)
        rms = torch.sqrt(torch.mean(x * x, dim=dims, keepdim=True) + eps_val)
        out = x / rms
        if weight is not None:
            out = out * weight
        return out

    if orig_f_rms_norm is not None:
        torch.nn.functional.rms_norm = _exportable_f_rms_norm
    try:
        torch.onnx.export(
            wrapped,
            (sample_tokens, sample_elo_self, sample_elo_oppo),
            str(fp32_path),
            export_params=True,
            opset_version=args.opset,
            do_constant_folding=True,
            input_names=["tokens", "elo_self", "elo_oppo"],
            output_names=["logits_move", "logits_value"],
            dynamic_axes={
                "tokens": {0: "batch"},
                "elo_self": {0: "batch"},
                "elo_oppo": {0: "batch"},
                "logits_move": {0: "batch"},
                "logits_value": {0: "batch"},
            },
        )
    finally:
        if orig_f_rms_norm is not None:
            torch.nn.functional.rms_norm = orig_f_rms_norm

    print("[3/4] Converting weights to FP16 (keeping FP32 I/O for browser compatibility)…")
    onnx_model = onnx.load(str(fp32_path))
    fp16_model = float16.convert_float_to_float16(onnx_model, keep_io_types=True)
    onnx.save(fp16_model, str(fp16_path))
    fp32_path.unlink(missing_ok=True)

    print("[4/4] Verifying numerical parity on startpos via ONNX Runtime…")
    sess = ort.InferenceSession(str(fp16_path), providers=["CPUExecutionProvider"])
    ort_out = sess.run(
        None,
        {
            "tokens": sample_tokens.numpy(),
            "elo_self": sample_elo_self.numpy(),
            "elo_oppo": sample_elo_oppo.numpy(),
        },
    )
    max_diff = float(np.max(np.abs(ort_out[0] - ref_move.numpy())))
    size_mb = fp16_path.stat().st_size / (1024 * 1024)
    digest = sha256_file(fp16_path)

    # Print top-5 legal opening moves as a live sanity check
    legal_ucis = {m.uci() for m in pychess.Board().legal_moves}
    move_to_idx = {u: i for i, u in enumerate(moves)}
    scored = sorted(
        ((float(ort_out[0][0, move_to_idx[u]]), u) for u in legal_ucis if u in move_to_idx),
        reverse=True,
    )
    top5 = [(u, round(sc, 3)) for sc, u in scored[:5]]

    meta = {
        "sourceRepo": args.repo,
        "preset": args.preset,
        "hfRevision": args.revision,
        "exportedAtUtc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "sourceCheckpointSha256": ckpt_hashes,
        "format": "fp16-weights-fp32-io",
        "sha256": digest,
        "sizeBytes": fp16_path.stat().st_size,
        "maxLogitDiffVsPyTorch": max_diff,
        "historySlots": history_slots,
        "includeTimeInfoBaked": include_time_info,
        "squareOrder": "a1_to_h8",
        "pieceChannels": ["P", "N", "B", "R", "Q", "K", "p", "n", "b", "r", "q", "k"],
        "eloDtype": "float32",
        "eloScale": 1,
        "eloOffset": 0,
        "inputs": {
            "tokens": "tokens",
            "eloSelf": "elo_self",
            "eloOppo": "elo_oppo",
        },
        "outputs": {
            "policy": "logits_move",
            "value": "logits_value",
        },
        "policySize": int(ort_out[0].shape[-1]),
        "moves": moves,
    }
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")

    print("\nExport complete!")
    print(f"  ONNX file    : {fp16_path} ({size_mb:.2f} MB)")
    print(f"  Meta file    : {meta_path}")
    print(f"  SHA-256      : {digest}")
    print(f"  Max diff     : {max_diff:.6f}")
    print(f"  Startpos top5: {top5}")


if __name__ == "__main__":
    main()
