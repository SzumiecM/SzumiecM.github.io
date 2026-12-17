/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Pure Campaign Bosses Registry (Sector I: The Outer Nave)
 *
 * Zero DOM or engine logic. Every boss entry carries inline `{ en, pl }` copy,
 * locked Elo, fixed style profile, 4–6 ply legal opening book flavor, color
 * rules, grammatical gender in Polish (`genderPl`), and reward drops.
 */

export const BOSS_ORDER = Object.freeze([
  'hollow_pawn',
  'crypt_knight',
  'ashen_ambush',
  'cathedral_bishop',
  'iron_rook',
  'choir_inquisitor',
  'mirror_wraith'
]);

export const BOSSES = Object.freeze({
  hollow_pawn: Object.freeze({
    id: 'hollow_pawn',
    sectorId: 'outer_nave',
    tier: 'threshold',
    pieceIcon: 'p',
    elo: 600,
    aiMode: 'maia',
    styleProfile: 'steadfast',
    colorBias: 'random',
    openingBook: Object.freeze([
      'e4 e5 Nf3 Nc6 Bc4',
      'e4 e5 Nf3 Nc6 Bb5',
      'd4 d5 c4 e6 Nc3',
      'd4 d5 Nf3 Nf6 e3'
    ]),
    blunderFilterCp: null,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Hollow Pawn',
      pl: 'Pusty Pion'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Threshold Sentinel',
      pl: 'Strażnik Progu'
    }),
    introLine: Object.freeze({
      en: 'First into the dark. It marches straight and waits for carelessness.',
      pl: 'Pierwszy w mroku. Maszeruje naprzód i czeka na chwilę nieuwagi.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        relicId: 'piece_omen'
      })
    })
  }),

  crypt_knight: Object.freeze({
    id: 'crypt_knight',
    sectorId: 'outer_nave',
    tier: 'threshold',
    pieceIcon: 'n',
    elo: 750,
    aiMode: 'maia',
    styleProfile: 'trickster',
    colorBias: 'random',
    openingBook: Object.freeze([
      'Nf3 d5 g3 Nf6 Bg2',
      'Nc3 d5 e4 dxe4 Nxe4',
      'e4 d5 exd5 Qxd5 Nc3',
      'd4 Nf6 Nc3 d5 Bg5'
    ]),
    blunderFilterCp: null,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Crypt Knight',
      pl: 'Skoczek z Krypty'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Threshold Stalker',
      pl: 'Łowca z Progu'
    }),
    introLine: Object.freeze({
      en: 'Its hooves never strike twice from the same angle.',
      pl: 'Jego kopyta nigdy nie uderzają dwa razy z tej samej strony.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        relicId: 'seekers_lens'
      })
    })
  }),

  ashen_ambush: Object.freeze({
    id: 'ashen_ambush',
    sectorId: 'outer_nave',
    tier: 'side_crypt',
    pieceIcon: 'ambush',
    elo: 850,
    aiMode: 'maia',
    styleProfile: 'relentless',
    // Black-only on initial clear; White opens on Shadow Rematch once Slain
    colorBias: 'b',
    openingBook: Object.freeze([
      'e4 e5 f4 exf4 Nf3',
      'e4 e5 d4 exd4 c3',
      'e4 e5 Nf3 Nc6 Bc4',
      'e4 c5 d4 cxd4 c3'
    ]),
    blunderFilterCp: null,
    isSideCrypt: true,
    isMimic: false,
    name: Object.freeze({
      en: 'Ashen Sentinel',
      pl: 'Popielny Wartownik'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Side Crypt Ambush',
      pl: 'Zasadzka Bocznej Krypty'
    }),
    introLine: Object.freeze({
      en: 'Steel flashes from the black-side shadows. Weather the gambit storm.',
      pl: 'Stal błyska z mroku po stronie czarnych. Przetrwaj nawałnicę gambitów.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        flaskShard: 1
      })
    })
  }),

  cathedral_bishop: Object.freeze({
    id: 'cathedral_bishop',
    sectorId: 'outer_nave',
    tier: 'warden',
    pieceIcon: 'b',
    elo: 900,
    aiMode: 'maia',
    styleProfile: 'steadfast',
    colorBias: 'random',
    openingBook: Object.freeze([
      'e4 e5 Nf3 Nc6 Bc4 Bc5',
      'e4 e5 Nf3 Nc6 Bc4 Nf6',
      'd4 d5 c4 e6 Nc3 Nf6',
      'd4 d5 c4 c6 Nf3 Nf6'
    ]),
    blunderFilterCp: null,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Cathedral Bishop',
      pl: 'Katedralny Goniec'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Warden of the Nave',
      pl: 'Strażnik Nawy'
    }),
    introLine: Object.freeze({
      en: 'Patient steel guards every diagonal.',
      pl: 'Cierpliwa stal strzeże każdej przekątnej.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        relicId: 'ironclad_seal'
      })
    })
  }),

  iron_rook: Object.freeze({
    id: 'iron_rook',
    sectorId: 'outer_nave',
    tier: 'warden',
    pieceIcon: 'r',
    elo: 1000,
    aiMode: 'maia',
    styleProfile: 'relentless',
    colorBias: 'random',
    openingBook: Object.freeze([
      'e4 c5 Nf3 d6 d4 cxd4',
      'e4 c5 Nf3 Nc6 d4 cxd4',
      'e4 e5 Nf3 Nc6 d4 exd4',
      'd4 d5 c4 e6 Nf3 Nf6'
    ]),
    blunderFilterCp: null,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Iron Rook',
      pl: 'Żelazna Wieża'
    }),
    genderPl: 'f',
    title: Object.freeze({
      en: 'Warden of the Bastion',
      pl: 'Strażniczka Bastionu'
    }),
    introLine: Object.freeze({
      en: 'Open files crack like ribs beneath an iron siege.',
      pl: 'Otwarte linie pękają niczym żebra pod żelaznym oblężeniem.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        cosmeticId: 'pieces_ashen_iron'
      })
    })
  }),

  choir_inquisitor: Object.freeze({
    id: 'choir_inquisitor',
    sectorId: 'outer_nave',
    tier: 'warden',
    pieceIcon: 'q',
    elo: 1100,
    aiMode: 'maia',
    styleProfile: 'schemer',
    colorBias: 'random',
    openingBook: Object.freeze([
      'd4 Nf6 c4 e6 Nc3 Bb4',
      'd4 Nf6 c4 g6 Nc3 Bg7',
      'e4 e6 d4 d5 Nc3 Nf6',
      'e4 e6 d4 d5 e5 c5'
    ]),
    blunderFilterCp: null,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Choir Inquisitor',
      pl: 'Inkwizytor Chóru'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Warden of the Choir',
      pl: 'Strażnik Chóru'
    }),
    introLine: Object.freeze({
      en: 'Every quiet move tightens the noose around your squares.',
      pl: 'Każdy cichy ruch zaciska pętlę wokół Twoich pól.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        relicId: 'three_omens'
      })
    })
  }),

  mirror_wraith: Object.freeze({
    id: 'mirror_wraith',
    sectorId: 'outer_nave',
    tier: 'lord',
    pieceIcon: 'k',
    elo: 1200,
    aiMode: 'mimic',
    styleProfile: 'schemer',
    colorBias: 'random',
    openingBook: Object.freeze([
      'e4 e5 Nf3 Nc6 Bb5 a6',
      'd4 Nf6 c4 e6 Nf3 d5',
      'c4 e5 Nc3 Nf6 Nf3',
      'e4 c5 Nf3 e6 d4 cxd4'
    ]),
    blunderFilterCp: null,
    isSideCrypt: false,
    isMimic: true,
    name: Object.freeze({
      en: 'Mirror Wraith',
      pl: 'Zwierciadlany Upiór'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Lord of the Outer Nave',
      pl: 'Władca Zewnętrznej Nawy'
    }),
    introLine: Object.freeze({
      en: 'A pale reflection behind cracked silver — it studies every habit you bring.',
      pl: 'Blade odbicie za pękniętym srebrem — uważnie bada każdy Twój nawyk.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        cosmeticId: 'board_cathedral_slate',
        badgeId: 'outer_nave_cleared',
        epithetId: 'epithet_nave_breaker'
      })
    })
  })
});

export function getBoss(bossId) {
  return BOSSES[bossId] || null;
}

export function getSectorBosses(sectorId = 'outer_nave') {
  return BOSS_ORDER
    .map((id) => BOSSES[id])
    .filter((boss) => boss && boss.sectorId === sectorId);
}
