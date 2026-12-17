/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Pure Fashion Souls Cosmetics & Epithets Registry (Sector I)
 *
 * Zero DOM or engine logic. Unlocked cosmetics carry into both Crypt and Trainer
 * modes via CSS variables & Crest epithets (zero external image assets).
 */

export const COSMETIC_ORDER = Object.freeze([
  'pieces_classic',
  'board_obsidian',
  'pieces_ashen_iron',
  'board_cathedral_slate',
  'epithet_nave_breaker'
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
      en: 'Tempered gunmetal piece finish claimed from the Iron Rook.',
      pl: 'Hartowane, żelazne wykończenie figur zdobyte na Żelaznej Wieży.'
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
      en: 'Moonlit flagstones of the Outer Nave altar, usable in Crypt and Trainer.',
      pl: 'Księżycowe płyty ołtarza Zewnętrznej Nawy, dostępne w Krypcie i Treningu.'
    })
  }),

  epithet_nave_breaker: Object.freeze({
    id: 'epithet_nave_breaker',
    slot: 'epithet',
    isDefault: false,
    name: Object.freeze({
      en: 'Nave Breaker',
      pl: 'Pogromca Nawy'
    }),
    desc: Object.freeze({
      en: 'Epithet bestowed upon those who shatter the Mirror Wraith.',
      pl: 'Przydomek nadawany tym, którzy rozbili Zwierciadlanego Upiora.'
    })
  })
});

export function getCosmetic(cosmeticId) {
  return COSMETICS[cosmeticId] || null;
}
