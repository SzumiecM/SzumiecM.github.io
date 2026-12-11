#!/usr/bin/env node
/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Souls Chess — FIDE Perft Verification Suite for ./chess.js
 * Dev-only host check (never shipped to or loaded by the browser).
 *
 * Run on your host machine:
 *   node souls-chess/tools/perft_check.mjs
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Load pure browser ESM ../chess.js in Node without adding a package.json to the static repo
const chessPath = resolve(dirname(fileURLToPath(import.meta.url)), '../chess.js');
const chessMod = await import(
  `data:text/javascript;base64,${Buffer.from(readFileSync(chessPath, 'utf8')).toString('base64')}`
);
const { Chess, START_FEN } = chessMod;

function perft(chess, depth) {
  const moves = chess.legalMoves();
  if (depth === 1) return moves.length;
  let nodes = 0;
  for (const m of moves) {
    chess.move(m.uci);
    nodes += perft(chess, depth - 1);
    chess.undo();
  }
  return nodes;
}

const SUITE = [
  {
    name: 'Startpos (depth 4)',
    fen: START_FEN,
    depth: 4,
    expected: 197281
  },
  {
    name: 'Kiwipete — EP, promotions, castling (depth 3)',
    fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    depth: 3,
    expected: 97862
  },
  {
    name: 'Position 3 — horizontal EP pins (depth 4)',
    fen: '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
    depth: 4,
    expected: 43238
  },
  {
    name: 'Position 4 — promotions, checks, castling (depth 3)',
    fen: 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',
    depth: 3,
    expected: 9467
  },
  {
    name: 'Position 5 — promotion into check (depth 3)',
    fen: 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
    depth: 3,
    expected: 62379
  }
];

let failed = 0;
const t0 = performance.now();

for (const test of SUITE) {
  const chess = new Chess(test.fen);
  const start = performance.now();
  const actual = perft(chess, test.depth);
  const ms = (performance.now() - start).toFixed(0);
  const fenRestored = chess.fen() === test.fen;
  const pass = actual === test.expected && fenRestored;

  if (!pass) failed++;
  console.log(
    `${pass ? 'PASS' : 'FAIL'}  ${test.name}: ${actual} (expected ${test.expected}, fenRestored=${fenRestored}, ${ms}ms)`
  );
}

console.log(`\nFinished in ${(performance.now() - t0).toFixed(0)}ms — ${failed === 0 ? 'ALL PASSED' : `${failed} FAILED`}`);
process.exitCode = failed === 0 ? 0 : 1;
