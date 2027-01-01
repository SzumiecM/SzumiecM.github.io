/**
 * Doggos — Endless 1..1000+ Bus-Fever Difficulty Curve
 *  - 8 Breeds: 5 Dogs (eat Bones) + 3 Cats (eat Fish)
 *  - Idiot-proof capacities: 4 (standard), 8 (Big Boss), 16 (Mega Boss)
 *  - Crystal-clear Single Pipe by default (18 visible standing snacks) +
 *    Twin Distinct Pipes modifier (genuinely different non-mirrored waves!)
 *  - Variable bowl counts (3 / 4 / 5) & fast ramp into alternating Hard <-> Extra Hard
 */

export const MAX_COLORS = 8;
export const STANDARD_CAPACITY = 4;

export const BREEDS = [
  { id: 0, name: 'Corgi', species: 'dog', snack: 'bone', emblem: 'circle' },
  { id: 1, name: 'Husky', species: 'dog', snack: 'bone', emblem: 'diamond' },
  { id: 2, name: 'Poodle', species: 'dog', snack: 'bone', emblem: 'triangle' },
  { id: 3, name: 'Beagle', species: 'dog', snack: 'bone', emblem: 'square' },
  { id: 4, name: 'Violet Cat', species: 'cat', snack: 'fish', emblem: 'cross' },
  { id: 5, name: 'Dalmatian', species: 'dog', snack: 'bone', emblem: 'star' },
  { id: 6, name: 'Ginger Cat', species: 'cat', snack: 'fish', emblem: 'ring' },
  { id: 7, name: 'Teal Cat', species: 'cat', snack: 'fish', emblem: 'hex' },
];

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
  candidateMaxNodes: 24000,
  candidateMaxMs: 110,
  fallbackMaxNodes: 34000,
  fallbackMaxMs: 160,
  hintMaxNodes: 10000,
  hintMaxMs: 75,
  botPlayouts: 16,
  filterBotPlayouts: 8,
  maxCandidates: 10,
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
  let ringCapacity = 18;
  let pipeMode = 'single'; // Single pipe by default for effortless planning; 'dual' = Twin Pipes modifier!
  let window = 3;
  let clumpChance = 0.6;
  let burialBias = 0.4; // Higher = early colors buried deeper behind blocking pets
  let hasBoss = false;
  let bossCapacity = 8;
  let bossTitle = null;
  let bossSpecies = null;
  let keyGates = 0;
  let buddyPairs = 0;
  let targetPeakMin = 2;
  let targetRandomMax = 0.25;
  let targetGreedyMin = 0.1;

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
    subtitle = 'Warm-up · Dogs eat 4 Bones';
  } else if (L === 2) {
    bandId = 'medium';
    role = 'medium';
    rows = 4;
    cols = 5;
    dogCount = 14;
    colors = 5; // Introduces Violet Cat eating Fish!
    maxBays = 4;
    ringCapacity = 18;
    pipeMode = 'single';
    window = 3;
    burialBias = 0.35;
    targetPeakMin = 2;
    targetRandomMax = 0.55;
    targetGreedyMin = 0.65;
    subtitle = 'Cats eat Fish · Plan the top queue';
  } else if (L === 3) {
    bandId = 'medium';
    role = 'boss';
    rows = 5;
    cols = 5;
    dogCount = 18;
    colors = 5;
    maxBays = 4;
    ringCapacity = 18;
    pipeMode = 'single';
    window = 4;
    burialBias = 0.45;
    hasBoss = true;
    bossCapacity = 8;
    bossTitle = BOSS_TITLES[0];
    targetPeakMin = 2;
    targetRandomMax = 0.35;
    targetGreedyMin = 0.5;
    subtitle = `Big Boss (8) · ${bossTitle}`;
  } else if (L === 4) {
    bandId = 'hard';
    role = 'hard';
    rows = 5;
    cols = 6;
    dogCount = 22;
    colors = 6;
    maxBays = 4;
    ringCapacity = 18;
    pipeMode = 'single';
    window = 5;
    burialBias = 0.55;
    keyGates = 1;
    targetPeakMin = 3;
    targetRandomMax = 0.2;
    targetGreedyMin = 0.3;
    subtitle = 'Hard · 6 Breeds & Kennel Gate';
  } else if (L === 5) {
    bandId = 'extra-hard';
    role = 'boss';
    rows = 5;
    cols = 6;
    dogCount = 24;
    colors = 6;
    maxBays = 3; // Tight 3-Bowl Boss!
    ringCapacity = 18;
    pipeMode = 'single';
    window = 5;
    burialBias = 0.65;
    hasBoss = true;
    bossCapacity = 8;
    bossSpecies = 'cat';
    bossTitle = BOSS_TITLES[1];
    targetPeakMin = 3;
    targetRandomMax = 0.12;
    targetGreedyMin = 0.2;
    subtitle = `Extra Hard · 3 Bowls & Cat Boss (8)`;
  } else if (L <= 14) {
    const isExtra = L % 2 === 1;
    const isBoss = L % 5 === 0;
    bandId = isExtra || isBoss ? 'extra-hard' : 'hard';
    role = isBoss ? 'boss' : isExtra ? 'extra-hard' : 'hard';

    rows = L >= 10 ? 6 : 5;
    cols = 6;
    dogCount = Math.min(34, 22 + (L - 5) + (isExtra ? 2 : 0));
    colors = L >= 9 ? 8 : 7;
    maxBays = isExtra && (L % 4 === 3) ? 3 : 4;
    ringCapacity = isExtra ? 18 : 20;
    // Twin Distinct Pipes appears as an occasional Special Modifier (every 4th level!)
    pipeMode = L % 4 === 2 ? 'dual' : 'single';
    window = isExtra ? 6 : 5;
    burialBias = isExtra ? 0.72 : 0.58;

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
    targetRandomMax = isExtra ? 0.1 : 0.18;
    targetGreedyMin = 0.08;

    const tags = [];
    if (isBoss) tags.push(`${bossCapacity === 16 ? 'Mega ' : ''}Boss (${bossCapacity})`);
    else tags.push(isExtra ? 'Extra Hard' : 'Hard');
    if (maxBays === 3) tags.push('3 Bowls');
    if (pipeMode === 'dual') tags.push('Twin Pipes');
    if (keyGates > 0) tags.push('Key Gate');
    if (buddyPairs > 0) tags.push('Buddies');
    subtitle = tags.join(' · ');
  } else {
    // Levels 15..1000+: Full Bus-Fever Endless Mastery!
    // Alternates Hard <-> Extra Hard <-> Boss (8/16) <-> 3-Bowl Squeeze <-> 5-Bowl Mega Pack (40-46 pets)!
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

    colors = 8; // Full 5 Dogs + 3 Cats!
    if (megaPack && !isExtra) {
      maxBays = 5;
    } else if (isExtra && cycle === 2 && !isBoss) {
      maxBays = 3;
    } else {
      maxBays = 4;
    }

    // Packed bustling belt (18–22 standing snacks!)
    ringCapacity = megaPack ? 22 : (isExtra ? 18 : 20);
    pipeMode = (L % 4 === 2) ? 'dual' : 'single';
    window = Math.min(9, (isExtra ? 7 : 5) + Math.floor(tier / 2));
    burialBias = Math.min(0.88, (isExtra ? 0.78 : 0.65) + tier * 0.015);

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

    targetPeakMin = 3;
    targetRandomMax = isExtra ? 0.06 : 0.14;
    targetGreedyMin = 0.04;

    const tags = [];
    if (isBoss) tags.push(`${bossCapacity === 16 ? 'Mega ' : ''}Boss (${bossCapacity})`);
    else tags.push(isExtra ? 'Extra Hard' : megaPack ? 'Mega Pack' : 'Hard');
    if (maxBays !== 4) tags.push(`${maxBays} Bowls`);
    if (pipeMode === 'dual') tags.push('Twin Pipes');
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
    targetRandomMax,
  };
}

export function getDailyStageSpec(dateStr) {
  const parts = dateStr.split('-').map(Number);
  const dt = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  const dow = dt.getDay();

  const themes = [
    { name: 'Mega Boss Sunday (16)', rows: 6, cols: 7, dogs: 36, colors: 8, maxBays: 4, pipeMode: 'single', hasBoss: true, bossCapacity: 16, bossSpecies: 'dog', keyGates: 1, buddyPairs: 0, window: 6 },
    { name: 'Tight 3-Bowl Monday', rows: 6, cols: 6, dogs: 26, colors: 7, maxBays: 3, pipeMode: 'single', hasBoss: false, bossCapacity: 8, bossSpecies: null, keyGates: 1, buddyPairs: 0, window: 5 },
    { name: 'Twin Pipes Tuesday', rows: 6, cols: 6, dogs: 30, colors: 7, maxBays: 4, pipeMode: 'dual', hasBoss: false, bossCapacity: 8, bossSpecies: null, keyGates: 0, buddyPairs: 1, window: 6 },
    { name: 'Cat Boss Wednesday (8)', rows: 6, cols: 7, dogs: 32, colors: 8, maxBays: 4, pipeMode: 'single', hasBoss: true, bossCapacity: 8, bossSpecies: 'cat', keyGates: 0, buddyPairs: 0, window: 6 },
    { name: '3-Bowl Squeeze Thursday', rows: 6, cols: 6, dogs: 28, colors: 7, maxBays: 3, pipeMode: 'single', hasBoss: false, bossCapacity: 8, bossSpecies: null, keyGates: 1, buddyPairs: 0, window: 5 },
    { name: 'Cats & Gates Friday', rows: 6, cols: 7, dogs: 36, colors: 8, maxBays: 4, pipeMode: 'dual', hasBoss: true, bossCapacity: 8, bossSpecies: 'cat', keyGates: 2, buddyPairs: 0, window: 6 },
    { name: 'Mega Pack Saturday (5 Bowls)', rows: 7, cols: 7, dogs: 44, colors: 8, maxBays: 5, pipeMode: 'single', hasBoss: true, bossCapacity: 16, bossSpecies: 'dog', keyGates: 1, buddyPairs: 1, window: 7 },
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
    ringCapacity: t.dogs >= 40 ? 22 : 18,
    pipeMode: t.pipeMode,
    window: t.window,
    clumpChance: 0.65,
    burialBias: 0.72,
    hasBoss: t.hasBoss,
    bossCapacity: t.bossCapacity,
    bossTitle: t.hasBoss ? BOSS_TITLES[dow % BOSS_TITLES.length] : null,
    bossSpecies: t.bossSpecies,
    keyGates: t.keyGates,
    buddyPairs: t.buddyPairs,
    targetPeakMin: 3,
    targetGreedyMin: 0.08,
    targetRandomMax: 0.16,
  };
}
