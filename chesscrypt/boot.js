/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Synchronous Pre-Hydration Boot Script
 *
 * Loaded synchronously in <head> (strict CSP `script-src 'self'`, zero inline JS)
 * so persisted mode, Crypt view state, Crest tier, Fashion Souls cosmetics, and
 * locale attributes are stamped onto <html> BEFORE <body> paints a single frame.
 * Eliminates Trainer-board flashes when reloading in The Crypt and scales cleanly
 * to Phase 2B-1 (Crypt map vs active battle) and Phase 2B-3 (cosmetic themes).
 */
(function prehydrateChesscrypt() {
  var root = document.documentElement;
  if (!root) return;

  root.dataset.hydrating = 'true';
  root.dataset.mode = 'trainer';
  root.dataset.cryptView = 'map';
  root.dataset.crestTier = 'iron';

  try {
    var rawCampaign = localStorage.getItem('chesscrypt_campaign_v1');
    if (rawCampaign) {
      var c = JSON.parse(rawCampaign);
      if (c && typeof c === 'object' && !Array.isArray(c)) {
        if (c.activeMode === 'crypt' || c.activeMode === 'trainer') {
          root.dataset.mode = c.activeMode;
        }
        if (
          c.activeCryptRun &&
          typeof c.activeCryptRun === 'object' &&
          !Array.isArray(c.activeCryptRun) &&
          !c.activeCryptRun.pausedOnMap
        ) {
          root.dataset.cryptView = 'battle';
        }
        var badgeCount = Array.isArray(c.unlockedBadges) ? c.unlockedBadges.length : 0;
        var auraPref = c.equippedCosmetics && typeof c.equippedCosmetics.aura === 'string'
          ? c.equippedCosmetics.aura
          : 'none';
        if (
          (auraPref === 'gilded' && badgeCount >= 3) ||
          (auraPref === 'ashen' && badgeCount >= 6) ||
          (auraPref === 'abyssal' && badgeCount >= 10)
        ) {
          root.dataset.crestTier = auraPref;
        } else {
          root.dataset.crestTier = 'iron';
        }
        if (c.equippedCosmetics && typeof c.equippedCosmetics === 'object') {
          var unlockedCos = Array.isArray(c.unlockedCosmetics) ? c.unlockedCosmetics : [];
          var eqBoard = typeof c.equippedCosmetics.board === 'string' ? c.equippedCosmetics.board : '';
          var eqPieces = typeof c.equippedCosmetics.pieces === 'string' ? c.equippedCosmetics.pieces : '';
          root.dataset.boardTheme = (eqBoard === 'board_obsidian' || (eqBoard && unlockedCos.indexOf(eqBoard) !== -1))
            ? eqBoard
            : 'board_obsidian';
          root.dataset.pieceFinish = (eqPieces === 'pieces_classic' || (eqPieces && unlockedCos.indexOf(eqPieces) !== -1))
            ? eqPieces
            : 'pieces_classic';
        }
      }
    }
  } catch (_) {
    // Ignore storage access or malformed JSON; defaults stay active
  }

  try {
    var rawPrefs = localStorage.getItem('chesscrypt_prefs_v1');
    if (rawPrefs) {
      var p = JSON.parse(rawPrefs);
      if (p && typeof p === 'object' && (p.locale === 'en' || p.locale === 'pl')) {
        root.dataset.locale = p.locale;
        root.lang = p.locale;
      }
    }
  } catch (_) {
    // Ignore storage access errors
  }
})();
