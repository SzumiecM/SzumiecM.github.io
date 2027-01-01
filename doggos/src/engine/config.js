/**
 * Doggos — Endless 1..1000+ Bus-Fever Difficulty Curve
 *  - 12 Pet Classes built from 6 Razor-Sharp Hues × 2 Species (Dogs -> Bones, Cats -> Fish):
 *      * Classes 0..5: 6 completely distinct hues (zero hue overlap while learning L1..L5)
 *      * Classes 6..11: Same-Color Dog + Cat pairs (e.g. Gold Corgi + Gold Cat) for real visual & tactical depth!
 *  - Idiot-proof capacities: 4 (standard), 8 (Big Boss), 16 (Mega Boss)
 *  - Crystal-clear Single Pipe by default (21 visible standing snacks) +
 *    Species Split Pipes modifier (Left = Bones ONLY, Right = Fish ONLY — eating a Bone pulls a Bone, eating a Fish pulls a Fish!)
 *  - Variable bowl counts (3 / 4 / 5) & fast ramp into alternating Hard <-> Extra Hard
 */

export const MAX_COLORS = 12;
export const MAX_CLASSES = 12;
export const STANDARD_CAPACITY = 4;

export const BREEDS = [
  // 0..5: 6 completely distinct vivid hues (5 Dogs + 1 Violet Cat)
  { id: 0, name: 'Gold Corgi', species: 'dog', snack: 'bone', hueId: 0, emblem: 'circle' },
  { id: 1, name: 'Sky Husky', species: 'dog', snack: 'bone', hueId: 1, emblem: 'diamond' },
  { id: 2, name: 'Rose Poodle', species: 'dog', snack: 'bone', hueId: 2, emblem: 'triangle' },
  { id: 3, name: 'Mint Beagle', species: 'dog', snack: 'bone', hueId: 3, emblem: 'square' },
  { id: 4, name: 'Violet Cat', species: 'cat', snack: 'fish', hueId: 4, emblem: 'cross' },
  { id: 5, name: 'Dalmatian', species: 'dog', snack: 'bone', hueId: 5, emblem: 'star' },
  // 6..11: Same-Color Twin Species (unlocks on Hard / Extra Hard!)
  { id: 6, name: 'Gold Cat', species: 'cat', snack: 'fish', hueId: 0, emblem: 'ring' },
  { id: 7, name: 'Rose Cat', species: 'cat', snack: 'fish', hueId: 2, emblem: 'hex' },
  { id: 8, name: 'Sky Cat', species: 'cat', snack: 'fish', hueId: 1, emblem: 'chevron' },
  { id: 9, name: 'Violet Pup', species: 'dog', snack: 'bone', hueId: 4, emblem: 'pentagon' },
  { id: 10, name: 'Mint Cat', species: 'cat', snack: 'fish', hueId: 3, emblem: 'bowtie' },
  { id: 11, name: 'Snow Cat', species: 'cat', snack: 'fish', hueId: 5, emblem: 'crescent' },
];

export function isCatColor(colorId) {
  const b = BREEDS[colorId];
  return Boolean(b && b.species === 'cat');
}

export const BOSS_TITLES = [
  'Big Boy Barnaby',
  'Captain Whiskers',
  'Sir Woofington',
  'Duchess Purr',
  'Admiral Chonk',
  'Baron Barksworth',
  'Queen Mochi',
  'Titan Paws',
];

export const SOLVER_BUDGET = {
  candidateMaxNodes: 26000,
  candidateMaxMs: 115,
  fallbackMaxNodes: 36000,
  fallbackMaxMs: 165,
  hintMaxNodes: 12000,
  hintMaxMs: 80,
  botPlayouts: 16,
  filterBotPlayouts: 10,
  maxCandidates: 12,
};

export function getCampaignStageSpec(levelNumber) {
  const L = Math.max(1, Math.min(9999, Math.floor(levelNumber)));

  let bandId = 'hard';
  let role = 'hard'; // 'easy' | 'medium' | 'hard' | 'extra-hard' | 'boss'
  let subtitle = '';
  let rows = 5;
  let cols = 5;
  let dogCount = 16;
  let colors = 5;
  let maxBays = 4;
  let ringCapacity = 16;
  let pipeMode = 'single'; // 'single' (default) | 'species' (Bones Left · Fish Right)
  let window = 3;
  let clumpChance = 0.6;
  let burialBias = 0.4; // Higher = early-needed colors buried behind blocking pets
  let hasBoss = false;
  let bossCapacity = 8;
  let bossTitle = null;
  let bossSpecies = null;
  let keyGates = 0;
  let buddyPairs = 0;
  let targetPeakMin = 2;
  let targetRandomMax = 0.25;
  let targetGreedyMin = 0.05;
  let targetGreedyMax = 0.78;

  if (L === 1) {
    bandId = 'easy';
    role = 'easy';
    rows = 4;
    cols = 4;
    dogCount = 10;
    colors = 3;
    maxBays = 4;
    ringCapacity = 16;
    pipeMode = 'single';
    window = 1;
    burialBias = 0.1;
    targetPeakMin = 1;
    targetRandomMax = 1.0;
    targetGreedyMin = 0.85;
    targetGreedyMax = 1.0;
    subtitle = 'Warm-up · Dogs eat 4 Bones';
  } else if (L === 2) {
    bandId = 'medium';
    role = 'medium';
    rows = 4;
    cols = 5;
    dogCount = 14;
    colors = 5; // Introduces Violet Cat eating Fish!
    maxBays = 4;
    ringCapacity = 16;
    pipeMode = 'single';
    window = 3;
    burialBias = 0.35;
    targetPeakMin = 2;
    targetRandomMax = 0.55;
    targetGreedyMin = 0.55;
    targetGreedyMax = 1.0;
    subtitle = 'Cats eat Fish · Plan the top queue';
  } else if (L === 3) {
    bandId = 'medium';
    role = 'boss';
    rows = 5;
    cols = 5;
    dogCount = 18;
    colors = 5;
    maxBays = 4;
    ringCapacity = 16;
    pipeMode = 'single';
    window = 4;
    burialBias = 0.48;
    hasBoss = true;
    bossCapacity = 8;
    bossTitle = BOSS_TITLES[0];
    targetPeakMin = 2;
    targetRandomMax = 0.35;
    targetGreedyMin = 0.35;
    targetGreedyMax = 0.9;
    subtitle = `Big Boss (8) · ${bossTitle}`;
  } else if (L === 4) {
    bandId = 'hard';
    role = 'hard';
    rows = 5;
    cols = 6;
    dogCount = 22;
    colors = 6;
    maxBays = 4;
    ringCapacity = 16;
    pipeMode = 'single';
    window = 5;
    burialBias = 0.62;
    keyGates = 1;
    targetPeakMin = 3;
    targetRandomMax = 0.18;
    targetGreedyMin = 0.15;
    targetGreedyMax = 0.72;
    subtitle = 'Hard · 6 Breeds & Kennel Gate';
  } else if (L === 5) {
    bandId = 'extra-hard';
    role = 'boss';
    rows = 5;
    cols = 6;
    dogCount = 24;
    colors = 6;
    maxBays = 3; // Tight 3-Bowl Boss!
    ringCapacity = 16;
    pipeMode = 'single';
    window = 6;
    burialBias = 0.72;
    hasBoss = true;
    bossCapacity = 8;
    bossSpecies = 'cat';
    bossTitle = BOSS_TITLES[1];
    targetPeakMin = 3;
    targetRandomMax = 0.1;
    targetGreedyMin = 0.08;
    targetGreedyMax = 0.58;
    subtitle = `Extra Hard · 3 Bowls & Cat Boss (8)`;
  } else if (L <= 14) {
    const isExtra = L % 2 === 1;
    const isBoss = L % 5 === 0;
    bandId = isExtra || isBoss ? 'extra-hard' : 'hard';
    role = isBoss ? 'boss' : isExtra ? 'extra-hard' : 'hard';

    rows = L >= 10 ? 6 : 5;
    cols = 6;
    dogCount = Math.min(34, 22 + (L - 5) + (isExtra ? 2 : 0));
    // Smoothly introduce Same-Color Dog+Cat pairs: Lv6=7, Lv7-8=8, Lv9-10=9, Lv11-14=10!
    colors = L === 6 ? 7 : L <= 8 ? 8 : L <= 10 ? 9 : 10;
    maxBays = isExtra && (L % 4 === 3) ? 3 : 4;
    ringCapacity = isExtra ? 16 : 18;
    // Species Split Pipes modifier (Left = Bones, Right = Fish) every 4th stage!
    pipeMode = L % 4 === 2 ? 'species' : 'single';
    window = isExtra ? 7 : 5;
    burialBias = isExtra ? 0.8 : 0.65;

    if (isBoss) {
      hasBoss = true;
      bossCapacity = L >= 10 ? 16 : 8;
      bossTitle = BOSS_TITLES[Math.floor(L / 5) % BOSS_TITLES.length];
      bossSpecies = L % 10 === 0 ? 'cat' : 'dog';
    }
    if (L === 7 || L === 11 || L === 13) keyGates = 1;
    if (L === 8 || L === 12 || L === 14) buddyPairs = 1;
    if (L === 10) keyGates = 1;

    targetPeakMin = 3;
    targetRandomMax = isExtra ? 0.08 : 0.16;
    targetGreedyMin = 0.04;
    targetGreedyMax = isExtra ? 0.56 : 0.72;

    const tags = [];
    if (isBoss) tags.push(`${bossCapacity === 16 ? 'Mega ' : ''}Boss (${bossCapacity})`);
    else if (L === 6) tags.push('Twin-Color Dogs & Cats');
    else tags.push(isExtra ? 'Extra Hard' : 'Hard');
    if (maxBays === 3) tags.push('3 Bowls');
    if (pipeMode === 'species') tags.push('Bones | Fish Pipes');
    if (keyGates > 0) tags.push('Key Gate');
    if (buddyPairs > 0) tags.push('Buddies');
    subtitle = tags.join(' · ');
  } else {
    // Levels 15..1000+: Full Bus-Fever Endless Mastery!
    // Up to 12 Pet Classes (6 vivid hues × Dogs/Cats), 3/4/5 Bowls, Bosses (8/16), Species Split Pipes!
    const cycle = (L - 15) % 4;
    const isBoss = L % 5 === 0;
    const isExtra = isBoss || cycle === 0 || cycle === 2;
    const tier = Math.min(8, Math.floor((L - 15) / 10));

    bandId = isExtra ? 'extra-hard' : 'hard';
    role = isBoss ? 'boss' : isExtra ? 'extra-hard' : 'hard';

    const megaPack = L >= 20 && (cycle === 3 || (isBoss && L % 10 === 0));
    rows = megaPack ? 7 : 6;
    cols = 7;
    const maxSlots = rows * cols - (isBoss ? 1 : 0);
    const target = megaPack
      ? Math.min(46, 40 + Math.min(6, tier))
      : Math.min(40, 34 + Math.min(6, tier) + (isExtra ? 2 : 0));
    dogCount = Math.min(maxSlots, target);

    // Scale cleanly to 10–12 classes (6 sharp hues × Dogs & Cats)
    if (megaPack || L >= 25) {
      colors = isExtra || megaPack ? 12 : 10;
    } else {
      colors = isExtra ? 11 : 10;
    }

    if (megaPack && !isExtra) {
      maxBays = 5;
    } else if (isExtra && cycle === 2 && !isBoss) {
      maxBays = 3;
    } else {
      maxBays = 4;
    }

    // Tight, bustling standing-snack belt (16–20 snacks) — forces real bay juggling!
    ringCapacity = megaPack ? 20 : (isExtra ? 16 : 18);
    pipeMode = (L % 4 === 2) ? 'species' : 'single';
    window = Math.min(10, (isExtra ? 8 : 6) + Math.floor(tier / 2));
    burialBias = Math.min(0.92, (isExtra ? 0.84 : 0.72) + tier * 0.015);

    if (isBoss) {
      hasBoss = true;
      bossCapacity = (L % 10 === 5 || L >= 25) ? 16 : 8;
      bossTitle = BOSS_TITLES[Math.floor(L / 5) % BOSS_TITLES.length];
      bossSpecies = L % 10 === 0 ? 'cat' : 'dog';
    }

    if (isExtra) {
      if (L % 4 === 1 || isBoss) keyGates = maxBays >= 4 ? 2 : 1;
      if (L % 4 === 3 || (isBoss && maxBays >= 4)) buddyPairs = 1;
    } else if (L % 4 === 2) {
      keyGates = 1;
    } else if (megaPack) {
      buddyPairs = 1;
    }

    targetPeakMin = maxBays >= 4 ? 3 : 3;
    targetRandomMax = isExtra ? 0.05 : 0.12;
    targetGreedyMin = 0.0;
    targetGreedyMax = isExtra ? 0.52 : 0.68;

    const tags = [];
    if (isBoss) tags.push(`${bossCapacity === 16 ? 'Mega ' : ''}Boss (${bossCapacity})`);
    else tags.push(isExtra ? 'Extra Hard' : megaPack ? 'Mega Pack' : 'Hard');
    if (maxBays !== 4) tags.push(`${maxBays} Bowls`);
    if (pipeMode === 'species') tags.push('Bones | Fish Pipes');
    if (keyGates > 0) tags.push('Key Gate');
    if (buddyPairs > 0) tags.push('Buddies');
    subtitle = tags.join(' · ');
  }

  return {
    levelNumber: L,
    bandId,
    role,
    subtitle,
    rows,
    cols,
    dogCount,
    colors,
    maxBays,
    ringCapacity,
    pipeMode,
    window,
    clumpChance,
    burialBias,
    hasBoss,
    bossCapacity,
    bossTitle,
    bossSpecies,
    keyGates,
    buddyPairs,
    targetPeakMin,
    targetGreedyMin,
    targetGreedyMax,
    targetRandomMax,
  };
}

export function getDailyStageSpec(dateStr) {
  const parts = dateStr.split('-').map(Number);
  const dt = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  const dow = dt.getDay();

  const themes = [
    { name: 'Mega Boss Sunday (16)', rows: 6, cols: 7, dogs: 36, colors: 10, maxBays: 4, pipeMode: 'single', hasBoss: true, bossCapacity: 16, bossSpecies: 'dog', keyGates: 1, buddyPairs: 0, window: 7 },
    { name: 'Tight 3-Bowl Monday', rows: 6, cols: 6, dogs: 26, colors: 8, maxBays: 3, pipeMode: 'single', hasBoss: false, bossCapacity: 8, bossSpecies: null, keyGates: 1, buddyPairs: 0, window: 6 },
    { name: 'Bones | Fish Split Tuesday', rows: 6, cols: 6, dogs: 30, colors: 10, maxBays: 4, pipeMode: 'species', hasBoss: false, bossCapacity: 8, bossSpecies: null, keyGates: 0, buddyPairs: 1, window: 7 },
    { name: 'Cat Boss Wednesday (8)', rows: 6, cols: 7, dogs: 32, colors: 10, maxBays: 4, pipeMode: 'single', hasBoss: true, bossCapacity: 8, bossSpecies: 'cat', keyGates: 0, buddyPairs: 0, window: 7 },
    { name: '3-Bowl Squeeze Thursday', rows: 6, cols: 6, dogs: 28, colors: 9, maxBays: 3, pipeMode: 'single', hasBoss: false, bossCapacity: 8, bossSpecies: null, keyGates: 1, buddyPairs: 0, window: 6 },
    { name: 'Twin-Species Split Friday', rows: 6, cols: 7, dogs: 36, colors: 12, maxBays: 4, pipeMode: 'species', hasBoss: true, bossCapacity: 8, bossSpecies: 'cat', keyGates: 2, buddyPairs: 0, window: 7 },
    { name: 'Mega Pack Saturday (5 Bowls)', rows: 7, cols: 7, dogs: 44, colors: 12, maxBays: 5, pipeMode: 'single', hasBoss: true, bossCapacity: 16, bossSpecies: 'dog', keyGates: 1, buddyPairs: 1, window: 8 },
  ];

  const t = themes[dow] || themes[0];
  return {
    levelNumber: 0,
    isDaily: true,
    dailyDate: dateStr,
    bandId: 'daily',
    role: t.hasBoss ? 'boss' : 'extra-hard',
    subtitle: t.name,
    rows: t.rows,
    cols: t.cols,
    dogCount: t.dogs,
    colors: t.colors,
    maxBays: t.maxBays,
    ringCapacity: t.dogs >= 40 ? 20 : 16,
    pipeMode: t.pipeMode,
    window: t.window,
    clumpChance: 0.65,
    burialBias: 0.78,
    hasBoss: t.hasBoss,
    bossCapacity: t.bossCapacity,
    bossTitle: t.hasBoss ? BOSS_TITLES[dow % BOSS_TITLES.length] : null,
    bossSpecies: t.bossSpecies,
    keyGates: t.keyGates,
    buddyPairs: t.buddyPairs,
    targetPeakMin: 3,
    targetGreedyMin: 0.04,
    targetGreedyMax: 0.65,
    targetRandomMax: 0.14,
  };
}
