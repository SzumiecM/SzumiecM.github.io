/**
 * Doggos — Off-Thread Level Prefetch Web Worker (ES Module)
 * Generates and verifies Level N+1 in the background while the player plays Level N.
 */

import { generateCampaignLevel, generateDailyLevel } from './generator.js';

const cache = new Map();
const MAX_CACHE = 4;

function cacheKey(req) {
  if (req.mode === 'daily') return `daily:${req.dateStr}`;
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
  const result = req.mode === 'daily'
    ? generateDailyLevel(req.dateStr)
    : generateCampaignLevel(req.levelNumber, req.customSeed);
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

      // Automatically prefetch next campaign level in background
      if (data.mode !== 'daily' && !data.customSeed) {
        const nextReq = { mode: 'campaign', levelNumber: data.levelNumber + 1, customSeed: null };
        const nextKey = cacheKey(nextReq);
        if (!cache.has(nextKey)) {
          setTimeout(() => {
            try {
              produce(nextReq);
            } catch (_) {
              // Silent background prefetch guard
            }
          }, 40);
        }
      }
    } else if (type === 'PREFETCH') {
      produce(data);
    }
  } catch (err) {
    self.postMessage({
      type: 'ERROR',
      requestId,
      message: err && err.message ? err.message : 'Worker generation failed',
    });
  }
};
