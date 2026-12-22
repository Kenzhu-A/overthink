import { useSyncExternalStore } from 'react';
import { VIEW_H, VIEW_W } from '../game/types';

/**
 * CSS pixels per canvas pixel. Snaps to whole device pixels when that still fills most of
 * the window, so sprites stay crisp; otherwise it fits exactly. Never crops, never stretches.
 */
function fitScale() {
  const fit = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H), dpr = window.devicePixelRatio || 1;
  const crisp = Math.floor(fit * dpr) / dpr;
  return crisp >= fit * 0.85 ? crisp : fit;
}

const subscribe = (onChange: () => void) => {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
};

export const useScale = () => useSyncExternalStore(subscribe, fitScale);
