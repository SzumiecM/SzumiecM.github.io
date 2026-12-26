/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Pure Campaign Sectors & Graph Topology Registry
 *
 * Zero DOM or engine logic. Stores Sector I ("The Outer Nave") with locked
 * bottom-to-top percentage coordinates (y: 87 -> 63 -> 38 -> 14), tiered node
 * kinds, OR-gate directed edges, and art-swappable `backdropImg` reference.
 */

export const SECTOR_ORDER = Object.freeze(['outer_nave']);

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
    // Option A (Phase 2B-1): procedural gothic SVG/CSS cartography.
    // Swappable 1:1 to a .webp asset URL later with zero layout changes.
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
        en: 'The northern gate stands unsealed — Sector II awakens in the next chapter.',
        pl: 'Północna brama została odpieczętowana — Sektor II otworzy się w kolejnym rozdziale.'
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
