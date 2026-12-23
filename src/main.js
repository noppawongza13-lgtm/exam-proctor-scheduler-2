/**
 * Main Application Entry Point
 */
import { AppView } from './ui/app-view.js';

function dismissBootSplash() {
  const splash = document.getElementById('etms-boot-splash');
  if (!splash) return;
  const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  const elapsed = now - (window.__etmsBootStart || now);
  const minDwellMs = 550;
  const waitMs = Math.max(0, minDwellMs - elapsed);
  window.setTimeout(() => {
    splash.classList.add('is-hidden');
    window.setTimeout(() => {
      if (splash.parentNode) splash.parentNode.removeChild(splash);
    }, 380);
  }, waitMs);
}

function initApp() {
  const root = document.getElementById('app');
  if (root) {
    new AppView(root);
  }
  dismissBootSplash();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
