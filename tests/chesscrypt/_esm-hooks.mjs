/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Node v20+ ESM customization hooks for loading zero-build browser modules
 * from `chesscrypt/*.js` (which intentionally contains no `package.json`)
 * including cache-busting `?v=` query strings.
 */

import { readFile } from 'node:fs/promises';
import { dirname, resolve as resolvePath } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const CHESSCRYPT_URL_PREFIX = `${pathToFileURL(resolvePath(THIS_DIR, '..', '..', 'chesscrypt')).href}/`;

function isChesscryptJsUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('file://')) return false;
  const clean = url.split('?')[0].split('#')[0];
  return clean.startsWith(CHESSCRYPT_URL_PREFIX) && clean.endsWith('.js');
}

export async function resolve(specifier, context, nextResolve) {
  let cleanSpecifier = specifier;
  if (
    typeof specifier === 'string' &&
    (specifier.startsWith('./') || specifier.startsWith('../') || specifier.startsWith('file://'))
  ) {
    const qIdx = specifier.indexOf('?');
    if (qIdx !== -1 && specifier.slice(0, qIdx).endsWith('.js')) {
      cleanSpecifier = specifier.slice(0, qIdx);
    }
  }

  const resolved = await nextResolve(cleanSpecifier, context);
  if (isChesscryptJsUrl(resolved?.url)) {
    const cleanUrl = resolved.url.split('?')[0].split('#')[0];
    return {
      ...resolved,
      url: cleanUrl,
      format: 'module',
      shortCircuit: true
    };
  }
  return resolved;
}

export async function load(url, context, nextLoad) {
  if (isChesscryptJsUrl(url)) {
    const cleanUrl = url.split('?')[0].split('#')[0];
    const source = await readFile(fileURLToPath(cleanUrl), 'utf8');
    return {
      format: 'module',
      shortCircuit: true,
      source
    };
  }
  return nextLoad(url, context);
}
