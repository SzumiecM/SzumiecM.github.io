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

export function getSector(sectorId = 'outer_nave') {
  return SECTORS[sectorId] || SECTORS.outer_nave;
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
 * A node is unlocked if it is a starting node, explicitly in `unlockedNodes`,
 * or has at least one slain incoming predecessor.
 */
export function isNodeUnlocked(sectorId, nodeId, unlockedNodes = [], nodeMastery = {}) {
  const sector = getSector(sectorId);
  if (!sector.nodes.some((n) => n.id === nodeId)) return false;
  if (sector.startingNodes.includes(nodeId)) return true;
  if (Array.isArray(unlockedNodes) && unlockedNodes.includes(nodeId)) return true;
  const preds = getIncomingSources(sector.id, nodeId);
  return preds.some((predId) => Boolean(nodeMastery?.[predId]?.slain));
}
