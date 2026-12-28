/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Opening Grimoire Modal & Interactive Mini-Board Viewer
 *
 * Read-only static field manual for the 12 Opening Scrolls (White Stances,
 * Black Defenses, Gambit Wards). Reuses `SoulsBoard` piece SVGs and arrow
 * rendering with zero engine calls, zero Pure/Shadow penalty, zero inline
 * styles (strict CSP), and zero infinite animations.
 */

import { Chess, START_FEN } from '../chess.js?v=2';
import { SoulsBoard } from '../board.js?v=60';
import { loc } from '../data/loc.js?v=1';
import { BOSSES } from '../data/bosses.js?v=4';
import {
  GRIMOIRE_TABS,
  GRIMOIRE_ORDER,
  GRIMOIRE_SCROLLS,
  getGrimoireScroll,
  isScrollUnlocked
} from '../data/grimoire.js?v=2';
import { t, getLocale } from '../i18n.js?v=54';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function createLockSvg(className = 'grimoire-lock-icon') {
  const svg = svgEl('svg', {
    class: className,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.6',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });
  svg.append(
    svgEl('rect', { x: '3.2', y: '7', width: '9.6', height: '7', rx: '1.6' }),
    svgEl('path', { d: 'M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2' })
  );
  return svg;
}

function normalizeSan(tok) {
  return String(tok || '')
    .trim()
    .replace(/0-0-0/g, 'O-O-O')
    .replace(/0-0/g, 'O-O')
    .replace(/[+#!?]+$/g, '');
}

/**
 * Play a scroll's SAN moves up to `stepIndex` (`0..scroll.moves.length`) from
 * `START_FEN`, returning `{ chess, lastMove, planSan, trapSan }`.
 */
function buildScrollPosition(scroll, stepIndex) {
  const chess = new Chess(START_FEN);
  const clamped = Math.max(0, Math.min(scroll.moves.length, stepIndex));
  let lastMove = null;

  for (let i = 0; i < clamped; i++) {
    const targetSan = normalizeSan(scroll.moves[i]);
    const legal = chess.legalMoves();
    let matched = null;
    for (const m of legal) {
      if (normalizeSan(chess.uciToSan(m.uci)) === targetSan) {
        matched = m;
        break;
      }
    }
    if (!matched) break;
    const played = chess.moveUci(matched.uci);
    if (!played) break;
    lastMove = { from: played.from, to: played.to };
  }

  let planSan = `${scroll.planArrow.from}-${scroll.planArrow.to}`;
  let trapSan = `${scroll.trapArrow.from}-${scroll.trapArrow.to}`;
  if (clamped === scroll.moves.length) {
    const planUci = `${scroll.planArrow.from}${scroll.planArrow.to}`;
    const trapUci = `${scroll.trapArrow.from}${scroll.trapArrow.to}`;
    const resolvedPlan = chess.uciToSan(planUci);
    const resolvedTrap = chess.uciToSan(trapUci);
    if (resolvedPlan) planSan = resolvedPlan;
    if (resolvedTrap) trapSan = resolvedTrap;
  }

  return { chess, lastMove, planSan, trapSan, stepIndex: clamped };
}

export class GrimoireModal {
  constructor(dialogEl, options = {}) {
    this.dialogEl = dialogEl;
    this.getCampaignState = options.getCampaignState || (() => ({}));
    this.isInCryptBattle = options.isInCryptBattle || (() => false);
    this.onSparScroll = options.onSparScroll || (() => {});

    this.activeTab = 'white';
    this.activeScrollId = 'italian_stance';
    this.stepIndex = GRIMOIRE_SCROLLS.italian_stance.moves.length;
    this._lastRenderedScrollId = null;
    this._sanStripScrollId = null;
    this._sanStripLocale = null;
    this._backdropPointerDown = false;

    this._cacheDom();
    this.miniBoard = null;

    this._bindEvents();
  }

  _ensureMiniBoard() {
    if (!this.miniBoard && this._dom.boardMount) {
      this.miniBoard = new SoulsBoard(this._dom.boardMount, { orientation: 'w' });
      this.miniBoard.setInteractive(false);
    }
    return this.miniBoard;
  }

  _cacheDom() {
    const q = (id) => this.dialogEl?.querySelector(`#${id}`) || null;
    this._dom = {
      btnCloseX: q('btnCloseGrimoireX'),
      btnClose: q('btnCloseGrimoire'),
      tabsRow: q('grimoireTabs'),
      scrollStrip: q('grimoireScrollStrip'),
      viewer: q('grimoireViewer'),
      boardMount: q('grimoireBoardMount'),
      btnPrev: q('btnGrimoirePrev'),
      btnNext: q('btnGrimoireNext'),
      stepLabel: q('grimoireStepLabel'),
      sanStrip: q('grimoireSanStrip'),
      arrowLegend: q('grimoireArrowLegend'),
      scrollName: q('grimoireScrollName'),
      sideBadge: q('grimoireSideBadge'),
      flavor: q('grimoireFlavor'),
      labelGoal: q('grimoireLabelGoal'),
      textGoal: q('grimoireTextGoal'),
      labelTrap: q('grimoireLabelTrap'),
      textTrap: q('grimoireTextTrap'),
      labelPlan: q('grimoireLabelPlan'),
      textPlan: q('grimoireTextPlan'),
      guardNote: q('grimoireGuardNote'),
      btnSpar: q('btnGrimoireSpar'),
      countBadge: q('grimoireUnlockedCount')
    };
  }

  _bindEvents() {
    if (!this.dialogEl) return;

    this._dom.btnCloseX?.addEventListener('click', () => this.close());
    this._dom.btnClose?.addEventListener('click', () => this.close());

    this.dialogEl.addEventListener('pointerdown', (e) => {
      this._backdropPointerDown = e.target === this.dialogEl;
    });

    this.dialogEl.addEventListener('click', (e) => {
      const wasBackdropDown = this._backdropPointerDown;
      this._backdropPointerDown = false;
      if (e.target === this.dialogEl && wasBackdropDown) {
        this.close();
      }
    });

    this.dialogEl.addEventListener('keydown', (e) => {
      if (!this.dialogEl.open) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      // Preserve roving arrow navigation when focus is on category tabs
      if (e.target?.closest?.('#grimoireTabs')) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.stepPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.stepNext();
      }
    });

    this._dom.tabsRow?.addEventListener('click', (e) => {
      const btn = e.target.closest?.('.grimoire-tab-btn');
      if (!btn || !btn.dataset.tabId) return;
      this.selectTab(btn.dataset.tabId);
    });

    this._dom.tabsRow?.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      const tabs = Array.from(this._dom.tabsRow.querySelectorAll('.grimoire-tab-btn'));
      const idx = tabs.indexOf(document.activeElement);
      if (idx < 0 || tabs.length < 2) return;
      e.preventDefault();
      e.stopPropagation();
      let nextIdx = idx;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;
      const targetTabId = tabs[nextIdx]?.dataset.tabId;
      if (targetTabId) {
        this.selectTab(targetTabId);
        const liveBtn = this._dom.tabsRow.querySelector(`.grimoire-tab-btn[data-tab-id="${targetTabId}"]`);
        liveBtn?.focus();
      }
    });

    this._dom.scrollStrip?.addEventListener('click', (e) => {
      const btn = e.target.closest?.('.grimoire-scroll-chip');
      if (!btn || btn.disabled || !btn.dataset.scrollId) return;
      this.selectScroll(btn.dataset.scrollId);
    });

    this._dom.btnPrev?.addEventListener('click', () => this.stepPrev());
    this._dom.btnNext?.addEventListener('click', () => this.stepNext());

    this._dom.sanStrip?.addEventListener('click', (e) => {
      const btn = e.target.closest?.('.grimoire-san-btn');
      if (!btn || btn.dataset.step === undefined) return;
      this.setStep(Number(btn.dataset.step));
    });

    this._dom.btnSpar?.addEventListener('click', () => {
      if (this.isInCryptBattle()) return;
      const scroll = getGrimoireScroll(this.activeScrollId);
      if (!scroll) return;
      const state = this.getCampaignState();
      if (!isScrollUnlocked(scroll.id, state)) return;
      this.close();
      this.onSparScroll(scroll);
    });
  }

  isOpen() {
    return Boolean(this.dialogEl?.open);
  }

  open({ scrollId = null } = {}) {
    if (!this.dialogEl) return;
    const state = this.getCampaignState();

    const requested = scrollId ? getGrimoireScroll(scrollId) : null;
    if (requested && isScrollUnlocked(requested.id, state)) {
      this.activeTab = requested.tab;
      this.activeScrollId = requested.id;
      this.stepIndex = requested.moves.length;
    } else {
      const current = getGrimoireScroll(this.activeScrollId);
      if (!current || !isScrollUnlocked(current.id, state)) {
        this.activeTab = 'white';
        this.activeScrollId = 'italian_stance';
        this.stepIndex = GRIMOIRE_SCROLLS.italian_stance.moves.length;
      } else {
        this.activeTab = current.tab;
        this.stepIndex = current.moves.length;
      }
    }

    this._backdropPointerDown = false;
    this._lastRenderedScrollId = null;
    this._ensureMiniBoard();
    this.render();
    if (!this.dialogEl.open) {
      this.dialogEl.showModal();
    }
    const body = this.dialogEl.querySelector('.modal-body');
    if (body) body.scrollTop = 0;
  }

  close() {
    if (this.dialogEl?.open) {
      this.dialogEl.close();
    }
  }

  refresh() {
    if (!this.isOpen()) return;
    this.render();
  }

  selectTab(tabId) {
    if (!GRIMOIRE_TABS.some((tab) => tab.id === tabId)) return;
    if (this.activeTab === tabId) return;
    this.activeTab = tabId;
    const state = this.getCampaignState();
    const firstUnlocked = GRIMOIRE_ORDER
      .map((id) => GRIMOIRE_SCROLLS[id])
      .find((s) => s && s.tab === tabId && isScrollUnlocked(s.id, state));
    if (firstUnlocked) {
      this.activeScrollId = firstUnlocked.id;
      this.stepIndex = firstUnlocked.moves.length;
      this._lastRenderedScrollId = null;
    }
    this.render();
  }

  selectScroll(scrollId) {
    const scroll = getGrimoireScroll(scrollId);
    const state = this.getCampaignState();
    if (!scroll || !isScrollUnlocked(scroll.id, state)) return;
    this.activeTab = scroll.tab;
    this.activeScrollId = scroll.id;
    this.stepIndex = scroll.moves.length;
    this._backdropPointerDown = false;
    this._lastRenderedScrollId = null;
    this._ensureMiniBoard();
    this.render();
  }

  setStep(nextStep) {
    const scroll = getGrimoireScroll(this.activeScrollId);
    if (!scroll) return;
    const clamped = Math.max(0, Math.min(scroll.moves.length, Math.floor(Number(nextStep) || 0)));
    if (clamped === this.stepIndex) return;
    this.stepIndex = clamped;
    this._renderBoardAndSteps(scroll);
  }

  stepPrev() {
    this.setStep(this.stepIndex - 1);
  }

  stepNext() {
    this.setStep(this.stepIndex + 1);
  }

  render() {
    if (!this.dialogEl) return;
    const locale = getLocale();
    const state = this.getCampaignState();

    // Ensure active scroll is unlocked (e.g., if user imported a fresh save while open)
    let scroll = getGrimoireScroll(this.activeScrollId);
    if (!scroll || !isScrollUnlocked(scroll.id, state)) {
      scroll = GRIMOIRE_SCROLLS.italian_stance;
      this.activeScrollId = scroll.id;
      this.activeTab = scroll.tab;
      this.stepIndex = scroll.moves.length;
    }

    // Header unlocked count pill
    const unlockedCount = GRIMOIRE_ORDER.filter((id) => isScrollUnlocked(id, state)).length;
    if (this._dom.countBadge) {
      this._dom.countBadge.textContent = t('grimoire.unlockedCount', {
        unlocked: unlockedCount,
        total: GRIMOIRE_ORDER.length
      });
    }

    // 1. Category Tabs
    if (this._dom.tabsRow) {
      this._dom.tabsRow.setAttribute('aria-label', t('grimoire.tabsAria'));
      this._dom.tabsRow.replaceChildren();
      for (const tab of GRIMOIRE_TABS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isActive = tab.id === this.activeTab;
        btn.className = `grimoire-tab-btn${isActive ? ' active' : ''}`;
        btn.dataset.tabId = tab.id;
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', String(isActive));
        btn.tabIndex = isActive ? 0 : -1;
        btn.textContent = loc(tab.label, locale);
        this._dom.tabsRow.append(btn);
      }
    }

    // 2. Scroll Selector Strip (4 scrolls in active tab: unlocked + locked silhouettes)
    if (this._dom.scrollStrip) {
      this._dom.scrollStrip.setAttribute('aria-label', t('grimoire.scrollsAria'));
      this._dom.scrollStrip.replaceChildren();
      const tabScrolls = GRIMOIRE_ORDER
        .map((id) => GRIMOIRE_SCROLLS[id])
        .filter((s) => s && s.tab === this.activeTab);

      for (const item of tabScrolls) {
        const unlocked = isScrollUnlocked(item.id, state);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.scrollId = item.id;
        const isSelected = unlocked && item.id === scroll.id;
        btn.className = `grimoire-scroll-chip${isSelected ? ' is-selected' : ''}${unlocked ? ' is-unlocked' : ' is-locked'}`;
        btn.setAttribute('aria-pressed', String(isSelected));

        if (unlocked) {
          const top = document.createElement('span');
          top.className = 'grimoire-chip-top';
          const dot = document.createElement('span');
          dot.className = `side-dot ${item.side === 'w' ? 'side-dot-white' : 'side-dot-black'}`;
          dot.setAttribute('aria-hidden', 'true');
          const nameEl = document.createElement('span');
          nameEl.className = 'grimoire-chip-name';
          nameEl.textContent = loc(item.name, locale);
          top.append(dot, nameEl);
          btn.append(top);
        } else {
          btn.disabled = true;
          const top = document.createElement('span');
          top.className = 'grimoire-chip-top';
          top.append(createLockSvg('grimoire-lock-icon'));
          const titleEl = document.createElement('span');
          titleEl.className = 'grimoire-chip-name';
          titleEl.textContent = t('grimoire.lockedTitle');
          top.append(titleEl);

          const bossNames = Array.isArray(item.unlockBossIds)
            ? item.unlockBossIds
              .map((bid) => (BOSSES[bid] ? loc(BOSSES[bid].name, locale) : bid))
              .join(t('grimoire.lockedOr'))
            : '';
          const hintEl = document.createElement('span');
          hintEl.className = 'grimoire-chip-unlock';
          const hintText = t('grimoire.lockedHint', { bosses: bossNames });
          hintEl.textContent = hintText;
          btn.title = hintText;
          btn.append(top, hintEl);
        }

        this._dom.scrollStrip.append(btn);
      }
    }

    // 3. Interactive Mini-Board + Step Controls + SAN Strip + Arrows
    this._renderBoardAndSteps(scroll);

    // 4. Text Panel (Flavor + 3 Labeled Bullets)
    if (this._dom.scrollName) {
      this._dom.scrollName.textContent = loc(scroll.name, locale);
    }
    if (this._dom.sideBadge) {
      this._dom.sideBadge.replaceChildren();
      const dot = document.createElement('span');
      dot.className = `side-dot ${scroll.side === 'w' ? 'side-dot-white' : 'side-dot-black'}`;
      dot.setAttribute('aria-hidden', 'true');
      const lbl = document.createElement('span');
      lbl.textContent = scroll.side === 'w' ? t('grimoire.sideWhite') : t('grimoire.sideBlack');
      this._dom.sideBadge.append(dot, lbl);
    }
    if (this._dom.flavor) {
      this._dom.flavor.textContent = `“${loc(scroll.flavor, locale)}”`;
    }
    if (this._dom.labelGoal) this._dom.labelGoal.textContent = t('grimoire.labelGoal');
    if (this._dom.textGoal) this._dom.textGoal.textContent = loc(scroll.goal, locale);
    if (this._dom.labelTrap) this._dom.labelTrap.textContent = t('grimoire.labelTrap');
    if (this._dom.textTrap) this._dom.textTrap.textContent = loc(scroll.trap, locale);
    if (this._dom.labelPlan) this._dom.labelPlan.textContent = t('grimoire.labelPlan');
    if (this._dom.textPlan) this._dom.textPlan.textContent = loc(scroll.plan, locale);

    // 5. Spar This in Trainer CTA + Active Crypt Fight Guard
    const inCryptBattle = Boolean(this.isInCryptBattle());
    if (this._dom.btnSpar) {
      this._dom.btnSpar.disabled = inCryptBattle;
      this._dom.btnSpar.textContent = t('grimoire.sparBtn');
    }
    if (this._dom.guardNote) {
      this._dom.guardNote.textContent = t('grimoire.cryptFightGuard');
      this._dom.guardNote.classList.toggle('hidden', !inCryptBattle);
    }
  }

  _renderBoardAndSteps(scroll) {
    const total = scroll.moves.length;
    const pos = buildScrollPosition(scroll, this.stepIndex);
    this.stepIndex = pos.stepIndex;

    if (this._dom.viewer) {
      this._dom.viewer.dataset.scrollId = scroll.id;
      this._dom.viewer.dataset.stepIndex = String(this.stepIndex);
      this._dom.viewer.dataset.totalSteps = String(total);
      this._dom.viewer.dataset.side = scroll.side;
    }

    const miniBoard = this._ensureMiniBoard();
    if (miniBoard) {
      if (this._lastRenderedScrollId !== scroll.id) {
        miniBoard.setOrientation(scroll.side, { render: false, resetTransition: true });
        this._lastRenderedScrollId = scroll.id;
      }
      miniBoard.sync(pos.chess, pos.lastMove);

      if (this.stepIndex === total) {
        miniBoard.setArrows([
          { from: scroll.planArrow.from, to: scroll.planArrow.to, kind: 'best' },
          { from: scroll.trapArrow.from, to: scroll.trapArrow.to, kind: 'punish' }
        ]);
      } else {
        miniBoard.clearArrows();
      }
    }

    if (this._dom.btnPrev) {
      this._dom.btnPrev.disabled = this.stepIndex <= 0;
      this._dom.btnPrev.setAttribute('aria-label', t('grimoire.prevAria'));
      this._dom.btnPrev.textContent = `‹ ${t('grimoire.prevBtn')}`;
    }
    if (this._dom.btnNext) {
      this._dom.btnNext.disabled = this.stepIndex >= total;
      this._dom.btnNext.setAttribute('aria-label', t('grimoire.nextAria'));
      this._dom.btnNext.textContent = `${t('grimoire.nextBtn')} ›`;
    }
    if (this._dom.stepLabel) {
      this._dom.stepLabel.textContent = t('grimoire.stepLabel', {
        step: this.stepIndex,
        total
      });
    }

    // Clickable SAN move strip (step 0 = Start, steps 1..N = SAN plies)
    if (this._dom.sanStrip) {
      const locale = getLocale();
      const canReuse = (
        this._sanStripScrollId === scroll.id &&
        this._sanStripLocale === locale &&
        this._dom.sanStrip.childElementCount === scroll.moves.length + 1
      );
      if (canReuse) {
        for (const btn of this._dom.sanStrip.children) {
          const isCurrent = Number(btn.dataset.step) === this.stepIndex;
          btn.classList.toggle('is-current', isCurrent);
          if (isCurrent) btn.setAttribute('aria-current', 'step');
          else btn.removeAttribute('aria-current');
        }
      } else {
        this._dom.sanStrip.replaceChildren();
        const startBtn = document.createElement('button');
        startBtn.type = 'button';
        startBtn.className = `grimoire-san-btn grimoire-san-start${this.stepIndex === 0 ? ' is-current' : ''}`;
        startBtn.dataset.step = '0';
        if (this.stepIndex === 0) startBtn.setAttribute('aria-current', 'step');
        startBtn.textContent = t('grimoire.stepStart');
        this._dom.sanStrip.append(startBtn);

        for (let i = 0; i < scroll.moves.length; i++) {
          const ply = i + 1;
          const moveNum = Math.floor(i / 2) + 1;
          const prefix = i % 2 === 0 ? `${moveNum}. ` : '';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `grimoire-san-btn${this.stepIndex === ply ? ' is-current' : ''}`;
          btn.dataset.step = String(ply);
          if (this.stepIndex === ply) btn.setAttribute('aria-current', 'step');
          btn.textContent = `${prefix}${scroll.moves[i]}`;
          this._dom.sanStrip.append(btn);
        }
        this._sanStripScrollId = scroll.id;
        this._sanStripLocale = locale;
      }
    }

    // Gold / Red arrow legend
    if (this._dom.arrowLegend) {
      const locale = getLocale();
      this._dom.arrowLegend.replaceChildren();
      if (this.stepIndex === total) {
        const planReason = loc(scroll.planReason, locale);
        const trapReason = loc(scroll.trapReason, locale);

        const planPill = document.createElement('span');
        planPill.className = 'grimoire-arrow-pill is-plan';
        const planDot = document.createElement('span');
        planDot.className = 'grimoire-arrow-dot is-plan';
        planDot.setAttribute('aria-hidden', 'true');
        const planText = document.createElement('span');
        planText.className = 'grimoire-arrow-text';
        planText.textContent = t('grimoire.arrowPlan', { san: pos.planSan, reason: planReason });
        planPill.append(planDot, planText);

        const trapPill = document.createElement('span');
        trapPill.className = 'grimoire-arrow-pill is-trap';
        const trapDot = document.createElement('span');
        trapDot.className = 'grimoire-arrow-dot is-trap';
        trapDot.setAttribute('aria-hidden', 'true');
        const trapText = document.createElement('span');
        trapText.className = 'grimoire-arrow-text';
        trapText.textContent = t('grimoire.arrowTrap', { san: pos.trapSan, reason: trapReason });
        trapPill.append(trapDot, trapText);

        this._dom.arrowLegend.append(planPill, trapPill);
      } else {
        const hint = document.createElement('span');
        hint.className = 'grimoire-arrow-hint';
        hint.textContent = t('grimoire.arrowHintStep');
        this._dom.arrowLegend.append(hint);
      }
    }
  }
}
