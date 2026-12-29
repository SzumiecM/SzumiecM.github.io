/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Shared Zero-Side-Effect UI, SVG & SAN Helpers
 */

export const SVG_NS = 'http://www.w3.org/2000/svg';

export function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

export function normalizeSan(token) {
  return String(token || '')
    .trim()
    .replace(/0-0-0/g, 'O-O-O')
    .replace(/0-0/g, 'O-O')
    .replace(/[+#!?]+$/g, '');
}

/**
 * Bind backdrop click dismissal on a native `<dialog>` with a `pointerdown`
 * target guard so dragging text/controls onto the backdrop never closes it.
 */
export function bindDialogDismiss(dialogEl, onDismiss) {
  let backdropPointerDown = false;
  if (dialogEl && typeof onDismiss === 'function') {
    dialogEl.addEventListener('pointerdown', (e) => {
      backdropPointerDown = e.target === dialogEl;
    });
    dialogEl.addEventListener('click', (e) => {
      const wasBackdropDown = backdropPointerDown;
      backdropPointerDown = false;
      if (e.target === dialogEl && wasBackdropDown) {
        onDismiss(e);
      }
    });
  }
  return {
    reset() {
      backdropPointerDown = false;
    }
  };
}

export function createStyleIconSvg(styleId) {
  const svg = svgEl('svg', {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2.1',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });

  if (styleId === 'relentless') {
    svg.append(svgEl('path', {
      d: 'M12 10.941c2.333 -3.308 .167 -7.823 -1 -8.941c0 3.395 -2.235 5.299 -3.667 6.706c-1.43 1.408 -2.333 3.294 -2.333 5.588c0 3.704 3.134 6.706 7 6.706c3.866 0 7 -3.002 7 -6.706c0 -1.712 -1.232 -4.403 -2.333 -5.588c-2.084 3.353 -3.257 3.353 -4.667 2.235'
    }));
  } else if (styleId === 'trickster') {
    svg.append(
      svgEl('path', { d: 'M5 17.5a1.5 1.5 0 0 1 1.5 -1.5h11a1.5 1.5 0 0 1 1.5 1.5a1.5 1.5 0 0 1 -1.5 1.5h-11a1.5 1.5 0 0 1 -1.5 -1.5' }),
      svgEl('path', { d: 'M12 16q -2.5 -8 -6 -8q -2.5 0 -3 2c2.953 .31 3.308 3.33 4 6' }),
      svgEl('path', { d: 'M12 16q 2.5 -8 6 -8q 2.5 0 3 2c-2.953 .31 -3.308 3.33 -4 6' }),
      svgEl('path', { d: 'M9 9.5q 2 -3.5 3 -3.5t 3 3.5' })
    );
  } else if (styleId === 'steadfast') {
    svg.append(svgEl('path', {
      d: 'M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1 -8.5 15a12 12 0 0 1 -8.5 -15a12 12 0 0 0 8.5 -3'
    }));
  } else if (styleId === 'schemer') {
    svg.append(
      svgEl('path', { d: 'M8 16l2 -6l6 -2l-2 6l-6 2' }),
      svgEl('path', { d: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0' }),
      svgEl('path', { d: 'M12 3l0 2' }),
      svgEl('path', { d: 'M12 19l0 2' }),
      svgEl('path', { d: 'M3 12l2 0' }),
      svgEl('path', { d: 'M19 12l2 0' })
    );
  }
  return svg;
}

/**
 * Upstream Wikimedia Cburnett Staunton piece silhouettes (45x45 coordinate
 * system, adapted from board.js under GPL-2.0-or-later / GPL-3.0) scaled into
 * a 24x24 emblem box, plus Tabler hourglass ('ambush') and crown ('lord').
 */
function appendPieceEmblemNodes(parent, pieceIcon) {
  if (pieceIcon === 'ambush') {
    appendHourglassIcon24(parent);
    return;
  }
  if (pieceIcon === 'lord') {
    parent.append(
      svgEl('path', {
        d: 'M12 6l4 6l5 -4l-2 10h-14l-2 -10l5 4l4 -6',
        fill: 'currentColor',
        'fill-opacity': '0.18'
      })
    );
    return;
  }

  const g = svgEl('g', {
    transform: 'translate(0.75 0.75) scale(0.5)',
    fill: 'currentColor',
    'fill-opacity': '0.18',
    stroke: 'currentColor',
    'stroke-width': '2.9',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round'
  });

  if (pieceIcon === 'p') {
    g.append(
      svgEl('path', {
        d: 'M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z'
      })
    );
  } else if (pieceIcon === 'n') {
    g.append(
      svgEl('path', { d: 'M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21' }),
      svgEl('path', { d: 'M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3' }),
      svgEl('circle', { cx: 14.5, cy: 15.5, r: 1.2, fill: 'currentColor', 'fill-opacity': '1', stroke: 'none' })
    );
  } else if (pieceIcon === 'b') {
    g.append(
      svgEl('path', { d: 'M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z' }),
      svgEl('path', { d: 'M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z' }),
      svgEl('circle', { cx: 22.5, cy: 8, r: 2.5 }),
      svgEl('path', { d: 'M17.5 26h10M22.5 15.5v5M20 18h5', fill: 'none' })
    );
  } else if (pieceIcon === 'r') {
    g.append(
      svgEl('path', { d: 'M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5' }),
      svgEl('path', { d: 'M34 14l-3 3H14l-3-3' }),
      svgEl('path', { d: 'M31 17v12.5H14V17' }),
      svgEl('path', { d: 'M31 29.5l1.5 2.5h-20l1.5-2.5' }),
      svgEl('path', { d: 'M11 14h23', fill: 'none' })
    );
  } else if (pieceIcon === 'q') {
    g.append(
      svgEl('circle', { cx: 6, cy: 12, r: 2.4 }),
      svgEl('circle', { cx: 14, cy: 9, r: 2.4 }),
      svgEl('circle', { cx: 22.5, cy: 8, r: 2.4 }),
      svgEl('circle', { cx: 31, cy: 9, r: 2.4 }),
      svgEl('circle', { cx: 39, cy: 12, r: 2.4 }),
      svgEl('path', { d: 'M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z' }),
      svgEl('path', { d: 'M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z' })
    );
  } else {
    // 'k' | 'king' — Cburnett King silhouette
    g.append(
      svgEl('path', { d: 'M22.5 11.63V6M20 8h5', fill: 'none' }),
      svgEl('path', { d: 'M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5' }),
      svgEl('path', { d: 'M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z' }),
      svgEl('path', { d: 'M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0', fill: 'none' })
    );
  }
  parent.append(g);
}

export function createPieceEmblemSvg(pieceIcon) {
  const g = svgEl('g', {
    class: 'crypt-node-emblem',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.85',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    transform: 'translate(-12 -12)'
  });
  appendPieceEmblemNodes(g, pieceIcon);
  return g;
}

export function createBossIconSvg(elo) {
  const svg = svgEl('svg', {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.85',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });
  const icon = elo <= 600 ? 'p'
    : elo <= 800 ? 'n'
      : elo <= 1000 ? 'b'
        : elo <= 1200 ? 'r'
          : elo <= 1500 ? 'q'
            : elo <= 1800 ? 'king'
              : 'lord';
  appendPieceEmblemNodes(svg, icon);
  return svg;
}

export function createLockSvg(className = 'grimoire-lock-icon') {
  const svg = svgEl('svg', {
    class: className,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });
  svg.append(
    svgEl('path', { d: 'M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6' }),
    svgEl('path', { d: 'M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0' }),
    svgEl('path', { d: 'M8 11v-4a4 4 0 1 1 8 0v4' })
  );
  return svg;
}

export function appendHourglassIcon24(svg) {
  svg.append(
    svgEl('path', { d: 'M6.5 7h11' }),
    svgEl('path', { d: 'M6.5 17h11' }),
    svgEl('path', { d: 'M6 20v-2a6 6 0 1 1 12 0v2a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1' }),
    svgEl('path', { d: 'M6 4v2a6 6 0 1 0 12 0v-2a1 1 0 0 0 -1 -1h-10a1 1 0 0 0 -1 1' })
  );
}

export function createHourglassSvg(className = 'tutorial-btn-icon') {
  const svg = svgEl('svg', {
    class: className,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });
  appendHourglassIcon24(svg);
  return svg;
}
