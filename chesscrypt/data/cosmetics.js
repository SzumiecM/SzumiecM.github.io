/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Pure Appearance Cosmetics & Board Backlight Registry
 *
 * Zero DOM or engine logic. Unlocked board stones, piece finishes, and Board
 * Backlights carry into both Crypt and Trainer modes via CSS custom properties
 * (zero external image assets, zero animations).
 */

export const COSMETIC_ORDER = Object.freeze([
  'pieces_classic',
  'board_obsidian',
  'pieces_ashen_iron',
  'board_cathedral_slate'
]);

export const COSMETICS = Object.freeze({
  pieces_classic: Object.freeze({
    id: 'pieces_classic',
    slot: 'pieces',
    isDefault: true,
    name: Object.freeze({
      en: 'Bone & Obsidian',
      pl: 'Kość i Obsydian'
    }),
    desc: Object.freeze({
      en: 'Classic Staunton contrast carved for the Crypt.',
      pl: 'Klasyczny kontrast figur Staunton wykuty dla Krypty.'
    })
  }),

  board_obsidian: Object.freeze({
    id: 'board_obsidian',
    slot: 'board',
    isDefault: true,
    name: Object.freeze({
      en: 'Obsidian Sanctum',
      pl: 'Obsydianowe Sanktuarium'
    }),
    desc: Object.freeze({
      en: 'Dark slate stone trimmed with tarnished gold.',
      pl: 'Ciemny łupek obramowany patynowanym złotem.'
    })
  }),

  pieces_ashen_iron: Object.freeze({
    id: 'pieces_ashen_iron',
    slot: 'pieces',
    isDefault: false,
    name: Object.freeze({
      en: 'Ashen Iron',
      pl: 'Popielne Żelazo'
    }),
    desc: Object.freeze({
      en: 'Tempered gunmetal piece finish — slay the Iron Rook to unlock.',
      pl: 'Hartowane, żelazne wykończenie bierek — pokonaj Żelazną Wieżę, by odblokować.'
    })
  }),

  board_cathedral_slate: Object.freeze({
    id: 'board_cathedral_slate',
    slot: 'board',
    isDefault: false,
    name: Object.freeze({
      en: 'Cathedral Slate',
      pl: 'Katedralny Łupek'
    }),
    desc: Object.freeze({
      en: 'Moonlit flagstones of the Outer Nave — slay the Mirror Wraith to unlock.',
      pl: 'Księżycowe płyty Zewnętrznej Nawy — pokonaj Zwierciadlanego Upiora, by odblokować.'
    })
  })
});

/**
 * Unlockable, selectable Board Backlight (frame glow) options — uniform with
 * Board Stone and Piece Finish. Default is `'none'` (clean obsidian frame).
 * Sector I exposes achievable tiers (`none`, `gilded`, `ashen`); `abyssal`
 * becomes unlockable in Phase 3 once 10+ achievements exist.
 */
export const BOARD_AURA_ORDER = Object.freeze([
  'none',
  'gilded',
  'ashen'
]);

export const BOARD_AURAS = Object.freeze({
  none: Object.freeze({
    id: 'none',
    minBadges: 0,
    isDefault: true,
    name: Object.freeze({
      en: 'None',
      pl: 'Brak'
    }),
    desc: Object.freeze({
      en: 'Clean obsidian frame with no ambient backlight.',
      pl: 'Czysta obsydianowa ramka bez poświaty planszy.'
    })
  }),

  gilded: Object.freeze({
    id: 'gilded',
    minBadges: 3,
    isDefault: false,
    name: Object.freeze({
      en: 'Tarnished Gold',
      pl: 'Patynowane Złoto'
    }),
    desc: Object.freeze({
      en: 'Warm tarnished-gold ambient backlight — unlocks at 3 achievements.',
      pl: 'Ciepła, patynowana złota poświata planszy — odblokowanie przy 3 osiągnięciach.'
    })
  }),

  ashen: Object.freeze({
    id: 'ashen',
    minBadges: 6,
    isDefault: false,
    name: Object.freeze({
      en: 'Moonlit Ash',
      pl: 'Księżycowy Popiół'
    }),
    desc: Object.freeze({
      en: 'Cool moonlit silver-blue ambient backlight — unlocks at 6 achievements.',
      pl: 'Chłodna, księżycowa poświata planszy — odblokowanie przy 6 osiągnięciach.'
    })
  }),

  abyssal: Object.freeze({
    id: 'abyssal',
    minBadges: 10,
    isDefault: false,
    futureSectorOnly: true,
    name: Object.freeze({
      en: 'Abyssal Sovereign',
      pl: 'Otchłanna Poświata'
    }),
    desc: Object.freeze({
      en: 'Sovereign amethyst-gold ambient backlight — unlocks at 10 achievements.',
      pl: 'Ametystowo-złota poświata suwerena — odblokowanie przy 10 osiągnięciach.'
    })
  })
});

export function getCosmetic(cosmeticId) {
  return COSMETICS[cosmeticId] || null;
}

export function getBoardAura(auraId) {
  return BOARD_AURAS[auraId] || null;
}
