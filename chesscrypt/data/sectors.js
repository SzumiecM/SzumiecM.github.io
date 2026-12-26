/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Pure Campaign Sectors & Graph Topology Registry (Sectors I–IV)
 *
 * Zero DOM or engine logic. Stores all 4 locked Sectors (27 encounters, 81 pips)
 * with distinct bottom-to-top percentage silhouettes, OR-gate directed edges,
 * Lord-clear unlock gating, and art-swappable `backdropImg: null` references:
 *   - Sector I   (`outer_nave`):      Cathedral Diamond (2 -> 3 -> 1 -> 1)
 *   - Sector II  (`ossuary`):         Inverted Bone Chalice (1 -> 2 -> 3 -> 1)
 *   - Sector III (`sunken_vault`):    Braided Flooded Delta (2 -> 2 -> 2 -> 1)
 *   - Sector IV  (`abyssal_sanctum`): Hourglass Throne Spire (2 -> 1 -> 2 -> 1)
 */

export const SECTOR_ORDER = Object.freeze([
  'outer_nave',
  'ossuary',
  'sunken_vault',
  'abyssal_sanctum'
]);

export const SECTORS = Object.freeze({
  outer_nave: Object.freeze({
    id: 'outer_nave',
    index: 1,
    roman: 'I',
    eloRange: Object.freeze([600, 1200]),
    eloLabel: '600–1200 Elo',
    name: Object.freeze({
      en: 'The Outer Nave',
      pl: 'Zewnętrzna Nawa'
    }),
    subtitle: Object.freeze({
      en: 'Threshold of the Sunken Cathedral',
      pl: 'Próg Zatopionej Katedry'
    }),
    // Procedural gothic SVG/CSS cartography; 1:1 swappable to a .webp URL later.
    backdropImg: null,
    unlockRequirement: null,
    startingNodes: Object.freeze(['hollow_pawn', 'crypt_knight']),
    lordNodeId: 'mirror_wraith',
    nextSectorTeaser: Object.freeze({
      id: 'ossuary',
      roman: 'II',
      eloLabel: '1100–1450 Elo',
      name: Object.freeze({
        en: 'The Ossuary',
        pl: 'Osuarium'
      }),
      lockedHint: Object.freeze({
        en: 'Slay the Mirror Wraith to unseal the northern vault.',
        pl: 'Pokonaj Zwierciadlanego Upiora, by otworzyć północną kryptę.'
      }),
      unsealedHint: Object.freeze({
        en: 'The northern gate stands unsealed — descend into The Ossuary.',
        pl: 'Północna brama została odpieczętowana — zejdź do Osuarium.'
      })
    }),
    nodes: Object.freeze([
      Object.freeze({ id: 'hollow_pawn',      tier: 'threshold',  x: 28, y: 87 }),
      Object.freeze({ id: 'crypt_knight',     tier: 'threshold',  x: 72, y: 87 }),
      Object.freeze({ id: 'ashen_ambush',     tier: 'side_crypt', x: 18, y: 63 }),
      Object.freeze({ id: 'cathedral_bishop', tier: 'warden',     x: 50, y: 63 }),
      Object.freeze({ id: 'iron_rook',        tier: 'warden',     x: 82, y: 63 }),
      Object.freeze({ id: 'choir_inquisitor', tier: 'warden',     x: 50, y: 38 }),
      Object.freeze({ id: 'mirror_wraith',    tier: 'lord',       x: 50, y: 14 })
    ]),
    edges: Object.freeze([
      Object.freeze({ from: 'hollow_pawn',      to: 'ashen_ambush',     gate: 'or', isSidePath: true }),
      Object.freeze({ from: 'hollow_pawn',      to: 'cathedral_bishop', gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'crypt_knight',     to: 'cathedral_bishop', gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'crypt_knight',     to: 'iron_rook',        gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'cathedral_bishop', to: 'choir_inquisitor', gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'iron_rook',        to: 'choir_inquisitor', gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'choir_inquisitor', to: 'mirror_wraith',    gate: 'or', isSidePath: false })
    ])
  }),

  ossuary: Object.freeze({
    id: 'ossuary',
    index: 2,
    roman: 'II',
    eloRange: Object.freeze([1100, 1450]),
    eloLabel: '1100–1450 Elo',
    name: Object.freeze({
      en: 'The Ossuary',
      pl: 'Osuarium'
    }),
    subtitle: Object.freeze({
      en: 'Catacombs Beneath the Nave',
      pl: 'Katakumby pod Nawą'
    }),
    backdropImg: null,
    unlockRequirement: Object.freeze({ lordSlain: 'mirror_wraith' }),
    startingNodes: Object.freeze(['bone_sentry']),
    lordNodeId: 'echo_of_bone',
    nextSectorTeaser: Object.freeze({
      id: 'sunken_vault',
      roman: 'III',
      eloLabel: '1400–1750 Elo',
      name: Object.freeze({
        en: 'The Sunken Vault',
        pl: 'Zatopiony Skarbiec'
      }),
      lockedHint: Object.freeze({
        en: 'Slay the Bone Apparition to unseal the flooded vault.',
        pl: 'Pokonaj Kościaną Zjawę, by odpieczętować zalany skarbiec.'
      }),
      unsealedHint: Object.freeze({
        en: 'The floodgate stands unsealed — descend into The Sunken Vault.',
        pl: 'Śluza została odpieczętowana — zejdź do Zatopionego Skarbca.'
      })
    }),
    nodes: Object.freeze([
      Object.freeze({ id: 'bone_sentry',         tier: 'threshold',  x: 50, y: 88 }),
      Object.freeze({ id: 'grave_lancer',        tier: 'threshold',  x: 26, y: 66 }),
      Object.freeze({ id: 'relic_keeper',        tier: 'warden',     x: 74, y: 66 }),
      Object.freeze({ id: 'pale_tactician',      tier: 'warden',     x: 22, y: 41 }),
      Object.freeze({ id: 'ossuary_executioner', tier: 'warden',     x: 54, y: 41 }),
      Object.freeze({ id: 'crypt_gambit',        tier: 'side_crypt', x: 84, y: 41 }),
      Object.freeze({ id: 'echo_of_bone',        tier: 'lord',       x: 50, y: 14 })
    ]),
    edges: Object.freeze([
      Object.freeze({ from: 'bone_sentry',         to: 'grave_lancer',        gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'bone_sentry',         to: 'relic_keeper',        gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'grave_lancer',        to: 'pale_tactician',      gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'grave_lancer',        to: 'ossuary_executioner', gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'relic_keeper',        to: 'ossuary_executioner', gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'relic_keeper',        to: 'crypt_gambit',        gate: 'or', isSidePath: true }),
      Object.freeze({ from: 'pale_tactician',      to: 'echo_of_bone',        gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'ossuary_executioner', to: 'echo_of_bone',        gate: 'or', isSidePath: false })
    ])
  }),

  sunken_vault: Object.freeze({
    id: 'sunken_vault',
    index: 3,
    roman: 'III',
    eloRange: Object.freeze([1400, 1750]),
    eloLabel: '1400–1750 Elo',
    name: Object.freeze({
      en: 'The Sunken Vault',
      pl: 'Zatopiony Skarbiec'
    }),
    subtitle: Object.freeze({
      en: 'Flooded Treasury Below the Bones',
      pl: 'Zalany Skarbiec pod Kośćmi'
    }),
    backdropImg: null,
    unlockRequirement: Object.freeze({ lordSlain: 'echo_of_bone' }),
    startingNodes: Object.freeze(['tide_warden', 'gilded_corsair']),
    lordNodeId: 'drowned_regent',
    nextSectorTeaser: Object.freeze({
      id: 'abyssal_sanctum',
      roman: 'IV',
      eloLabel: '1700–2000 Elo',
      name: Object.freeze({
        en: 'The Abyssal Sanctum',
        pl: 'Otchłanne Sanktuarium'
      }),
      lockedHint: Object.freeze({
        en: 'Slay the Drowned Regent to unseal the throne spire.',
        pl: 'Pokonaj Zatopionego Regenta, by odpieczętować iglicę tronu.'
      }),
      unsealedHint: Object.freeze({
        en: 'The abyssal seal is broken — enter The Abyssal Sanctum.',
        pl: 'Otchłanna pieczęć pękła — wejdź do Otchłannego Sanktuarium.'
      })
    }),
    nodes: Object.freeze([
      Object.freeze({ id: 'tide_warden',          tier: 'threshold',  x: 26, y: 88 }),
      Object.freeze({ id: 'gilded_corsair',       tier: 'threshold',  x: 74, y: 88 }),
      Object.freeze({ id: 'vault_arbiter',        tier: 'warden',     x: 42, y: 65 }),
      Object.freeze({ id: 'drowned_endgame',      tier: 'side_crypt', x: 84, y: 65 }),
      Object.freeze({ id: 'brine_inquisitor',     tier: 'warden',     x: 30, y: 40 }),
      Object.freeze({ id: 'drowned_doppelganger', tier: 'warden',     x: 74, y: 40 }),
      Object.freeze({ id: 'drowned_regent',       tier: 'lord',       x: 50, y: 14 })
    ]),
    edges: Object.freeze([
      Object.freeze({ from: 'tide_warden',          to: 'vault_arbiter',        gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'gilded_corsair',       to: 'vault_arbiter',        gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'gilded_corsair',       to: 'drowned_endgame',      gate: 'or', isSidePath: true }),
      Object.freeze({ from: 'vault_arbiter',        to: 'brine_inquisitor',     gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'vault_arbiter',        to: 'drowned_doppelganger', gate: 'or', isSidePath: true }),
      Object.freeze({ from: 'brine_inquisitor',     to: 'drowned_regent',       gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'drowned_doppelganger', to: 'drowned_regent',       gate: 'or', isSidePath: false })
    ])
  }),

  abyssal_sanctum: Object.freeze({
    id: 'abyssal_sanctum',
    index: 4,
    roman: 'IV',
    eloRange: Object.freeze([1700, 2000]),
    eloLabel: '1700–2000 Elo',
    name: Object.freeze({
      en: 'The Abyssal Sanctum',
      pl: 'Otchłanne Sanktuarium'
    }),
    subtitle: Object.freeze({
      en: 'Throne Chamber at the Deepest Vault',
      pl: 'Sala Tronowa w Najgłębszej Krypcie'
    }),
    backdropImg: null,
    unlockRequirement: Object.freeze({ lordSlain: 'drowned_regent' }),
    startingNodes: Object.freeze(['ashen_paladin', 'eclipse_knight']),
    lordNodeId: 'abyssal_sovereign',
    nextSectorTeaser: null,
    nodes: Object.freeze([
      Object.freeze({ id: 'ashen_paladin',      tier: 'threshold',  x: 28, y: 87 }),
      Object.freeze({ id: 'eclipse_knight',     tier: 'threshold',  x: 72, y: 87 }),
      Object.freeze({ id: 'obsidian_matriarch', tier: 'warden',     x: 50, y: 63 }),
      Object.freeze({ id: 'void_gambit',        tier: 'side_crypt', x: 20, y: 39 }),
      Object.freeze({ id: 'crimson_archon',     tier: 'warden',     x: 62, y: 39 }),
      Object.freeze({ id: 'abyssal_sovereign',  tier: 'lord',       x: 50, y: 14 })
    ]),
    edges: Object.freeze([
      Object.freeze({ from: 'ashen_paladin',      to: 'obsidian_matriarch', gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'eclipse_knight',     to: 'obsidian_matriarch', gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'obsidian_matriarch', to: 'void_gambit',        gate: 'or', isSidePath: true }),
      Object.freeze({ from: 'obsidian_matriarch', to: 'crimson_archon',     gate: 'or', isSidePath: false }),
      Object.freeze({ from: 'crimson_archon',     to: 'abyssal_sovereign',  gate: 'or', isSidePath: false })
    ])
  })
});

export function getSector(sectorId = 'outer_nave', sectorsMap = SECTORS) {
  return sectorsMap[sectorId] || sectorsMap.outer_nave || Object.values(sectorsMap)[0] || null;
}

/**
 * Evaluate whether a sector is unlocked given `campaignState`.
 * Supports `unlockRequirement: null | { lordSlain: string } | { allNodesSlain: string[] }`.
 */
export function isSectorUnlocked(sectorOrId, campaignState = {}, sectorsMap = SECTORS) {
  const sector = typeof sectorOrId === 'string' ? sectorsMap[sectorOrId] : sectorOrId;
  if (!sector) return false;
  const req = sector.unlockRequirement;
  if (!req || typeof req !== 'object') return true;
  const mastery = campaignState?.nodeMastery && typeof campaignState.nodeMastery === 'object'
    ? campaignState.nodeMastery
    : {};
  if (typeof req.lordSlain === 'string' && req.lordSlain.trim()) {
    return Boolean(mastery[req.lordSlain.trim()]?.slain);
  }
  if (Array.isArray(req.allNodesSlain) && req.allNodesSlain.length > 0) {
    return req.allNodesSlain.every((id) => Boolean(mastery[id]?.slain));
  }
  return true;
}

/**
 * Resolve which sector should be selected when rendering the Crypt Map:
 *  1. Explicit `requestedSectorId` (if registered & unlocked)
 *  2. Active run's sector (`campaignState.activeCryptRun.sectorId`, if registered & unlocked)
 *  3. Persisted `campaignState.lastSectorId` (if registered & unlocked)
 *  4. First unlocked sector in `sectorOrder` (fallback `'outer_nave'`)
 */
export function resolveActiveSectorId(
  campaignState = {},
  {
    requestedSectorId = null,
    sectorsMap = SECTORS,
    sectorOrder = SECTOR_ORDER
  } = {}
) {
  const tryPick = (id) => {
    if (typeof id !== 'string' || !id.trim()) return null;
    const clean = id.trim();
    if (sectorsMap[clean] && isSectorUnlocked(sectorsMap[clean], campaignState, sectorsMap)) {
      return clean;
    }
    return null;
  };

  return (
    tryPick(requestedSectorId) ||
    tryPick(campaignState?.activeCryptRun?.sectorId) ||
    tryPick(campaignState?.lastSectorId) ||
    sectorOrder.find((id) => Boolean(tryPick(id))) ||
    'outer_nave'
  );
}

export function getSectorNode(sectorId, nodeId) {
  const sector = getSector(sectorId);
  return sector.nodes.find((n) => n.id === nodeId) || null;
}

export function getOutgoingTargets(sectorId, fromNodeId) {
  const sector = getSector(sectorId);
  return sector.edges
    .filter((edge) => edge.from === fromNodeId)
    .map((edge) => edge.to);
}

export function getIncomingSources(sectorId, toNodeId) {
  const sector = getSector(sectorId);
  return sector.edges
    .filter((edge) => edge.to === toNodeId)
    .map((edge) => edge.from);
}

/**
 * Pure BFS reachability check from `sector.startingNodes`.
 */
export function computeReachableNodes(sectorId = 'outer_nave') {
  const sector = getSector(sectorId);
  const visited = new Set(sector.startingNodes);
  const queue = [...sector.startingNodes];
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const next of getOutgoingTargets(sector.id, cur)) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return visited;
}

/**
 * OR-gate unlock predicate:
 * A node is unlocked only if its sector is unlocked AND the node is a starting node,
 * explicitly in `unlockedNodes`, or has at least one slain incoming predecessor.
 */
export function isNodeUnlocked(sectorId, nodeId, unlockedNodes = [], nodeMastery = {}, sectorsMap = SECTORS) {
  const sector = sectorsMap?.[sectorId] || null;
  if (!sector) return false;
  if (!isSectorUnlocked(sector, { nodeMastery }, sectorsMap)) return false;
  if (!sector.nodes.some((n) => n.id === nodeId)) return false;
  if (sector.startingNodes.includes(nodeId)) return true;
  if (Array.isArray(unlockedNodes) && unlockedNodes.includes(nodeId)) return true;
  const preds = sector.edges
    .filter((edge) => edge.to === nodeId)
    .map((edge) => edge.from);
  return preds.some((predId) => Boolean(nodeMastery?.[predId]?.slain));
}
