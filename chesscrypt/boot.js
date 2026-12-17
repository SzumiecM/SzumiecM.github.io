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

  var computeTier = function (count) {
    if (count >= 10) return 'abyssal';
    if (count >= 6) return 'ashen';
    if (count >= 3) return 'gilded';
    return 'iron';
  };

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
        if (Array.isArray(c.unlockedBadges)) {
          root.dataset.crestTier = computeTier(c.unlockedBadges.length);
        } else if (
          c.equippedBadgeTier === 'iron' ||
          c.equippedBadgeTier === 'gilded' ||
          c.equippedBadgeTier === 'ashen' ||
          c.equippedBadgeTier === 'abyssal'
        ) {
          root.dataset.crestTier = c.equippedBadgeTier;
        }
        if (c.equippedCosmetics && typeof c.equippedCosmetics === 'object') {
          if (typeof c.equippedCosmetics.board === 'string' && c.equippedCosmetics.board) {
            root.dataset.boardTheme = c.equippedCosmetics.board;
          }
          if (typeof c.equippedCosmetics.pieces === 'string' && c.equippedCosmetics.pieces) {
            root.dataset.pieceFinish = c.equippedCosmetics.pieces;
          }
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
