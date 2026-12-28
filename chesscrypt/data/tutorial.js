/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Interactive First-Time Onboarding Tutorial Registry (v3.2)
 *
 * Pure data-only module (zero DOM, zero engine/worker imports).
 * Ultra-concise, visual-first bilingual copy (`{ en, pl }`, Polish Queen locked
 * to `hetman`) designed to fit every viewport with zero scrolling.
 */

export const TUTORIAL_STEP_ORDER = Object.freeze([
  'welcome',
  'blunder_hourglass',
  'stagger_foresight',
  'choose_path'
]);

export const TUTORIAL_STEP_1_PUZZLE = Object.freeze({
  beforeFen: 'r2q1rk1/pp3ppp/5n2/2b5/8/5N2/PP2BPPP/R2Q1RK1 w - - 0 1',
  blunderUci: 'd1d5',
  blunderFrom: 'd1',
  blunderTo: 'd5',
  blunderSan: 'Qd5??',
  punishUci: 'f6d5',
  punishFrom: 'f6',
  punishTo: 'd5',
  punishSan: 'Nxd5!',
  safeUci: 'a1c1',
  safeFrom: 'a1',
  safeTo: 'c1',
  safeSan: 'Rc1'
});

export const TUTORIAL_STEP_2_PUZZLE = Object.freeze({
  beforeStaggerFen: 'r2q1rk1/pp3ppp/2n5/2b5/8/3P1N2/PP2BPPP/R2Q1RK1 b - - 0 1',
  bossBlunderUci: 'c6e5',
  staggerFen: 'r2q1rk1/pp3ppp/8/2b1n3/8/3P1N2/PP2BPPP/R2Q1RK1 w - - 0 1',
  bossBlunderFrom: 'c6',
  bossBlunderTo: 'e5',
  riposteUci: 'f3e5',
  riposteFrom: 'f3',
  riposteTo: 'e5',
  riposteSan: 'Nxe5!'
});

export const TUTORIAL_STEPS = Object.freeze([
  Object.freeze({
    id: 'welcome',
    index: 0,
    kind: 'welcome',
    eyebrow: Object.freeze({
      en: 'Welcome to Chess Crypt',
      pl: 'Witaj w Chess Crypt'
    }),
    title: Object.freeze({
      en: 'Real Chess. Soulslike Stakes.',
      pl: 'Prawdziwe szachy. Stawka Soulslike.'
    }),
    lead: Object.freeze({
      en: 'Try 3 quick moves on a live board:',
      pl: 'Wypróbuj 3 szybkie ruchy na żywej szachownicy:'
    }),
    previewItems: Object.freeze([
      Object.freeze({
        en: 'Make a blunder & rewind with an Hourglass',
        pl: 'Zrób błąd i cofnij czas Klepsydrą'
      }),
      Object.freeze({
        en: 'Punish a Staggered boss with a Riposte',
        pl: 'Ukarz przełamanego bossa Ripostą'
      }),
      Object.freeze({
        en: 'Choose The Crypt or Trainer',
        pl: 'Wybierz Kryptę lub Trenera'
      })
    ])
  }),

  Object.freeze({
    id: 'blunder_hourglass',
    index: 1,
    kind: 'interactive_blunder',
    eyebrow: Object.freeze({
      en: 'Blunders & Hourglasses',
      pl: 'Podstawki i Klepsydry'
    }),
    puzzle: TUTORIAL_STEP_1_PUZZLE,
    phases: Object.freeze({
      prompt_blunder: Object.freeze({
        badge: Object.freeze({
          en: 'YOUR MOVE · TAP OR DRAG',
          pl: 'TWÓJ RUCH · KLIKNIJ LUB PRZECIĄGNIJ'
        }),
        action: Object.freeze({
          en: 'Move your Queen to d5 to trigger a blunder',
          pl: 'Przesuń hetmana na d5, by zobaczyć błąd'
        }),
        wrongMoveNudge: Object.freeze({
          en: 'Follow the red arrow: Queen d1 → d5',
          pl: 'Idź za czerwoną strzałką: hetman d1 → d5'
        })
      }),
      blunder_shown: Object.freeze({
        badge: Object.freeze({
          en: 'YOU FELL · POST-MORTEM',
          pl: 'POLEGŁEŚ · ANALIZA'
        }),
        splashTitle: Object.freeze({
          en: 'YOU FELL',
          pl: 'POLEGŁEŚ'
        }),
        splashDiagnosis: Object.freeze({
          en: 'Queen hung to Nxd5!',
          pl: 'Hetman oddany pod Nxd5!'
        }),
        splashPrompt: Object.freeze({
          en: 'Tap anywhere to inspect',
          pl: 'Dotknij, aby sprawdzić'
        }),
        pmBeforeChip: Object.freeze({
          en: 'Before',
          pl: 'Przed'
        }),
        pmHeadlinePunish: Object.freeze({
          en: 'Queen hung to Nxd5! Rewind it.',
          pl: 'Hetman oddany pod Nxd5! Cofnij ruch.'
        }),
        pmHeadlineBefore: Object.freeze({
          en: 'Better move: Rook a1 → c1. Click Rollback!',
          pl: 'Lepszy ruch: wieża a1 → c1. Kliknij Cofnij!'
        }),
        pmHeadlineCaptured: Object.freeze({
          en: 'Queen lost! Click Rollback to rewind.',
          pl: 'Hetman zbity! Kliknij Cofnij, by wrócić.'
        })
      }),
      rewound: Object.freeze({
        badge: Object.freeze({
          en: 'REWOUND · YOUR MOVE',
          pl: 'COFNIĘTO · TWÓJ RUCH'
        }),
        action: Object.freeze({
          en: 'Play the safe move: Rook a1 → c1',
          pl: 'Zagraj bezpieczny ruch: wieża a1 → c1'
        }),
        wrongMoveNudge: Object.freeze({
          en: 'Follow the gold arrow: Rook a1 → c1',
          pl: 'Idź za złotą strzałką: wieża a1 → c1'
        })
      }),
      completed: Object.freeze({
        badge: Object.freeze({
          en: 'SAVED',
          pl: 'URATOWANO'
        }),
        action: Object.freeze({
          en: 'Saved! Hourglasses rewind fatal mistakes.',
          pl: 'Uratowano! Klepsydry cofają ciężkie błędy.'
        })
      })
    })
  }),

  Object.freeze({
    id: 'stagger_foresight',
    index: 2,
    kind: 'interactive_stagger',
    eyebrow: Object.freeze({
      en: 'Stagger & Riposte',
      pl: 'Przełamanie i Riposta'
    }),
    puzzle: TUTORIAL_STEP_2_PUZZLE,
    staggerOverlayTitle: Object.freeze({
      en: 'STAGGERED',
      pl: 'PRZEŁAMANIE'
    }),
    staggerOverlaySub: Object.freeze({
      en: 'Boss blundered — find the punish!',
      pl: 'Błąd bossa — wykorzystaj go!'
    }),
    foresightPrinciple: Object.freeze({
      en: 'The Knight on e5 is undefended — capture it!',
      pl: 'Skoczek na e5 stoi bez obrony — zbij go!'
    }),
    phases: Object.freeze({
      stagger_intro: Object.freeze({
        badge: Object.freeze({
          en: 'BOSS TURN…',
          pl: 'RUCH BOSSA…'
        }),
        action: Object.freeze({
          en: 'Watch the boss make a move…',
          pl: 'Obserwuj ruch bossa…'
        })
      }),
      stagger_active: Object.freeze({
        badge: Object.freeze({
          en: '✦ STAGGERED · YOUR MOVE',
          pl: '✦ PRZEŁAMANIE · TWÓJ RUCH'
        }),
        bannerPrompt: Object.freeze({
          en: 'Find the punish!',
          pl: 'Wykorzystaj błąd!'
        }),
        action: Object.freeze({
          en: 'Boss stumbled — punish the blunder or tap Foresight',
          pl: 'Boss popełnił błąd — ukarz go lub użyj Intuicji'
        }),
        wrongMoveNudge: Object.freeze({
          en: 'Follow the gold arrow to punish the blunder',
          pl: 'Idź za złotą strzałką, by ukarać błąd'
        })
      }),
      riposte_landed: Object.freeze({
        badge: Object.freeze({
          en: '✦ RIPOSTE!',
          pl: '✦ RIPOSTA!'
        }),
        bannerPrompt: Object.freeze({
          en: 'Boss blunder punished!',
          pl: 'Błąd bossa ukarany!'
        }),
        action: Object.freeze({
          en: 'Bosses blunder like humans — punish them!',
          pl: 'Bossowie mylą się jak ludzie — karz ich błędy!'
        })
      })
    })
  }),

  Object.freeze({
    id: 'choose_path',
    index: 3,
    kind: 'finale',
    eyebrow: Object.freeze({
      en: 'Vitality & Modes',
      pl: 'Witalność i tryby'
    }),
    vitality: Object.freeze({
      heading: Object.freeze({
        en: 'Vitality · Position Health',
        pl: 'Witalność · Stan pozycji'
      }),
      stages: Object.freeze([
        Object.freeze({
          key: 'full',
          label: Object.freeze({ en: 'Full', pl: 'Pełna' })
        }),
        Object.freeze({
          key: 'wounded',
          label: Object.freeze({ en: 'Wounded', pl: 'Ranny' })
        }),
        Object.freeze({
          key: 'critical',
          label: Object.freeze({ en: 'BLED OUT', pl: 'WYKRWAWIENIE' })
        })
      ]),
      desc: Object.freeze({
        en: 'Mistakes drain Vitality. Want chill play? Switch to Checkmate in Settings.',
        pl: 'Błędy odbierają Witalność. Wolisz luz? Przełącz na tryb Mata w Ustawieniach.'
      })
    }),
    chooseHeading: Object.freeze({
      en: 'Choose Where to Start',
      pl: 'Wybierz, od czego zacząć'
    }),
    cryptTag: Object.freeze({
      en: 'CAMPAIGN · 27 BOSSES',
      pl: 'KAMPANIA · 27 BOSSÓW'
    }),
    cryptDesc: Object.freeze({
      en: '4 sectors (600→2000 Elo). Unlock Relics, Shards & Grimoire.',
      pl: '4 sektory (600→2000 Elo). Odblokuj Relikty, Odłamki i Grymuar.'
    }),
    cryptResumeDesc: Object.freeze({
      en: 'Resume your active Crypt fight.',
      pl: 'Wróć do swojej aktywnej walki w Krypcie.'
    }),
    trainerTag: Object.freeze({
      en: 'FREE PLAY · ANY ELO',
      pl: 'SWOBODNA GRA · DOWOLNE ELO'
    }),
    trainerDesc: Object.freeze({
      en: 'Pick any Elo, ruleset, or drill Grimoire openings.',
      pl: 'Wybierz dowolne Elo, zasady lub ćwicz otwarcia z Grymuaru.'
    })
  })
]);

export function getTutorialStep(stepIndexOrId) {
  if (typeof stepIndexOrId === 'number') {
    return TUTORIAL_STEPS[stepIndexOrId] || null;
  }
  if (typeof stepIndexOrId === 'string') {
    return TUTORIAL_STEPS.find((s) => s.id === stepIndexOrId) || null;
  }
  return null;
}
