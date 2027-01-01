/**
 * Node v20+ ESM customization hooks for loading zero-build browser ES modules
 * from `doggos/*.js` (which intentionally contains no `package.json`).
 */

import { readFile } from 'node:fs/promises';
import { dirname, resolve as resolvePath } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const DOGGOS_URL_PREFIX = `${pathToFileURL(resolvePath(THIS_DIR, '..', '..', 'doggos')).href}/`;

function isDoggosJsUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('file://')) return false;
  const clean = url.split('?')[0].split('#')[0];
  return clean.startsWith(DOGGOS_URL_PREFIX) && clean.endsWith('.js');
}

export async function resolve(specifier, context, nextResolve) {
  const resolved = await nextResolve(specifier, context);
  if (isDoggosJsUrl(resolved?.url)) {
    const cleanUrl = resolved.url.split('?')[0].split('#')[0];
    return {
      ...resolved,
      url: cleanUrl,
      format: 'module',
      shortCircuit: true,
    };
  }
  return resolved;
}

export async function load(url, context, nextLoad) {
  if (isDoggosJsUrl(url)) {
    const cleanUrl = url.split('?')[0].split('#')[0];
    const source = await readFile(fileURLToPath(cleanUrl), 'utf8');
    return {
      format: 'module',
      shortCircuit: true,
      source,
    };
  }
  return nextLoad(url, context);
}
