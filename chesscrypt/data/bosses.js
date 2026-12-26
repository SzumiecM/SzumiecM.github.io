/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Pure Campaign Bosses Registry (Sectors I–IV · 27 Encounters)
 *
 * Zero DOM or engine logic. Every boss entry carries inline `{ en, pl }` copy,
 * locked Elo, fixed style profile, 100% legal FIDE opening book lines (or
 * curated legal `startFen`), color rules, Polish grammatical gender (`genderPl`),
 * optional Stockfish blunder-filter threshold (`blunderFilterCp`), and rewards.
 */

export const BOSS_ORDER = Object.freeze([
  // Sector I — The Outer Nave (600–1200 Elo)
  'hollow_pawn',
  'crypt_knight',
  'ashen_ambush',
  'cathedral_bishop',
  'iron_rook',
  'choir_inquisitor',
  'mirror_wraith',
  // Sector II — The Ossuary (1100–1450 Elo)
  'bone_sentry',
  'grave_lancer',
  'relic_keeper',
  'pale_tactician',
  'ossuary_executioner',
  'crypt_gambit',
  'echo_of_bone',
  // Sector III — The Sunken Vault (1400–1750 Elo)
  'tide_warden',
  'gilded_corsair',
  'vault_arbiter',
  'drowned_endgame',
  'brine_inquisitor',
  'drowned_doppelganger',
  'drowned_regent',
  // Sector IV — The Abyssal Sanctum (1700–2000 Elo)
  'ashen_paladin',
  'eclipse_knight',
  'obsidian_matriarch',
  'void_gambit',
  'crimson_archon',
  'abyssal_sovereign'
]);

export const BOSSES = Object.freeze({
  // =========================================================================
  // Sector I — The Outer Nave (600–1200 Elo)
  // =========================================================================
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
        cosmeticId: 'board_cathedral_slate'
      })
    })
  }),

  // =========================================================================
  // Sector II — The Ossuary (1100–1450 Elo)
  // =========================================================================
  bone_sentry: Object.freeze({
    id: 'bone_sentry',
    sectorId: 'ossuary',
    tier: 'threshold',
    pieceIcon: 'p',
    elo: 1100,
    aiMode: 'maia',
    styleProfile: 'steadfast',
    colorBias: 'random',
    openingBook: Object.freeze([
      'e4 c6 d4 d5 Nc3',
      'e4 c6 d4 d5 e5 Bf5',
      'd4 d5 Bf4 Nf6 e3',
      'd4 d5 Nf3 Nf6 Bf4'
    ]),
    blunderFilterCp: null,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Bone Sentry',
      pl: 'Kościany Stróż'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Threshold Sentinel',
      pl: 'Strażnik Progu'
    }),
    introLine: Object.freeze({
      en: 'A wall of bone that waits for reckless trades.',
      pl: 'Mur z kości cierpliwie czeka na nieostrożne wymiany.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({})
    })
  }),

  grave_lancer: Object.freeze({
    id: 'grave_lancer',
    sectorId: 'ossuary',
    tier: 'threshold',
    pieceIcon: 'n',
    elo: 1150,
    aiMode: 'maia',
    styleProfile: 'relentless',
    colorBias: 'random',
    openingBook: Object.freeze([
      'e4 e5 Nc3 Nf6 f4',
      'e4 e5 Nf3 Nc6 Bb5 a6',
      'e4 e5 Nf3 Nc6 d4 exd4',
      'e4 e5 Nc3 Nc6 Bc4 Nf6'
    ]),
    blunderFilterCp: null,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Grave Lancer',
      pl: 'Grobowy Kopijnik'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Threshold Charger',
      pl: 'Jeździec Progu'
    }),
    introLine: Object.freeze({
      en: 'Its bone lance drives straight through uncastled kings.',
      pl: 'Jego kościana kopia przeszywa każdego króla bez roszady.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({})
    })
  }),

  relic_keeper: Object.freeze({
    id: 'relic_keeper',
    sectorId: 'ossuary',
    tier: 'warden',
    pieceIcon: 'b',
    elo: 1250,
    aiMode: 'maia',
    styleProfile: 'steadfast',
    colorBias: 'random',
    openingBook: Object.freeze([
      'd4 d5 c4 e6 Nc3 Nf6',
      'd4 d5 c4 c6 Nf3 Nf6',
      'd4 Nf6 c4 e6 Nf3 d5',
      'c4 e5 Nc3 Nf6 g3'
    ]),
    blunderFilterCp: null,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Relic Keeper',
      pl: 'Kustosz Relikwii'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Warden of the Alcoves',
      pl: 'Strażnik Nisz'
    }),
    introLine: Object.freeze({
      en: 'Every pawn guards the vault behind quiet stone walls.',
      pl: 'Każdy pion strzeże skarbca za cichym, kamiennym murem.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        relicId: 'dread_bell'
      })
    })
  }),

  pale_tactician: Object.freeze({
    id: 'pale_tactician',
    sectorId: 'ossuary',
    tier: 'warden',
    pieceIcon: 'r',
    elo: 1300,
    aiMode: 'maia',
    styleProfile: 'trickster',
    colorBias: 'random',
    openingBook: Object.freeze([
      'e4 c5 Nf3 d6 d4 cxd4',
      'e4 c5 Nf3 Nc6 d4 cxd4',
      'd4 Nf6 c4 g6 Nc3 Bg7',
      'e4 e6 d4 d5 Nc3 Bb4'
    ]),
    blunderFilterCp: null,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Pale Tactician',
      pl: 'Blady Taktyk'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Warden of the Ribs',
      pl: 'Strażnik Katakumb'
    }),
    introLine: Object.freeze({
      en: 'Smile at its quiet moves; fear the hidden fork.',
      pl: 'Uśmiechnij się do cichych ruchów; bój się widełek.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        cosmeticId: 'pieces_ivory_reliquary'
      })
    })
  }),

  ossuary_executioner: Object.freeze({
    id: 'ossuary_executioner',
    sectorId: 'ossuary',
    tier: 'warden',
    pieceIcon: 'q',
    elo: 1350,
    aiMode: 'maia',
    styleProfile: 'relentless',
    colorBias: 'random',
    openingBook: Object.freeze([
      'e4 e5 f4 exf4 Nf3 g5',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4',
      'e4 Nf6 e5 Nd5 d4 d6',
      'd4 f5 c4 Nf6 Nc3 e6'
    ]),
    blunderFilterCp: null,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Ossuary Executioner',
      pl: 'Kat Osuarium'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Warden of the Crypt',
      pl: 'Kat Katakumb'
    }),
    introLine: Object.freeze({
      en: 'It trades safety for blood on every file.',
      pl: 'Wymienia bezpieczeństwo na atak wzdłuż każdej otwartej linii.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        foresightShard: 1
      })
    })
  }),

  crypt_gambit: Object.freeze({
    id: 'crypt_gambit',
    sectorId: 'ossuary',
    tier: 'side_crypt',
    pieceIcon: 'ambush',
    elo: 1250,
    aiMode: 'maia',
    styleProfile: 'relentless',
    // Black-only on initial clear; White opens on Shadow Rematch once Slain
    colorBias: 'b',
    openingBook: Object.freeze([
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 b4',
      'e4 e5 d4 exd4 c3 dxc3 Bc4',
      'e4 c5 d4 cxd4 c3 dxc3 Nxc3'
    ]),
    blunderFilterCp: null,
    isSideCrypt: true,
    isMimic: false,
    name: Object.freeze({
      en: 'Catacomb Duelist',
      pl: 'Szermierz z Katakumb'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Side Crypt Ambush',
      pl: 'Zasadzka Bocznej Krypty'
    }),
    introLine: Object.freeze({
      en: 'Black pieces, sharp gambits — survive the opening storm.',
      pl: 'Czarne figury i ostre gambity — przetrwaj nawałnicę.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        flaskShard: 1
      })
    })
  }),

  echo_of_bone: Object.freeze({
    id: 'echo_of_bone',
    sectorId: 'ossuary',
    tier: 'lord',
    pieceIcon: 'k',
    elo: 1450,
    aiMode: 'maia',
    styleProfile: 'schemer',
    colorBias: 'random',
    openingBook: Object.freeze([
      'e4 c5 Nf3 e6 d4 cxd4',
      'd4 d5 c4 c6 Nc3 Nf6',
      'e4 e5 Nf3 Nc6 Bb5 Nf6',
      'd4 Nf6 c4 g6 Nc3 d5'
    ]),
    blunderFilterCp: null,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Bone Apparition',
      pl: 'Kościana Zjawa'
    }),
    genderPl: 'f',
    title: Object.freeze({
      en: 'Lord of the Ossuary',
      pl: 'Władczyni Osuarium'
    }),
    introLine: Object.freeze({
      en: 'Patient bone waits to dismantle every loose square.',
      pl: 'Cierpliwa zjawa bezbłędnie rozbiera każde słabe pole.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        cosmeticId: 'board_ossuary_ash'
      })
    })
  }),

  // =========================================================================
  // Sector III — The Sunken Vault (1400–1750 Elo)
  // =========================================================================
  tide_warden: Object.freeze({
    id: 'tide_warden',
    sectorId: 'sunken_vault',
    tier: 'threshold',
    pieceIcon: 'p',
    elo: 1400,
    aiMode: 'maia',
    styleProfile: 'steadfast',
    colorBias: 'random',
    openingBook: Object.freeze([
      'c4 e5 Nc3 Nf6 g3 d5',
      'c4 Nf6 Nc3 e6 e4 d5',
      'Nf3 d5 c4 e6 g3 Nf6',
      'Nf3 Nf6 g3 d5 Bg2 c6'
    ]),
    blunderFilterCp: null,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Tide Warden',
      pl: 'Strażnik Przypływu'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Threshold Keeper',
      pl: 'Strażnik Progu'
    }),
    introLine: Object.freeze({
      en: 'Quiet currents pull careless pawns into the deep.',
      pl: 'Ciche prądy wciągają nieostrożne piony prosto w głębinę.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({})
    })
  }),

  gilded_corsair: Object.freeze({
    id: 'gilded_corsair',
    sectorId: 'sunken_vault',
    tier: 'threshold',
    pieceIcon: 'n',
    elo: 1450,
    aiMode: 'maia',
    styleProfile: 'trickster',
    colorBias: 'random',
    openingBook: Object.freeze([
      'd4 Nf6 c4 c5 d5 e6',
      'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5',
      'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6',
      'd4 Nf6 c4 c5 d5 b5'
    ]),
    blunderFilterCp: null,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Gilded Corsair',
      pl: 'Złocony Korsarz'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Threshold Raider',
      pl: 'Łupieżca Progu'
    }),
    introLine: Object.freeze({
      en: 'A gleaming blade waits behind every greedy capture.',
      pl: 'Za każdym chciwym biciem kryje się złote ostrze.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        relicId: 'veil_of_shadows'
      })
    })
  }),

  vault_arbiter: Object.freeze({
    id: 'vault_arbiter',
    sectorId: 'sunken_vault',
    tier: 'warden',
    pieceIcon: 'b',
    elo: 1550,
    aiMode: 'maia',
    styleProfile: 'schemer',
    colorBias: 'random',
    openingBook: Object.freeze([
      'd4 Nf6 c4 e6 Nc3 Bb4 e3',
      'd4 Nf6 c4 e6 g3 d5 Bg2',
      'd4 Nf6 c4 e6 Nf3 b6 g3',
      'd4 d5 c4 e6 Nf3 Nf6 g3'
    ]),
    blunderFilterCp: null,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Vault Arbiter',
      pl: 'Arbiter Skarbca'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Warden of the Vault',
      pl: 'Strażnik Skarbca'
    }),
    introLine: Object.freeze({
      en: 'It measures every square like cold sunken gold.',
      pl: 'Odmierza każde pole niczym zimne, zatopione złoto.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        relicId: 'focus_censor'
      })
    })
  }),

  drowned_endgame: Object.freeze({
    id: 'drowned_endgame',
    sectorId: 'sunken_vault',
    tier: 'side_crypt',
    pieceIcon: 'ambush',
    elo: 1550,
    aiMode: 'maia',
    styleProfile: 'steadfast',
    // Curated balanced rook + minor endgame; flips to Black on Shadow Rematch
    colorBias: 'w',
    startFen: '2r2k2/p4p1p/1p2b1p1/8/8/P4NP1/1P3P1P/3R1K2 w - - 0 24',
    openingBook: Object.freeze([]),
    blunderFilterCp: null,
    isSideCrypt: true,
    isMimic: false,
    name: Object.freeze({
      en: 'Sunken Castellan',
      pl: 'Zatopiony Kasztelan'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Side Crypt Trial',
      pl: 'Próba Bocznej Krypty'
    }),
    introLine: Object.freeze({
      en: 'The queens have drowned; fight out the rook endgame.',
      pl: 'Hetmany już utonęły — rozstrzygnij wieżową końcówkę.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        flaskShard: 1
      })
    })
  }),

  brine_inquisitor: Object.freeze({
    id: 'brine_inquisitor',
    sectorId: 'sunken_vault',
    tier: 'warden',
    pieceIcon: 'q',
    elo: 1650,
    aiMode: 'maia_sf_filter',
    styleProfile: 'relentless',
    colorBias: 'random',
    openingBook: Object.freeze([
      'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6',
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4',
      'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6'
    ]),
    blunderFilterCp: 180,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Brine Inquisitor',
      pl: 'Solny Inkwizytor'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Warden of the Tide',
      pl: 'Inkwizytor Przypływu'
    }),
    introLine: Object.freeze({
      en: 'Salt-crusted tactics punish every unguarded king or piece.',
      pl: 'Słona taktyka karze każdą niebronioną figurę i króla.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        cosmeticId: 'pieces_verdigris_bronze'
      })
    })
  }),

  drowned_doppelganger: Object.freeze({
    id: 'drowned_doppelganger',
    sectorId: 'sunken_vault',
    tier: 'warden',
    pieceIcon: 'r',
    elo: 1600,
    aiMode: 'mimic',
    styleProfile: 'trickster',
    colorBias: 'random',
    openingBook: Object.freeze([
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6',
      'e4 e6 d4 d5 Nc3 Bb4 e5',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6',
      'd4 Nf6 c4 g6 Nc3 d5'
    ]),
    blunderFilterCp: null,
    isSideCrypt: false,
    isMimic: true,
    name: Object.freeze({
      en: 'Drowned Doppelgänger',
      pl: 'Zatopiony Sobowtór'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Mirror of the Deep',
      pl: 'Odbicie Głębin'
    }),
    introLine: Object.freeze({
      en: 'Dark water mirrors your favorite openings back at you.',
      pl: 'Ciemna woda odbija Twoje ulubione otwarcia prosto w Ciebie.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        foresightShard: 1
      })
    })
  }),

  drowned_regent: Object.freeze({
    id: 'drowned_regent',
    sectorId: 'sunken_vault',
    tier: 'lord',
    pieceIcon: 'k',
    elo: 1750,
    aiMode: 'maia_sf_filter',
    styleProfile: 'schemer',
    colorBias: 'random',
    openingBook: Object.freeze([
      'd4 Nf6 c4 e6 Nc3 Bb4 Qc2',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3',
      'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3',
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7'
    ]),
    blunderFilterCp: 160,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Drowned Regent',
      pl: 'Zatopiony Regent'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Lord of the Sunken Vault',
      pl: 'Władca Zatopionego Skarbca'
    }),
    introLine: Object.freeze({
      en: 'Beneath crushing waters, only clean calculation survives.',
      pl: 'Pod miażdżącą głębiną przetrwa wyłącznie czysta kalkulacja.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        cosmeticId: 'board_sunken_verdigris'
      })
    })
  }),

  // =========================================================================
  // Sector IV — The Abyssal Sanctum (1700–2000 Elo)
  // =========================================================================
  ashen_paladin: Object.freeze({
    id: 'ashen_paladin',
    sectorId: 'abyssal_sanctum',
    tier: 'threshold',
    pieceIcon: 'p',
    elo: 1700,
    aiMode: 'maia_sf_filter',
    styleProfile: 'steadfast',
    colorBias: 'random',
    openingBook: Object.freeze([
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7',
      'd4 Nf6 c4 e6 g3 d5 Bg2 Be7',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5'
    ]),
    blunderFilterCp: 160,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Ashen Paladin',
      pl: 'Popielny Paladyn'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Threshold Sentinel',
      pl: 'Strażnik Progu'
    }),
    introLine: Object.freeze({
      en: 'Classic poise forged in ash; it punishes every lazy tempo.',
      pl: 'Klasyczna dyscyplina wykuta w popiele karze każde stracone tempo.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({})
    })
  }),

  eclipse_knight: Object.freeze({
    id: 'eclipse_knight',
    sectorId: 'abyssal_sanctum',
    tier: 'threshold',
    pieceIcon: 'n',
    elo: 1750,
    aiMode: 'maia_sf_filter',
    styleProfile: 'trickster',
    colorBias: 'random',
    openingBook: Object.freeze([
      'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6',
      'd4 Nf6 c4 c5 d5 b5 cxb5 a6',
      'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 e5'
    ]),
    blunderFilterCp: 150,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Eclipse Knight',
      pl: 'Rycerz Zaćmienia'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Threshold Rider',
      pl: 'Jeździec Progu'
    }),
    introLine: Object.freeze({
      en: 'Shadowed flanks erupt the moment your center stands still.',
      pl: 'Mroczne skrzydła wybuchają, gdy tylko centrum straci czujność.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({})
    })
  }),

  obsidian_matriarch: Object.freeze({
    id: 'obsidian_matriarch',
    sectorId: 'abyssal_sanctum',
    tier: 'warden',
    pieceIcon: 'q',
    elo: 1850,
    aiMode: 'maia_sf_filter',
    styleProfile: 'schemer',
    colorBias: 'random',
    openingBook: Object.freeze([
      'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5',
      'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2',
      'c4 e5 Nc3 Nf6 Nf3 Nc6 g3'
    ]),
    blunderFilterCp: 130,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Obsidian Matriarch',
      pl: 'Obsydianowa Matrona'
    }),
    genderPl: 'f',
    title: Object.freeze({
      en: 'Warden of the Spire',
      pl: 'Strażniczka Iglicy'
    }),
    introLine: Object.freeze({
      en: 'Cold obsidian geometry squeezes the board until nothing moves.',
      pl: 'Zimna geometria obsydianu dławi pozycję, aż zabraknie pól.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        relicId: 'iron_vow'
      })
    })
  }),

  void_gambit: Object.freeze({
    id: 'void_gambit',
    sectorId: 'abyssal_sanctum',
    tier: 'side_crypt',
    pieceIcon: 'ambush',
    elo: 1850,
    aiMode: 'maia_sf_filter',
    styleProfile: 'relentless',
    // Curated Sicilian Dragon Yugoslav Attack opposite-side castling middlegame; flips to White on Shadow
    colorBias: 'b',
    startFen: '2rq1rk1/pp1bppbp/2np1np1/8/3NP3/1BN1BP2/PPPQ2PP/2KR3R b - - 8 11',
    openingBook: Object.freeze([]),
    blunderFilterCp: 140,
    isSideCrypt: true,
    isMimic: false,
    name: Object.freeze({
      en: 'Oathbreaker',
      pl: 'Wiarołomca'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Side Crypt Trial',
      pl: 'Próba Bocznej Krypty'
    }),
    introLine: Object.freeze({
      en: 'Opposite castles, knives drawn — outcalculate the storm as Black.',
      pl: 'Roszady na przeciwnych skrzydłach — przelicz nawałnicę czarnymi.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        cosmeticId: 'pieces_sovereign_gilt'
      })
    })
  }),

  crimson_archon: Object.freeze({
    id: 'crimson_archon',
    sectorId: 'abyssal_sanctum',
    tier: 'warden',
    pieceIcon: 'r',
    elo: 1900,
    aiMode: 'maia_sf_filter',
    styleProfile: 'relentless',
    colorBias: 'random',
    openingBook: Object.freeze([
      'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5',
      'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5',
      'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5'
    ]),
    blunderFilterCp: 120,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'Crimson Archon',
      pl: 'Szkarłatny Archont'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Warden of the Throne',
      pl: 'Strażnik Tronu'
    }),
    introLine: Object.freeze({
      en: 'Every file burns; trade a single tempo and fall.',
      pl: 'Każda linia płonie — oddaj jedno tempo i upadnij.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({})
    })
  }),

  abyssal_sovereign: Object.freeze({
    id: 'abyssal_sovereign',
    sectorId: 'abyssal_sanctum',
    tier: 'lord',
    pieceIcon: 'k',
    elo: 2000,
    aiMode: 'maia_sf_filter',
    styleProfile: 'schemer',
    colorBias: 'random',
    openingBook: Object.freeze([
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7',
      'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4',
      'd4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3'
    ]),
    blunderFilterCp: 110,
    isSideCrypt: false,
    isMimic: false,
    name: Object.freeze({
      en: 'The Abyssal Sovereign',
      pl: 'Otchłanny Suweren'
    }),
    genderPl: 'm',
    title: Object.freeze({
      en: 'Lord of the Abyssal Sanctum',
      pl: 'Władca Otchłannego Sanktuarium'
    }),
    introLine: Object.freeze({
      en: 'The throne remembers no mercy — prove every move by calculation.',
      pl: 'Tron nie zna litości — udowodnij każdy ruch czystą kalkulacją.'
    }),
    rewards: Object.freeze({
      slay: Object.freeze({
        cosmeticId: 'board_abyssal_amethyst'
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
