/**
 * storage.js — Persistencia local (localStorage). Nada de esto sale del dispositivo.
 */

const KEYS = {
  settings: 'ec.settings.v1',
  apiKey: 'ec.apiKey',
  sessions: 'ec.sessions.v1',
  usage: 'ec.usage.v1',
};

export const DEFAULT_SETTINGS = Object.freeze({
  model: '',              // '' = modelo por defecto del proveedor (ver llm.js)
  level: 'B1',            // A2 | B1 | B2 | C1
  sessionMinutes: 10,
  voiceURI: '',           // '' = elegir automáticamente la mejor voz en inglés
  rate: 1,                // multiplicador sobre la velocidad base del nivel
  correctionLang: 'es',   // es | en
  liveCorrections: true,  // false = solo se ven al final de la sesión
  theme: 'dark',          // dark | light | system
});

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn('[storage] No se pudo guardar', key, err);
    return false;
  }
}

/* ---------- Ajustes ---------- */

export function getSettings() {
  return { ...DEFAULT_SETTINGS, ...read(KEYS.settings, {}) };
}

export function saveSettings(patch) {
  const next = { ...getSettings(), ...patch };
  write(KEYS.settings, next);
  return next;
}

/* ---------- Clave de API (solo en este dispositivo) ---------- */

export function getApiKey() {
  try { return localStorage.getItem(KEYS.apiKey) || ''; } catch { return ''; }
}

export function setApiKey(key) {
  const clean = String(key || '').replace(/\s+/g, '');
  try {
    if (clean) localStorage.setItem(KEYS.apiKey, clean);
    else localStorage.removeItem(KEYS.apiKey);
  } catch { /* almacenamiento lleno o bloqueado */ }
  return clean;
}

/* ---------- Historial de sesiones ---------- */

export function getSessions() {
  return read(KEYS.sessions, []);
}

export function addSession(record) {
  const list = getSessions();
  list.unshift(record);
  // Si el almacenamiento se llena, se descartan las sesiones más antiguas.
  for (let keep = 200; keep > 0; keep = Math.floor(keep / 2)) {
    if (write(KEYS.sessions, list.slice(0, keep))) return;
  }
}

/* ---------- Contador de peticiones al modelo (orientativo) ---------- */

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function countRequest() {
  const usage = read(KEYS.usage, {});
  const today = todayKey();
  const count = usage.date === today ? (usage.count || 0) + 1 : 1;
  write(KEYS.usage, { date: today, count });
  return count;
}

export function getRequestsToday() {
  const usage = read(KEYS.usage, {});
  return usage.date === todayKey() ? usage.count || 0 : 0;
}

/* ---------- Borrado total ---------- */

export function clearAll() {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('ec.'))
      .forEach((k) => localStorage.removeItem(k));
  } catch { /* nada que hacer */ }
}
