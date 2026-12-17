/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Pure Milestone Badges Registry (Sector I)
 *
 * Zero DOM or engine logic. Maps 1:1 to `achievement-bus.js` IDs and
 * future Phase 4 Steam Achievement identifiers.
 */

export const BADGE_ORDER = Object.freeze([
  'first_slay',
  'side_crypt_cleared',
  'first_shadow',
  'first_pure',
  'mimic_defeated',
  'outer_nave_cleared',
  'outer_nave_master'
]);

export const BADGES = Object.freeze({
  first_slay: Object.freeze({
    id: 'first_slay',
    sectorId: 'outer_nave',
    steamId: 'ACH_FIRST_SLAY',
    icon: 'sword',
    name: Object.freeze({
      en: 'First Blood of the Crypt',
      pl: 'Pierwszy Triumf w Krypcie'
    }),
    desc: Object.freeze({
      en: 'Slay your first Crypt boss.',
      pl: 'Pokonaj pierwszego bossa w Krypcie.'
    })
  }),

  side_crypt_cleared: Object.freeze({
    id: 'side_crypt_cleared',
    sectorId: 'outer_nave',
    steamId: 'ACH_SIDE_CRYPT_NAVE',
    icon: 'hourglass',
    name: Object.freeze({
      en: 'Ambush Survivor',
      pl: 'Ocalały z Zasadzki'
    }),
    desc: Object.freeze({
      en: 'Clear the Ashen Sentinel Side Crypt to claim an Hourglass Shard.',
      pl: 'Oczyść Boczną Kryptę Popielnego Wartownika i zdobądź Odłamek Klepsydry.'
    })
  }),

  first_shadow: Object.freeze({
    id: 'first_shadow',
    sectorId: 'outer_nave',
    steamId: 'ACH_FIRST_SHADOW',
    icon: 'moon',
    name: Object.freeze({
      en: 'Both Sides of the Board',
      pl: 'Obie Strony Szachownicy'
    }),
    desc: Object.freeze({
      en: 'Earn your first Shadow Rematch pip with the opposite color.',
      pl: 'Zdobądź pierwszą pieczęć Rewanżu Cienia przeciwnym kolorem.'
    })
  }),

  first_pure: Object.freeze({
    id: 'first_pure',
    sectorId: 'outer_nave',
    steamId: 'ACH_FIRST_PURE',
    icon: 'star',
    name: Object.freeze({
      en: 'Unscathed',
      pl: 'Bez Skazy'
    }),
    desc: Object.freeze({
      en: 'Earn a Pure Victory with zero blunders and zero Hourglasses spent.',
      pl: 'Zdobądź Czyste Zwycięstwo bez podstawek i bez użycia Klepsydr.'
    })
  }),

  mimic_defeated: Object.freeze({
    id: 'mimic_defeated',
    sectorId: 'outer_nave',
    steamId: 'ACH_MIMIC_NAVE',
    icon: 'mirror',
    name: Object.freeze({
      en: 'Shattered Reflection',
      pl: 'Rozbite Odbicie'
    }),
    desc: Object.freeze({
      en: 'Defeat the Mirror Wraith in the Outer Nave.',
      pl: 'Pokonaj Zwierciadlanego Upiora w Zewnętrznej Nawie.'
    })
  }),

  outer_nave_cleared: Object.freeze({
    id: 'outer_nave_cleared',
    sectorId: 'outer_nave',
    steamId: 'ACH_SECTOR_1_CLEARED',
    icon: 'crown',
    name: Object.freeze({
      en: 'Crest of the Outer Nave',
      pl: 'Pieczęć Zewnętrznej Nawy'
    }),
    desc: Object.freeze({
      en: 'Clear Sector I by vanquishing the Lord of the Outer Nave.',
      pl: 'Ukończ Sektor I, pokonując Władcę Zewnętrznej Nawy.'
    })
  }),

  outer_nave_master: Object.freeze({
    id: 'outer_nave_master',
    sectorId: 'outer_nave',
    steamId: 'ACH_SECTOR_1_MASTER',
    icon: 'laurel',
    name: Object.freeze({
      en: 'Master of the Outer Nave',
      pl: 'Mistrz Zewnętrznej Nawy'
    }),
    desc: Object.freeze({
      en: 'Earn all 21 completion pips across Sector I.',
      pl: 'Zdobądź wszystkie 21 pieczęci mistrzostwa w Sektorze I.'
    })
  })
});

export function getBadge(badgeId) {
  return BADGES[badgeId] || null;
}
