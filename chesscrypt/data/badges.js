/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Pure Milestone Badges Registry (Sectors I–IV · 19 Achievements)
 *
 * Zero DOM or engine logic. Maps 1:1 to `achievement-bus.js` IDs and
 * Steamworks `ACH_*` Achievement identifiers.
 */

export const BADGE_ORDER = Object.freeze([
  // Sector I — The Outer Nave (7 shipped)
  'first_slay',
  'side_crypt_cleared',
  'first_shadow',
  'first_pure',
  'mimic_defeated',
  'outer_nave_cleared',
  'outer_nave_master',
  // Sector II — The Ossuary
  'ossuary_side_crypt',
  'ossuary_cleared',
  'ossuary_master',
  // Sector III — The Sunken Vault
  'sunken_side_crypt',
  'sunken_vault_cleared',
  'sunken_vault_master',
  // Sector IV & Campaign Mastery
  'crypt_conqueror',
  'abyssal_sanctum_master',
  'grand_archivist',
  // Cursed Seals & Ironman Backtracking
  'cursed_victor',
  'cursed_pure',
  'iron_lord'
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
      pl: 'Zdobądź pierwszą pieczęć Odwetu przeciwnym kolorem.'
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
      en: 'Earn a Pure Victory with zero blunders and zero Relic uses.',
      pl: 'Zdobądź pieczęć Bez skazy bez podstawek i bez użycia relikwii.'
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
  }),

  ossuary_side_crypt: Object.freeze({
    id: 'ossuary_side_crypt',
    sectorId: 'ossuary',
    steamId: 'ACH_SIDE_CRYPT_OSSUARY',
    icon: 'hourglass',
    name: Object.freeze({
      en: 'Gambit Survivor',
      pl: 'Ocalały z Gambitu'
    }),
    desc: Object.freeze({
      en: 'Clear the Catacomb Duelist Side Crypt in The Ossuary.',
      pl: 'Oczyść Boczną Kryptę Szermierza z Katakumb w Osuarium.'
    })
  }),

  ossuary_cleared: Object.freeze({
    id: 'ossuary_cleared',
    sectorId: 'ossuary',
    steamId: 'ACH_SECTOR_2_CLEARED',
    icon: 'crown',
    name: Object.freeze({
      en: 'Crest of the Ossuary',
      pl: 'Pieczęć Osuarium'
    }),
    desc: Object.freeze({
      en: 'Vanquish the Bone Apparition to clear Sector II.',
      pl: 'Pokonaj Kościaną Zjawę, by ukończyć Sektor II.'
    })
  }),

  ossuary_master: Object.freeze({
    id: 'ossuary_master',
    sectorId: 'ossuary',
    steamId: 'ACH_SECTOR_2_MASTER',
    icon: 'laurel',
    name: Object.freeze({
      en: 'Master of the Ossuary',
      pl: 'Mistrz Osuarium'
    }),
    desc: Object.freeze({
      en: 'Earn all 21 completion pips across The Ossuary.',
      pl: 'Zdobądź wszystkie 21 pieczęci mistrzostwa w Osuarium.'
    })
  }),

  sunken_side_crypt: Object.freeze({
    id: 'sunken_side_crypt',
    sectorId: 'sunken_vault',
    steamId: 'ACH_SIDE_CRYPT_SUNKEN',
    icon: 'hourglass',
    name: Object.freeze({
      en: 'Drowned Endgame',
      pl: 'Zatopiona Końcówka'
    }),
    desc: Object.freeze({
      en: 'Clear the Sunken Castellan endgame Side Crypt.',
      pl: 'Oczyść końcówkową Boczną Kryptę Zatopionego Kasztelana.'
    })
  }),

  sunken_vault_cleared: Object.freeze({
    id: 'sunken_vault_cleared',
    sectorId: 'sunken_vault',
    steamId: 'ACH_SECTOR_3_CLEARED',
    icon: 'crown',
    name: Object.freeze({
      en: 'Crest of the Vault',
      pl: 'Pieczęć Skarbca'
    }),
    desc: Object.freeze({
      en: 'Vanquish the Drowned Regent to clear Sector III.',
      pl: 'Pokonaj Zatopionego Regenta, by ukończyć Sektor III.'
    })
  }),

  sunken_vault_master: Object.freeze({
    id: 'sunken_vault_master',
    sectorId: 'sunken_vault',
    steamId: 'ACH_SECTOR_3_MASTER',
    icon: 'laurel',
    name: Object.freeze({
      en: 'Master of the Vault',
      pl: 'Mistrz Skarbca'
    }),
    desc: Object.freeze({
      en: 'Earn all 21 completion pips across The Sunken Vault.',
      pl: 'Zdobądź wszystkie 21 pieczęci mistrzostwa w Zatopionym Skarbcu.'
    })
  }),

  crypt_conqueror: Object.freeze({
    id: 'crypt_conqueror',
    sectorId: 'abyssal_sanctum',
    steamId: 'ACH_CRYPT_CONQUEROR',
    icon: 'crown',
    name: Object.freeze({
      en: 'Conqueror of the Crypt',
      pl: 'Zdobywca Krypty'
    }),
    desc: Object.freeze({
      en: 'Vanquish the Abyssal Sovereign and conquer all four Sectors.',
      pl: 'Pokonaj Otchłannego Suwerena i podbij wszystkie cztery Sektory.'
    })
  }),

  abyssal_sanctum_master: Object.freeze({
    id: 'abyssal_sanctum_master',
    sectorId: 'abyssal_sanctum',
    steamId: 'ACH_SECTOR_4_MASTER',
    icon: 'laurel',
    name: Object.freeze({
      en: 'Master of the Sanctum',
      pl: 'Mistrz Sanktuarium'
    }),
    desc: Object.freeze({
      en: 'Earn all 18 completion pips across The Abyssal Sanctum.',
      pl: 'Zdobądź wszystkie 18 pieczęci mistrzostwa w Otchłannym Sanktuarium.'
    })
  }),

  grand_archivist: Object.freeze({
    id: 'grand_archivist',
    sectorId: 'campaign',
    steamId: 'ACH_GRAND_ARCHIVIST',
    icon: 'archive',
    name: Object.freeze({
      en: 'Grand Archivist',
      pl: 'Wielki Archiwista'
    }),
    desc: Object.freeze({
      en: 'Unlock every Relic and Cursed Seal in the Crypt.',
      pl: 'Odblokuj każdą Relikwię i Przeklętą Pieczęć w Krypcie.'
    })
  }),

  cursed_victor: Object.freeze({
    id: 'cursed_victor',
    sectorId: 'cursed',
    steamId: 'ACH_CURSED_VICTOR',
    icon: 'oath',
    name: Object.freeze({
      en: 'Oathbound',
      pl: 'Związany Przysięgą'
    }),
    desc: Object.freeze({
      en: 'Win any Crypt battle while bound by a Cursed Seal.',
      pl: 'Wygraj dowolną walkę w Krypcie pod Przeklętą Pieczęcią.'
    })
  }),

  cursed_pure: Object.freeze({
    id: 'cursed_pure',
    sectorId: 'cursed',
    steamId: 'ACH_CURSED_PURE',
    icon: 'star',
    name: Object.freeze({
      en: 'Unbroken Vow',
      pl: 'Niezłomna Przysięga'
    }),
    desc: Object.freeze({
      en: 'Earn a Pure Victory while bound by a Cursed Seal.',
      pl: 'Zdobądź zwycięstwo Bez skazy pod Przeklętą Pieczęcią.'
    })
  }),

  iron_lord: Object.freeze({
    id: 'iron_lord',
    sectorId: 'cursed',
    steamId: 'ACH_IRON_LORD',
    icon: 'oath',
    name: Object.freeze({
      en: 'Iron Sovereign',
      pl: 'Żelazny Suweren'
    }),
    desc: Object.freeze({
      en: 'Slay any Sector Lord while bound by the Iron Vow.',
      pl: 'Pokonaj dowolnego Władcę Sektora pod Żelazną Przysięgą.'
    })
  })
});

export function getBadge(badgeId) {
  return BADGES[badgeId] || null;
}
