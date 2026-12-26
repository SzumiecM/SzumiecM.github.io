/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chesscrypt — Zero-Dependency Client-Side Localization (EN / PL)
 * Provides locale detection, Polish declensions & grammatical gender for all
 * 6 chess piece types (Queen locked to "Hetman"), Polish pluralization,
 * boss roster metadata, and declarative DOM translation helpers.
 */

export const SUPPORTED_LOCALES = ['en', 'pl'];

export const BOSS_ROSTER = [
  { elo: 600,  name: { en: 'Hollow Pawn',        pl: 'Pusty Pion' },          genderPl: 'm' },
  { elo: 800,  name: { en: 'Crypt Knight',       pl: 'Skoczek z Krypty' },    genderPl: 'm' },
  { elo: 1000, name: { en: 'Cathedral Bishop',   pl: 'Katedralny Goniec' },   genderPl: 'm' },
  { elo: 1200, name: { en: 'Iron Rook',          pl: 'Żelazna Wieża' },       genderPl: 'f' },
  { elo: 1500, name: { en: 'Abyssal Queen',      pl: 'Hetman Otchłani' },     genderPl: 'm' },
  { elo: 1800, name: { en: 'Ashen King',         pl: 'Popielny Król' },       genderPl: 'm' },
  { elo: 2000, name: { en: 'Obsidian Sovereign', pl: 'Obsydianowy Władca' },  genderPl: 'm' }
];

export const BOSS_STYLE_IDS = ['relentless', 'trickster', 'steadfast', 'schemer'];

export const BOSS_STYLES = {
  relentless: {
    id: 'relentless',
    epithet: { en: 'the Relentless', pl: { m: 'Nieustępliwy', f: 'Nieustępliwa' } },
    label: { en: 'Relentless', pl: { m: 'Nieustępliwy', f: 'Nieustępliwa' } },
    desc: {
      en: 'Favors checks, captures & king attacks',
      pl: 'Stawia na atak na króla, częste bicia i szachowanie'
    }
  },
  trickster: {
    id: 'trickster',
    epithet: { en: 'the Trickster', pl: { m: 'Przebiegły', f: 'Przebiegła' } },
    label: { en: 'Trickster', pl: { m: 'Przebiegły', f: 'Przebiegła' } },
    desc: {
      en: 'Favors sharp sidelines & messy tactics',
      pl: 'Szuka pułapek, nieoczywistych linii i zawiłych pozycji'
    }
  },
  steadfast: {
    id: 'steadfast',
    epithet: { en: 'the Prudent', pl: { m: 'Rozważny', f: 'Rozważna' } },
    label: { en: 'Prudent', pl: { m: 'Rozważny', f: 'Rozważna' } },
    desc: {
      en: 'Favors castling, development & safe structure',
      pl: 'Dba o szybką roszadę, rozwój figur i solidną strukturę'
    }
  },
  schemer: {
    id: 'schemer',
    epithet: { en: 'the Schemer', pl: { m: 'Wyrachowany', f: 'Wyrachowana' } },
    label: { en: 'Schemer', pl: { m: 'Wyrachowany', f: 'Wyrachowana' } },
    desc: {
      en: 'Favors forcing moves & active pieces',
      pl: 'Naciska konkretnymi groźbami i aktywizuje ciężkie figury'
    }
  }
};

/**
 * Full piece morphology for English and Polish.
 * Queen's Polish name is locked to "hetman" everywhere (standard Polish chess terminology).
 * Cases for Polish: nom (mianownik), gen (dopełniacz), acc (biernik), ins (narzędnik).
 */
export const PIECE_MORPH = {
  en: {
    p: { nom: 'pawn',   title: 'Pawn' },
    n: { nom: 'knight', title: 'Knight' },
    b: { nom: 'bishop', title: 'Bishop' },
    r: { nom: 'rook',   title: 'Rook' },
    q: { nom: 'queen',  title: 'Queen' },
    k: { nom: 'king',   title: 'King' }
  },
  pl: {
    p: { nom: 'pion',    gen: 'piona',   acc: 'piona',   ins: 'pionem',    title: 'Pion',    gender: 'm' },
    n: { nom: 'skoczek', gen: 'skoczka', acc: 'skoczka', ins: 'skoczkiem', title: 'Skoczek', gender: 'm' },
    b: { nom: 'goniec',  gen: 'gońca',   acc: 'gońca',   ins: 'gońcem',    title: 'Goniec',  gender: 'm' },
    r: { nom: 'wieża',   gen: 'wieży',   acc: 'wieżę',   ins: 'wieżą',     title: 'Wieża',   gender: 'f' },
    q: { nom: 'hetman',  gen: 'hetmana', acc: 'hetmana', ins: 'hetmanem',  title: 'Hetman',  gender: 'm' },
    k: { nom: 'król',    gen: 'króla',   acc: 'króla',   ins: 'królem',    title: 'Król',    gender: 'm' }
  }
};

let currentLocale = 'en';

export function normalizeLocale(raw) {
  if (typeof raw !== 'string') return null;
  const lc = raw.trim().toLowerCase();
  if (lc === 'pl' || lc.startsWith('pl-')) return 'pl';
  if (lc === 'en' || lc.startsWith('en-')) return 'en';
  return null;
}

/**
 * Detect initial locale from saved prefs.locale ('en' | 'pl'), falling back to
 * navigator.languages / navigator.language starting with 'pl' -> 'pl', else 'en'.
 */
export function detectInitialLocale(savedLocale = null) {
  const saved = normalizeLocale(savedLocale);
  if (saved) return saved;

  if (typeof navigator !== 'undefined') {
    const candidates = Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : [navigator.language];
    for (const lang of candidates) {
      const matched = normalizeLocale(lang);
      if (matched) return matched;
    }
  }
  return 'en';
}

export function getLocale() {
  return currentLocale;
}

export function setLocale(locale) {
  const next = normalizeLocale(locale) || 'en';
  currentLocale = next;
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = next;
  }
  return currentLocale;
}

export function getBossMeta(elo, locale = currentLocale) {
  const loc = normalizeLocale(locale) || 'en';
  const num = Number(elo);
  const found = BOSS_ROSTER.find((b) => b.elo === num);
  if (!found) {
    return {
      elo: num,
      name: `Boss ${num}`,
      enName: `Boss ${num}`,
      plName: `Boss ${num}`,
      genderPl: 'm'
    };
  }
  return {
    elo: found.elo,
    name: found.name[loc] || found.name.en,
    enName: found.name.en,
    plName: found.name.pl,
    genderPl: found.genderPl
  };
}

export function isValidBossStyle(styleId) {
  return typeof styleId === 'string' && Object.prototype.hasOwnProperty.call(BOSS_STYLES, styleId);
}

export function getBossStyleMeta(styleId, genderPl = 'm', locale = currentLocale) {
  if (!isValidBossStyle(styleId)) return null;
  const loc = normalizeLocale(locale) || 'en';
  const entry = BOSS_STYLES[styleId];
  const epithet = loc === 'pl'
    ? (genderPl === 'f' ? entry.epithet.pl.f : entry.epithet.pl.m)
    : entry.epithet.en;
  const label = loc === 'pl'
    ? (genderPl === 'f' ? entry.label.pl.f : entry.label.pl.m)
    : entry.label.en;
  const desc = entry.desc[loc] || entry.desc.en;
  return {
    id: entry.id,
    epithet,
    label,
    trait: label,
    desc,
    tooltip: `${label} — ${desc}`
  };
}

export function formatBossTitle(elo, styleId = null, locale = currentLocale) {
  const boss = getBossMeta(elo, locale);
  const style = getBossStyleMeta(styleId, boss.genderPl, locale);
  return style ? `${boss.name}, ${style.epithet}` : boss.name;
}

/**
 * Polish pluralization helper (1 -> one; 2-4 except 12-14 -> few; else -> many).
 * Examples:
 *   pluralPl(1, 'ruch', 'ruchy', 'ruchów') -> 'ruch'
 *   pluralPl(2, 'ruch', 'ruchy', 'ruchów') -> 'ruchy'
 *   pluralPl(5, 'ruch', 'ruchy', 'ruchów') -> 'ruchów'
 *   pluralPl(1, 'klepsydra', 'klepsydry', 'klepsydr') -> 'klepsydra'
 */
export function pluralPl(n, one, few, many) {
  const abs = Math.abs(Math.trunc(Number(n) || 0));
  if (abs === 1) return one;
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return few;
  }
  return many;
}

export function pluralEn(n, one, many) {
  return Math.abs(Math.trunc(Number(n) || 0)) === 1 ? one : many;
}

/**
 * Piece name helper respecting Polish declensions (`nom` | `gen` | `acc` | `ins` | `title`).
 */
export function pieceForm(type, gramCase = 'nom', locale = currentLocale) {
  const loc = normalizeLocale(locale) || 'en';
  if (loc === 'pl') {
    const entry = PIECE_MORPH.pl[type];
    if (!entry) {
      if (gramCase === 'title') return 'Figura';
      if (gramCase === 'gen') return 'figury';
      if (gramCase === 'acc') return 'figurę';
      if (gramCase === 'ins') return 'figurą';
      return 'figura';
    }
    return entry[gramCase] || entry.nom;
  }
  const entry = PIECE_MORPH.en[type];
  if (!entry) return gramCase === 'title' ? 'Piece' : 'piece';
  return gramCase === 'title' ? entry.title : entry.nom;
}

export function pieceGenderPl(type) {
  return PIECE_MORPH.pl[type]?.gender || 'f';
}

/**
 * Polish possessive "Twój / Twoja" + piece in the requested case.
 * All 5 masculine chess pieces (pion, skoczek, goniec, hetman, król) take animate
 * accusative (= genitive: Twojego piona/skoczka/gońca/hetmana/króla);
 * feminine wieża takes Twoja / Twojej / Twoją / Twoją.
 */
export function yourPiecePl(type, gramCase = 'acc', { capitalize = true } = {}) {
  const g = pieceGenderPl(type);
  const forms = g === 'f'
    ? { nom: 'twoja', gen: 'twojej', acc: 'twoją', ins: 'twoją' }
    : { nom: 'twój',  gen: 'twojego', acc: 'twojego', ins: 'twoim' };
  let pron = forms[gramCase] || forms.acc;
  if (capitalize) {
    pron = pron.charAt(0).toUpperCase() + pron.slice(1);
  }
  return `${pron} ${pieceForm(type, gramCase, 'pl')}`;
}

/**
 * Polish preposition "z / ze" + piece in instrumental case ("ze skoczkiem", "z wieżą", "z królem").
 */
export function withPieceInsPl(type) {
  const ins = pieceForm(type, 'ins', 'pl');
  const prep = type === 'n' ? 'ze' : 'z';
  return `${prep} ${ins}`;
}

export const DICTS = {
  en: {
    'meta.title': 'Chess Crypt — Human-Like Bosses, Zero Mercy',
    'meta.description': 'Soulslike chess against local Maia-3 neural bosses with a Stockfish WASM blunder judge, Hourglass rewinds, procedural Web Audio, and no-hit runs.',

    'brand.homeAria': 'SzumiecM Home',
    'header.engineInspectTitle': 'Inspect local engine status',
    'header.booting': 'Booting…',
    'header.engineSubLocal': 'Maia-3 · Local',
    'header.restartTitle': 'Restart Fight (refills Hourglasses)',
    'header.restartAria': 'Restart Fight',
    'header.muteTitle': 'Toggle Sound (M)',
    'header.muteAria': 'Toggle Sound',
    'header.fullscreenEnterTitle': 'Enter Fullscreen',
    'header.fullscreenExitTitle': 'Exit Fullscreen',
    'header.fullscreenEnterAria': 'Enter Fullscreen',
    'header.fullscreenExitAria': 'Exit Fullscreen',
    'header.helpTitle': 'How to Play (?)',
    'header.helpAria': 'How to Play',
    'header.settingsTitle': 'Settings & Boss Ledger',
    'header.settingsAria': 'Settings and Boss Ledger',
    'header.modeAria': 'Game Mode',
    'header.modeTrainer': 'Trainer',
    'header.modeCrypt': 'The Crypt',
    'header.cryptMapTitle': 'Return to Crypt Map',
    'header.cryptMapAria': 'Return to Crypt Map',
    'header.cryptMapLabel': 'Crypt Map',

    'crypt.shellAria': 'The Crypt Campaign',
    'crypt.sectorEyebrow': 'Sector I · 600–1200 Elo',
    'crypt.entranceTitle': 'The Outer Nave',
    'crypt.entranceSubtitle': 'Entering the Crypt',
    'crypt.entranceCopy': 'Beyond this gate lie curated bosses, Relics, Hourglass shards, and three-pip mastery — 100% real FIDE chess with zero gimmick rules.',
    'crypt.metricsAria': 'Crypt Progress',
    'crypt.metricPips': 'Pips',
    'crypt.crestIron': 'Iron',
    'crypt.crestGilded': 'Gilded',
    'crypt.crestAshen': 'Ashen',
    'crypt.crestAbyssal': 'Abyssal',
    'crypt.sectorPrefix': 'Sector',
    'crypt.sectorSwitcherAria': 'Crypt Sectors',
    'crypt.sectorLockedByBoss': 'Sector {roman} — Slay {boss} to unseal',
    'crypt.sectorLockedGeneric': 'Sector {roman} — Sealed',
    'crypt.teaserSealed': 'Sealed',
    'crypt.teaserUnsealed': 'Unsealed · Enter',
    'crypt.completionCrestLabel': 'Campaign Mastery',
    'crypt.completionCrestFinal': 'Final Sanctum',
    'crypt.completionCrestConquered': 'Crypt Conquered',
    'crypt.completionCrestMastered': 'All 81 Pips',
    'crypt.completionCrestHint': 'Total completion pips earned across all four Sectors.',
    'crypt.briefingAria': 'Encounter Briefing',
    'crypt.tierThreshold': 'Threshold',
    'crypt.tierSideCrypt': 'Side Crypt',
    'crypt.tierWarden': 'Warden',
    'crypt.tierLord': 'Sector Lord',
    'crypt.statusLocked': 'Sealed',
    'crypt.statusOpen': 'Open',
    'crypt.statusSlain': 'Slain',
    'crypt.statusInProgress': 'In Progress',
    'crypt.mimicTag': 'Mimic',
    'crypt.mimicReadStudying': 'Mimic Read · Studying',
    'crypt.mimicReadAdapted': 'Mimic Read · Counter-Prep',
    'crypt.optionalDetour': 'Optional Detour',
    'crypt.masteryLabel': 'Mastery Pips',
    'crypt.attemptsMeta': '{n} {unit}',
    'crypt.pipSlay': 'Slay',
    'crypt.pipShadow': 'Shadow',
    'crypt.pipPure': 'Pure',
    'crypt.pipSlayHint': 'Defeat this boss',
    'crypt.pipSlayDone': 'Slain as {color}',
    'crypt.pipShadowHint': 'Win with opposite color',
    'crypt.pipShadowWinAs': 'Win as {color}',
    'crypt.pipShadowDone': 'Both sides conquered',
    'crypt.pipPureHint': 'No blunders, 0 Relic uses',
    'crypt.pipPureDone': 'Flawless victory',
    'crypt.colorWhite': 'White',
    'crypt.colorBlack': 'Black',
    'crypt.colorOpposite': 'Opposite',
    'crypt.rewardsLabel': 'First-Clear Rewards',
    'crypt.rewardDrop': 'Drop',
    'crypt.rewardClaimed': 'Claimed',
    'crypt.dropKindShard': 'Hourglass Shard',
    'crypt.dropKindForesightShard': 'Foresight Shard',
    'crypt.dropKindRelic': 'Relic',
    'crypt.dropKindCursedSeal': 'Cursed Seal',
    'crypt.dropKindCosmetic': 'Cosmetic',
    'crypt.dropKindBadge': 'Achievement',
    'crypt.rewardShardName': '+{n} Hourglass Shard',
    'crypt.rewardShardDetail': 'Permanently expands Crypt Hourglass capacity (+1).',
    'crypt.rewardForesightShardName': '+{n} Foresight Shard',
    'crypt.rewardForesightShardDetail': 'Permanently expands Crypt Foresight capacity (+1).',
    'crypt.unlockOrGate': 'Slay {a} or {b} to unseal this path.',
    'crypt.unlockSingle': 'Slay {boss} to unseal this path.',
    'crypt.encounterModeLabel': 'Encounter Type',
    'crypt.modeChallenge': 'Challenge',
    'crypt.modeRematch': 'Rematch',
    'crypt.modeShadow': 'Shadow Rematch',
    'crypt.modeShadowShort': 'Shadow',
    'crypt.shadowSideRule': 'Side: {color} — win to earn the Shadow pip.',
    'crypt.rematchSideRule': 'Side: {color} — replay your cleared side (e.g. to chase Pure Victory).',
    'crypt.randomSideRule': 'Side: Random (coin flip) — win on either color to earn Slay.',
    'crypt.randomRuleSlain': 'Challenge rolls a random side. Switch to Shadow Rematch to guarantee {color}.',
    'crypt.masteredSideLabel': 'Both Sides Conquered · Choose Side',
    'crypt.blackOnlyRule': 'Ambush Rule: First clear is Black-only. White opens on Shadow Rematch.',
    'crypt.blackOnlyRuleSlain': 'Challenge plays Black. Switch to Shadow Rematch to play White.',
    'crypt.whiteOnlyRule': 'Trial Rule: First clear plays White. Black opens on Shadow Rematch.',
    'crypt.veilForcesBlackRule': 'Veil of Shadows: Forces Black without Foresight or Vitality bar.',
    'crypt.rulesSummary': 'Souls Rules · {flasks} Hourglass(es) · {foresight} Foresight',
    'crypt.rulesStaggerOn': 'Boss Stagger',
    'crypt.rulesIroncladOn': '1× Heavy Hit',
    'crypt.rulesDreadBellOn': 'Dread Bell',
    'crypt.rulesFocusCensorOn': 'Focus Censer',
    'crypt.cursedSlotLabel': 'Oath',
    'crypt.cursedSlotOff': 'None',
    'crypt.cursedSlotHint': 'Empty Cursed Oath slot — click to choose a Cursed Seal (preserves Pure Victory)',
    'crypt.cursedClickUnbind': 'Click to unbind',
    'crypt.cursedToggleAria': 'Choose a Cursed Seal',
    'crypt.cursedActiveAria': 'Unbind {name}',
    'crypt.cursedTrayAria': 'Cursed Seals',
    'crypt.cursedTrayTitle': 'Cursed Oath (Preserves Pure Victory)',
    'crypt.cursedBind': 'Bind',
    'crypt.cursedBound': 'Bound',
    'crypt.cursedSuppressedTag': 'Muted',
    'crypt.cursedSuppressedHint': 'Suppressed while the active Cursed Seal is bound',
    'crypt.loadoutTitle': 'Relic Loadout',
    'crypt.loadoutSlotsAria': 'Equipped Relic slots',
    'crypt.loadoutVaultAria': 'Relic Vault',
    'crypt.loadoutEmptySlot': 'Slot {n}',
    'crypt.loadoutEmptyTitle': 'Empty Relic slot',
    'crypt.loadoutSlotEmptyHint': 'Empty Relic slot — click to open the Relic Vault',
    'crypt.loadoutClickUnequip': 'Click to unequip',
    'crypt.loadoutUnequipAria': 'Unequip {name}',
    'crypt.loadoutOpenSlotAria': 'Choose a Relic for slot {n}',
    'crypt.loadoutOpenVault': 'Relics ({count})',
    'crypt.loadoutHideVault': 'Hide Relics',
    'crypt.loadoutEquip': 'Equip',
    'crypt.loadoutEquipped': 'Equipped',
    'crypt.loadoutSlotsFull': 'Slots Full',
    'crypt.battleRelicsAria': 'Equipped Crypt Relics',
    'crypt.battleRelicCloseAria': 'Close relic details',
    'crypt.battleRelicStatusCharges': 'Charges remaining: {left}/{cap}',
    'crypt.battleRelicStatusSpent': 'Spent this fight',
    'crypt.battleRelicStatusFocusProgress': 'Clean streak: {cur}/{target}',
    'crypt.battleRelicStatusCursed': 'Cursed Oath active · Preserves Pure',
    'crypt.toastIroncladSpent': 'Ironclad Seal shattered — fight on!',
    'crypt.toastFocusCensorRestored': 'Censer of Focus — +1 Foresight restored',
    'crypt.activeRunResumeNote': 'An active Crypt encounter is waiting right where you left off.',
    'crypt.otherRunActive': 'Starting this fight replaces your paused run against {boss}.',
    'crypt.enterFight': 'Enter Fight',
    'crypt.enterShadowFight': 'Enter Shadow Rematch',
    'crypt.resumeFight': 'Resume Fight',
    'crypt.toastUnlocked': 'Crypt Reward: {summary}',
    'crypt.toastShard': '+{n} Hourglass ({cap} max)',
    'crypt.toastForesightShard': '+{n} Foresight ({cap} max)',
    'crypt.toastPathsOpened': 'Paths opened: {names}',
    'crypt.toastPipEarned': 'Mastery earned: {pips}',

    'stage.boardAria': 'Chessboard',
    'stage.matchBarTitle': 'Change Boss Elo, Side, or Rules',
    'stage.matchBarTitleCrypt': 'Crypt Encounter — rules governed by Sector progression',
    'stage.modeSouls': 'Souls',
    'stage.modeCheckmate': 'Checkmate',
    'stage.modeShadow': 'Shadow',
    'stage.noHitBadge': 'NO-HIT',
    'stage.noHitTitle': 'Flawless run — beat the boss with zero blunders and zero Hourglasses spent',
    'stage.pureBadge': 'PURE',
    'stage.pureTitle': 'Pure Victory — beat this Crypt boss with zero blunders and zero Relic uses',
    'stage.hourglassTitleUnlimited': 'Hourglasses: Unlimited (Practice — spending an Hourglass still costs NO-HIT). Click to configure.',
    'stage.hourglassTitleEmpty': 'No Hourglasses left — Restart Fight to refill. Click to configure.',
    'stage.hourglassTitleLeft': 'Hourglasses: {left}/{cap} left — rewind a mistake at the cost of NO-HIT. Click to configure.',
    'stage.hourglassTitleCryptEmpty': 'No Crypt Hourglasses left — Restart Fight to refill.',
    'stage.hourglassTitleCryptLeft': 'Crypt Hourglasses: {left}/{cap} left — rewind a mistake at the cost of Pure Victory.',

    'turn.yourTurn': 'Your Turn',
    'turn.inCheck': 'In Check!',
    'turn.thinking': 'Thinking…',
    'turn.loadingBoss': 'Loading Boss…',
    'turn.bossTurn': 'Boss Turn',
    'turn.judging': 'Judging…',
    'turn.paused': 'Paused',
    'turn.ended': 'Ended',

    'vitality.label': 'Vitality',
    'vitality.healthy': 'Healthy',
    'vitality.strong': 'Strong',
    'vitality.wounded': 'Wounded',
    'vitality.critical': 'Critical',
    'vitality.bleedNote': ' (2 turns triggers BLED OUT)',
    'vitality.titleSimple': 'Vitality: {state}{bleed}',
    'vitality.ariaSimple': 'Vitality: {state}{bleed}.',
    'vitality.titleShow': 'Vitality: {state}{bleed} — click to show engine score',
    'vitality.titleHide': 'Vitality: {state} ({eval}){bleed} — click to hide engine score',
    'vitality.ariaShow': 'Vitality: {state}{bleed}. Activate to show engine score.',
    'vitality.ariaHide': 'Vitality: {state}, engine score {eval}{bleed}. Activate to hide engine score.',

    'load.maia': 'Loading Maia-3…',
    'load.stockfish': 'Loading Stockfish…',
    'load.engines': 'Loading local engines…',
    'engine.maiaLoading': 'Loading… ({pct}%)',
    'engine.maiaReady': 'Ready · Local FP16 ONNX (Worker)',
    'engine.maiaMissing': 'Not compiled yet',
    'engine.judgeLoading': 'Loading…',
    'engine.judgeReady': 'Ready · Local WASM',
    'engine.judgeMissing': 'Not vendored yet',
    'engine.pillSfReadyMaiaLoading': 'SF Ready · Maia-3 {pct}%',
    'engine.pillMaiaReadySfLoading': 'Maia-3 · Loading SF…',
    'engine.pillLoadingSf': 'Loading SF…',
    'engine.pillBooting': 'Booting… {pct}%',
    'engine.pillAllReady': 'Maia-3 · SF Judge',
    'engine.pillMaiaOnly': 'Maia-3 · No Judge',
    'engine.subMaiaOnly': 'Maia-3 Only',
    'engine.pillSfFallback': 'SF Fallback · Setup Maia-3',
    'engine.subSfFallback': 'Stockfish Fallback',
    'engine.pillSetup': 'Setup Vendor Engines',
    'engine.subPreview': 'Local Preview AI',

    'missedPill.missedWin': 'Missed win',
    'missedPill.missedMate': 'Missed mate',
    'missedPill.simpleWin': 'Missed winning move',
    'missedPill.simpleMate': 'Missed checkmate',
    'missedPill.onMove': '{kind} on move {move}',
    'missedPill.withBest': '{kind}: {best}',
    'missedPill.withTag': '{kind} · {tag}',
    'missedPill.inspect': 'Inspect',
    'missedPill.dismissAria': 'Dismiss hint',

    'stagger.badge': 'STAGGERED',
    'stagger.prompt': 'Find the punish!',
    'stagger.aria': 'Boss staggered — find the punishing move',
    'riposte.badge': 'RIPOSTE!',
    'riposte.prompt': 'Punish landed',
    'riposte.aria': 'Riposte landed',
    'dreadBell.badge': 'DREAD BELL',
    'dreadBell.prompt': 'Mate threat — defend!',
    'dreadBell.aria': 'Dread Bell tolls — forced checkmate threat looms',

    'foresight.btnCount': 'Foresight ({n})',
    'foresight.btnUnlimited': 'Foresight (∞)',
    'foresight.btnTitle': 'Reveal a strategic principle hint for this turn (never spoils moves or breaks NO-HIT)',
    'foresight.btnTitleEmpty': 'No Foresight charges left — Restart Fight to refill',
    'foresight.btnTitleRevealed': 'Show the strategic hint already revealed for this turn (free)',
    'foresight.bannerTag': 'FORESIGHT',
    'foresight.safeBadge': 'NO-HIT SAFE',
    'foresight.safeBadgePure': 'PURE SAFE',
    'foresight.bannerAria': 'Foresight strategic hint',
    'foresight.dismissAria': 'Dismiss Foresight hint',
    'foresight.loading': 'Reading position…',
    'foresight.pieceOmenCue': 'Origin piece marked',
    'foresight.threeOmensCue': '{n} {unit} marked',

    'principle.deliver_mate.tag': 'Deliver checkmate',
    'principle.deliver_mate.hint': 'A forced checkmate is on the board — look for forcing checks.',
    'principle.promote_pawn.tag': 'Promote passed pawn',
    'principle.promote_pawn.hint': 'A pawn is ready to promote — calculate its coronation.',
    'principle.castle_safety.tag': 'Castle & activate rook',
    'principle.castle_safety.hint': 'Your King is exposed — look to castle.',
    'principle.win_fork.tag': 'Win material with fork',
    'principle.win_fork.hint': 'Look for a double attack — one move can threaten two targets at once.',
    'principle.tactical_pin.tag': 'Pin enemy piece',
    'principle.tactical_pin.hint': 'Two enemy pieces share a line — look for a pin.',
    'principle.tactical_skewer.tag': 'Skewer enemy pieces',
    'principle.tactical_skewer.hint': 'Two enemy pieces align — look for a skewer along a line.',
    'principle.capture_discovered.tag': 'Win material & unmask attack',
    'principle.capture_discovered.hint': 'A winning capture here also unmasks a hidden attack behind it.',
    'principle.discovered_attack.tag': 'Unleash discovered attack',
    'principle.discovered_attack.hint': 'Moving one piece can unmask a hidden attack behind it.',
    'principle.forcing_check.tag': 'Deliver forcing check',
    'principle.forcing_check.hint': 'Look for a forcing move — a sharp check can seize the initiative.',
    'principle.win_material.tag': 'Win hanging material',
    'principle.win_material.hint': 'An enemy piece is loose — look for a winning capture.',
    'principle.simplify_ahead.tag': 'Simplify while ahead',
    'principle.simplify_ahead.hint': "You're ahead — look for a clean piece trade to simplify.",
    'principle.defend_piece.tag': 'Defend hanging piece',
    'principle.defend_piece.hint': 'One of your pieces is loose — shore up its defense.',
    'principle.win_pawn.tag': 'Win free pawn',
    'principle.win_pawn.hint': 'An enemy pawn is undefended — check your captures.',
    'principle.trade_active.tag': 'Trade active piece',
    'principle.trade_active.hint': 'Look for a clean capture or piece trade to relieve pressure.',
    'principle.escape_check.tag': 'Defend against check',
    'principle.escape_check.hint': 'Your King is in check — find the safest escape or block.',
    'principle.advance_passed.tag': 'Advance passed pawn',
    'principle.advance_passed.hint': 'You have a passed pawn — look to push it forward.',
    'principle.develop_minor.tag': 'Develop minor piece',
    'principle.develop_minor.hint': 'Wake up an undeveloped piece on your back rank.',
    'principle.claim_open_file.tag': 'Claim open file',
    'principle.claim_open_file.hint': 'Look to claim an open or half-open file with a Rook or Queen.',
    'principle.create_threat.tag': 'Create forcing threat',
    'principle.create_threat.hint': 'Look for a forcing move — check, capture, or tactical threat.',
    'principle.control_center.tag': 'Fight for the center',
    'principle.control_center.hint': 'Contest the center with a pawn push to claim space.',
    'principle.centralize_piece.tag': 'Centralize piece',
    'principle.centralize_piece.hint': 'Look to centralize a piece onto a more active square.',
    'principle.improve_piece.tag': 'Improve piece activity',
    'principle.improve_piece.hint': 'Look to improve your least active piece.',
    'principle.tactical_strike.tag': 'Tactical strike',
    'principle.tactical_strike.hint': 'Look for a forcing capture or hidden tactical strike.',

    'replay.default': 'REPLAY · Board locked',
    'replay.fullGame': 'REPLAY · Full Game (board locked)',
    'replay.blunder': 'REPLAY · Inspecting your blunder (board locked)',
    'replay.bestLine': 'REPLAY · Best move line (board locked)',
    'replay.bleedGame': 'REPLAY · Bled Out · Full Game (board locked)',
    'replay.bleedMistakes': 'REPLAY · Bled Out · Mistakes (board locked)',
    'replay.compareMove': 'REPLAY · Comparing your move (board locked)',
    'replay.missedWin': 'REPLAY · Missed win line (board locked)',
    'replay.victory': 'REPLAY · Triumph · Full Game (board locked)',
    'replay.keyMistakes': 'REPLAY · Key mistakes (board locked)',

    'pm.regionAria': 'Post-mortem board analysis',
    'pm.controlsAria': 'Move replay controls',
    'pm.chipsAria': 'Move history sequence',
    'pm.showSteps': 'Show steps',
    'pm.hideSteps': 'Hide steps',
    'pm.compactBeatAria': 'Live tactical sequence',
    'pm.firstStepTitle': 'First step (Home)',
    'pm.firstStepAria': 'First step',
    'pm.startPosTitle': 'Starting position (Home)',
    'pm.beforeMoveTitle': 'Before move (Home)',
    'pm.prevMoveTitle': 'Previous move (Left Arrow)',
    'pm.prevMoveAria': 'Previous move',
    'pm.playPauseTitle': 'Play / Pause sequence (Space)',
    'pm.playPauseAria': 'Play or pause sequence',
    'pm.playTitle': 'Play sequence (Space)',
    'pm.pauseTitle': 'Pause sequence (Space)',
    'pm.nextMoveTitle': 'Next move (Right Arrow)',
    'pm.nextMoveAria': 'Next move',
    'pm.lastStepTitle': 'Last step (End)',
    'pm.lastStepAria': 'Last step',
    'pm.finalMoveTitle': 'Final move (End)',

    'pm.badgeBlunder': 'BLUNDER',
    'pm.badgeMissedWin': 'MISSED WIN',
    'pm.badgeMissedMate': 'MISSED MATE',
    'pm.badgeBledOut': 'BLED OUT',
    'pm.badgeGameLog': 'GAME LOG',
    'pm.badgeBestLine': 'BEST LINE',
    'pm.badgeBetterMove': 'BETTER MOVE',
    'pm.badgeTriumph': 'TRIUMPH',
    'pm.badgeNoHitTriumph': 'NO-HIT TRIUMPH',
    'pm.badgePureTriumph': 'PURE TRIUMPH',
    'pm.badgeCheckmate': 'CHECKMATE',
    'pm.badgeResigned': 'RESIGNED',
    'pm.badgeStalemate': 'STALEMATE',
    'pm.badgeDraw': 'DRAW',

    'pm.back': 'Back',
    'pm.analysis': 'Analysis',
    'pm.switchPrimaryTitle': 'Switch back to primary sequence',
    'pm.yourMove': 'Your move',
    'pm.compareMove': 'Compare move',
    'pm.compareTitle': 'Compare with the move you played',
    'pm.betterMoveBtn': 'Better move ▸',
    'pm.betterMoveBtnTag': 'Better: {tag} ▸',
    'pm.bestMoveBtn': 'Best: {best} ▸',
    'pm.playBestLineBtn': 'Play Best Line ▸',
    'pm.watchBestTitle': 'Watch the best move sequence on the board',
    'pm.backToPunish': '◂ Punish',
    'pm.showBetterMove': 'Show better move',
    'pm.showBetterWithTag': 'Better: {tag}',
    'pm.showPunishTitle': 'Show your mistake and the boss punish',
    'pm.showBetterTitle': 'Show the better move before your mistake',
    'pm.bestStaticBtn': 'Best: {best}',
    'pm.bestStaticTitle': 'Show best move before blunder',
    'pm.mistakesCount': 'Mistakes ({n})',
    'pm.mistakes': 'Mistakes',
    'pm.filterMistakesTitle': 'Filter to turning-point mistakes',
    'pm.returnToTitle': 'Return to {label}',
    'pm.fullGameCount': 'Full Game ({n})',
    'pm.gameCount': 'Game ({n})',
    'pm.browseGameTitle': 'Step back & forth through all played moves',
    'pm.simpleHeadlineBeforeAlt': 'Before your mistake — gold arrow shows the better move',
    'pm.simpleHeadlinePlayingAlt': 'Playing out the better move sequence',
    'pm.simpleHeadlineBeforeBest': 'Before your mistake — gold arrow shows a better move',
    'pm.simpleHeadlineCompare': 'Comparing the move you actually played',

    'pm.continue': 'Continue',
    'pm.continueTitle': 'Continue playing (Esc)',
    'pm.badgeHeavyHit': 'HEAVY HIT',
    'pm.takeTheHit': 'Take the Hit',
    'pm.takeTheHitTitle': 'Spend Ironclad Seal to survive this blunder and fight on down material (Esc)',
    'pm.rollback': 'Rollback',
    'pm.rewindMoveShort': 'Rewind M{move}',
    'pm.rewindMoveSimple': 'Rewind Move {move}',
    'pm.ironmanZero': 'Ironman (0)',
    'pm.noHourglasses': 'No Hourglasses',
    'pm.rollbackNoChargeTitle': 'No Hourglasses left — Restart Fight to refill',
    'pm.rollbackNoTargetTitle': 'No player move before this step to rewind to',
    'pm.rollbackToMoveTitle': 'Spend an Hourglass to rewind before move {move} (costs NO-HIT)',
    'pm.rollbackDefaultTitle': 'Spend an Hourglass to rewind your move (costs NO-HIT)',
    'pm.copy': 'Copy',
    'pm.copied': 'Copied!',
    'pm.copyExtAnalysis': ' Analysis',
    'pm.copyExtNotation': ' Notation',
    'pm.copyTitle': 'Copy FEN, PGN, and analysis line for external tools',
    'pm.restart': 'Restart Fight',
    'pm.fightAgain': 'Fight Again',
    'pm.restartTitle': 'Restart Fight and refill Hourglasses (R)',
    'pm.cryptMap': 'Crypt Map',
    'pm.cryptMapTitle': 'Return to the Crypt Map',

    'footer.streakTitle': 'Consecutive clean moves without a mistake',
    'footer.streakLabel': 'Streak:',
    'footer.bestLabel': 'Best',
    'footer.undo': 'Undo',
    'footer.undoTitleSouls': 'Spend an Hourglass to undo your last move (costs NO-HIT)',
    'footer.undoTitleCheckmate': 'Undo your last move',
    'footer.resign': 'Resign',
    'footer.resignTitle': 'Resign Fight (triggers YOU FELL)',
    'footer.copyPgn': 'Copy PGN',
    'footer.copyPgnTitle': 'Copy PGN to Clipboard',

    'legal.aria': 'Source code and licenses',
    'legal.sourceCode': 'Source Code',
    'legal.thirdParty': 'Third-Party Licenses',
    'legal.fuelDev': 'Fuel future development',
    'coffee.aria': 'Buy the creator a coffee',
    'coffee.bannerHook': 'Enjoying the Crypt?',
    'coffee.bannerDetail': 'Free, local & ad-free — buy me a coffee to fuel future updates.',
    'coffee.btnLabel': 'Buy me a coffee ({provider})',
    'coffee.btnTitle': 'Buy the creator a coffee on {provider}',
    'coffee.dismissTitle': 'Hide for 30 days',
    'coffee.dismissAria': 'Dismiss banner',
    'coffee.thankYouToast': 'Thank you for keeping the Crypt alive.',

    'splash.youFell': 'YOU FELL',
    'splash.heavyHit': 'HEAVY HIT',
    'splash.heavyHitTag': 'IRONCLAD SEAL',
    'splash.triumph': 'TRIUMPH',
    'splash.noHit': 'NO-HIT',
    'splash.pure': 'PURE',
    'splash.bledOut': 'BLED OUT',
    'splash.stalemate': 'STALEMATE',
    'splash.draw': 'DRAW',
    'splash.promptBoardHtml': 'Tap anywhere<span class="kbd-hint"> or press <kbd>Space</kbd></span> to inspect board',
    'splash.promptPunishHtml': 'Tap anywhere<span class="kbd-hint"> or press <kbd>Space</kbd></span> to see how it punishes you',
    'splash.promptBleedHtml': 'Tap anywhere<span class="kbd-hint"> or press <kbd>Space</kbd></span> to inspect the turning points',

    'summary.victory': '{boss} ({elo} Elo) checkmated in {moves} {moveWord}.',
    'summary.checkmateLoss': 'Checkmated by {boss} ({elo} Elo) on move {moves}.',
    'summary.resign': 'You surrendered to {boss} ({elo} Elo).',
    'summary.draw': '{reason} against {boss} ({elo} Elo).',
    'draw.stalemate': 'Stalemate',
    'draw.repetition': 'Threefold repetition',
    'draw.fiftyMove': '50-move rule',
    'draw.insufficient': 'Insufficient material',
    'draw.generic': 'Draw',

    'toast.soulsIronman': 'Souls Mode (Ironman): Zero Hourglasses — a single blunder ends the run.',
    'toast.soulsMode': 'Souls Mode: Blunders trigger YOU FELL — spend an Hourglass to rewind, or Restart Fight.',
    'toast.checkmateMode': 'Checkmate Mode: Play uninterrupted — only checkmate or resignation triggers YOU FELL.',
    'toast.newCapNextRestart': 'New cap ({cap} {unit}) applies on next Restart.',
    'toast.ledgerCleared': 'Boss ledger cleared.',
    'toast.analysisCopied': 'Analysis & PGN copied.',
    'toast.notationCopied': 'Game notation copied.',
    'toast.pgnCopied': 'PGN copied to clipboard.',
    'toast.clipboardBlocked': 'Clipboard blocked — check browser permissions.',
    'toast.saveExported': 'Save backup downloaded.',
    'toast.saveExportCopied': 'Save backup JSON copied to clipboard.',
    'toast.saveImported': 'Save backup restored.',
    'toast.saveImportFailed': 'Invalid save JSON — existing progress kept intact.',

    'settings.heading': 'Settings & Ledger',
    'settings.closeAria': 'Close',
    'settings.secMatch': 'Match',
    'settings.bossSideMode': 'Boss, Side & Mode',
    'settings.bossSideModeSub': 'Choose your Maia-3 boss tier, color, and stakes',
    'settings.bossEloAria': 'Boss Elo',
    'settings.bossEloTitle': 'Select Boss Elo',
    'settings.sideAria': 'Play side',
    'settings.sideTitle': 'Play as Random, White, or Black',
    'settings.sideRandom': 'Random',
    'settings.sideWhite': 'White',
    'settings.sideBlack': 'Black',
    'settings.deathModeAria': 'Death Rule Mode',
    'settings.modeSoulsTitle': 'Blunders & Slow Bleed trigger YOU FELL — spend an Hourglass to rewind, or Restart Fight',
    'settings.modeCheckmateTitle': 'Play uninterrupted — YOU FELL triggers only on checkmate or resignation',
    'settings.deathModeHintSouls': 'Souls: Blunders & Slow Bleed trigger YOU FELL — spend Hourglasses to rewind',
    'settings.deathModeHintCheckmate': 'Checkmate: Play uninterrupted — YOU FELL triggers only on checkmate or resignation',

    'bossModal.heading': 'Choose Boss',
    'bossModal.subtitle': 'Select your Maia-3 opponent, side, and ruleset',
    'bossModal.rosterAria': 'Boss Roster',
    'bossModal.sideLabel': 'Play Side',
    'bossModal.modeLabel': 'Rules',
    'bossModal.unchallenged': 'Unchallenged',
    'bossModal.record': '{kills}W · {deaths}L',
    'bossModal.recordStreak': '{kills}W · {deaths}L · Best {streak}',
    'bossModal.openSettings': 'Settings',
    'bossModal.challenge': 'Challenge Boss',
    'bossModal.apply': 'Apply Rules',
    'bossModal.done': 'Done',
    'bossModal.currentTag': 'Active',

    'settings.hourglassesLabel': 'Rewind Charges (Hourglasses)',
    'settings.hourglassesAria': 'Hourglasses per Fight',
    'settings.hourglassesIronman': '0 · Ironman',
    'settings.hourglassesPractice': '∞ · Practice',
    'settings.hourglassesHintIronman': 'Ironman: Zero Hourglasses — a single blunder ends the run',
    'settings.hourglassesHintPractice': 'Practice: Unlimited Hourglass rewinds (spending one still costs NO-HIT)',
    'settings.hourglassesHintCount': '{cap} {unit} per fight · Rewind costs NO-HIT · Restart Fight refills',

    'settings.bossPaceLabel': 'Boss Pacing',
    'settings.bossPaceAria': 'Boss Move Pacing',
    'settings.bossPaceSnappy': 'Snappy',
    'settings.bossPaceHuman': 'Human-Like',
    'settings.bossPaceHintSnappy': 'Snappy: Crisp, near-instant boss replies (~260ms)',
    'settings.bossPaceHintHuman': 'Human-Like: Natural thinking cadence (~0.7–2.0s)',
    'settings.bossStylesLabel': 'Boss Styles',
    'settings.bossStylesSub': 'Roll a random playstyle persona & title for your boss each fight (any Elo)',
    'bossStyle.popoverTitle': 'Boss Styles',
    'bossStyle.activeTag': 'Active',
    'bossStyle.inspectAria': 'Inspect boss style: {style}',
    'bossStyle.closeAria': 'Close boss styles',

    'settings.secAssists': 'Assists',
    'settings.strictnessLabel': 'Judge Strictness (Souls Mode)',
    'settings.strictnessAria': 'Judge Strictness',
    'settings.strictnessStandard': 'Standard · ~2.5p',
    'settings.strictnessStrict': 'Strict · ~1.8p',
    'settings.strictnessHintStandard': 'Standard: Catches clear blunders (~2.5+ pawn swing) and forced mates',
    'settings.strictnessHintStrict': 'Strict: Punishes sharper tactical mistakes (~1.8+ pawn swing) and forced mates',

    'settings.missedWinLabel': 'Missed Win Review',
    'settings.missedWinAria': 'Missed Win Review',
    'settings.missedWinPause': 'Pause',
    'settings.missedWinHint': 'Hint',
    'settings.missedWinOff': 'Off',
    'settings.missedWinHintPause': 'Pause: Opens a gold review card when you miss a winning tactic (non-lethal)',
    'settings.missedWinHintHint': 'Hint: Shows a quiet non-blocking banner so play keeps flowing',
    'settings.missedWinHintOff': 'Off: Disables missed-win alerts; only blunders & bleed-outs are flagged',

    'settings.slowBleedLabel': 'Slow Bleed (BLED OUT)',
    'settings.slowBleedSub': 'Vitality: Critical (2 turns) triggers BLED OUT — Rewind to a turning point or Restart Fight',
    'settings.bossStaggerLabel': 'Boss Stagger Cues (Souls Mode)',
    'settings.bossStaggerSub': 'Signals when the boss blunders a punishable advantage (never spoils the move)',
    'settings.foresightLabel': 'Foresight',
    'settings.foresightAria': 'Foresight Strategic Hints',
    'settings.foresightOff': 'Off',
    'settings.foresightRun3': '3 / run',
    'settings.foresightUnlimited': 'Unlimited',
    'settings.foresightHintOff': 'Off: Hides Foresight hints during fights',
    'settings.foresightHintCount': '3 principle-only hints per fight · Never spoils squares or breaks NO-HIT',
    'settings.foresightHintUnlimited': 'Unlimited principle-only hints · Never spoils squares or breaks NO-HIT',
    'settings.threatLabel': 'Show Threat Arrow',
    'settings.threatSub': "Highlights the boss's strongest threat (training assist)",

    'settings.secDisplay': 'Display',
    'settings.languageLabel': 'Language / Język',
    'settings.languageSub': 'Updates interface & explanations live without resetting the fight',
    'settings.languageAria': 'Interface Language',
    'settings.interfaceLabel': 'Interface',
    'settings.interfaceAria': 'Interface Mode',
    'settings.interfaceStandard': 'Standard',
    'settings.interfaceSimple': 'Simple',
    'settings.interfaceHintStandard': 'Standard: Full chess notation & eval numbers (Simple hides them for compact arrow cards)',
    'settings.interfaceHintSimple': 'Simple: Hides chess notation & eval numbers and shows compact blunder cards with arrows',
    'settings.audioLabel': 'Procedural Web Audio',
    'settings.audioSub': 'Board clicks, check ring, YOU FELL drone',

    'settings.tabsAria': 'Settings sections',
    'settings.tabMatch': 'Match',
    'settings.tabAppearance': 'Appearance',
    'settings.tabAchievements': 'Achievements',
    'settings.tabSystem': 'System',
    'settings.secAppearance': 'Board, Pieces & Backlight',
    'settings.secAchievements': 'Achievements',
    'appearance.boardLabel': 'Board Stone',
    'appearance.piecesLabel': 'Piece Finish',
    'appearance.auraLabel': 'Board Backlight',
    'appearance.slotBoard': 'Board',
    'appearance.slotPieces': 'Pieces',
    'appearance.slotAura': 'Backlight',
    'appearance.openPickerAria': 'Choose {slot} (current: {current})',
    'appearance.auraLockedProgress': 'Unlocks at {need} achievements ({current}/{need})',
    'achievements.heading': 'Achievements',
    'achievements.progressAria': '{earned} of {total} achievements earned',
    'achievements.nextAuraHint': '{current}/{need} achievements to unlock {aura} Backlight',
    'achievements.allSectorAurasHint': 'All available Board Backlights unlocked — equip in Appearance',
    'achievements.listAria': 'Achievements',
    'achievements.statusEarned': 'Earned',
    'achievements.statusLocked': 'Locked',
    'achievements.cursedVictories': 'Cursed Victories',

    'settings.secLedger': 'Ledger & Local Engines',
    'settings.enginesLabel': 'Local Engines (Zero External Calls)',
    'settings.enginesSubHtml': 'All binaries load strictly from <code>./vendor/</code>',
    'settings.engineOpponent': 'Opponent · Maia-3 5M',
    'settings.engineJudge': 'Judge · Stockfish WASM',
    'settings.checking': 'Checking…',
    'settings.vendorHintHtml': 'To run official self-hosted Maia-3 + Stockfish locally, follow <code>chesscrypt/vendor/README.md</code> and run <code>tools/export_maia3_onnx.py</code>.',
    'settings.ledgerLabel': 'Boss Kill Ledger',
    'settings.ledgerSub': 'Kills, deaths & best clean streaks stored locally',
    'settings.ledgerRowMeta': 'Kills: {kills} · Deaths: {deaths} · Best streak: {streak}',
    'settings.saveBackupLabel': 'Save Backup (JSON)',
    'settings.cryptScopeNote': 'Crypt bosses, Hourglasses, and Relics are governed by your Crypt progression & Loadout. Switch to Trainer to customize free-play rules.',
    'settings.saveBackupSub': 'Export or restore all local Trainer & Crypt progress',
    'settings.exportSave': 'Export Save JSON',
    'settings.importSave': 'Import Save JSON',
    'settings.importSaveAria': 'Import Save JSON file',
    'settings.saveExported': 'Save backup downloaded.',
    'settings.saveExportCopied': 'Save backup JSON copied to clipboard.',
    'settings.saveImported': 'Save backup restored cleanly.',
    'settings.saveImportFailed': 'Import rejected: {reason}',
    'settings.saveErrReadFailed': 'unable to read file',
    'settings.saveErrEmpty': 'file contains no save data',
    'settings.saveErrTooLarge': 'file exceeds 512 KB limit',
    'settings.saveErrMalformed': 'malformed JSON syntax',
    'settings.saveErrInvalidFormat': 'not a Chess Crypt save backup',
    'settings.saveErrUnsupportedVersion': 'unsupported backup schema version',
    'settings.saveErrInvalidSchema': 'invalid or corrupted save fields',
    'settings.saveErrStorageFailed': 'browser storage write failed',
    'settings.licensesLabel': 'Source & Licenses (AGPL-3.0)',
    'settings.licensesSub': 'Corresponding source for this app, Maia-3, Stockfish, and ONNX Runtime Web',
    'settings.linkAppSource': 'App Source',
    'settings.linkAgpl': 'AGPL-3.0 License',
    'settings.linkThirdParty': 'Third-Party Notices',
    'settings.resetLedger': 'Reset Ledger',
    'settings.done': 'Done',

    'help.heading': 'How to Play',
    'help.introHtml': 'Face human-like Maia-3 chess bosses under Soulslike stakes in <strong>Souls</strong> mode, or switch to <strong>Checkmate</strong> mode for uninterrupted games where only checkmate or resignation kills.',
    'help.tagFell': 'YOU FELL',
    'help.titleFell': 'Blunders → YOU FELL',
    'help.descFell': 'Stockfish judges every move. Big mistakes halt the game and replay the exact refutation on the board, along with the best move you missed.',
    'help.tagHourglass': 'HOURGLASS',
    'help.titleHourglass': 'Hourglasses → Limited Rewinds',
    'help.descHourglassHtml': 'Spend an Hourglass to undo a blunder or rewind to a losing turning point. <strong>Restart Fight</strong> refills your Hourglasses. Configure 0 (Ironman), 1, 3, or ∞ in Settings.',
    'help.tagNoHit': 'NO-HIT',
    'help.titleNoHit': 'NO-HIT → Flawless Run',
    'help.descNoHitHtml': 'Beat the boss without blundering, bleeding out, or spending an Hourglass to earn a <strong>NO-HIT</strong> triumph.',
    'help.tagVitality': 'HP BAR',
    'help.titleVitality': 'Vitality Bar → Position Health',
    'help.descVitalityHtml': 'Full when even or winning (glows ember-gold when ahead); drains as your position worsens. Staying at <strong>Vitality: Critical (2 turns)</strong> triggers <strong>BLED OUT</strong> — spend an Hourglass to <strong>Rewind</strong> to a turning point, or <strong>Restart Fight</strong>. In Standard mode, tap the bar to toggle the numeric engine score.',
    'help.tagStagger': 'STAGGER',
    'help.titleStagger': 'Boss Stagger & Riposte',
    'help.descStaggerHtml': 'When the boss blunders into a punishable position, their plaque pulses <strong>STAGGERED</strong> without spoiling the move. Find the punish to land a golden <strong>RIPOSTE!</strong> (toggleable under Assists).',
    'help.tagForesight': 'FORESIGHT',
    'help.titleForesight': 'Foresight → Principle Hints',
    'help.descForesightHtml': 'Tap <strong>Foresight</strong> for a spoiler-free strategic principle (such as castling, claiming an open file, or spotting a fork) — never reveals squares and never breaks <strong>NO-HIT</strong>.',
    'help.shortcutsHtml': '<strong>Shortcuts:</strong> <kbd>Space</kbd> dismiss / replay · <kbd>←</kbd> <kbd>→</kbd> step · <kbd>Esc</kbd> continue · <kbd>R</kbd> restart (post-mortem) · <kbd>M</kbd> mute · <kbd>?</kbd> help',
    'help.supportText': 'Chess Crypt is free, local, and ad-free. If it helped sharpen your chess, consider buying me a coffee.',
    'help.supportBtn': 'Buy me a coffee · {provider}',
    'help.openSettings': 'Settings',
    'help.gotIt': 'Got It',

    'board.choosePromotionAria': 'Choose promotion piece',
    'board.promoteToAria': 'Promote to {piece}'
  },

  pl: {
    'meta.title': 'Chess Crypt — Ludzcy bossowie, zero litości',
    'meta.description': 'Szachy w stylu soulslike przeciwko lokalnym bossom Maia-3 z sędzią błędów Stockfish WASM, cofaniem Klepsydrą, proceduralnym audio i grą bez obrażeń.',

    'brand.homeAria': 'Strona główna SzumiecM',
    'header.engineInspectTitle': 'Sprawdź stan lokalnych silników',
    'header.booting': 'Start…',
    'header.engineSubLocal': 'Maia-3 · Lokalnie',
    'header.restartTitle': 'Nowa walka (odnawia Klepsydry)',
    'header.restartAria': 'Nowa walka',
    'header.muteTitle': 'Przełącz dźwięk (M)',
    'header.muteAria': 'Przełącz dźwięk',
    'header.fullscreenEnterTitle': 'Pełny ekran',
    'header.fullscreenExitTitle': 'Wyjdź z pełnego ekranu',
    'header.fullscreenEnterAria': 'Włącz pełny ekran',
    'header.fullscreenExitAria': 'Wyjdź z pełnego ekranu',
    'header.helpTitle': 'Jak grać (?)',
    'header.helpAria': 'Jak grać',
    'header.settingsTitle': 'Ustawienia i Kronika',
    'header.settingsAria': 'Ustawienia i Kronika',
    'header.modeAria': 'Tryb gry',
    'header.modeTrainer': 'Trening',
    'header.modeCrypt': 'Krypta',
    'header.cryptMapTitle': 'Wróć do Mapy Krypty',
    'header.cryptMapAria': 'Wróć do Mapy Krypty',
    'header.cryptMapLabel': 'Mapa Krypty',

    'crypt.shellAria': 'Kampania Krypty',
    'crypt.sectorEyebrow': 'Sektor I · 600–1200 Elo',
    'crypt.entranceTitle': 'Zewnętrzna Nawa',
    'crypt.entranceSubtitle': 'Wejście do Krypty',
    'crypt.entranceCopy': 'Za tą bramą czekają wyselekcjonowani bossowie, Relikwie, odłamki Klepsydr i trzy pieczęcie mistrzostwa — w 100% prawdziwe szachy FIDE bez udziwnień w zasadach.',
    'crypt.metricsAria': 'Postęp w Krypcie',
    'crypt.metricPips': 'Pieczęcie',
    'crypt.crestIron': 'Żelazo',
    'crypt.crestGilded': 'Złoto',
    'crypt.crestAshen': 'Popiół',
    'crypt.crestAbyssal': 'Otchłań',
    'crypt.sectorPrefix': 'Sektor',
    'crypt.sectorSwitcherAria': 'Sektory Krypty',
    'crypt.sectorLockedByBoss': 'Sektor {roman} — pokonaj: {boss}, by odpieczętować',
    'crypt.sectorLockedGeneric': 'Sektor {roman} — Zapieczętowany',
    'crypt.teaserSealed': 'Zapieczętowany',
    'crypt.teaserUnsealed': 'Otwarty · Wejdź',
    'crypt.completionCrestLabel': 'Mistrzostwo Kampanii',
    'crypt.completionCrestFinal': 'Ostatnie Sanktuarium',
    'crypt.completionCrestConquered': 'Krypta Podbita',
    'crypt.completionCrestMastered': 'Komplet 81 pieczęci',
    'crypt.completionCrestHint': 'Łączna liczba zdobytych pieczęci we wszystkich czterech Sektorach.',
    'crypt.briefingAria': 'Odprawa przed walką',
    'crypt.tierThreshold': 'Próg',
    'crypt.tierSideCrypt': 'Boczna Krypta',
    'crypt.tierWarden': 'Strażnik',
    'crypt.tierLord': 'Władca Sektora',
    'crypt.statusLocked': 'Zapieczętowany',
    'crypt.statusOpen': 'Dostępny',
    'crypt.statusSlain': 'Pokonany',
    'crypt.statusInProgress': 'W toku',
    'crypt.mimicTag': 'Mimik',
    'crypt.mimicReadStudying': 'Odczyt Mimika · Obserwacja',
    'crypt.mimicReadAdapted': 'Odczyt Mimika · Kontrprzygotowanie',
    'crypt.optionalDetour': 'Opcjonalna ścieżka',
    'crypt.masteryLabel': 'Pieczęcie mistrzostwa',
    'crypt.attemptsMeta': 'Próby: {n}',
    'crypt.pipSlay': 'Triumf',
    'crypt.pipShadow': 'Odwet',
    'crypt.pipPure': 'Bez skazy',
    'crypt.pipSlayHint': 'Pokonaj tego bossa',
    'crypt.pipSlayDone': 'Pokonany: {color}',
    'crypt.pipShadowHint': 'Wygraj przeciwnym kolorem',
    'crypt.pipShadowWinAs': 'Wygraj: {color}',
    'crypt.pipShadowDone': 'Obie strony zdobyte',
    'crypt.pipPureHint': 'Bez podstawek i użycia relikwii',
    'crypt.pipPureDone': 'Bezbłędne zwycięstwo',
    'crypt.colorWhite': 'Białe',
    'crypt.colorBlack': 'Czarne',
    'crypt.colorOpposite': 'Przeciwny',
    'crypt.rewardsLabel': 'Nagrody za pierwszą wygraną',
    'crypt.rewardDrop': 'Łup',
    'crypt.rewardClaimed': 'Zdobyto',
    'crypt.dropKindShard': 'Odłamek Klepsydry',
    'crypt.dropKindForesightShard': 'Odłamek Intuicji',
    'crypt.dropKindRelic': 'Relikwia',
    'crypt.dropKindCursedSeal': 'Przeklęta Pieczęć',
    'crypt.dropKindCosmetic': 'Kosmetyk',
    'crypt.dropKindBadge': 'Osiągnięcie',
    'crypt.rewardShardName': '+{n} Odłamek Klepsydry',
    'crypt.rewardShardDetail': 'Na stałe zwiększa limit Klepsydr w Krypcie (+1).',
    'crypt.rewardForesightShardName': '+{n} Odłamek Intuicji',
    'crypt.rewardForesightShardDetail': 'Na stałe zwiększa limit Intuicji w Krypcie (+1).',
    'crypt.unlockOrGate': 'Pokonaj: {a} lub {b}, by otworzyć drogę.',
    'crypt.unlockSingle': 'Pokonaj: {boss}, by otworzyć tę drogę.',
    'crypt.encounterModeLabel': 'Rodzaj starcia',
    'crypt.modeChallenge': 'Wyzwanie',
    'crypt.modeRematch': 'Powtórka',
    'crypt.modeShadow': 'Odwet',
    'crypt.modeShadowShort': 'Odwet',
    'crypt.shadowSideRule': 'Kolor: {color} — wygraj, by zdobyć pieczęć Odwetu.',
    'crypt.rematchSideRule': 'Kolor: {color} — powtórz zdobyty kolor (np. po pieczęć Bez skazy).',
    'crypt.randomSideRule': 'Kolor: Losowy (rzut monetą) — wygraj dowolnym kolorem, by zdobyć Triumf.',
    'crypt.randomRuleSlain': 'Wyzwanie losuje kolor. Przełącz na Odwet, by zagrać: {color}.',
    'crypt.masteredSideLabel': 'Obie strony zdobyte · Wybierz kolor',
    'crypt.blackOnlyRule': 'Zasadzka: pierwsza wygrana tylko Czarnymi. Białe otwierają się w Odwecie.',
    'crypt.blackOnlyRuleSlain': 'Wyzwanie gra Czarnymi. Przełącz na Odwet, by zagrać Białymi.',
    'crypt.whiteOnlyRule': 'Próba: pierwsza wygrana Białymi. Czarne otwierają się w Odwecie.',
    'crypt.veilForcesBlackRule': 'Zasłona Cienia: wymusza grę Czarnymi bez Intuicji i paska Witalności.',
    'crypt.rulesSummary': 'Zasady Souls · Klepsydry: {flasks} · Intuicja: {foresight}',
    'crypt.rulesStaggerOn': 'Przełamanie bossa',
    'crypt.rulesIroncladOn': '1× Ciężki Cios',
    'crypt.rulesDreadBellOn': 'Dzwon Grozy',
    'crypt.rulesFocusCensorOn': 'Kadzielnica Skupienia',
    'crypt.cursedSlotLabel': 'Klątwa',
    'crypt.cursedSlotOff': 'Brak',
    'crypt.cursedSlotHint': 'Puste gniazdo Klątwy — kliknij, aby wybrać Przeklętą Pieczęć (zachowuje Bez skazy)',
    'crypt.cursedClickUnbind': 'Kliknij, aby zdjąć',
    'crypt.cursedToggleAria': 'Wybierz Przeklętą Pieczęć',
    'crypt.cursedActiveAria': 'Zdejmij: {name}',
    'crypt.cursedTrayAria': 'Przeklęte Pieczęcie',
    'crypt.cursedTrayTitle': 'Przeklęta Pieczęć (Zachowuje Bez skazy)',
    'crypt.cursedBind': 'Aktywuj',
    'crypt.cursedBound': 'Aktywna',
    'crypt.cursedSuppressedTag': 'Wyłączona',
    'crypt.cursedSuppressedHint': 'Wyłączona przez aktywną Przeklętą Pieczęć',
    'crypt.loadoutTitle': 'Ekwipunek relikwii',
    'crypt.loadoutSlotsAria': 'Założone gniazda relikwii',
    'crypt.loadoutVaultAria': 'Skarbiec relikwii',
    'crypt.loadoutEmptySlot': 'Gniazdo {n}',
    'crypt.loadoutEmptyTitle': 'Puste gniazdo relikwii',
    'crypt.loadoutSlotEmptyHint': 'Puste gniazdo — kliknij, aby otworzyć skarbiec relikwii',
    'crypt.loadoutClickUnequip': 'Kliknij, aby zdjąć',
    'crypt.loadoutUnequipAria': 'Zdejmij: {name}',
    'crypt.loadoutOpenSlotAria': 'Wybierz relikwię do gniazda {n}',
    'crypt.loadoutOpenVault': 'Relikwie ({count})',
    'crypt.loadoutHideVault': 'Zwiń relikwie',
    'crypt.loadoutEquip': 'Załóż',
    'crypt.loadoutEquipped': 'Założono',
    'crypt.loadoutSlotsFull': 'Brak miejsca',
    'crypt.battleRelicsAria': 'Założone relikwie w Krypcie',
    'crypt.battleRelicCloseAria': 'Zamknij opis relikwii',
    'crypt.battleRelicStatusCharges': 'Pozostałe ładunki: {left}/{cap}',
    'crypt.battleRelicStatusSpent': 'Zużyta w tej walce',
    'crypt.battleRelicStatusFocusProgress': 'Czyste ruchy: {cur}/{target}',
    'crypt.battleRelicStatusCursed': 'Przeklęta Pieczęć aktywna · Zachowuje Bez skazy',
    'crypt.toastIroncladSpent': 'Żelazna Pieczęć pękła — walcz dalej!',
    'crypt.toastFocusCensorRestored': 'Kadzielnica Skupienia — odnowiono +1 Intuicję',
    'crypt.activeRunResumeNote': 'Trwające starcie w Krypcie czeka dokładnie tam, gdzie je przerwano.',
    'crypt.otherRunActive': 'Rozpoczęcie tej walki zastąpi wstrzymane podejście z: {boss}.',
    'crypt.enterFight': 'Rozpocznij walkę',
    'crypt.enterShadowFight': 'Rozpocznij Odwet',
    'crypt.resumeFight': 'Wznów walkę',
    'crypt.toastUnlocked': 'Nagroda Krypty: {summary}',
    'crypt.toastShard': '+{n} Klepsydra (limit: {cap})',
    'crypt.toastForesightShard': '+{n} Intuicja (limit: {cap})',
    'crypt.toastPathsOpened': 'Otwarte ścieżki: {names}',
    'crypt.toastPipEarned': 'Nowe pieczęcie: {pips}',

    'stage.boardAria': 'Szachownica',
    'stage.matchBarTitle': 'Zmień Elo bossa, kolor lub zasady',
    'stage.matchBarTitleCrypt': 'Starcie w Krypcie — zasady wynikają z postępu Sektora',
    'stage.modeSouls': 'Souls',
    'stage.modeCheckmate': 'Mat',
    'stage.modeShadow': 'Odwet',
    'stage.noHitBadge': 'BEZ OBRAŻEŃ',
    'stage.noHitTitle': 'Bezbłędne podejście — pokonaj bossa bez podstawek i bez użycia Klepsydr',
    'stage.pureBadge': 'BEZ SKAZY',
    'stage.pureTitle': 'Pieczęć Bez skazy — pokonaj bossa w Krypcie bez podstawek i bez użycia relikwii',
    'stage.hourglassTitleUnlimited': 'Klepsydry: Bez limitu (Trening — cofnięcie nadal odbiera BEZ OBRAŻEŃ). Kliknij, aby skonfigurować.',
    'stage.hourglassTitleEmpty': 'Brak Klepsydr — Nowa walka odnawia ładunki. Kliknij, aby skonfigurować.',
    'stage.hourglassTitleLeft': 'Klepsydry: {left}/{cap} — cofnij błąd kosztem BEZ OBRAŻEŃ. Kliknij, aby skonfigurować.',
    'stage.hourglassTitleCryptEmpty': 'Brak Klepsydr Krypty — Nowa walka odnawia ładunki.',
    'stage.hourglassTitleCryptLeft': 'Klepsydry Krypty: {left}/{cap} — cofnij błąd kosztem pieczęci Bez skazy.',

    'turn.yourTurn': 'Twój ruch',
    'turn.inCheck': 'Szach!',
    'turn.thinking': 'Myśli…',
    'turn.loadingBoss': 'Ładowanie…',
    'turn.bossTurn': 'Ruch bossa',
    'turn.judging': 'Ocena…',
    'turn.paused': 'Pauza',
    'turn.ended': 'Koniec',

    'vitality.label': 'Witalność',
    'vitality.healthy': 'W pełni sił',
    'vitality.strong': 'Przewaga',
    'vitality.wounded': 'Ranny',
    'vitality.critical': 'Krytyczny',
    'vitality.bleedNote': ' (2 ruchy wywołują WYKRWAWIENIE)',
    'vitality.titleSimple': 'Witalność: {state}{bleed}',
    'vitality.ariaSimple': 'Witalność: {state}{bleed}.',
    'vitality.titleShow': 'Witalność: {state}{bleed} — kliknij, aby pokazać ocenę silnika',
    'vitality.titleHide': 'Witalność: {state} ({eval}){bleed} — kliknij, aby ukryć ocenę silnika',
    'vitality.ariaShow': 'Witalność: {state}{bleed}. Aktywuj, aby pokazać ocenę silnika.',
    'vitality.ariaHide': 'Witalność: {state}, ocena silnika {eval}{bleed}. Aktywuj, aby ukryć ocenę silnika.',

    'load.maia': 'Ładowanie Maia-3…',
    'load.stockfish': 'Ładowanie Stockfish…',
    'load.engines': 'Ładowanie lokalnych silników…',
    'engine.maiaLoading': 'Ładowanie… ({pct}%)',
    'engine.maiaReady': 'Gotowy · Lokalny FP16 ONNX (Worker)',
    'engine.maiaMissing': 'Nie skompilowano',
    'engine.judgeLoading': 'Ładowanie…',
    'engine.judgeReady': 'Gotowy · Lokalny WASM',
    'engine.judgeMissing': 'Brak pliku w vendor/',
    'engine.pillSfReadyMaiaLoading': 'SF gotowy · Maia-3 {pct}%',
    'engine.pillMaiaReadySfLoading': 'Maia-3 · Ładowanie SF…',
    'engine.pillLoadingSf': 'Ładowanie SF…',
    'engine.pillBooting': 'Start… {pct}%',
    'engine.pillAllReady': 'Maia-3 · Sędzia SF',
    'engine.pillMaiaOnly': 'Maia-3 · Bez sędziego',
    'engine.subMaiaOnly': 'Tylko Maia-3',
    'engine.pillSfFallback': 'Zapasowy SF · Ustaw Maia-3',
    'engine.subSfFallback': 'Zapasowy Stockfish',
    'engine.pillSetup': 'Skonfiguruj silniki',
    'engine.subPreview': 'Lokalne AI podglądowe',

    'missedPill.missedWin': 'Przeoczona wygrana',
    'missedPill.missedMate': 'Przeoczony mat',
    'missedPill.simpleWin': 'Przeoczony wygrywający ruch',
    'missedPill.simpleMate': 'Przeoczony mat',
    'missedPill.onMove': '{kind} w ruchu {move}',
    'missedPill.withBest': '{kind}: {best}',
    'missedPill.withTag': '{kind} · {tag}',
    'missedPill.inspect': 'Zobacz',
    'missedPill.dismissAria': 'Zamknij podpowiedź',

    'stagger.badge': 'PRZEŁAMANIE',
    'stagger.prompt': 'Wykorzystaj błąd!',
    'stagger.aria': 'Przełamanie bossa — wykorzystaj jego błąd',
    'riposte.badge': 'RIPOSTA!',
    'riposte.prompt': 'Błąd ukarany',
    'riposte.aria': 'Riposta zadana',
    'dreadBell.badge': 'DZWON GROZY',
    'dreadBell.prompt': 'Groźba mata — broń się!',
    'dreadBell.aria': 'Dzwon Grozy bije — grozi przymusowy mat',

    'foresight.btnCount': 'Intuicja ({n})',
    'foresight.btnUnlimited': 'Intuicja (∞)',
    'foresight.btnTitle': 'Pokaż strategiczną wskazówkę na ten ruch (nie zdradza pól i nie odbiera BEZ OBRAŻEŃ)',
    'foresight.btnTitleEmpty': 'Brak ładunków Intuicji — Nowa walka je odnawia',
    'foresight.btnTitleRevealed': 'Pokaż ponownie odkrytą wskazówkę na ten ruch (bez kosztu)',
    'foresight.bannerTag': 'INTUICJA',
    'foresight.safeBadge': 'BEZ UTRATY ODZNAKI',
    'foresight.safeBadgePure': 'BEZ SKAZY: OK',
    'foresight.bannerAria': 'Strategiczna wskazówka Intuicji',
    'foresight.dismissAria': 'Zamknij wskazówkę Intuicji',
    'foresight.loading': 'Analiza pozycji…',
    'foresight.pieceOmenCue': 'Oznaczono figurę',
    'foresight.threeOmensCue': 'Oznaczono {n} {unit}',

    'principle.deliver_mate.tag': 'Daj mata',
    'principle.deliver_mate.hint': 'Na szachownicy jest mat — szukaj forsujących szachów.',
    'principle.promote_pawn.tag': 'Promuj wolnego piona',
    'principle.promote_pawn.hint': 'Twój pion może dojść do promocji — przelicz ten wariant.',
    'principle.castle_safety.tag': 'Roszada i aktywacja wieży',
    'principle.castle_safety.hint': 'Twój król jest odsłonięty — rozważ roszadę.',
    'principle.win_fork.tag': 'Zdobądź materiał widełkami',
    'principle.win_fork.hint': 'Szukaj podwójnego uderzenia — jeden ruch może zagrozić dwóm celom naraz.',
    'principle.tactical_pin.tag': 'Zwiąż figurę rywala',
    'principle.tactical_pin.hint': 'Dwie figury rywala stoją na jednej linii — szukaj związania.',
    'principle.tactical_skewer.tag': 'Zastosuj szpilę',
    'principle.tactical_skewer.hint': 'Dwie figury rywala stoją na jednej linii — szukaj szpili.',
    'principle.capture_discovered.tag': 'Zdobądź materiał i odsłoń atak',
    'principle.capture_discovered.hint': 'Zyskowne bicie odsłoni tu jednocześnie ukryty atak.',
    'principle.discovered_attack.tag': 'Atak z odsłony',
    'principle.discovered_attack.hint': 'Ruch jednej bierki może odsłonić ukryty atak figury za nią.',
    'principle.forcing_check.tag': 'Daj forsujący szach',
    'principle.forcing_check.hint': 'Szukaj forsującego ruchu — ostry szach może przejąć inicjatywę.',
    'principle.win_material.tag': 'Zbij wiszącą figurę',
    'principle.win_material.hint': 'Jedna z figur rywala stoi bez pełnej obrony — szukaj zyskownego bicia.',
    'principle.simplify_ahead.tag': 'Uprość grę przez wymianę',
    'principle.simplify_ahead.hint': 'Masz przewagę — szukaj czystej wymiany figur, aby uprościć grę.',
    'principle.defend_piece.tag': 'Obroń wiszącą figurę',
    'principle.defend_piece.hint': 'Jedna z Twoich figur jest zagrożona — wzmocnij jej obronę lub wycofaj ją.',
    'principle.win_pawn.tag': 'Zbij niebronionego piona',
    'principle.win_pawn.hint': 'Jeden z pionów rywala nie ma obrony — sprawdź dostępne bicia.',
    'principle.trade_active.tag': 'Wymień aktywną figurę',
    'principle.trade_active.hint': 'Szukaj czystego bicia lub wymiany figur, by zmniejszyć presję.',
    'principle.escape_check.tag': 'Obroń się przed szachem',
    'principle.escape_check.hint': 'Twój król jest w szachu — znajdź najbezpieczniejszą obronę.',
    'principle.advance_passed.tag': 'Prowadź wolnego piona',
    'principle.advance_passed.hint': 'Masz wolnego piona — warto poprowadzić go do przodu.',
    'principle.develop_minor.tag': 'Rozwiń lekką figurę',
    'principle.develop_minor.hint': 'Wyprowadź nierozwiniętą figurę z pierwszej linii.',
    'principle.claim_open_file.tag': 'Opanuj otwartą linię',
    'principle.claim_open_file.hint': 'Poszukaj otwartej lub półotwartej linii dla wieży lub hetmana.',
    'principle.create_threat.tag': 'Stwórz groźbę taktyczną',
    'principle.create_threat.hint': 'Szukaj forsującego ruchu — szacha, bicia lub groźby taktycznej.',
    'principle.control_center.tag': 'Walcz o centrum',
    'principle.control_center.hint': 'Zawalcz o centrum ruchem piona, aby zyskać przestrzeń.',
    'principle.centralize_piece.tag': 'Scentralizuj figurę',
    'principle.centralize_piece.hint': 'Przenieś figurę bliżej centrum na bardziej aktywne pole.',
    'principle.improve_piece.tag': 'Aktywizuj figurę',
    'principle.improve_piece.hint': 'Poszukaj lepszego pola dla swojej najmniej aktywnej figury.',
    'principle.tactical_strike.tag': 'Uderzenie taktyczne',
    'principle.tactical_strike.hint': 'Szukaj forsującego bicia lub ukrytego uderzenia taktycznego.',

    'replay.default': 'POWTÓRKA · Szachownica zablokowana',
    'replay.fullGame': 'POWTÓRKA · Cała partia (szachownica zablokowana)',
    'replay.blunder': 'POWTÓRKA · Analiza podstawki (szachownica zablokowana)',
    'replay.bestLine': 'POWTÓRKA · Najlepsza linia (szachownica zablokowana)',
    'replay.bleedGame': 'POWTÓRKA · Wykrwawienie · Cała partia',
    'replay.bleedMistakes': 'POWTÓRKA · Wykrwawienie · Błędy',
    'replay.compareMove': 'POWTÓRKA · Porównanie Twojego ruchu',
    'replay.missedWin': 'POWTÓRKA · Przeoczona wygrana',
    'replay.victory': 'POWTÓRKA · Triumf · Cała partia',
    'replay.keyMistakes': 'POWTÓRKA · Kluczowe błędy',

    'pm.regionAria': 'Analiza po ruchu',
    'pm.controlsAria': 'Sterowanie powtórką ruchów',
    'pm.chipsAria': 'Sekwencja ruchów',
    'pm.showSteps': 'Pokaż kroki',
    'pm.hideSteps': 'Ukryj kroki',
    'pm.compactBeatAria': 'Sekwencja taktyczna na żywo',
    'pm.firstStepTitle': 'Pierwszy krok (Home)',
    'pm.firstStepAria': 'Pierwszy krok',
    'pm.startPosTitle': 'Pozycja startowa (Home)',
    'pm.beforeMoveTitle': 'Przed ruchem (Home)',
    'pm.prevMoveTitle': 'Poprzedni ruch (Strzałka w lewo)',
    'pm.prevMoveAria': 'Poprzedni ruch',
    'pm.playPauseTitle': 'Odtwórz / Pauza (Spacja)',
    'pm.playPauseAria': 'Odtwórz lub wstrzymaj sekwencję',
    'pm.playTitle': 'Odtwórz sekwencję (Spacja)',
    'pm.pauseTitle': 'Wstrzymaj sekwencję (Spacja)',
    'pm.nextMoveTitle': 'Następny ruch (Strzałka w prawo)',
    'pm.nextMoveAria': 'Następny ruch',
    'pm.lastStepTitle': 'Ostatni krok (End)',
    'pm.lastStepAria': 'Ostatni krok',
    'pm.finalMoveTitle': 'Ostatni ruch (End)',

    'pm.badgeBlunder': 'PODSTAWKA',
    'pm.badgeMissedWin': 'PRZEOCZONA WYGRANA',
    'pm.badgeMissedMate': 'PRZEOCZONY MAT',
    'pm.badgeBledOut': 'WYKRWAWIENIE',
    'pm.badgeGameLog': 'ZAPIS PARTII',
    'pm.badgeBestLine': 'NAJLEPSZA LINIA',
    'pm.badgeBetterMove': 'LEPSZY RUCH',
    'pm.badgeTriumph': 'TRIUMF',
    'pm.badgeNoHitTriumph': 'TRIUMF BEZ OBRAŻEŃ',
    'pm.badgePureTriumph': 'TRIUMF BEZ SKAZY',
    'pm.badgeCheckmate': 'MAT',
    'pm.badgeResigned': 'PODDANIE',
    'pm.badgeStalemate': 'PAT',
    'pm.badgeDraw': 'REMIS',

    'pm.back': 'Wróć',
    'pm.analysis': 'Analiza',
    'pm.switchPrimaryTitle': 'Wróć do głównej sekwencji',
    'pm.yourMove': 'Twój ruch',
    'pm.compareMove': 'Porównaj ruch',
    'pm.compareTitle': 'Porównaj z zagranym ruchem',
    'pm.betterMoveBtn': 'Lepszy ruch ▸',
    'pm.betterMoveBtnTag': 'Lepiej: {tag} ▸',
    'pm.bestMoveBtn': 'Najlepszy: {best} ▸',
    'pm.playBestLineBtn': 'Najlepsza linia ▸',
    'pm.watchBestTitle': 'Zobacz najlepszą sekwencję ruchów na szachownicy',
    'pm.backToPunish': '◂ Kara',
    'pm.showBetterMove': 'Pokaż lepszy ruch',
    'pm.showBetterWithTag': 'Lepiej: {tag}',
    'pm.showPunishTitle': 'Pokaż swój błąd i karę bossa',
    'pm.showBetterTitle': 'Pokaż lepszy ruch przed błędem',
    'pm.bestStaticBtn': 'Najlepszy: {best}',
    'pm.bestStaticTitle': 'Pokaż najlepszy ruch przed podstawką',
    'pm.mistakesCount': 'Błędy ({n})',
    'pm.mistakes': 'Błędy',
    'pm.filterMistakesTitle': 'Pokaż tylko kluczowe błędy',
    'pm.returnToTitle': 'Wróć do: {label}',
    'pm.fullGameCount': 'Cała partia ({n})',
    'pm.gameCount': 'Partia ({n})',
    'pm.browseGameTitle': 'Przeglądaj wszystkie zagrane ruchy',
    'pm.simpleHeadlineBeforeAlt': 'Przed Twoim błędem — złota strzałka pokazuje lepszy ruch',
    'pm.simpleHeadlinePlayingAlt': 'Odtwarzanie lepszej sekwencji ruchów',
    'pm.simpleHeadlineBeforeBest': 'Przed Twoim błędem — złota strzałka pokazuje lepszą opcję',
    'pm.simpleHeadlineCompare': 'Porównanie z ruchem, który został zagrany',

    'pm.continue': 'Kontynuuj',
    'pm.continueTitle': 'Kontynuuj partię (Esc)',
    'pm.badgeHeavyHit': 'CIĘŻKI CIOS',
    'pm.takeTheHit': 'Przyjmij cios',
    'pm.takeTheHitTitle': 'Zużyj Żelazną Pieczęć, by przetrwać tę podstawkę i walczyć dalej (Esc)',
    'pm.rollback': 'Cofnij',
    'pm.rewindMoveShort': 'Cofnij R{move}',
    'pm.rewindMoveSimple': 'Cofnij ruch {move}',
    'pm.ironmanZero': 'Ironman (0)',
    'pm.noHourglasses': 'Brak Klepsydr',
    'pm.rollbackNoChargeTitle': 'Brak Klepsydr — Nowa walka odnawia ładunki',
    'pm.rollbackNoTargetTitle': 'Brak Twojego ruchu przed tym krokiem do cofnięcia',
    'pm.rollbackToMoveTitle': 'Zużyj Klepsydrę, aby cofnąć przed ruch {move} (odbiera BEZ OBRAŻEŃ)',
    'pm.rollbackDefaultTitle': 'Zużyj Klepsydrę, aby cofnąć swój ruch (odbiera BEZ OBRAŻEŃ)',
    'pm.copy': 'Kopiuj',
    'pm.copied': 'Skopiowano!',
    'pm.copyExtAnalysis': ' analizę',
    'pm.copyExtNotation': ' zapis',
    'pm.copyTitle': 'Kopiuj FEN, PGN i linię analizy do narzędzi zewnętrznych',
    'pm.restart': 'Nowa walka',
    'pm.fightAgain': 'Walcz znów',
    'pm.restartTitle': 'Nowa walka i odnowienie Klepsydr (R)',
    'pm.cryptMap': 'Mapa Krypty',
    'pm.cryptMapTitle': 'Wróć do Mapy Krypty',

    'footer.streakTitle': 'Kolejne czyste ruchy bez błędu',
    'footer.streakLabel': 'Seria:',
    'footer.bestLabel': 'Rekord',
    'footer.undo': 'Cofnij',
    'footer.undoTitleSouls': 'Zużyj Klepsydrę, aby cofnąć ostatni ruch (odbiera BEZ OBRAŻEŃ)',
    'footer.undoTitleCheckmate': 'Cofnij ostatni ruch',
    'footer.resign': 'Poddaj',
    'footer.resignTitle': 'Poddaj walkę (wywołuje POLEGŁEŚ)',
    'footer.copyPgn': 'Kopiuj PGN',
    'footer.copyPgnTitle': 'Kopiuj PGN do schowka',

    'legal.aria': 'Kod źródłowy i licencje',
    'legal.sourceCode': 'Kod źródłowy',
    'legal.thirdParty': 'Licencje zewnętrzne',
    'legal.fuelDev': 'Postaw kawę na rozwój',
    'coffee.aria': 'Postaw twórcy kawę',
    'coffee.bannerHook': 'Podoba Ci się Krypta?',
    'coffee.bannerDetail': 'Darmowa, lokalna i bez reklam — postaw mi kawę na dalszy rozwój.',
    'coffee.btnLabel': 'Postaw kawę ({provider})',
    'coffee.btnTitle': 'Postaw twórcy kawę na {provider}',
    'coffee.dismissTitle': 'Ukryj na 30 dni',
    'coffee.dismissAria': 'Zamknij pasek',
    'coffee.thankYouToast': 'Dzięki za utrzymanie Krypty przy życiu.',

    'splash.youFell': 'POLEGŁEŚ',
    'splash.heavyHit': 'CIĘŻKI CIOS',
    'splash.heavyHitTag': 'ŻELAZNA PIECZĘĆ',
    'splash.triumph': 'TRIUMF',
    'splash.noHit': 'BEZ OBRAŻEŃ',
    'splash.pure': 'BEZ SKAZY',
    'splash.bledOut': 'WYKRWAWIENIE',
    'splash.stalemate': 'PAT',
    'splash.draw': 'REMIS',
    'splash.promptBoardHtml': 'Dotknij ekranu<span class="kbd-hint"> lub naciśnij <kbd>Spację</kbd></span>, aby zbadać szachownicę',
    'splash.promptPunishHtml': 'Dotknij ekranu<span class="kbd-hint"> lub naciśnij <kbd>Spację</kbd></span>, aby zobaczyć karę',
    'splash.promptBleedHtml': 'Dotknij ekranu<span class="kbd-hint"> lub naciśnij <kbd>Spację</kbd></span>, aby przejrzeć punkty zwrotne',

    'summary.victory': '{boss} ({elo} Elo) — mat w {moves} {moveWord}.',
    'summary.checkmateLoss': 'Mat od: {boss} ({elo} Elo) w ruchu {moves}.',
    'summary.resign': 'Poddano partię z: {boss} ({elo} Elo).',
    'summary.draw': '{reason} przeciwko: {boss} ({elo} Elo).',
    'draw.stalemate': 'Pat',
    'draw.repetition': 'Trzykrotne powtórzenie pozycji',
    'draw.fiftyMove': 'Reguła 50 ruchów',
    'draw.insufficient': 'Niewystarczający materiał',
    'draw.generic': 'Remis',

    'toast.soulsIronman': 'Tryb Souls (Ironman): Zero Klepsydr — jedna podstawka kończy podejście.',
    'toast.soulsMode': 'Tryb Souls: Podstawki wywołują POLEGŁEŚ — cofnij Klepsydrą lub zacznij Nową walkę.',
    'toast.checkmateMode': 'Tryb Mat: Gra bez przerw — POLEGŁEŚ tylko przy macie lub poddaniu.',
    'toast.newCapNextRestart': 'Nowy limit ({cap} {unit}) zadziała od następnej walki.',
    'toast.ledgerCleared': 'Kronika bossów wyczyszczona.',
    'toast.analysisCopied': 'Analiza i PGN skopiowane.',
    'toast.notationCopied': 'Zapis partii skopiowany.',
    'toast.pgnCopied': 'PGN skopiowano do schowka.',
    'toast.clipboardBlocked': 'Schowek zablokowany — sprawdź uprawnienia przeglądarki.',
    'toast.saveExported': 'Pobrano kopię zapisu.',
    'toast.saveExportCopied': 'Skopiowano kopię zapisu JSON do schowka.',
    'toast.saveImported': 'Przywrócono kopię zapisu.',
    'toast.saveImportFailed': 'Nieprawidłowy plik JSON — zachowano obecny postęp.',

    'settings.heading': 'Ustawienia i Kronika',
    'settings.closeAria': 'Zamknij',
    'settings.secMatch': 'Partia',
    'settings.bossSideMode': 'Boss, Kolor i Tryb',
    'settings.bossSideModeSub': 'Wybierz poziom bossa Maia-3, kolor bierek i stawkę',
    'settings.bossEloAria': 'Elo bossa',
    'settings.bossEloTitle': 'Wybierz Elo bossa',
    'settings.sideAria': 'Kolor bierek',
    'settings.sideTitle': 'Graj jako Losowy, Białe lub Czarne',
    'settings.sideRandom': 'Losowy',
    'settings.sideWhite': 'Białe',
    'settings.sideBlack': 'Czarne',
    'settings.deathModeAria': 'Tryb porażki',
    'settings.modeSoulsTitle': 'Podstawki i Wykrwawienie wywołują POLEGŁEŚ — cofnij Klepsydrą lub zacznij Nową walkę',
    'settings.modeCheckmateTitle': 'Gra bez przerw — POLEGŁEŚ tylko przy macie lub poddaniu',
    'settings.deathModeHintSouls': 'Souls: Podstawki i Wykrwawienie wywołują POLEGŁEŚ — cofaj błędy Klepsydrą',
    'settings.deathModeHintCheckmate': 'Mat: Gra bez przerw — POLEGŁEŚ tylko przy macie lub poddaniu',

    'bossModal.heading': 'Wybierz bossa',
    'bossModal.subtitle': 'Wybierz poziom bossa Maia-3, kolor bierek i zasady',
    'bossModal.rosterAria': 'Lista bossów',
    'bossModal.sideLabel': 'Kolor bierek',
    'bossModal.modeLabel': 'Zasady',
    'bossModal.unchallenged': 'Bez walk',
    'bossModal.record': '{kills}W · {deaths}P',
    'bossModal.recordStreak': '{kills}W · {deaths}P · Rekord {streak}',
    'bossModal.openSettings': 'Ustawienia',
    'bossModal.challenge': 'Wyzwij bossa',
    'bossModal.apply': 'Zastosuj zasady',
    'bossModal.done': 'Gotowe',
    'bossModal.currentTag': 'Aktywny',

    'settings.hourglassesLabel': 'Ładunki cofania (Klepsydry)',
    'settings.hourglassesAria': 'Klepsydry na walkę',
    'settings.hourglassesIronman': '0 · Ironman',
    'settings.hourglassesPractice': '∞ · Trening',
    'settings.hourglassesHintIronman': 'Ironman: Zero Klepsydr — jedna podstawka kończy podejście',
    'settings.hourglassesHintPractice': 'Trening: Nieograniczone cofanie Klepsydrą (cofnięcie nadal odbiera BEZ OBRAŻEŃ)',
    'settings.hourglassesHintCount': '{cap} {unit} na walkę · Cofnięcie odbiera BEZ OBRAŻEŃ · Nowa walka odnawia',

    'settings.bossPaceLabel': 'Tempo bossa',
    'settings.bossPaceAria': 'Tempo ruchów bossa',
    'settings.bossPaceSnappy': 'Szybkie',
    'settings.bossPaceHuman': 'Ludzkie',
    'settings.bossPaceHintSnappy': 'Szybkie: Natychmiastowe odpowiedzi bossa (~260 ms)',
    'settings.bossPaceHintHuman': 'Ludzkie: Naturalne tempo namysłu (~0,7–2,0 s)',
    'settings.bossStylesLabel': 'Style bossów',
    'settings.bossStylesSub': 'Losuje styl gry i przydomek bossa w każdej walce (dowolne Elo)',
    'bossStyle.popoverTitle': 'Style bossów',
    'bossStyle.activeTag': 'Aktywny',
    'bossStyle.inspectAria': 'Sprawdź styl bossa: {style}',
    'bossStyle.closeAria': 'Zamknij style bossów',

    'settings.secAssists': 'Pomoc',
    'settings.strictnessLabel': 'Surowość sędziego (Tryb Souls)',
    'settings.strictnessAria': 'Surowość sędziego',
    'settings.strictnessStandard': 'Standard · ~2,5p',
    'settings.strictnessStrict': 'Surowy · ~1,8p',
    'settings.strictnessHintStandard': 'Standard: Wyłapuje wyraźne podstawki (~2,5+ piona) i wymuszone maty',
    'settings.strictnessHintStrict': 'Surowy: Karze ostrzejsze błędy taktyczne (~1,8+ piona) i wymuszone maty',

    'settings.missedWinLabel': 'Przeoczona wygrana',
    'settings.missedWinAria': 'Przegląd przeoczonej wygranej',
    'settings.missedWinPause': 'Pauza',
    'settings.missedWinHint': 'Podpowiedź',
    'settings.missedWinOff': 'Wył.',
    'settings.missedWinHintPause': 'Pauza: Otwiera złotą kartę analizy przy przeoczeniu wygrywającej taktyki (bez porażki)',
    'settings.missedWinHintHint': 'Podpowiedź: Pokazuje dyskretny pasek, nie przerywając gry',
    'settings.missedWinHintOff': 'Wył.: Wyłącza alerty przeoczonych wygranych — tylko podstawki i wykrwawienie',

    'settings.slowBleedLabel': 'Powolne wykrwawienie (WYKRWAWIENIE)',
    'settings.slowBleedSub': 'Witalność: Krytyczny (2 ruchy) wywołuje WYKRWAWIENIE — Cofnij do punktu zwrotnego lub rozpocznij Nową walkę',
    'settings.bossStaggerLabel': 'Sygnały przełamania (tryb Souls)',
    'settings.bossStaggerSub': 'Sygnalizuje poważny błąd bossa do wykorzystania (nie zdradza ruchu)',
    'settings.foresightLabel': 'Intuicja',
    'settings.foresightAria': 'Strategiczne wskazówki Intuicji',
    'settings.foresightOff': 'Wył.',
    'settings.foresightRun3': '3 / partię',
    'settings.foresightUnlimited': 'Bez limitu',
    'settings.foresightHintOff': 'Wył.: Ukrywa przycisk Intuicji podczas walki',
    'settings.foresightHintCount': '3 wskazówki strategiczne na partię · Bez zdradzania pól i bez utraty BEZ OBRAŻEŃ',
    'settings.foresightHintUnlimited': 'Nielimitowane wskazówki strategiczne · Bez zdradzania pól i bez utraty BEZ OBRAŻEŃ',
    'settings.threatLabel': 'Pokaż strzałkę groźby',
    'settings.threatSub': 'Wskazuje najsilniejszą groźbę bossa (pomoc treningowa)',

    'settings.secDisplay': 'Wygląd',
    'settings.languageLabel': 'Language / Język',
    'settings.languageSub': 'Zmienia język interfejsu i analiz na żywo, bez resetowania partii',
    'settings.languageAria': 'Język interfejsu',
    'settings.interfaceLabel': 'Interfejs',
    'settings.interfaceAria': 'Tryb interfejsu',
    'settings.interfaceStandard': 'Standardowy',
    'settings.interfaceSimple': 'Prosty',
    'settings.interfaceHintStandard': 'Standardowy: Pełna notacja szachowa i oceny silnika (Prosty ukrywa je na rzecz strzałek)',
    'settings.interfaceHintSimple': 'Prosty: Ukrywa notację i oceny, pokazując zwięzłe karty ze strzałkami',
    'settings.audioLabel': 'Proceduralne Web Audio',
    'settings.audioSub': 'Dźwięk bierek, sygnał szacha, akord POLEGŁEŚ',

    'settings.tabsAria': 'Sekcje ustawień',
    'settings.tabMatch': 'Mecz',
    'settings.tabAppearance': 'Wygląd',
    'settings.tabAchievements': 'Osiągnięcia',
    'settings.tabSystem': 'System',
    'settings.secAppearance': 'Plansza, Bierki i Poświata',
    'settings.secAchievements': 'Osiągnięcia',
    'appearance.boardLabel': 'Szachownica',
    'appearance.piecesLabel': 'Wykończenie bierek',
    'appearance.auraLabel': 'Poświata planszy',
    'appearance.slotBoard': 'Plansza',
    'appearance.slotPieces': 'Bierki',
    'appearance.slotAura': 'Poświata',
    'appearance.openPickerAria': 'Wybierz ({slot}): {current}',
    'appearance.auraLockedProgress': 'Odblokowanie przy {need} osiągnięciach ({current}/{need})',
    'achievements.heading': 'Osiągnięcia',
    'achievements.progressAria': 'Zdobyto {earned} z {total} osiągnięć',
    'achievements.nextAuraHint': '{current}/{need} osiągnięć do odblokowania poświaty: {aura}',
    'achievements.allSectorAurasHint': 'Wszystkie dostępne poświaty odblokowane — wybierz w zakładce Wygląd',
    'achievements.listAria': 'Osiągnięcia',
    'achievements.statusEarned': 'Zdobyto',
    'achievements.statusLocked': 'Zablokowane',
    'achievements.cursedVictories': 'Zwycięstwa pod Klątwą',

    'settings.secLedger': 'Kronika i lokalne silniki',
    'settings.enginesLabel': 'Lokalne silniki (Zero zapytań sieciowych)',
    'settings.enginesSubHtml': 'Wszystkie pliki ładują się wyłącznie z <code>./vendor/</code>',
    'settings.engineOpponent': 'Przeciwnik · Maia-3 5M',
    'settings.engineJudge': 'Sędzia · Stockfish WASM',
    'settings.checking': 'Sprawdzanie…',
    'settings.vendorHintHtml': 'Aby uruchomić lokalnie Maia-3 i Stockfish, sprawdź <code>chesscrypt/vendor/README.md</code> i uruchom <code>tools/export_maia3_onnx.py</code>.',
    'settings.ledgerLabel': 'Kronika pokonanych bossów',
    'settings.ledgerSub': 'Zwycięstwa, porażki i najlepsze serie zapisywane lokalnie',
    'settings.ledgerRowMeta': 'Wygrane: {kills} · Porażki: {deaths} · Najlepsza seria: {streak}',
    'settings.saveBackupLabel': 'Kopia zapisu (JSON)',
    'settings.cryptScopeNote': 'Bossowie, Klepsydry i Relikwie w Krypcie wynikają z postępu kampanii i ekwipunku. Przełącz na Trening, aby dowolnie ustawiać zasady gry.',
    'settings.saveBackupSub': 'Eksportuj lub przywróć lokalny postęp Treningu i Krypty',
    'settings.exportSave': 'Eksportuj zapis JSON',
    'settings.importSave': 'Importuj zapis JSON',
    'settings.importSaveAria': 'Wybierz plik kopii zapisu JSON',
    'settings.saveExported': 'Pobrano kopię zapisu.',
    'settings.saveExportCopied': 'Skopiowano kopię zapisu JSON do schowka.',
    'settings.saveImported': 'Pomyślnie przywrócono kopię zapisu.',
    'settings.saveImportFailed': 'Odrzucono import: {reason}',
    'settings.saveErrReadFailed': 'nie udało się odczytać pliku',
    'settings.saveErrEmpty': 'plik nie zawiera danych zapisu',
    'settings.saveErrTooLarge': 'plik przekracza limit 512 KB',
    'settings.saveErrMalformed': 'uszkodzona składnia JSON',
    'settings.saveErrInvalidFormat': 'to nie jest kopia zapisu Chess Crypt',
    'settings.saveErrUnsupportedVersion': 'nieobsługiwana wersja schematu zapisu',
    'settings.saveErrInvalidSchema': 'nieprawidłowe lub uszkodzone pola zapisu',
    'settings.saveErrStorageFailed': 'błąd zapisu w pamięci przeglądarki',
    'settings.licensesLabel': 'Kod źródłowy i licencje (AGPL-3.0)',
    'settings.licensesSub': 'Kod źródłowy aplikacji, Maia-3, Stockfish oraz ONNX Runtime Web',
    'settings.linkAppSource': 'Kod aplikacji',
    'settings.linkAgpl': 'Licencja AGPL-3.0',
    'settings.linkThirdParty': 'Licencje zewnętrzne',
    'settings.resetLedger': 'Wyczyść kronikę',
    'settings.done': 'Gotowe',

    'help.heading': 'Jak grać',
    'help.introHtml': 'Zmierz się z ludzkimi bossami Maia-3 przy bezlitosnych zasadach w trybie <strong>Souls</strong> lub przełącz na tryb <strong>Mat</strong>, gdzie partię kończy wyłącznie mat lub poddanie.',
    'help.tagFell': 'POLEGŁEŚ',
    'help.titleFell': 'Podstawki → POLEGŁEŚ',
    'help.descFell': 'Stockfish ocenia każdy ruch. Poważne błędy zatrzymują grę i odtwarzają na szachownicy dokładną karę oraz najlepszy przeoczony ruch.',
    'help.tagHourglass': 'KLEPSYDRA',
    'help.titleHourglass': 'Klepsydry → Limitowane cofanie',
    'help.descHourglassHtml': 'Zużyj Klepsydrę, aby cofnąć podstawkę lub wrócić do punktu zwrotnego. <strong>Nowa walka</strong> odnawia Klepsydry. W Ustawieniach ustawisz 0 (Ironman), 1, 3 lub ∞.',
    'help.tagNoHit': 'BEZ OBRAŻEŃ',
    'help.titleNoHit': 'BEZ OBRAŻEŃ → Czysty triumf',
    'help.descNoHitHtml': 'Pokonaj bossa bez podstawek, wykrwawienia i bez użycia Klepsydry, aby zdobyć <strong>TRIUMF BEZ OBRAŻEŃ</strong>.',
    'help.tagVitality': 'PASEK HP',
    'help.titleVitality': 'Pasek Witalności → Stan pozycji',
    'help.descVitalityHtml': 'Pełny przy równej lub wygrywającej grze (lśni złotem przy przewadze); spada, gdy pozycja się pogarsza. Utrzymanie <strong>Witalność: Krytyczny (2 ruchy)</strong> wywołuje <strong>WYKRWAWIENIE</strong> — zużyj Klepsydrę, aby <strong>Cofnąć</strong> do punktu zwrotnego, lub rozpocznij <strong>Nową walkę</strong>. W trybie Standardowym dotknij paska, aby pokazać ocenę silnika.',
    'help.tagStagger': 'PRZEŁAMANIE',
    'help.titleStagger': 'Przełamanie bossa i Riposta',
    'help.descStaggerHtml': 'Gdy boss popełni poważny błąd, jego pasek rozbłyśnie sygnałem <strong>PRZEŁAMANIE</strong> — bez zdradzania ruchu. Wykorzystaj okazję, by zadać złotą <strong>RIPOSTĘ!</strong> (do wyłączenia w Asystach).',
    'help.tagForesight': 'INTUICJA',
    'help.titleForesight': 'Intuicja → Zasady strategiczne',
    'help.descForesightHtml': 'Kliknij przycisk <strong>Intuicja</strong>, aby uzyskać strategiczną wskazówkę bez spoilerów (np. roszada, otwarta linia, widełki) — nie ujawnia pól i nie odbiera odznaki <strong>BEZ OBRAŻEŃ</strong>.',
    'help.shortcutsHtml': '<strong>Skróty:</strong> <kbd>Spacja</kbd> zamknij / odtwórz · <kbd>←</kbd> <kbd>→</kbd> krok · <kbd>Esc</kbd> kontynuuj · <kbd>R</kbd> nowa walka (analiza) · <kbd>M</kbd> wycisz · <kbd>?</kbd> pomoc',
    'help.supportText': 'Chess Crypt jest darmowy, lokalny i bez reklam. Jeśli pomógł Ci podszlifować szachy, możesz postawić mi kawę.',
    'help.supportBtn': 'Postaw kawę · {provider}',
    'help.openSettings': 'Ustawienia',
    'help.gotIt': 'Rozumiem',

    'board.choosePromotionAria': 'Wybierz figurę do promocji',
    'board.promoteToAria': 'Promuj na {piece}'
  }
};

export function t(key, vars = null, locale = currentLocale) {
  const loc = normalizeLocale(locale) || 'en';
  const dict = DICTS[loc] || DICTS.en;
  let template = dict[key] ?? DICTS.en[key] ?? key;
  if (vars && typeof template === 'string') {
    template = template.replace(/\{(\w+)\}/g, (_, k) => (
      vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : `{${k}}`
    ));
  }
  return template;
}

/**
 * Apply translations to static DOM nodes using:
 *   data-i18n       -> textContent
 *   data-i18n-title -> title attribute
 *   data-i18n-aria  -> aria-label attribute
 *   data-i18n-html  -> innerHTML (trusted static dictionary strings only)
 */
export function applyDomTranslations(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') return;

  for (const el of root.querySelectorAll('[data-i18n]')) {
    const key = el.dataset.i18n;
    if (key) el.textContent = t(key);
  }
  for (const el of root.querySelectorAll('[data-i18n-title]')) {
    const key = el.dataset.i18nTitle;
    if (key) el.title = t(key);
  }
  for (const el of root.querySelectorAll('[data-i18n-aria]')) {
    const key = el.dataset.i18nAria;
    if (key) el.setAttribute('aria-label', t(key));
  }
  for (const el of root.querySelectorAll('[data-i18n-html]')) {
    const key = el.dataset.i18nHtml;
    if (key) el.innerHTML = t(key);
  }

  if (typeof document !== 'undefined' && root === document) {
    document.title = t('meta.title');
    const desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute('content', t('meta.description'));
    document.documentElement.lang = currentLocale;
  }
}
