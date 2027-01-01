/**
 * Doggos — Off-Thread Level Prefetch Web Worker (ES Module)
 * Generates and verifies Level N+1 in the background while the player plays Level N.
 */

import { generateCampaignLevel } from './generator.js?v=11';

const cache = new Map();
const MAX_CACHE = 4;

function cacheKey(req) {
  return `campaign:${req.levelNumber}:${req.customSeed ?? 'default'}`;
}

function setCache(key, value) {
  if (cache.size >= MAX_CACHE) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
  cache.set(key, value);
}

function produce(req) {
  const key = cacheKey(req);
  if (cache.has(key)) {
    return cache.get(key);
  }
  const result = generateCampaignLevel(req.levelNumber, req.customSeed);
  setCache(key, result);
  return result;
}

self.onmessage = (event) => {
  const data = event.data || {};
  const { type, requestId } = data;

  try {
    if (type === 'GET_LEVEL') {
      const result = produce(data);
      self.postMessage({ type: 'LEVEL_READY', requestId, result });
    } else if (type === 'PREFETCH') {
      const result = produce(data);
      self.postMessage({
        type: 'PREFETCH_READY',
        key: cacheKey(data),
        result,
      });
    }
  } catch (err) {
    self.postMessage({
      type: 'ERROR',
      requestId,
      message: err && err.message ? err.message : 'Worker generation failed',
    });
  }
};
