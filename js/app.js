/**
 * app.js — Arranque y navegación entre pantallas (#/home, #/session, #/settings, #/done).
 */

import { $, showScreen, applyTheme, hydrateIcons, toast } from './ui.js';
import * as store from './storage.js';
import { initHome, showHome } from './views/home.js';
import {
  initSession, startSession, endSession, isSessionActive, sessionLearnerTurns, isTimeUp,
  onSessionShown, onSessionHidden,
} from './views/session.js';
import { initSettings, showSettings } from './views/settings.js';
import { showDone } from './views/done.js';

const ROUTES = ['home', 'session', 'settings', 'done'];
let currentRoute = null;
let previousRoute = null;
let lastRecord = null;

function parseRoute() {
  const route = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  return ROUTES.includes(route) ? route : 'home';
}

function go(route, { replace = false } = {}) {
  const hash = `#/${route}`;
  if (location.hash === hash) render();
  else if (replace) location.replace(hash);
  else location.hash = hash;
}

function render() {
  const route = parseRoute();
  if (route === 'session' && !isSessionActive()) return go('home', { replace: true });
  if (route === 'done' && !lastRecord) return go('home', { replace: true });
  if ((route === 'home' || route === 'done') && isSessionActive()) {
    // Botón "atrás" durante una sesión.
    if (confirm('¿Terminar la sesión de hoy?')) finishSession({ confirmed: true });
    else go('session', { replace: true });
    return;
  }

  if (currentRoute === 'session' && route !== 'session') onSessionHidden();
  previousRoute = currentRoute;
  currentRoute = route;
  showScreen(route);

  if (route === 'home') showHome();
  else if (route === 'settings') showSettings({ inSession: isSessionActive() });
  else if (route === 'session') onSessionShown();
  else if (route === 'done') showDone(lastRecord);
}

function handleStart(topic) {
  if (!store.getApiKey()) {
    toast('Primero añade tu clave gratuita de Gemini.');
    go('settings');
    return;
  }
  startSession(topic); // dentro del toque: desbloquea la voz en iOS
  go('session');
}

function finishSession({ confirmed = false } = {}) {
  if (!isSessionActive()) return;
  const turns = sessionLearnerTurns();
  if (!confirmed) {
    const question = turns === 0
      ? 'Aún no has respondido nada. ¿Salir de la sesión?'
      : isTimeUp() ? null : '¿Terminar la sesión ahora?';
    if (question && !confirm(question)) return;
  }
  const record = endSession();
  if (record && record.stats.learnerTurns > 0) {
    store.addSession(record);
    lastRecord = record;
    go('done', { replace: true });
  } else {
    go('home', { replace: true });
  }
}

function goBack() {
  if (isSessionActive()) go('session');
  else if (previousRoute && previousRoute !== 'settings') history.back();
  else go('home', { replace: true });
}

function setupOffline() {
  const banner = $('#offline-banner');
  const update = () => { banner.hidden = navigator.onLine !== false; };
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  update();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (!window.isSecureContext) return;
  navigator.serviceWorker.register('sw.js').catch((err) => console.warn('[sw] No registrado:', err));
}

function boot() {
  applyTheme(store.getSettings().theme);
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => {
    if (store.getSettings().theme === 'system') applyTheme('system');
  });
  hydrateIcons();
  initHome({ onStart: handleStart });
  initSession({ onFinish: finishSession, currentRoute: () => currentRoute });
  initSettings({ onBack: goBack, onBackToSession: () => go('session') });
  $('#done-home').addEventListener('click', () => go('home', { replace: true }));
  setupOffline();
  window.addEventListener('hashchange', render);
  render();
  registerServiceWorker();
}

boot();
