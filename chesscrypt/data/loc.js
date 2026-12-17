/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chess Crypt — Tiny Bilingual Entity Field Resolver
 *
 * Pure data helper (zero DOM/engine dependencies) for resolving inline
 * `{ en, pl }` content fields inside `data/*.js` registries.
 */

export function loc(field, locale = 'en') {
  if (field === null || field === undefined) return '';
  if (typeof field === 'string') return field;
  if (typeof field !== 'object') return String(field);

  const raw = typeof locale === 'string' ? locale.trim().toLowerCase() : 'en';
  const lang = raw === 'pl' || raw.startsWith('pl-') ? 'pl' : 'en';

  if (typeof field[lang] === 'string' && field[lang].length > 0) {
    return field[lang];
  }
  if (typeof field.en === 'string') {
    return field.en;
  }
  const firstStr = Object.values(field).find((v) => typeof v === 'string' && v.length > 0);
  return firstStr || '';
}
