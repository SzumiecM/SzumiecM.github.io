/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Pure Relics & Cursed Seals Metadata Registry
 *
 * Zero DOM or engine logic. Relics & Cursed Seals modify information, lifelines,
 * and risk/reward without ever breaking FIDE chess rules.
 */

export const RELIC_ORDER = Object.freeze([
  'hourglass',
  'piece_omen',
  'seekers_lens',
  'ironclad_seal',
  'three_omens',
  'dread_bell',
  'focus_censor',
  'veil_of_shadows',
  'iron_vow'
]);

export const CURSED_SEAL_ORDER = Object.freeze([
  'veil_of_shadows',
  'iron_vow'
]);

export const RELICS = Object.freeze({
  hourglass: Object.freeze({
    id: 'hourglass',
    tier: 0,
    category: 'lifeline',
    icon: 'hourglass',
    breaksPureWhenUsed: true,
    name: Object.freeze({
      en: 'Ashen Hourglass',
      pl: 'Popielna Klepsydra'
    }),
    shortDesc: Object.freeze({
      en: 'Rewind a blunder in the Crypt.',
      pl: 'Cofnij podstawkę podczas walki w Krypcie.'
    }),
    desc: Object.freeze({
      en: 'Core lifeline starting at 1 charge. Claim Hourglass Shards in Side Crypts to expand its capacity.',
      pl: 'Podstawowy artefakt o 1 ładunku. Zdobywaj Odłamki Klepsydry w Bocznych Kryptach, by zwiększyć limit.'
    })
  }),

  piece_omen: Object.freeze({
    id: 'piece_omen',
    tier: 1,
    category: 'omen',
    icon: 'omen_piece',
    breaksPureWhenUsed: true,
    name: Object.freeze({
      en: 'Piece Omen',
      pl: 'Znak Figury'
    }),
    shortDesc: Object.freeze({
      en: 'Foresight highlights which piece to move.',
      pl: 'Intuicja wskazuje, którą figurą zagrać.'
    }),
    desc: Object.freeze({
      en: 'Upgrades Foresight with a moonlit ring on the strongest piece to move — never revealing the destination square.',
      pl: 'Ulepsza Intuicję o księżycowy krąg wokół najlepszej figury do ruchu — bez zdradzania pola docelowego.'
    })
  }),

  seekers_lens: Object.freeze({
    id: 'seekers_lens',
    tier: 1,
    category: 'intel',
    icon: 'lens',
    breaksPureWhenUsed: true,
    name: Object.freeze({
      en: "Seeker's Lens",
      pl: 'Soczewka Łowcy'
    }),
    shortDesc: Object.freeze({
      en: 'Awakens Boss Stagger & Riposte cues in the Crypt.',
      pl: 'Aktywuje sygnały Przełamania bossa i Riposty w Krypcie.'
    }),
    desc: Object.freeze({
      en: 'Awakens Boss Stagger & Riposte alerts during Crypt battles, signaling when the boss leaves a tactical opening without spoiling the move.',
      pl: 'Aktywuje alerty Przełamania bossa i Riposty w Krypcie, sygnalizując taktyczny błąd przeciwnika bez zdradzania ruchu.'
    })
  }),

  ironclad_seal: Object.freeze({
    id: 'ironclad_seal',
    tier: 2,
    category: 'lifeline',
    icon: 'seal',
    breaksPureWhenUsed: true,
    name: Object.freeze({
      en: 'Ironclad Seal',
      pl: 'Żelazna Pieczęć'
    }),
    shortDesc: Object.freeze({
      en: 'Once per fight, survive a non-mate blunder.',
      pl: 'Raz na walkę przetrwaj podstawkę nieprowadzącą do mata.'
    }),
    desc: Object.freeze({
      en: 'Turns one non-mate blunder into a Heavy Hit, letting you fight on down material without spending an Hourglass.',
      pl: 'Zmienia jedną podstawkę (bez przymusowego mata) w Ciężki Cios, pozwalając walczyć dalej bez zużycia Klepsydry.'
    })
  }),

  three_omens: Object.freeze({
    id: 'three_omens',
    tier: 2,
    category: 'omen',
    icon: 'omen_three',
    breaksPureWhenUsed: true,
    name: Object.freeze({
      en: 'Three Omens',
      pl: 'Trzy Znaki'
    }),
    shortDesc: Object.freeze({
      en: 'Foresight reveals 3 candidate moves to calculate.',
      pl: 'Intuicja wskazuje 3 ruchy kandydujące do przeliczenia.'
    }),
    desc: Object.freeze({
      en: 'Upgrades Foresight to draw three identical moonlit arrows — one best move and two plausible decoys.',
      pl: 'Ulepsza Intuicję o trzy jednakowe księżycowe strzałki — jeden najlepszy ruch i dwie wiarygodne zmyłki.'
    })
  }),

  dread_bell: Object.freeze({
    id: 'dread_bell',
    tier: 2,
    category: 'intel',
    icon: 'bell',
    breaksPureWhenUsed: true,
    name: Object.freeze({
      en: 'Dread Bell',
      pl: 'Dzwon Grozy'
    }),
    shortDesc: Object.freeze({
      en: 'Tolls when forced checkmate looms, never revealing the defense.',
      pl: 'Bije, gdy grozi przymusowy mat — bez zdradzania obrony.'
    }),
    desc: Object.freeze({
      en: 'Tolls on your turn whenever the boss threatens forced checkmate in 3 or fewer moves — never revealing the defense.',
      pl: 'Bije w Twojej turze, gdy boss grozi przymusowym matem w 3 lub mniej ruchach — bez zdradzania obrony.'
    })
  }),

  focus_censor: Object.freeze({
    id: 'focus_censor',
    tier: 2,
    category: 'lifeline',
    icon: 'censor',
    breaksPureWhenUsed: true,
    name: Object.freeze({
      en: 'Censer of Focus',
      pl: 'Kadzielnica Skupienia'
    }),
    shortDesc: Object.freeze({
      en: 'Six clean moves restore one spent Foresight once per fight.',
      pl: 'Sześć czystych ruchów odnawia zużytą Intuicję raz na walkę.'
    }),
    desc: Object.freeze({
      en: 'Once a Foresight charge is spent, chaining 6 consecutive clean moves restores +1 Foresight (up to your cap, once per fight).',
      pl: 'Po zużyciu Intuicji seria 6 czystych ruchów z rzędu odnawia +1 Intuicję do limitu (raz na walkę).'
    })
  }),

  veil_of_shadows: Object.freeze({
    id: 'veil_of_shadows',
    tier: 3,
    category: 'cursed',
    icon: 'veil',
    breaksPureWhenUsed: false,
    name: Object.freeze({
      en: 'Veil of Shadows',
      pl: 'Zasłona Cienia'
    }),
    shortDesc: Object.freeze({
      en: 'Play Black without Foresight or Vitality bar. Preserves Pure.',
      pl: 'Graj czarnymi bez Intuicji i paska Witalności. Zachowuje Bez skazy.'
    }),
    desc: Object.freeze({
      en: 'Cursed Oath: forces Black on any node, disables Foresight, and hides the Vitality bar. Never breaks Pure Victory.',
      pl: 'Przeklęta Pieczęć: wymusza grę czarnymi, wyłącza Intuicję i ukrywa pasek Witalności. Nie odbiera pieczęci Bez skazy.'
    })
  }),

  iron_vow: Object.freeze({
    id: 'iron_vow',
    tier: 3,
    category: 'cursed',
    icon: 'iron_vow',
    breaksPureWhenUsed: false,
    name: Object.freeze({
      en: 'Iron Vow',
      pl: 'Żelazna Przysięga'
    }),
    shortDesc: Object.freeze({
      en: 'No Hourglasses, no Foresight, instant death on any blunder.',
      pl: 'Bez Klepsydr i Intuicji; pierwsza podstawka kończy walkę.'
    }),
    desc: Object.freeze({
      en: 'Cursed Oath: 0 Hourglasses, 0 Foresight, disables Ironclad Seal — any blunder ends the fight immediately. Never breaks Pure Victory.',
      pl: 'Przeklęta Pieczęć: 0 Klepsydr, 0 Intuicji, wyłącza Żelazną Pieczęć — pierwsza podstawka kończy walkę. Nie odbiera pieczęci Bez skazy.'
    })
  })
});

export function getRelic(relicId) {
  return RELICS[relicId] || null;
}

export function isCursedSeal(relicId) {
  return Boolean(relicId && RELICS[relicId]?.category === 'cursed');
}
