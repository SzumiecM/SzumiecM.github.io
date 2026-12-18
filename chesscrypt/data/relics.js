/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Pure Relics Metadata Registry (Sector I)
 *
 * Zero DOM or engine logic. Relics modify information, lifelines, and
 * risk/reward without ever breaking FIDE chess rules.
 */

export const RELIC_ORDER = Object.freeze([
  'hourglass',
  'piece_omen',
  'seekers_lens',
  'ironclad_seal',
  'three_omens'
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
  })
});

export function getRelic(relicId) {
  return RELICS[relicId] || null;
}
