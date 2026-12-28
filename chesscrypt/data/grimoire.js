/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Opening Grimoire of Stances & Wards (Pure Data Registry)
 *
 * 12 visual 4–5 move opening scrolls (4 White Stances, 4 Black Defenses, 4 Gambit Wards).
 * Zero DOM or engine dependencies; zero save-schema changes (unlock state derives purely
 * from starter flags and existing `campaignState.nodeMastery[bossId]` attempts/slain).
 */

export const GRIMOIRE_TABS = Object.freeze([
  Object.freeze({
    id: 'white',
    label: Object.freeze({ en: 'White Stances', pl: 'Postawy Białych' })
  }),
  Object.freeze({
    id: 'black',
    label: Object.freeze({ en: 'Black Defenses', pl: 'Obrony Czarnych' })
  }),
  Object.freeze({
    id: 'wards',
    label: Object.freeze({ en: 'Gambit Wards', pl: 'Osłony przed Gambitami' })
  })
]);

export const GRIMOIRE_ORDER = Object.freeze([
  // White Stances (4)
  'italian_stance',
  'queens_gambit',
  'london_bastion',
  'vienna_gambit',
  // Black Defenses (4)
  'caro_kann',
  'queens_gambit_declined',
  'sicilian_counter',
  'kings_indian',
  // Gambit Wards (4)
  'ward_early_queen',
  'ward_center_gambit',
  'ward_kings_gambit',
  'ward_fried_liver'
]);

export const GRIMOIRE_SCROLLS = Object.freeze({
  // ── White Stances (4) ─────────────────────────────────────────────────────
  italian_stance: Object.freeze({
    id: 'italian_stance',
    tab: 'white',
    side: 'w',
    unlockBossIds: 'starter',
    relatedBossIds: Object.freeze(['hollow_pawn', 'cathedral_bishop']),
    name: Object.freeze({
      en: 'Italian Stance',
      pl: 'Postawa Włoska'
    }),
    moves: Object.freeze(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']),
    startFen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    planArrow: Object.freeze({ from: 'c2', to: 'c3' }),
    trapArrow: Object.freeze({ from: 'f3', to: 'g5' }),
    planReason: Object.freeze({ en: 'prepares d4', pl: 'szykuje d4' }),
    trapReason: Object.freeze({ en: 'Qxg5 wins it', pl: 'Qxg5 go bije' }),
    flavor: Object.freeze({
      en: "Old steel aimed straight at the king's frailest gate.",
      pl: 'Stara stal wymierzona prosto w najsłabszą bramę króla.'
    }),
    goal: Object.freeze({
      en: 'Claim the center with c3 and d4, then castle early.',
      pl: 'Zajmij centrum przez c3 i d4, potem szybko zroszuj.'
    }),
    trap: Object.freeze({
      en: "Avoid Ng5 before Nf6; Black's queen takes it free.",
      pl: 'Nie graj Ng5 przed Nf6; czarny hetman bije za darmo.'
    }),
    plan: Object.freeze({
      en: 'Castle kingside, push d4, and lift rooks to central files.',
      pl: 'Zrób krótką roszadę, zagraj d4 i wprowadź wieże do centrum.'
    })
  }),

  queens_gambit: Object.freeze({
    id: 'queens_gambit',
    tab: 'white',
    side: 'w',
    unlockBossIds: Object.freeze(['relic_keeper']),
    relatedBossIds: Object.freeze(['cathedral_bishop']),
    name: Object.freeze({
      en: "Queen's Gambit",
      pl: 'Gambit Hetmański'
    }),
    moves: Object.freeze(['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6']),
    startFen: 'rnbqkb1r/ppp2ppp/4pn2/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq - 2 4',
    planArrow: Object.freeze({ from: 'c1', to: 'g5' }),
    trapArrow: Object.freeze({ from: 'c4', to: 'c5' }),
    planReason: Object.freeze({ en: 'pins f6 knight', pl: 'wiąże skoczka f6' }),
    trapReason: Object.freeze({ en: 'eases tension', pl: 'oddaje napięcie' }),
    flavor: Object.freeze({
      en: 'Offer a wing pawn to seize the cathedral floor.',
      pl: 'Poświęć skrzydłowego piona, by przejąć środek nawy.'
    }),
    goal: Object.freeze({
      en: 'Pin the f6 knight and keep steady pressure on d5.',
      pl: 'Zwiąż skoczka f6 i utrzymuj stały nacisk na d5.'
    }),
    trap: Object.freeze({
      en: "Don't push c5; releasing tension hands Black free counterplay.",
      pl: 'Nie graj c5; oddasz napięcie i ułatwisz czarnym kontrę.'
    }),
    plan: Object.freeze({
      en: 'Play e3, Nf3, Bd3, castle, then battle down the c-file.',
      pl: 'Graj e3, Nf3, Bd3, zroszuj i walcz o otwartą linię c.'
    })
  }),

  london_bastion: Object.freeze({
    id: 'london_bastion',
    tab: 'white',
    side: 'w',
    unlockBossIds: Object.freeze(['bone_sentry']),
    relatedBossIds: Object.freeze([]),
    name: Object.freeze({
      en: 'London Bastion',
      pl: 'Bastion Londyński'
    }),
    moves: Object.freeze(['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'e6']),
    startFen: 'rnbqkb1r/ppp2ppp/4pn2/3p4/3P1B2/4P3/PPP2PPP/RN1QKBNR w KQkq - 0 4',
    planArrow: Object.freeze({ from: 'c2', to: 'c3' }),
    trapArrow: Object.freeze({ from: 'b1', to: 'c3' }),
    planReason: Object.freeze({ en: 'solid pyramid', pl: 'mur c3-d4-e3' }),
    trapReason: Object.freeze({ en: 'blocks c3 pawn', pl: 'blokuje piona c3' }),
    flavor: Object.freeze({
      en: 'Stone upon stone; a fortress immune to cheap tricks.',
      pl: 'Kamień na kamieniu; twierdza odporna na tanie pułapki.'
    }),
    goal: Object.freeze({
      en: 'Build a c3-d4-e3 pyramid and plant a knight on e5.',
      pl: 'Zbuduj piramidę c3-d4-e3 i osadź skoczka na polu e5.'
    }),
    trap: Object.freeze({
      en: 'Never play Nc3; it blocks your crucial c3 pawn.',
      pl: 'Nie graj Nc3; zablokujesz swojego kluczowego piona c3.'
    }),
    plan: Object.freeze({
      en: 'Develop Nf3, Bd3, Nd2, castle safely, and strike on e5.',
      pl: 'Wyprowadź Nf3, Bd3, Nd2, zroszuj i uderz przez pole e5.'
    })
  }),

  vienna_gambit: Object.freeze({
    id: 'vienna_gambit',
    tab: 'white',
    side: 'w',
    unlockBossIds: Object.freeze(['grave_lancer']),
    relatedBossIds: Object.freeze([]),
    name: Object.freeze({
      en: 'Vienna Gambit',
      pl: 'Gambit Wiedeński'
    }),
    moves: Object.freeze(['e4', 'e5', 'Nc3', 'Nf6', 'f4', 'd5', 'fxe5', 'Nxe4']),
    startFen: 'rnbqkb1r/ppp2ppp/8/3pP3/4n3/2N5/PPPP2PP/R1BQKBNR w KQkq - 0 5',
    planArrow: Object.freeze({ from: 'g1', to: 'f3' }),
    trapArrow: Object.freeze({ from: 'd2', to: 'd4' }),
    planReason: Object.freeze({ en: 'guards h4', pl: 'chroni pole h4' }),
    trapReason: Object.freeze({ en: 'allows Qh4+', pl: 'pozwala na Qh4+' }),
    flavor: Object.freeze({
      en: 'A masked blade lunges across the open f-file.',
      pl: 'Ukryte ostrze uderza wzdłuż otwartej linii f.'
    }),
    goal: Object.freeze({
      en: 'Play Nf3 to guard h4 and seize the open f-file.',
      pl: 'Zagraj Nf3, by osłonić h4 i przejąć otwartą linię f.'
    }),
    trap: Object.freeze({
      en: 'Avoid early d4; Black answers Qh4+ and wrecks your kingside.',
      pl: 'Unikaj szybkiego d4; czarne grają Qh4+ i rozbijają skrzydło króla.'
    }),
    plan: Object.freeze({
      en: 'Castle kingside, drive the knight back, and double rooks.',
      pl: 'Zrób krótką roszadę, wypchnij skoczka i zdubluj wieże na f.'
    })
  }),

  // ── Black Defenses (4) ────────────────────────────────────────────────────
  caro_kann: Object.freeze({
    id: 'caro_kann',
    tab: 'black',
    side: 'b',
    unlockBossIds: 'starter',
    relatedBossIds: Object.freeze(['bone_sentry']),
    name: Object.freeze({
      en: 'Caro-Kann Bulwark',
      pl: 'Szańce Caro-Kann'
    }),
    moves: Object.freeze(['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4']),
    startFen: 'rnbqkbnr/pp2pppp/2p5/8/3PN3/8/PPP2PPP/R1BQKBNR b KQkq - 0 4',
    planArrow: Object.freeze({ from: 'c8', to: 'f5' }),
    trapArrow: Object.freeze({ from: 'e7', to: 'e6' }),
    planReason: Object.freeze({ en: 'frees bishop', pl: 'uwalnia gońca' }),
    trapReason: Object.freeze({ en: 'traps c8 bishop', pl: 'więzi gońca c8' }),
    flavor: Object.freeze({
      en: 'Patience outlasts fury behind a calm stone wall.',
      pl: 'Cierpliwość przetrwa furię za spokojnym, kamiennym murem.'
    }),
    goal: Object.freeze({
      en: 'Free your light bishop to f5 before closing with e6.',
      pl: 'Wyprowadź białopolowego gońca na f5 przed ruchem e6.'
    }),
    trap: Object.freeze({
      en: "Don't play e6 first; it traps your c8 bishop inside.",
      pl: 'Nie graj najpierw e6; uwięzisz swojego gońca na c8.'
    }),
    plan: Object.freeze({
      en: 'Follow with e6, Nf6, Bd6, castle, and strike with c5.',
      pl: 'Dodaj e6, Nf6, Bd6, zroszuj i podważ centrum ruchem c5.'
    })
  }),

  queens_gambit_declined: Object.freeze({
    id: 'queens_gambit_declined',
    tab: 'black',
    side: 'b',
    unlockBossIds: Object.freeze(['hollow_pawn']),
    relatedBossIds: Object.freeze(['relic_keeper']),
    name: Object.freeze({
      en: "Queen's Gambit Declined",
      pl: 'Odrzucony Gambit Hetmański'
    }),
    moves: Object.freeze(['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5']),
    startFen: 'rnbqkb1r/ppp2ppp/4pn2/3p2B1/2PP4/2N5/PP2PPPP/R2QKBNR b KQkq - 3 4',
    planArrow: Object.freeze({ from: 'f8', to: 'e7' }),
    trapArrow: Object.freeze({ from: 'f6', to: 'e4' }),
    planReason: Object.freeze({ en: 'breaks pin', pl: 'zdejmuje związanie' }),
    trapReason: Object.freeze({ en: 'hangs queen', pl: 'oddaje hetmana' }),
    flavor: Object.freeze({
      en: 'Hold the center stone and wait for their lunge.',
      pl: 'Utrzymaj centralny kamień i czekaj na błąd rywala.'
    }),
    goal: Object.freeze({
      en: 'Break the pin cleanly with Be7 and guard d5.',
      pl: 'Zdejmij związanie ruchem Be7 i pewnie obroń pole d5.'
    }),
    trap: Object.freeze({
      en: 'Never leap Ne4; the pinned knight hangs your queen.',
      pl: 'Nie skacz Ne4; związany skoczek oddaje Twojego hetmana.'
    }),
    plan: Object.freeze({
      en: 'Castle, play Nbd7, then free your c8 bishop with c5.',
      pl: 'Zroszuj, zagraj Nbd7, a potem uwolnij gońca przez c5.'
    })
  }),

  sicilian_counter: Object.freeze({
    id: 'sicilian_counter',
    tab: 'black',
    side: 'b',
    unlockBossIds: Object.freeze(['iron_rook']),
    relatedBossIds: Object.freeze(['pale_tactician']),
    name: Object.freeze({
      en: 'Sicilian Counter',
      pl: 'Kontra Sycylijska'
    }),
    moves: Object.freeze(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4']),
    startFen: 'rnbqkbnr/pp2pppp/3p4/8/3NP3/8/PPP2PPP/RNBQKB1R b KQkq - 0 4',
    planArrow: Object.freeze({ from: 'g8', to: 'f6' }),
    trapArrow: Object.freeze({ from: 'e7', to: 'e5' }),
    planReason: Object.freeze({ en: 'hits e4 pawn', pl: 'atakuje piona e4' }),
    trapReason: Object.freeze({ en: 'weakens d5', pl: 'osłabia pole d5' }),
    flavor: Object.freeze({
      en: 'Trade a flank pawn, then slice down the c-file.',
      pl: 'Oddaj skrzydłowego piona i tnij wzdłuż linii c.'
    }),
    goal: Object.freeze({
      en: "Develop Nf6 with tempo, attacking White's e4 pawn immediately.",
      pl: 'Wyprowadź Nf6 z tempem, od razu atakując piona e4.'
    }),
    trap: Object.freeze({
      en: 'Avoid early e5; it leaves a permanent hole on d5.',
      pl: 'Unikaj szybkiego e5; zostawia trwałą dziurę na polu d5.'
    }),
    plan: Object.freeze({
      en: 'Play Nc6, e6, Be7, castle, and press down the c-file.',
      pl: 'Graj Nc6, e6, Be7, zroszuj i naciskaj wzdłuż linii c.'
    })
  }),

  kings_indian: Object.freeze({
    id: 'kings_indian',
    tab: 'black',
    side: 'b',
    unlockBossIds: Object.freeze(['pale_tactician']),
    relatedBossIds: Object.freeze(['choir_inquisitor']),
    name: Object.freeze({
      en: "King's Indian Coil",
      pl: 'Spirala Królewsko-Indyjska'
    }),
    moves: Object.freeze(['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'Nf3']),
    startFen: 'rnbqk2r/ppppppbp/5np1/8/2PP4/2N2N2/PP2PPPP/R1BQKB1R b KQkq - 3 4',
    planArrow: Object.freeze({ from: 'd7', to: 'd6' }),
    trapArrow: Object.freeze({ from: 'e7', to: 'e5' }),
    planReason: Object.freeze({ en: 'supports e5', pl: 'wspiera ruch e5' }),
    trapReason: Object.freeze({ en: 'drops pawn', pl: 'oddaje piona' }),
    flavor: Object.freeze({
      en: 'Yield the center early, then shatter it from shadow.',
      pl: 'Oddaj centrum na starcie, by rozbić je z cienia.'
    }),
    goal: Object.freeze({
      en: 'Play d6 first to support a safe future e5 break.',
      pl: 'Zagraj najpierw d6, przygotowując bezpieczne uderzenie przez e5.'
    }),
    trap: Object.freeze({
      en: 'Never rush e5 without d6; dxe5 wins your pawn free.',
      pl: 'Nie graj e5 bez d6; dxe5 zabiera piona za darmo.'
    }),
    plan: Object.freeze({
      en: "Castle kingside next, then strike White's center with e5.",
      pl: 'Zrób krótką roszadę, a potem rozbij centrum białych przez e5.'
    })
  }),

  // ── Gambit Wards (4) ──────────────────────────────────────────────────────
  ward_early_queen: Object.freeze({
    id: 'ward_early_queen',
    tab: 'wards',
    side: 'b',
    unlockBossIds: 'starter',
    relatedBossIds: Object.freeze(['crypt_knight']),
    name: Object.freeze({
      en: 'Early Queen Ward',
      pl: 'Osłona przed Hetmanem'
    }),
    moves: Object.freeze(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'g6', 'Qf3']),
    startFen: 'r1bqkbnr/pppp1p1p/2n3p1/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 1 4',
    planArrow: Object.freeze({ from: 'g8', to: 'f6' }),
    trapArrow: Object.freeze({ from: 'f8', to: 'c5' }),
    planReason: Object.freeze({ en: 'blocks f7 mate', pl: 'blokuje mata f7' }),
    trapReason: Object.freeze({ en: 'Qxf7# mate', pl: 'Qxf7# to mat' }),
    flavor: Object.freeze({
      en: 'Greedy queens bleed tempo against calm, stubborn steel.',
      pl: 'Chciwy hetman traci tempo w starciu ze spokojną stalą.'
    }),
    goal: Object.freeze({
      en: 'Block f7 with Nf6; always defend e5 before pushing g6.',
      pl: 'Zablokuj f7 przez Nf6; zawsze broń e5 przed ruchem g6.'
    }),
    trap: Object.freeze({
      en: 'Never ignore f7 with Bc5; Qxf7 is instant checkmate.',
      pl: 'Nie ignoruj f7 ruchem Bc5; Qxf7 daje natychmiastowego mata.'
    }),
    plan: Object.freeze({
      en: 'Play Bg7, d6, castle safely, then chase their wandering queen.',
      pl: 'Zagraj Bg7, d6, zroszuj i ścigaj błąkającego się hetmana.'
    })
  }),

  ward_center_gambit: Object.freeze({
    id: 'ward_center_gambit',
    tab: 'wards',
    side: 'b',
    unlockBossIds: Object.freeze(['ashen_ambush']),
    relatedBossIds: Object.freeze(['crypt_gambit']),
    name: Object.freeze({
      en: 'Danish Gambit Ward',
      pl: 'Osłona przed Duńskim'
    }),
    moves: Object.freeze(['e4', 'e5', 'd4', 'exd4', 'c3']),
    startFen: 'rnbqkbnr/pppp1ppp/8/8/3pP3/2P5/PP3PPP/RNBQKBNR b KQkq - 0 3',
    planArrow: Object.freeze({ from: 'd7', to: 'd5' }),
    trapArrow: Object.freeze({ from: 'd4', to: 'c3' }),
    planReason: Object.freeze({ en: 'counters center', pl: 'kontruje centrum' }),
    trapReason: Object.freeze({ en: 'opens diagonals', pl: 'otwiera linie' }),
    flavor: Object.freeze({
      en: 'Refuse the poisoned coin and strike the center back.',
      pl: 'Odrzuć zatrutą monetę i uderz prosto w centrum.'
    }),
    goal: Object.freeze({
      en: 'Strike back with d5 to return the pawn safely.',
      pl: 'Kontratakuj ruchem d5, bezpiecznie oddając zbędnego piona.'
    }),
    trap: Object.freeze({
      en: "Avoid greedy dxc3; White's two bishops shred your kingside.",
      pl: 'Unikaj chciwego dxc3; białe gońce rozszarpią Twoje skrzydło króla.'
    }),
    plan: Object.freeze({
      en: 'Recapture Qxd5, develop Nf6 and Nc6, and castle fast.',
      pl: 'Odbij Qxd5, wyprowadź Nf6 i Nc6, potem szybko zroszuj.'
    })
  }),

  ward_kings_gambit: Object.freeze({
    id: 'ward_kings_gambit',
    tab: 'wards',
    side: 'b',
    unlockBossIds: Object.freeze(['ossuary_executioner']),
    relatedBossIds: Object.freeze(['ashen_ambush']),
    name: Object.freeze({
      en: "King's Gambit Ward",
      pl: 'Osłona przed Królewskim'
    }),
    moves: Object.freeze(['e4', 'e5', 'f4', 'exf4', 'Nf3']),
    startFen: 'rnbqkbnr/pppp1ppp/8/8/4Pp2/5N2/PPPP2PP/RNBQKB1R b KQkq - 1 3',
    planArrow: Object.freeze({ from: 'd7', to: 'd5' }),
    trapArrow: Object.freeze({ from: 'f8', to: 'c5' }),
    planReason: Object.freeze({ en: 'strikes center', pl: 'uderza w centrum' }),
    trapReason: Object.freeze({ en: 'allows d4', pl: 'pozwala na d4' }),
    flavor: Object.freeze({
      en: 'They bared their king; answer fire with cold steel.',
      pl: 'Odsłonili własnego króla; odpowiedz ogniowi chłodnym centrum.'
    }),
    goal: Object.freeze({
      en: 'Counter immediately with d5 to seize open central lines.',
      pl: 'Kontruj od razu ruchem d5, przejmując otwarte linie.'
    }),
    trap: Object.freeze({
      en: 'Avoid Bc5; White plays d4 and crushes your center.',
      pl: 'Unikaj Bc5; białe grają d4 i przejmują całe centrum.'
    }),
    plan: Object.freeze({
      en: 'Develop Nf6 and Bd6, castle fast, ignore the f4 pawn.',
      pl: 'Wyprowadź Nf6 i Bd6, zroszuj szybko, oddaj piona f4.'
    })
  }),

  ward_fried_liver: Object.freeze({
    id: 'ward_fried_liver',
    tab: 'wards',
    side: 'b',
    unlockBossIds: Object.freeze(['crypt_gambit']),
    relatedBossIds: Object.freeze(['cathedral_bishop']),
    name: Object.freeze({
      en: 'Fried Liver Ward',
      pl: 'Osłona przed Atakiem f7'
    }),
    moves: Object.freeze(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5']),
    startFen: 'r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4',
    planArrow: Object.freeze({ from: 'd7', to: 'd5' }),
    trapArrow: Object.freeze({ from: 'h7', to: 'h6' }),
    planReason: Object.freeze({ en: 'blocks bishop', pl: 'zasłania gońca' }),
    trapReason: Object.freeze({ en: 'Nxf7 forks', pl: 'Nxf7 daje widełki' }),
    flavor: Object.freeze({
      en: 'Stand firm against the f7 ambush and counter-strike.',
      pl: 'Przetrwaj zasadzkę na f7 i przejdź do kontrataku.'
    }),
    goal: Object.freeze({
      en: 'Block the bishop with d5, then answer exd5 with Na5.',
      pl: 'Zasłoń gońca przez d5, a po exd5 zagraj Na5.'
    }),
    trap: Object.freeze({
      en: 'Never play h6; Nxf7 forks your queen and rook.',
      pl: 'Nie graj h6; Nxf7 zakłada widełki na hetmana i wieżę.'
    }),
    plan: Object.freeze({
      en: 'Never take Nxd5; kick the bishop with c6 and develop.',
      pl: 'Nie bij Nxd5; odgoń gońca ruchem c6 i rozwijaj figury.'
    })
  })
});

export function getGrimoireScroll(id) {
  if (typeof id !== 'string' || !id) return null;
  return GRIMOIRE_SCROLLS[id] || null;
}

/**
 * Pure unlock predicate (zero save-schema changes).
 * Unlocks if the scroll is a starter OR any boss in `unlockBossIds` has been
 * attempted (`attempts > 0`) or slain (`slain === true`).
 */
export function isScrollUnlocked(scrollId, campaignState = null) {
  const scroll = getGrimoireScroll(scrollId);
  if (!scroll) return false;
  if (scroll.unlockBossIds === 'starter') return true;
  if (!Array.isArray(scroll.unlockBossIds) || scroll.unlockBossIds.length === 0) return false;
  const mastery = campaignState?.nodeMastery && typeof campaignState.nodeMastery === 'object'
    ? campaignState.nodeMastery
    : {};
  return scroll.unlockBossIds.some((bossId) => {
    const m = mastery[bossId];
    return Boolean(m && ((Number(m.attempts) || 0) > 0 || Boolean(m.slain)));
  });
}

/**
 * Return all scrolls associated with `bossId` (matching both `unlockBossIds` and
 * `relatedBossIds`) in canonical `GRIMOIRE_ORDER`.
 */
export function getScrollsForBoss(bossId) {
  if (typeof bossId !== 'string' || !bossId) return [];
  const out = [];
  for (const id of GRIMOIRE_ORDER) {
    const scroll = GRIMOIRE_SCROLLS[id];
    if (!scroll) continue;
    const inUnlock = Array.isArray(scroll.unlockBossIds) && scroll.unlockBossIds.includes(bossId);
    const inRelated = Array.isArray(scroll.relatedBossIds) && scroll.relatedBossIds.includes(bossId);
    if (inUnlock || inRelated) {
      out.push(scroll);
    }
  }
  return out;
}
