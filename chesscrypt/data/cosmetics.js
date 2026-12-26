/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Pure Appearance Cosmetics & Board Backlight Registry (Sectors I–IV)
 *
 * Zero DOM or engine logic. Unlocked board stones, piece finishes, and Board
 * Backlights carry into both Crypt and Trainer modes via CSS custom properties
 * (zero external image assets, zero animations).
 */

export const COSMETIC_ORDER = Object.freeze([
  'pieces_classic',
  'board_obsidian',
  'pieces_ashen_iron',
  'board_cathedral_slate',
  'pieces_ivory_reliquary',
  'board_ossuary_ash',
  'pieces_verdigris_bronze',
  'board_sunken_verdigris',
  'pieces_sovereign_gilt',
  'board_abyssal_amethyst'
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
      en: 'Tempered gunmetal finish — slay the Iron Rook to unlock.',
      pl: 'Hartowane, żelazne wykończenie bierek — pokonaj Żelazną Wieżę.'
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
      en: 'Moonlit flagstones of the Nave — slay the Mirror Wraith.',
      pl: 'Księżycowe płyty Nawy — pokonaj Zwierciadlanego Upiora.'
    })
  }),

  pieces_ivory_reliquary: Object.freeze({
    id: 'pieces_ivory_reliquary',
    slot: 'pieces',
    isDefault: false,
    name: Object.freeze({
      en: 'Ivory Reliquary',
      pl: 'Kościany Relikwiarz'
    }),
    desc: Object.freeze({
      en: 'Warm bone ivory & umber — slay the Pale Tactician.',
      pl: 'Ciepła kość i umbra — pokonaj Bladego Taktyka.'
    })
  }),

  board_ossuary_ash: Object.freeze({
    id: 'board_ossuary_ash',
    slot: 'board',
    isDefault: false,
    name: Object.freeze({
      en: 'Ossuary Ash',
      pl: 'Popiół Osuarium'
    }),
    desc: Object.freeze({
      en: 'Charred catacomb ash stone — slay the Bone Apparition.',
      pl: 'Spopielony kamień katakumb — pokonaj Kościaną Zjawę.'
    })
  }),

  pieces_verdigris_bronze: Object.freeze({
    id: 'pieces_verdigris_bronze',
    slot: 'pieces',
    isDefault: false,
    name: Object.freeze({
      en: 'Verdigris Bronze',
      pl: 'Patynowany Brąz'
    }),
    desc: Object.freeze({
      en: 'Sea-oxidized bronze finish — slay the Brine Inquisitor.',
      pl: 'Morska patyna na brązie — pokonaj Solnego Inkwizytora.'
    })
  }),

  board_sunken_verdigris: Object.freeze({
    id: 'board_sunken_verdigris',
    slot: 'board',
    isDefault: false,
    name: Object.freeze({
      en: 'Sunken Verdigris',
      pl: 'Zatopiona Patyna'
    }),
    desc: Object.freeze({
      en: 'Drowned teal treasury stone — slay the Drowned Regent.',
      pl: 'Zatopiony kamień skarbca — pokonaj Zatopionego Regenta.'
    })
  }),

  pieces_sovereign_gilt: Object.freeze({
    id: 'pieces_sovereign_gilt',
    slot: 'pieces',
    isDefault: false,
    name: Object.freeze({
      en: 'Sovereign Gilt',
      pl: 'Pozłota Suwerena'
    }),
    desc: Object.freeze({
      en: 'Gilded obsidian regalia — clear the Oathbreaker Side Crypt.',
      pl: 'Złocone regalia obsydianu — oczyść Boczną Kryptę Wiarołomcy.'
    })
  }),

  board_abyssal_amethyst: Object.freeze({
    id: 'board_abyssal_amethyst',
    slot: 'board',
    isDefault: false,
    name: Object.freeze({
      en: 'Abyssal Amethyst',
      pl: 'Otchłanny Ametyst'
    }),
    desc: Object.freeze({
      en: 'Sovereign violet throne stone — slay the Abyssal Sovereign.',
      pl: 'Ametystowy kamień tronu — pokonaj Otchłannego Suwerena.'
    })
  })
});

/**
 * Unlockable, selectable Board Backlight (frame glow) options — uniform with
 * Board Stone and Piece Finish. Default is `'none'` (clean obsidian frame).
 * `abyssal` activates cleanly at 10+ earned achievements.
 */
export const BOARD_AURA_ORDER = Object.freeze([
  'none',
  'gilded',
  'ashen',
  'abyssal'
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
      pl: 'Ciepła, patynowana złota poświata — odblokowanie przy 3 osiągnięciach.'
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
      en: 'Cool moonlit silver-blue backlight — unlocks at 6 achievements.',
      pl: 'Chłodna, księżycowa poświata — odblokowanie przy 6 osiągnięciach.'
    })
  }),

  abyssal: Object.freeze({
    id: 'abyssal',
    minBadges: 10,
    isDefault: false,
    name: Object.freeze({
      en: 'Abyssal Sovereign',
      pl: 'Otchłanna Poświata'
    }),
    desc: Object.freeze({
      en: 'Sovereign amethyst-gold backlight — unlocks at 10 achievements.',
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
