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
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.6',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });

  if (styleId === 'relentless') {
    svg.append(svgEl('path', {
      d: 'M8.7 1.8c.2 2-1.1 3.3-1.1 4.7 0 .9.6 1.5 1.4 1.5.9 0 1.5-.8 1.5-1.8 1.5 1.2 2.5 2.9 2.5 4.8A5 5 0 0 1 3 11c0-2.5 1.9-4.3 3.5-5.9.9-.9 1.9-2 2.2-3.3Z',
      fill: 'currentColor',
      'fill-opacity': '0.18'
    }));
  } else if (styleId === 'trickster') {
    svg.append(
      svgEl('path', {
        d: 'M1.6 5.6c2-.8 4.4-.2 6.4 1.2 2-1.4 4.4-2 6.4-1.2l-.6 3.5c-.4 1.9-2 2.8-3.6 2.5-.9-.2-1.6-.8-2.2-1.6-.6.8-1.3 1.4-2.2 1.6-1.6.3-3.2-.6-3.6-2.5l-.6-3.5Z',
        fill: 'currentColor',
        'fill-opacity': '0.18'
      }),
      svgEl('circle', { cx: 5.3, cy: 8.2, r: 1, fill: 'currentColor', stroke: 'none' }),
      svgEl('circle', { cx: 10.7, cy: 8.2, r: 1, fill: 'currentColor', stroke: 'none' })
    );
  } else if (styleId === 'steadfast') {
    svg.append(svgEl('path', {
      d: 'M8 1.8 13.2 4v3.8c0 3.2-2.2 5.4-5.2 6.4-3-1-5.2-3.2-5.2-6.4V4L8 1.8Z',
      fill: 'currentColor',
      'fill-opacity': '0.16'
    }));
  } else if (styleId === 'schemer') {
    svg.append(
      svgEl('path', {
        d: 'M1.6 8s2.4-4 6.4-4 6.4 4 6.4 4-2.4 4-6.4 4-6.4-4-6.4-4Z',
        fill: 'currentColor',
        'fill-opacity': '0.14'
      }),
      svgEl('circle', { cx: 8, cy: 8, r: 1.8, fill: 'currentColor', stroke: 'none' })
    );
  }
  return svg;
}

function appendPieceEmblemNodes(parent, pieceIcon) {
  if (pieceIcon === 'p') {
    parent.append(
      svgEl('circle', { cx: 12, cy: 7.4, r: 3, fill: 'currentColor', 'fill-opacity': '0.18' }),
      svgEl('path', { d: 'M9 12.2h6M8 19.2h8l-1.4-7H9.4L8 19.2Z', fill: 'currentColor', 'fill-opacity': '0.16' }),
      svgEl('path', { d: 'M6.5 20.5h11' })
    );
  } else if (pieceIcon === 'n') {
    parent.append(
      svgEl('path', {
        d: 'M7.5 20.5h9M8.5 18.5h7l-.7-3c1.6-1.2 2.5-3 2.5-5.2 0-2.8-1.9-4.7-4.7-5L11.2 4l-1.1 1.9C8 6.8 6.6 8.5 6.6 10.5c0 1.2.7 2 1.8 2 .9 0 1.6-.5 2.2-1.1l.4 1.5c-1.4 1-2.2 2.6-2.5 5.6Z',
        fill: 'currentColor',
        'fill-opacity': '0.17'
      })
    );
  } else if (pieceIcon === 'ambush') {
    parent.append(
      svgEl('path', { d: 'M6 5h12M6 19h12' }),
      svgEl('path', { d: 'M8 5v3.4c0 1.3.7 2.4 1.8 3.1L12 12.8l2.2-1.3c1.1-.7 1.8-1.8 1.8-3.1V5', fill: 'currentColor', 'fill-opacity': '0.16' }),
      svgEl('path', { d: 'M16 19v-3.4c0-1.3-.7-2.4-1.8-3.1L12 11.2l-2.2 1.3c-1.1.7-1.8 1.8-1.8 3.1V19', fill: 'currentColor', 'fill-opacity': '0.2' })
    );
  } else if (pieceIcon === 'b') {
    parent.append(
      svgEl('circle', { cx: 12, cy: 4.5, r: 1.3, fill: 'currentColor' }),
      svgEl('path', { d: 'M12 6.2c-2.8 1.8-4.2 4.3-4.2 7.1 0 1.4.6 2.5 1.5 3.2h5.4c.9-.7 1.5-1.8 1.5-3.2 0-2.8-1.4-5.3-4.2-7.1Z', fill: 'currentColor', 'fill-opacity': '0.17' }),
      svgEl('path', { d: 'M10.4 10.8h3.2M12 9.2v3.2M7.5 19.5h9' })
    );
  } else if (pieceIcon === 'r') {
    parent.append(
      svgEl('path', { d: 'M7 5.5v3h2.2v-3h1.8v3h2v-3h1.8v3H17v-3' }),
      svgEl('path', { d: 'M7 8.5h10l-1 2.2v6.3l1.3 2.5H6.7L8 17v-6.3L7 8.5Z', fill: 'currentColor', 'fill-opacity': '0.17' }),
      svgEl('path', { d: 'M6 20.5h12' })
    );
  } else if (pieceIcon === 'q') {
    parent.append(
      svgEl('path', { d: 'M5 8.5 8 15h8l3-6.5-4 3-3-5-3 5-4-3Z', fill: 'currentColor', 'fill-opacity': '0.18' }),
      svgEl('path', { d: 'M7.5 17.5h9M6.5 20h11' }),
      svgEl('circle', { cx: 12, cy: 4.6, r: 1, fill: 'currentColor', stroke: 'none' })
    );
  } else if (pieceIcon === 'king') {
    parent.append(
      svgEl('path', { d: 'M12 3.5v4.2M10 5.4h4' }),
      svgEl('path', { d: 'M6.5 10.5c0-1.6 1.3-2.6 2.9-2.6 1.1 0 2 .5 2.6 1.4.6-.9 1.5-1.4 2.6-1.4 1.6 0 2.9 1 2.9 2.6 0 2-1.2 4.2-2.2 6H8.7c-1-1.8-2.2-4-2.2-6Z', fill: 'currentColor', 'fill-opacity': '0.16' }),
      svgEl('path', { d: 'M7 19.5h10' })
    );
  } else {
    parent.append(
      svgEl('path', { d: 'M12 3.2 9.2 6.8 5.2 5.8l2 8.4h9.6l2-8.4-4 1L12 3.2Z', fill: 'currentColor', 'fill-opacity': '0.2' }),
      svgEl('path', { d: 'M7.2 17.2h9.6M6 20h12' }),
      svgEl('path', { d: 'M12 8.5v4.5M10 10.8h4' })
    );
  }
}

export function createPieceEmblemSvg(pieceIcon) {
  const g = svgEl('g', {
    class: 'crypt-node-emblem',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.7',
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
    'stroke-width': '1.65',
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
  svg.append(
    svgEl('path', { d: 'M5 2h14' }),
    svgEl('path', { d: 'M5 22h14' }),
    svgEl('path', { d: 'M6 2v4.5a6 6 0 0 0 4 5.5 6 6 0 0 0-4 5.5V22' }),
    svgEl('path', { d: 'M18 2v4.5a6 6 0 0 1-4 5.5 6 6 0 0 1 4 5.5V22' })
  );
  return svg;
}

export function appendHourglassIcon20(svg) {
  svg.append(
    svgEl('path', { d: 'M5.5 3h9M5.5 17h9' }),
    svgEl('path', { d: 'M6.8 3v2.8c0 1.4.8 2.6 2 3.3L10 10l1.2-.9c1.2-.7 2-1.9 2-3.3V3', fill: 'currentColor', 'fill-opacity': '0.16' }),
    svgEl('path', { d: 'M13.2 17v-2.8c0-1.4-.8-2.6-2-3.3L10 10l-1.2.9c-1.2.7-2 1.9-2 3.3V17', fill: 'currentColor', 'fill-opacity': '0.24' })
  );
}
