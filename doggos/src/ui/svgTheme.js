/**
 * Doggos — Procedural In-House SVG Theme
 *  - 12 Pet Classes from 6 Ultra-Vivid Hues × 2 Species (Dogs -> Bones, Cats -> Fish):
 *      * 0..5: 6 distinct hues (zero overlap in early levels)
 *      * 6..11: Same-Color Dog + Cat pairs for Hard/Extra-Hard visual mastery!
 *  - Standing (90° vertical) squeezed Bones & Fishies for dense Bus-Fever stacking
 *  - Unmistakable Cat vs. Dog silhouettes + distinct Cat-Ear tile path + bold arrows
 */

export const SVG_NS = 'http://www.w3.org/2000/svg';

export const PALETTES = {
  default: [
    // 0..5: 6 razor-sharp distinct hues
    // 0: Gold Corgi (Dog -> Bone)
    { name: 'Gold Corgi', species: 'dog', emblem: 'circle', fill: '#facc15', soft: '#fef9c3', deep: '#854d0e', collar: '#fef08a', ink: '#1c1502', earInner: '#fef9c3', eyeFill: '#0f172a' },
    // 1: Sky Husky (Dog -> Bone)
    { name: 'Sky Husky', species: 'dog', emblem: 'diamond', fill: '#38bdf8', soft: '#e0f2fe', deep: '#075985', collar: '#bae6fd', ink: '#061926', earInner: '#e0f2fe', eyeFill: '#0f172a' },
    // 2: Rose Poodle (Dog -> Bone)
    { name: 'Rose Poodle', species: 'dog', emblem: 'triangle', fill: '#f43f5e', soft: '#ffe4e6', deep: '#881337', collar: '#fecdd3', ink: '#290610', earInner: '#ffe4e6', eyeFill: '#0f172a' },
    // 3: Mint Beagle (Dog -> Bone)
    { name: 'Mint Beagle', species: 'dog', emblem: 'square', fill: '#4ade80', soft: '#dcfce7', deep: '#166534', collar: '#bbf7d0', ink: '#052010', earInner: '#bbf7d0', eyeFill: '#0f172a' },
    // 4: Violet Cat (Cat -> Fish!)
    { name: 'Violet Cat', species: 'cat', emblem: 'cross', fill: '#a855f7', soft: '#f3e8ff', deep: '#581c87', collar: '#e9d5ff', ink: '#1c0830', earInner: '#f9a8d4', eyeFill: '#fef08a', whisker: '#ffffff' },
    // 5: Dalmatian (Dog -> Bone)
    { name: 'Dalmatian', species: 'dog', emblem: 'star', fill: '#f8fafc', soft: '#ffffff', deep: '#334155', collar: '#ef4444', ink: '#0f172a', earInner: '#cbd5e1', spots: '#1e293b', eyeFill: '#0f172a' },

    // 6..11: Same-Color Twin Species (Hard / Extra Hard!)
    // 6: Gold Cat (Cat -> Fish! Same Sunny Gold as Corgi; emerald-mint cat eyes for huge pop!)
    { name: 'Gold Cat', species: 'cat', emblem: 'ring', fill: '#facc15', soft: '#fef9c3', deep: '#854d0e', collar: '#fef08a', ink: '#1c1502', earInner: '#fb7185', eyeFill: '#34d399', whisker: '#ffffff' },
    // 7: Rose Cat (Cat -> Fish! Same Berry Rose as Poodle)
    { name: 'Rose Cat', species: 'cat', emblem: 'hex', fill: '#f43f5e', soft: '#ffe4e6', deep: '#881337', collar: '#fecdd3', ink: '#290610', earInner: '#fbcfe8', eyeFill: '#fef08a', whisker: '#ffffff' },
    // 8: Sky Cat (Cat -> Fish! Same Ice Sky as Husky)
    { name: 'Sky Cat', species: 'cat', emblem: 'chevron', fill: '#38bdf8', soft: '#e0f2fe', deep: '#075985', collar: '#bae6fd', ink: '#061926', earInner: '#f9a8d4', eyeFill: '#fef08a', whisker: '#ffffff' },
    // 9: Violet Pup (Dog -> Bone! Same Royal Purple as Violet Cat)
    { name: 'Violet Pup', species: 'dog', emblem: 'pentagon', fill: '#a855f7', soft: '#f3e8ff', deep: '#581c87', collar: '#e9d5ff', ink: '#1c0830', earInner: '#e9d5ff', eyeFill: '#0f172a' },
    // 10: Mint Cat (Cat -> Fish! Same Meadow Mint as Beagle)
    { name: 'Mint Cat', species: 'cat', emblem: 'bowtie', fill: '#4ade80', soft: '#dcfce7', deep: '#166534', collar: '#bbf7d0', ink: '#052010', earInner: '#f9a8d4', eyeFill: '#fef08a', whisker: '#ffffff' },
    // 11: Snow Cat (Cat -> Fish! Same Snow White as Dalmatian — dark whiskers & sky-blue eyes!)
    { name: 'Snow Cat', species: 'cat', emblem: 'crescent', fill: '#f8fafc', soft: '#ffffff', deep: '#334155', collar: '#38bdf8', ink: '#0f172a', earInner: '#f472b6', eyeFill: '#38bdf8', whisker: '#334155' },
  ],
  highContrast: [
    { name: 'Gold Corgi', species: 'dog', emblem: 'circle', fill: '#F0E442', soft: '#FEFCE8', deep: '#854D0E', collar: '#FEF9C3', ink: '#1A1600', earInner: '#FEFCE8', eyeFill: '#0F172A' },
    { name: 'Sky Husky', species: 'dog', emblem: 'diamond', fill: '#56B4E9', soft: '#E3F5FF', deep: '#0A4F78', collar: '#E0F2FE', ink: '#041824', earInner: '#E3F5FF', eyeFill: '#0F172A' },
    { name: 'Rose Poodle', species: 'dog', emblem: 'triangle', fill: '#EC4899', soft: '#FCE7F3', deep: '#831843', collar: '#FBCFE8', ink: '#260615', earInner: '#FCE7F3', eyeFill: '#0F172A' },
    { name: 'Mint Beagle', species: 'dog', emblem: 'square', fill: '#009E73', soft: '#CCFBF1', deep: '#004D38', collar: '#A7F3D0', ink: '#021C15', earInner: '#CCFBF1', eyeFill: '#0F172A' },
    { name: 'Violet Cat', species: 'cat', emblem: 'cross', fill: '#A78BFA', soft: '#EDE9FE', deep: '#4C1D95', collar: '#DDD6FE', ink: '#180833', earInner: '#F9A8D4', eyeFill: '#FEF08A', whisker: '#FFFFFF' },
    { name: 'Dalmatian', species: 'dog', emblem: 'star', fill: '#F8FAFC', soft: '#FFFFFF', deep: '#1E293B', collar: '#D55E00', ink: '#0F172A', earInner: '#CBD5E1', spots: '#0F172A', eyeFill: '#0F172A' },
    { name: 'Gold Cat', species: 'cat', emblem: 'ring', fill: '#F0E442', soft: '#FEFCE8', deep: '#854D0E', collar: '#FEF9C3', ink: '#1A1600', earInner: '#FB7185', eyeFill: '#009E73', whisker: '#FFFFFF' },
    { name: 'Rose Cat', species: 'cat', emblem: 'hex', fill: '#EC4899', soft: '#FCE7F3', deep: '#831843', collar: '#FBCFE8', ink: '#260615', earInner: '#FBCFE8', eyeFill: '#FEF08A', whisker: '#FFFFFF' },
    { name: 'Sky Cat', species: 'cat', emblem: 'chevron', fill: '#56B4E9', soft: '#E3F5FF', deep: '#0A4F78', collar: '#E0F2FE', ink: '#041824', earInner: '#F9A8D4', eyeFill: '#FEF08A', whisker: '#FFFFFF' },
    { name: 'Violet Pup', species: 'dog', emblem: 'pentagon', fill: '#A78BFA', soft: '#EDE9FE', deep: '#4C1D95', collar: '#DDD6FE', ink: '#180833', earInner: '#EDE9FE', eyeFill: '#0F172A' },
    { name: 'Mint Cat', species: 'cat', emblem: 'bowtie', fill: '#009E73', soft: '#CCFBF1', deep: '#004D38', collar: '#A7F3D0', ink: '#021C15', earInner: '#F9A8D4', eyeFill: '#FEF08A', whisker: '#FFFFFF' },
    { name: 'Snow Cat', species: 'cat', emblem: 'crescent', fill: '#F8FAFC', soft: '#FFFFFF', deep: '#1E293B', collar: '#56B4E9', ink: '#0F172A', earInner: '#EC4899', eyeFill: '#56B4E9', whisker: '#1E293B' },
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

/**
 * Custom Cat-Ear Notched Tile Card SVG path!
 * Gives every Cat tile two unmistakable pointed ear peaks at the top corners
 * so Cats vs Dogs read instantly even when they share the exact same color.
 */
export function buildCatCardPath(w, h, r) {
  const earW = Math.min(11, Math.max(7.5, w * 0.24));
  const earDip = 3.2;
  const earPeakY = -2.2;
  const br = Math.min(r, w / 3, h / 3);
  return [
    `M 0,${(r * 0.85).toFixed(1)}`,
    `L 1.5,${earPeakY}`,
    `L ${earW.toFixed(1)},${earDip}`,
    `L ${(w - earW).toFixed(1)},${earDip}`,
    `L ${(w - 1.5).toFixed(1)},${earPeakY}`,
    `L ${w},${(r * 0.85).toFixed(1)}`,
    `L ${w},${(h - br).toFixed(1)}`,
    `Q ${w},${h} ${(w - br).toFixed(1)},${h}`,
    `L ${br.toFixed(1)},${h}`,
    `Q 0,${h} 0,${(h - br).toFixed(1)}`,
    'Z',
  ].join(' ');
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
    case 'chevron':
      g.appendChild(svgEl('path', {
        d: 'M-3.3,2.2 L0,-2.6 L3.3,2.2 L1.6,3.2 L0,0.6 L-1.6,3.2 Z',
        ...common,
      }));
      break;
    case 'pentagon':
      g.appendChild(svgEl('polygon', { points: '0,-3.7 3.5,-1.1 2.2,3.1 -2.2,3.1 -3.5,-1.1', ...common }));
      break;
    case 'bowtie':
      g.appendChild(svgEl('polygon', { points: '-3.5,-2.8 0,-0.6 3.5,-2.8 3.5,2.8 0,0.6 -3.5,2.8', ...common }));
      break;
    case 'crescent':
      g.appendChild(svgEl('path', {
        d: 'M1.8,-3.3 A3.5,3.5 0 1,0 1.8,3.3 A2.6,2.6 0 1,1 1.8,-3.3 Z',
        ...common,
      }));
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
 * Unmistakable mini-Bone or mini-Fish corner badge on pet tiles!
 */
export function createMiniFoodBadge(species, accentColor) {
  const g = svgEl('g');
  g.appendChild(svgEl('circle', {
    cx: 0,
    cy: 0,
    r: 6.8,
    fill: '#070b14',
    stroke: species === 'cat' ? accentColor : 'rgba(255,255,255,0.75)',
    'stroke-width': 1.25,
  }));
  if (species === 'cat') {
    // Crisp Fish silhouette in bright breed color
    g.appendChild(svgEl('polygon', { points: '-1.3,0 -5.0,-3.1 -3.9,0 -5.0,3.1', fill: accentColor }));
    g.appendChild(svgEl('ellipse', { cx: 1.5, cy: 0, rx: 3.6, ry: 2.6, fill: accentColor }));
    g.appendChild(svgEl('circle', { cx: 3.4, cy: -0.5, r: 0.85, fill: '#070b14' }));
  } else {
    // Crisp Bone silhouette in bright white
    g.appendChild(svgEl('circle', { cx: -3.2, cy: -1.5, r: 1.65, fill: '#f8fafc' }));
    g.appendChild(svgEl('circle', { cx: -3.2, cy: 1.5, r: 1.65, fill: '#f8fafc' }));
    g.appendChild(svgEl('circle', { cx: 3.2, cy: -1.5, r: 1.65, fill: '#f8fafc' }));
    g.appendChild(svgEl('circle', { cx: 3.2, cy: 1.5, r: 1.65, fill: '#f8fafc' }));
    g.appendChild(svgEl('rect', { x: -3.2, y: -1.35, width: 6.4, height: 2.7, fill: '#f8fafc' }));
  }
  return g;
}

/**
 * Pipe Header Icon ('bone' for Left Pipe | 'fish' for Right Pipe in Species Split mode).
 */
export function createPipeSpeciesIcon(species) {
  const g = svgEl('g');
  if (species === 'cat') {
    g.appendChild(svgEl('polygon', { points: '-2.2,0 -7.2,-4.0 -5.6,0 -7.2,4.0', fill: '#38bdf8' }));
    g.appendChild(svgEl('ellipse', { cx: 2.0, cy: 0, rx: 5.0, ry: 3.4, fill: '#38bdf8' }));
    g.appendChild(svgEl('circle', { cx: 4.6, cy: -0.8, r: 1.1, fill: '#0b101b' }));
  } else {
    g.appendChild(svgEl('circle', { cx: -4.4, cy: -2.1, r: 2.2, fill: '#facc15' }));
    g.appendChild(svgEl('circle', { cx: -4.4, cy: 2.1, r: 2.2, fill: '#facc15' }));
    g.appendChild(svgEl('circle', { cx: 4.4, cy: -2.1, r: 2.2, fill: '#facc15' }));
    g.appendChild(svgEl('circle', { cx: 4.4, cy: 2.1, r: 2.2, fill: '#facc15' }));
    g.appendChild(svgEl('rect', { x: -4.4, y: -1.8, width: 8.8, height: 3.6, fill: '#facc15' }));
  }
  return g;
}

/**
 * Distinct Dog vs. Cat geometric SVG portraits:
 *  - CATS: Extra-tall sharp triangular ears, tapered angular feline face, luminous almond slit eyes,
 *          wide high-contrast whiskers, pink triangle nose, ":3" mouth!
 *  - DOGS: Floppy/chunky ears, big cream rounded muzzle, glossy black button nose, dangling pink tongue!
 */
export function createDogPortrait(colorId, paletteName = 'default', isBoss = false) {
  const st = getBreedStyle(colorId, paletteName);
  const g = svgEl('g', { class: st.species === 'cat' ? 'pet-portrait cat' : 'pet-portrait dog' });

  if (st.species === 'cat') {
    // Tall sharp triangular Cat ears
    g.appendChild(svgEl('polygon', { points: '-12,-2 -16,-21.5 -1.5,-10', fill: st.fill, stroke: st.deep, 'stroke-width': 1.4, 'stroke-linejoin': 'round' }));
    g.appendChild(svgEl('polygon', { points: '12,-2 16,-21.5 1.5,-10', fill: st.fill, stroke: st.deep, 'stroke-width': 1.4, 'stroke-linejoin': 'round' }));
    g.appendChild(svgEl('polygon', { points: '-10.5,-5 -13,-16.5 -4.5,-9.5', fill: st.earInner || '#f9a8d4' }));
    g.appendChild(svgEl('polygon', { points: '10.5,-5 13,-16.5 4.5,-9.5', fill: st.earInner || '#f9a8d4' }));

    // Tapered angular feline head
    const s = isBoss ? 1.12 : 1;
    g.appendChild(svgEl('path', {
      d: `M ${(-12.6 * s).toFixed(1)},${(-2 * s).toFixed(1)} Q ${(-13 * s).toFixed(1)},${(-11 * s).toFixed(1)} 0,${(-10.5 * s).toFixed(1)} Q ${(13 * s).toFixed(1)},${(-11 * s).toFixed(1)} ${(12.6 * s).toFixed(1)},${(-2 * s).toFixed(1)} Q ${(11.5 * s).toFixed(1)},${(8.5 * s).toFixed(1)} 0,${(12.2 * s).toFixed(1)} Q ${(-11.5 * s).toFixed(1)},${(8.5 * s).toFixed(1)} ${(-12.6 * s).toFixed(1)},${(-2 * s).toFixed(1)} Z`,
      fill: st.fill,
      stroke: st.deep,
      'stroke-width': 1.45,
    }));

    // Forehead tabby M-stripes
    g.appendChild(svgEl('path', {
      d: 'M-4.2,-9.2 L-3,-4.5 M0,-10 L0,-4 M4.2,-9.2 L3,-4.5',
      stroke: st.deep,
      'stroke-width': 1.65,
      'stroke-linecap': 'round',
      opacity: 0.72,
    }));

    // Bold high-contrast Cat Whiskers extending wide!
    const whiskerCol = st.whisker || '#ffffff';
    g.appendChild(svgEl('path', {
      d: 'M-8.5,1.2 L-19,-1.2 M-8.5,4.0 L-19.5,4.4 M-8,6.8 L-17.8,9.4 M8.5,1.2 L19,-1.2 M8.5,4.0 L19.5,4.4 M8,6.8 L17.8,9.4',
      stroke: whiskerCol,
      'stroke-width': 1.65,
      'stroke-linecap': 'round',
    }));

    // Glowing almond Cat Eyes with sharp vertical slit pupils!
    const eyeCol = st.eyeFill || '#fef08a';
    g.appendChild(svgEl('ellipse', { cx: -5.2, cy: -0.8, rx: 3.4, ry: 2.7, fill: eyeCol, stroke: '#0f172a', 'stroke-width': 1.1 }));
    g.appendChild(svgEl('ellipse', { cx: 5.2, cy: -0.8, rx: 3.4, ry: 2.7, fill: eyeCol, stroke: '#0f172a', 'stroke-width': 1.1 }));
    g.appendChild(svgEl('ellipse', { cx: -5.2, cy: -0.8, rx: 1.0, ry: 2.3, fill: '#0f172a' }));
    g.appendChild(svgEl('ellipse', { cx: 5.2, cy: -0.8, rx: 1.0, ry: 2.3, fill: '#0f172a' }));

    // Tiny pink triangle cat nose & crisp ":3" smile
    g.appendChild(svgEl('polygon', { points: '-2.5,2.4 2.5,2.4 0,5.2', fill: '#fb7185' }));
    g.appendChild(svgEl('path', {
      d: 'M-4.8,6.8 Q-2.3,9.5 0,6.5 Q2.3,9.5 4.8,6.8',
      fill: 'none',
      stroke: '#0f172a',
      'stroke-width': 1.55,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }));
  } else {
    // DOG BREEDS — Cozy floppy/rounded ears + big cream snout + black nose + happy pink tongue!
    if (colorId === 0) {
      // Gold Corgi rounded perk ears
      g.appendChild(svgEl('ellipse', { cx: -11, cy: -10.5, rx: 5, ry: 8.2, transform: 'rotate(-22 -11 -10.5)', fill: st.fill, stroke: st.deep, 'stroke-width': 1.3 }));
      g.appendChild(svgEl('ellipse', { cx: 11, cy: -10.5, rx: 5, ry: 8.2, transform: 'rotate(22 11 -10.5)', fill: st.fill, stroke: st.deep, 'stroke-width': 1.3 }));
      g.appendChild(svgEl('ellipse', { cx: -11, cy: -10, rx: 2.6, ry: 4.8, transform: 'rotate(-22 -11 -10)', fill: st.earInner }));
      g.appendChild(svgEl('ellipse', { cx: 11, cy: -10, rx: 2.6, ry: 4.8, transform: 'rotate(22 11 -10)', fill: st.earInner }));
    } else if (colorId === 1) {
      // Sky Husky soft fur ears
      g.appendChild(svgEl('path', { d: 'M-12,-4 Q-13,-16 -3,-10.5 Z', fill: st.deep }));
      g.appendChild(svgEl('path', { d: 'M12,-4 Q13,-16 3,-10.5 Z', fill: st.deep }));
      g.appendChild(svgEl('path', { d: 'M-10,-6 Q-10.5,-12.5 -5,-9 Z', fill: st.soft }));
      g.appendChild(svgEl('path', { d: 'M10,-6 Q10.5,-12.5 5,-9 Z', fill: st.soft }));
    } else if (colorId === 2) {
      // Rose Poodle fluffy cloud ears + top puff
      g.appendChild(svgEl('circle', { cx: -14, cy: 0, r: 6.0, fill: st.deep }));
      g.appendChild(svgEl('circle', { cx: -13.5, cy: 5.5, r: 4.5, fill: st.deep }));
      g.appendChild(svgEl('circle', { cx: 14, cy: 0, r: 6.0, fill: st.deep }));
      g.appendChild(svgEl('circle', { cx: 13.5, cy: 5.5, r: 4.5, fill: st.deep }));
      g.appendChild(svgEl('circle', { cx: 0, cy: -12.5, r: 6.0, fill: st.soft, stroke: st.deep, 'stroke-width': 1 }));
    } else if (colorId === 3 || colorId === 9) {
      // Mint Beagle / Violet Pup long drooping floppy ears!
      g.appendChild(svgEl('ellipse', { cx: -13.8, cy: 4.2, rx: 5.6, ry: 10.6, transform: 'rotate(11 -13.8 4.2)', fill: st.deep }));
      g.appendChild(svgEl('ellipse', { cx: 13.8, cy: 4.2, rx: 5.6, ry: 10.6, transform: 'rotate(-11 13.8 4.2)', fill: st.deep }));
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
    g.appendChild(svgEl('ellipse', { cx: 0, cy: 5.4, rx: 8.8, ry: 6.1, fill: st.soft }));
    if (colorId === 1) {
      g.appendChild(svgEl('path', { d: 'M-9,-1 Q-5,-7 0,-3 Q5,-7 9,-1 Q9,8 0,11 Q-9,8 -9,-1 Z', fill: st.soft }));
    } else if (colorId === 3 || colorId === 9) {
      g.appendChild(svgEl('rect', { x: -2.2, y: -8, width: 4.4, height: 10, rx: 2, fill: st.soft }));
    } else if (colorId === 5) {
      g.appendChild(svgEl('circle', { cx: -6.5, cy: -4.5, r: 2.5, fill: st.spots || '#1e293b' }));
      g.appendChild(svgEl('circle', { cx: 7, cy: -2.5, r: 1.9, fill: st.spots || '#1e293b' }));
      g.appendChild(svgEl('circle', { cx: 4, cy: -7.5, r: 1.5, fill: st.spots || '#1e293b' }));
      g.appendChild(svgEl('rect', { x: -8, y: 10, width: 16, height: 3.2, rx: 1.6, fill: st.collar }));
    }

    // Round puppy eyes
    g.appendChild(svgEl('circle', { cx: -4.8, cy: -1.5, r: 2.35, fill: '#0f172a' }));
    g.appendChild(svgEl('circle', { cx: 4.8, cy: -1.5, r: 2.35, fill: '#0f172a' }));
    g.appendChild(svgEl('circle', { cx: -5.5, cy: -2.2, r: 0.85, fill: '#ffffff' }));
    g.appendChild(svgEl('circle', { cx: 4.1, cy: -2.2, r: 0.85, fill: '#ffffff' }));

    // Big glossy Dog nose + happy dangling pink tongue!
    g.appendChild(svgEl('ellipse', { cx: 0, cy: 3.2, rx: 3.5, ry: 2.4, fill: '#0f172a' }));
    g.appendChild(svgEl('ellipse', { cx: -1.0, cy: 2.5, rx: 1.0, ry: 0.6, fill: '#ffffff', opacity: 0.55 }));
    g.appendChild(svgEl('path', { d: 'M-3.5,6.4 Q0,9.1 3.5,6.4', fill: 'none', stroke: '#0f172a', 'stroke-width': 1.45, 'stroke-linecap': 'round' }));
    g.appendChild(svgEl('path', { d: 'M-2.3,7.2 Q0,12.5 2.3,7.2 Z', fill: '#f43f5e', stroke: '#9f1239', 'stroke-width': 0.6 }));
  }

  // Boss Golden Crown!
  if (isBoss) {
    const crown = svgEl('g', { transform: 'translate(0, -16.8)' });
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
 *  - Cats -> Standing Nose-Up Plump Fishie (teardrop body + forked tail!)
 */
export function createTreatSprite(colorId, paletteName = 'default') {
  const st = getBreedStyle(colorId, paletteName);
  const g = svgEl('g', { class: st.species === 'cat' ? 'treat-sprite fish' : 'treat-sprite bone' });

  if (st.species === 'cat') {
    // Standing Nose-Up Plump Fishie (~12px wide x 23px tall)
    g.appendChild(svgEl('polygon', {
      points: '0,4.8 -5.8,12.0 0,9.4 5.8,12.0',
      fill: st.fill,
      stroke: '#0b101b',
      'stroke-width': 1.35,
      'stroke-linejoin': 'round',
    }));
    g.appendChild(svgEl('path', {
      d: 'M-4.8,-1.5 Q-8.4,0.5 -4.6,3.2 Z',
      fill: st.deep,
      stroke: '#0b101b',
      'stroke-width': 1.0,
    }));
    g.appendChild(svgEl('ellipse', {
      cx: 0,
      cy: -2.0,
      rx: 5.6,
      ry: 8.3,
      fill: st.fill,
      stroke: '#0b101b',
      'stroke-width': 1.5,
    }));
    g.appendChild(svgEl('circle', { cx: 2.0, cy: -6.3, r: 1.85, fill: '#ffffff' }));
    g.appendChild(svgEl('circle', { cx: 2.1, cy: -6.7, r: 0.95, fill: '#0f172a' }));
    g.appendChild(svgEl('path', { d: 'M-3.0,-3.8 Q0,-2.4 3.0,-3.8', fill: 'none', stroke: st.deep, 'stroke-width': 1.15, 'stroke-linecap': 'round' }));
    const emb = createEmblemNode(st.emblem, st.ink, st.soft, 0.56);
    emb.setAttribute('transform', 'translate(0, 1.5) scale(0.56)');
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

    g.appendChild(svgEl('circle', { cx: -3.8, cy: -8.5, r: 1.15, fill: '#ffffff', opacity: 0.6 }));
    g.appendChild(svgEl('rect', { x: -2.0, y: -4.8, width: 1.3, height: 9.6, rx: 0.65, fill: '#ffffff', opacity: 0.4 }));
    g.appendChild(createEmblemNode(st.emblem, st.ink, st.soft, 0.56));
  }

  return g;
}

/**
 * LARGE, ZERO-DOUBT DIRECTIONAL ARROWHEAD (un-dimmed even on blocked tiles!).
 */
export function createBoldArrow(dir) {
  const rot = dir === 'N' ? 0 : dir === 'E' ? 90 : dir === 'S' ? 180 : 270;
  const g = svgEl('g', { transform: `rotate(${rot})` });
  g.appendChild(svgEl('rect', {
    x: -10.2,
    y: -7.6,
    width: 20.4,
    height: 15.2,
    rx: 7.6,
    fill: '#070a12',
    stroke: 'rgba(255,255,255,0.5)',
    'stroke-width': 1.35,
    class: 'arrow-bg',
  }));
  g.appendChild(svgEl('path', {
    d: 'M 0,-5.4 L 6.8,1.4 L 2.6,1.4 L 2.6,5.2 L -2.6,5.2 L -2.6,1.4 L -6.8,1.4 Z',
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
