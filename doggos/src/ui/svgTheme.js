/**
 * Doggos — Procedural In-House SVG Theme
 *  - Standing (90° vertical) squeezed Bones & Fishies for dense Bus-Fever stacking
 *  - 8 Vivid Breeds (5 Dogs eating Bones + 3 Cats eating Fish) with unmistakable silhouettes
 *  - Crisp mini-bone / mini-fish tile tags & large, always-readable directional arrows
 */

export const SVG_NS = 'http://www.w3.org/2000/svg';

export const PALETTES = {
  default: [
    // 0: Corgi (Dog -> Bone) — Sunny Gold
    { name: 'Corgi', species: 'dog', emblem: 'circle', fill: '#facc15', soft: '#fef9c3', deep: '#854d0e', collar: '#fef08a', ink: '#1c1502', earInner: '#fef9c3' },
    // 1: Husky (Dog -> Bone) — Ice Sky Blue
    { name: 'Husky', species: 'dog', emblem: 'diamond', fill: '#38bdf8', soft: '#e0f2fe', deep: '#075985', collar: '#bae6fd', ink: '#061926', earInner: '#e0f2fe' },
    // 2: Poodle (Dog -> Bone) — Hot Berry Rose
    { name: 'Poodle', species: 'dog', emblem: 'triangle', fill: '#f43f5e', soft: '#ffe4e6', deep: '#881337', collar: '#fecdd3', ink: '#290610', earInner: '#ffe4e6' },
    // 3: Beagle (Dog -> Bone) — Meadow Lime
    { name: 'Beagle', species: 'dog', emblem: 'square', fill: '#4ade80', soft: '#dcfce7', deep: '#166534', collar: '#bbf7d0', ink: '#052010', earInner: '#bbf7d0' },
    // 4: Violet Cat (Cat -> Fish!) — Royal Purple
    { name: 'Violet Cat', species: 'cat', emblem: 'cross', fill: '#a855f7', soft: '#f3e8ff', deep: '#581c87', collar: '#e9d5ff', ink: '#1c0830', earInner: '#f9a8d4' },
    // 5: Dalmatian (Dog -> Bone) — Snow White + Crimson Collar + Spots
    { name: 'Dalmatian', species: 'dog', emblem: 'star', fill: '#f8fafc', soft: '#ffffff', deep: '#334155', collar: '#ef4444', ink: '#0f172a', earInner: '#cbd5e1', spots: '#1e293b' },
    // 6: Ginger Cat (Cat -> Fish!) — Tangerine Orange
    { name: 'Ginger Cat', species: 'cat', emblem: 'ring', fill: '#fb923c', soft: '#ffedd5', deep: '#9a3412', collar: '#fed7aa', ink: '#240d02', earInner: '#fbcfe8' },
    // 7: Teal Cat (Cat -> Fish!) — Deep Teal Cyan
    { name: 'Teal Cat', species: 'cat', emblem: 'hex', fill: '#14b8a6', soft: '#ccfbf1', deep: '#115e59', collar: '#99f6e4', ink: '#042220', earInner: '#f9a8d4' },
  ],
  highContrast: [
    { name: 'Corgi', species: 'dog', emblem: 'circle', fill: '#F0E442', soft: '#FEFCE8', deep: '#854D0E', collar: '#FEF9C3', ink: '#1A1600', earInner: '#FEFCE8' },
    { name: 'Husky', species: 'dog', emblem: 'diamond', fill: '#56B4E9', soft: '#E3F5FF', deep: '#0A4F78', collar: '#E0F2FE', ink: '#041824', earInner: '#E3F5FF' },
    { name: 'Poodle', species: 'dog', emblem: 'triangle', fill: '#EC4899', soft: '#FCE7F3', deep: '#831843', collar: '#FBCFE8', ink: '#260615', earInner: '#FCE7F3' },
    { name: 'Beagle', species: 'dog', emblem: 'square', fill: '#009E73', soft: '#CCFBF1', deep: '#004D38', collar: '#A7F3D0', ink: '#021C15', earInner: '#CCFBF1' },
    { name: 'Violet Cat', species: 'cat', emblem: 'cross', fill: '#A78BFA', soft: '#EDE9FE', deep: '#4C1D95', collar: '#DDD6FE', ink: '#180833', earInner: '#F9A8D4' },
    { name: 'Dalmatian', species: 'dog', emblem: 'star', fill: '#F8FAFC', soft: '#FFFFFF', deep: '#1E293B', collar: '#D55E00', ink: '#0F172A', earInner: '#CBD5E1', spots: '#0F172A' },
    { name: 'Ginger Cat', species: 'cat', emblem: 'ring', fill: '#E69F00', soft: '#FFF0C2', deep: '#7A4F00', collar: '#FDE68A', ink: '#1A1000', earInner: '#FBCFE8' },
    { name: 'Teal Cat', species: 'cat', emblem: 'hex', fill: '#2DD4BF', soft: '#CCFBF1', deep: '#115E59', collar: '#99F6E4', ink: '#042220', earInner: '#F9A8D4' },
  ],
};

export function getBreedStyle(colorId, paletteName = 'default') {
  const pal = PALETTES[paletteName] || PALETTES.default;
  return pal[((colorId % pal.length) + pal.length) % pal.length];
}

export function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) el.setAttribute(k, String(v));
  }
  return el;
}

export function createEmblemNode(emblem, fill = '#0f172a', stroke = 'none', scale = 1) {
  const g = svgEl('g', scale !== 1 ? { transform: `scale(${scale})` } : {});
  const common = { fill, stroke, 'stroke-width': stroke !== 'none' ? '0.85' : '0' };

  switch (emblem) {
    case 'circle':
      g.appendChild(svgEl('circle', { cx: 0, cy: 0, r: 3.0, ...common }));
      break;
    case 'diamond':
      g.appendChild(svgEl('polygon', { points: '0,-3.8 3.8,0 0,3.8 -3.8,0', ...common }));
      break;
    case 'triangle':
      g.appendChild(svgEl('polygon', { points: '0,-3.6 3.6,3.0 -3.6,3.0', ...common }));
      break;
    case 'square':
      g.appendChild(svgEl('rect', { x: -2.8, y: -2.8, width: 5.6, height: 5.6, rx: 0.9, ...common }));
      break;
    case 'cross':
      g.appendChild(svgEl('path', {
        d: 'M-3.1,-1.1 H-1.1 V-3.1 H1.1 V-1.1 H3.1 V1.1 H1.1 V3.1 H-1.1 V1.1 H-3.1 Z',
        ...common,
      }));
      break;
    case 'ring':
      g.appendChild(svgEl('circle', { cx: 0, cy: 0, r: 2.8, fill: 'none', stroke: fill, 'stroke-width': 1.6 }));
      break;
    case 'hex':
      g.appendChild(svgEl('polygon', { points: '0,-3.6 3.1,-1.8 3.1,1.8 0,3.6 -3.1,1.8 -3.1,-1.8', ...common }));
      break;
    case 'star':
    default:
      g.appendChild(svgEl('polygon', {
        points: '0,-4.0 1.15,-1.15 4.0,0 1.15,1.15 0,4.0 -1.15,1.15 -4.0,0 -1.15,-1.15',
        ...common,
      }));
      break;
  }
  return g;
}

/**
 * Tiny unmistakable mini-Bone or mini-Fish corner badge for pet tiles so Dogs vs Cats read in 0.05s!
 */
export function createMiniFoodBadge(species, accentColor) {
  const g = svgEl('g');
  g.appendChild(svgEl('circle', { cx: 0, cy: 0, r: 6.4, fill: '#0b101b', stroke: accentColor, 'stroke-width': 1.1 }));
  if (species === 'cat') {
    // Mini crisp Fish silhouette
    g.appendChild(svgEl('polygon', { points: '-1.5,0 -4.8,-2.8 -3.8,0 -4.8,2.8', fill: accentColor }));
    g.appendChild(svgEl('ellipse', { cx: 1.4, cy: 0, rx: 3.4, ry: 2.4, fill: accentColor }));
    g.appendChild(svgEl('circle', { cx: 3.2, cy: -0.5, r: 0.75, fill: '#0b101b' }));
  } else {
    // Mini crisp Bone silhouette
    g.appendChild(svgEl('circle', { cx: -3.0, cy: -1.4, r: 1.5, fill: '#f8fafc' }));
    g.appendChild(svgEl('circle', { cx: -3.0, cy: 1.4, r: 1.5, fill: '#f8fafc' }));
    g.appendChild(svgEl('circle', { cx: 3.0, cy: -1.4, r: 1.5, fill: '#f8fafc' }));
    g.appendChild(svgEl('circle', { cx: 3.0, cy: 1.4, r: 1.5, fill: '#f8fafc' }));
    g.appendChild(svgEl('rect', { x: -3.0, y: -1.3, width: 6.0, height: 2.6, fill: '#f8fafc' }));
  }
  return g;
}

/**
 * Distinct Dog vs. Cat geometric SVG portraits:
 *  - CATS: Tall sharp triangular ears, sleek angular face, glowing golden slit eyes, bold bright-white whiskers, pink triangle nose!
 *  - DOGS: Broad round muzzle, big black button nose, happy red tongue, fluffy/floppy dog ears!
 */
export function createDogPortrait(colorId, paletteName = 'default', isBoss = false) {
  const st = getBreedStyle(colorId, paletteName);
  const g = svgEl('g', { class: st.species === 'cat' ? 'pet-portrait cat' : 'pet-portrait dog' });

  if (st.species === 'cat') {
    // Sharp tall triangular Cat ears (unmistakably taller & pointier than dogs!)
    g.appendChild(svgEl('polygon', { points: '-12,-2 -15,-20 -1.5,-10', fill: st.fill, stroke: st.deep, 'stroke-width': 1.4, 'stroke-linejoin': 'round' }));
    g.appendChild(svgEl('polygon', { points: '12,-2 15,-20 1.5,-10', fill: st.fill, stroke: st.deep, 'stroke-width': 1.4, 'stroke-linejoin': 'round' }));
    g.appendChild(svgEl('polygon', { points: '-10.5,-5 -12.5,-15.5 -4.5,-9.5', fill: '#f9a8d4' }));
    g.appendChild(svgEl('polygon', { points: '10.5,-5 12.5,-15.5 4.5,-9.5', fill: '#f9a8d4' }));

    // Sleek cat face (slightly wider cheeks, tapered chin!)
    const s = isBoss ? 1.12 : 1;
    g.appendChild(svgEl('path', {
      d: `M ${(-12.5 * s).toFixed(1)},${(-2 * s).toFixed(1)} Q ${(-13 * s).toFixed(1)},${(-11 * s).toFixed(1)} 0,${(-10.5 * s).toFixed(1)} Q ${(13 * s).toFixed(1)},${(-11 * s).toFixed(1)} ${(12.5 * s).toFixed(1)},${(-2 * s).toFixed(1)} Q ${(12 * s).toFixed(1)},${(9 * s).toFixed(1)} 0,${(12 * s).toFixed(1)} Q ${(-12 * s).toFixed(1)},${(9 * s).toFixed(1)} ${(-12.5 * s).toFixed(1)},${(-2 * s).toFixed(1)} Z`,
      fill: st.fill,
      stroke: st.deep,
      'stroke-width': 1.4,
    }));

    // Tabby M-stripes on forehead
    g.appendChild(svgEl('path', {
      d: 'M-4,-9 L-3,-4.5 M0,-9.8 L0,-4 M4,-9 L3,-4.5',
      stroke: st.deep,
      'stroke-width': 1.6,
      'stroke-linecap': 'round',
      opacity: colorId === 6 ? 0.95 : 0.55,
    }));

    // Bold bright-white Cat Whiskers extending wide!
    g.appendChild(svgEl('path', {
      d: 'M-8.5,1.5 L-18,-0.5 M-8.5,4 L-18.5,4.3 M-8,6.5 L-17,8.8 M8.5,1.5 L18,-0.5 M8.5,4 L18.5,4.3 M8,6.5 L17,8.8',
      stroke: '#ffffff',
      'stroke-width': 1.45,
      'stroke-linecap': 'round',
    }));

    // Glowing golden almond Cat Eyes with sharp vertical slit pupils!
    g.appendChild(svgEl('ellipse', { cx: -5.0, cy: -0.8, rx: 3.1, ry: 2.5, fill: '#fef08a', stroke: '#0f172a', 'stroke-width': 1 }));
    g.appendChild(svgEl('ellipse', { cx: 5.0, cy: -0.8, rx: 3.1, ry: 2.5, fill: '#fef08a', stroke: '#0f172a', 'stroke-width': 1 }));
    g.appendChild(svgEl('ellipse', { cx: -5.0, cy: -0.8, rx: 0.95, ry: 2.1, fill: '#0f172a' }));
    g.appendChild(svgEl('ellipse', { cx: 5.0, cy: -0.8, rx: 0.95, ry: 2.1, fill: '#0f172a' }));

    // Tiny pink triangle cat nose & crisp ":3" mouth
    g.appendChild(svgEl('polygon', { points: '-2.4,2.4 2.4,2.4 0,5.0', fill: '#fb7185' }));
    g.appendChild(svgEl('path', {
      d: 'M-4.6,6.6 Q-2.2,9.2 0,6.4 Q2.2,9.2 4.6,6.6',
      fill: 'none',
      stroke: '#0f172a',
      'stroke-width': 1.5,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }));
  } else {
    // DOG BREEDS — Cozy rounded ears + prominent pale snout + big dark nose + happy pink tongue!
    if (colorId === 0) {
      // Corgi rounded floppy-tipped ears
      g.appendChild(svgEl('ellipse', { cx: -11, cy: -11, rx: 5, ry: 8.5, transform: 'rotate(-20 -11 -11)', fill: st.fill, stroke: st.deep, 'stroke-width': 1.3 }));
      g.appendChild(svgEl('ellipse', { cx: 11, cy: -11, rx: 5, ry: 8.5, transform: 'rotate(20 11 -11)', fill: st.fill, stroke: st.deep, 'stroke-width': 1.3 }));
      g.appendChild(svgEl('ellipse', { cx: -11, cy: -10.5, rx: 2.6, ry: 5, transform: 'rotate(-20 -11 -10.5)', fill: st.earInner }));
      g.appendChild(svgEl('ellipse', { cx: 11, cy: -10.5, rx: 2.6, ry: 5, transform: 'rotate(20 11 -10.5)', fill: st.earInner }));
    } else if (colorId === 1) {
      // Husky thick fur ears
      g.appendChild(svgEl('path', { d: 'M-12,-4 Q-13,-17 -3,-11 Z', fill: st.deep }));
      g.appendChild(svgEl('path', { d: 'M12,-4 Q13,-17 3,-11 Z', fill: st.deep }));
      g.appendChild(svgEl('path', { d: 'M-10,-6 Q-10.5,-13 -5,-9.5 Z', fill: st.soft }));
      g.appendChild(svgEl('path', { d: 'M10,-6 Q10.5,-13 5,-9.5 Z', fill: st.soft }));
    } else if (colorId === 2) {
      // Poodle fluffy cloud ears + top puff
      g.appendChild(svgEl('circle', { cx: -14, cy: 0, r: 6.0, fill: st.deep }));
      g.appendChild(svgEl('circle', { cx: -13.5, cy: 5.5, r: 4.5, fill: st.deep }));
      g.appendChild(svgEl('circle', { cx: 14, cy: 0, r: 6.0, fill: st.deep }));
      g.appendChild(svgEl('circle', { cx: 13.5, cy: 5.5, r: 4.5, fill: st.deep }));
      g.appendChild(svgEl('circle', { cx: 0, cy: -12.5, r: 6.0, fill: st.soft, stroke: st.deep, 'stroke-width': 1 }));
    } else if (colorId === 3) {
      // Beagle long drooping ears
      g.appendChild(svgEl('ellipse', { cx: -13.5, cy: 4, rx: 5.4, ry: 10.5, transform: 'rotate(10 -13.5 4)', fill: st.deep }));
      g.appendChild(svgEl('ellipse', { cx: 13.5, cy: 4, rx: 5.4, ry: 10.5, transform: 'rotate(-10 13.5 4)', fill: st.deep }));
    } else {
      // Dalmatian spotted floppy ears
      g.appendChild(svgEl('ellipse', { cx: -13.5, cy: 2.5, rx: 5.2, ry: 9.5, transform: 'rotate(14 -13.5 2.5)', fill: st.spots || '#1e293b' }));
      g.appendChild(svgEl('ellipse', { cx: 13.5, cy: 2.5, rx: 5.2, ry: 9.5, transform: 'rotate(-14 13.5 2.5)', fill: st.spots || '#1e293b' }));
    }

    // Round chunky Dog head
    g.appendChild(svgEl('ellipse', {
      cx: 0,
      cy: 0.5,
      rx: isBoss ? 14.0 : 12.6,
      ry: isBoss ? 12.6 : 11.4,
      fill: st.fill,
      stroke: st.deep,
      'stroke-width': 1.4,
    }));

    // Prominent big pale Dog snout/muzzle!
    g.appendChild(svgEl('ellipse', { cx: 0, cy: 5.4, rx: 8.6, ry: 6.0, fill: st.soft }));
    if (colorId === 1) {
      g.appendChild(svgEl('path', { d: 'M-9,-1 Q-5,-7 0,-3 Q5,-7 9,-1 Q9,8 0,11 Q-9,8 -9,-1 Z', fill: st.soft }));
    } else if (colorId === 3) {
      g.appendChild(svgEl('rect', { x: -2.2, y: -8, width: 4.4, height: 10, rx: 2, fill: st.soft }));
    } else if (colorId === 5) {
      g.appendChild(svgEl('circle', { cx: -6.5, cy: -4.5, r: 2.5, fill: st.spots || '#1e293b' }));
      g.appendChild(svgEl('circle', { cx: 7, cy: -2.5, r: 1.9, fill: st.spots || '#1e293b' }));
      g.appendChild(svgEl('circle', { cx: 4, cy: -7.5, r: 1.5, fill: st.spots || '#1e293b' }));
      g.appendChild(svgEl('rect', { x: -8, y: 10, width: 16, height: 3.2, rx: 1.6, fill: st.collar }));
    }

    // Round puppy eyes
    g.appendChild(svgEl('circle', { cx: -4.8, cy: -1.5, r: 2.3, fill: '#0f172a' }));
    g.appendChild(svgEl('circle', { cx: 4.8, cy: -1.5, r: 2.3, fill: '#0f172a' }));
    g.appendChild(svgEl('circle', { cx: -5.5, cy: -2.2, r: 0.85, fill: '#ffffff' }));
    g.appendChild(svgEl('circle', { cx: 4.1, cy: -2.2, r: 0.85, fill: '#ffffff' }));

    // Big glossy Dog nose + happy dangling pink tongue!
    g.appendChild(svgEl('ellipse', { cx: 0, cy: 3.2, rx: 3.4, ry: 2.3, fill: '#0f172a' }));
    g.appendChild(svgEl('ellipse', { cx: -1.0, cy: 2.5, rx: 1.0, ry: 0.6, fill: '#ffffff', opacity: 0.55 }));
    g.appendChild(svgEl('path', { d: 'M-3.4,6.4 Q0,9.0 3.4,6.4', fill: 'none', stroke: '#0f172a', 'stroke-width': 1.4, 'stroke-linecap': 'round' }));
    g.appendChild(svgEl('path', { d: 'M-2.2,7.2 Q0,12.2 2.2,7.2 Z', fill: '#f43f5e', stroke: '#9f1239', 'stroke-width': 0.6 }));
  }

  // Boss Golden Crown!
  if (isBoss) {
    const crown = svgEl('g', { transform: 'translate(0, -16.5)' });
    crown.appendChild(svgEl('path', {
      d: 'M-8.5,4 L-10,-3.5 L-4,0.5 L0,-6 L4,0.5 L10,-3.5 L8.5,4 Z',
      fill: '#fbbf24',
      stroke: '#92400e',
      'stroke-width': 1.15,
      'stroke-linejoin': 'round',
    }));
    crown.appendChild(svgEl('circle', { cx: 0, cy: 1.2, r: 1.4, fill: '#ef4444' }));
    g.appendChild(crown);
  }

  return g;
}

/**
 * STANDING (90° VERTICAL) SQUEEZED SNACKS — packs 2x tighter shoulder-to-shoulder!
 *  - Dogs -> Standing Vertical Cartoon Bone (4 bold round knobs top & bottom!)
 *  - Cats -> Standing Nose-Up Plump Fishie (teardrop head + V tail!)
 */
export function createTreatSprite(colorId, paletteName = 'default') {
  const st = getBreedStyle(colorId, paletteName);
  const g = svgEl('g', { class: st.species === 'cat' ? 'treat-sprite fish' : 'treat-sprite bone' });

  if (st.species === 'cat') {
    // Standing Nose-Up Plump Fishie (~12px wide x 23px tall)
    // Forked tail fin at bottom
    g.appendChild(svgEl('polygon', {
      points: '0,5.0 -5.6,11.8 0,9.4 5.6,11.8',
      fill: st.fill,
      stroke: '#0b101b',
      'stroke-width': 1.3,
      'stroke-linejoin': 'round',
    }));
    // Side fin
    g.appendChild(svgEl('path', {
      d: 'M-4.8,-1.5 Q-8.4,0.5 -4.6,3.2 Z',
      fill: st.deep,
      stroke: '#0b101b',
      'stroke-width': 1.0,
    }));
    // Plump vertical fish body
    g.appendChild(svgEl('ellipse', {
      cx: 0,
      cy: -2.0,
      rx: 5.5,
      ry: 8.2,
      fill: st.fill,
      stroke: '#0b101b',
      'stroke-width': 1.5,
    }));
    // Cute bright round eye near top nose
    g.appendChild(svgEl('circle', { cx: 1.9, cy: -6.2, r: 1.8, fill: '#ffffff' }));
    g.appendChild(svgEl('circle', { cx: 2.0, cy: -6.6, r: 0.9, fill: '#0f172a' }));
    // Gill arc
    g.appendChild(svgEl('path', { d: 'M-3.0,-3.8 Q0,-2.4 3.0,-3.8', fill: 'none', stroke: st.deep, 'stroke-width': 1.1, 'stroke-linecap': 'round' }));
    // Dual-coded emblem on fish belly
    const emb = createEmblemNode(st.emblem, st.ink, st.soft, 0.56);
    emb.setAttribute('transform', 'translate(0, 1.4) scale(0.56)');
    g.appendChild(emb);
  } else {
    // Standing Vertical 4-Knuckle Cartoon Dog Bone (~12.5px wide x 23px tall)
    const outline = svgEl('g', { fill: '#0b101b' });
    outline.appendChild(svgEl('circle', { cx: -3.2, cy: -7.8, r: 4.5 }));
    outline.appendChild(svgEl('circle', { cx: 3.2, cy: -7.8, r: 4.5 }));
    outline.appendChild(svgEl('circle', { cx: -3.2, cy: 7.8, r: 4.5 }));
    outline.appendChild(svgEl('circle', { cx: 3.2, cy: 7.8, r: 4.5 }));
    outline.appendChild(svgEl('rect', { x: -4.4, y: -7.8, width: 8.8, height: 15.6, rx: 1.6 }));
    g.appendChild(outline);

    const body = svgEl('g', { fill: st.fill });
    body.appendChild(svgEl('circle', { cx: -3.2, cy: -7.8, r: 3.2 }));
    body.appendChild(svgEl('circle', { cx: 3.2, cy: -7.8, r: 3.2 }));
    body.appendChild(svgEl('circle', { cx: -3.2, cy: 7.8, r: 3.2 }));
    body.appendChild(svgEl('circle', { cx: 3.2, cy: 7.8, r: 3.2 }));
    body.appendChild(svgEl('rect', { x: -3.1, y: -7.8, width: 6.2, height: 15.6 }));
    g.appendChild(body);

    // Glossy vertical shine so bone silhouette reads instantly
    g.appendChild(svgEl('circle', { cx: -3.8, cy: -8.5, r: 1.15, fill: '#ffffff', opacity: 0.6 }));
    g.appendChild(svgEl('rect', { x: -2.0, y: -4.8, width: 1.3, height: 9.6, rx: 0.65, fill: '#ffffff', opacity: 0.4 }));
    g.appendChild(createEmblemNode(st.emblem, st.ink, st.soft, 0.56));
  }

  return g;
}

/**
 * LARGE, ZERO-DOUBT DIRECTIONAL ARROWHEAD (stays sharp even on blocked tiles!).
 */
export function createBoldArrow(dir) {
  const rot = dir === 'N' ? 0 : dir === 'E' ? 90 : dir === 'S' ? 180 : 270;
  const g = svgEl('g', { transform: `rotate(${rot})` });
  // Bold high-contrast dark pill backing
  g.appendChild(svgEl('rect', {
    x: -9.5,
    y: -7.2,
    width: 19,
    height: 14.4,
    rx: 7.2,
    fill: '#070a12',
    stroke: 'rgba(255,255,255,0.45)',
    'stroke-width': 1.2,
    class: 'arrow-bg',
  }));
  // Chunky bright filled arrow triangle + stem
  g.appendChild(svgEl('path', {
    d: 'M 0,-4.8 L 6.2,1.2 L 2.4,1.2 L 2.4,4.8 L -2.4,4.8 L -2.4,1.2 L -6.2,1.2 Z',
    fill: '#ffffff',
    class: 'arrow-glyph',
  }));
  return g;
}

/**
 * Procedural Web Audio synthesizer (off-by-default; unlocks cleanly on iOS user gesture).
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (this.enabled) this.unlock();
  }

  unlock() {
    if (!this.enabled) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch (_) {}
  }

  suspend() {
    try {
      if (this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    } catch (_) {}
  }

  _tone(freq, endFreq, dur, type = 'sine', gainPeak = 0.08, delay = 0) {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.015);
    } catch (_) {}
  }

  tap(isCat = false) {
    if (isCat) {
      this._tone(580, 740, 0.08, 'sine', 0.065);
    } else {
      this._tone(340, 490, 0.075, 'triangle', 0.075);
    }
  }

  blocked() {
    this._tone(165, 115, 0.09, 'sawtooth', 0.045);
    this._tone(130, 95, 0.09, 'sawtooth', 0.04, 0.075);
  }

  board(ratio = 0.5) {
    const base = 520 + Math.round(ratio * 280);
    this._tone(base, base * 1.12, 0.075, 'sine', 0.055);
  }

  depart(isBoss = false) {
    const notes = isBoss ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 739.99, 880];
    notes.forEach((f, idx) => this._tone(f, f, 0.14, 'triangle', 0.075, idx * 0.055));
  }

  unlockGate() {
    this._tone(880, 1175, 0.09, 'sine', 0.065, 0);
    this._tone(1318, 1568, 0.13, 'sine', 0.065, 0.07);
  }

  win() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
      this._tone(f, f, 0.18, 'triangle', 0.08, idx * 0.065);
    });
  }

  lose() {
    this._tone(330, 260, 0.16, 'sine', 0.065, 0);
    this._tone(245, 185, 0.24, 'sine', 0.065, 0.14);
  }
}
