/**
 * settings.js — Ajustes: clave, modelo, nivel, sesión, voz y apariencia.
 * Todo se guarda al momento en localStorage.
 */

import { $, $$, h, toast, applyTheme } from '../ui.js';
import * as store from '../storage.js';
import { createClient, PROVIDER } from '../llm.js';
import { LEVELS, speechRate } from '../teacher.js';
import { speaker, support } from '../speech.js';

let hooks = {};
let discoveredModels = [];

export function initSettings(opts) {
  hooks = opts;

  const keyInput = $('#set-apikey');
  keyInput.addEventListener('change', () => {
    keyInput.value = store.setApiKey(keyInput.value);
    setKeyStatus('');
  });
  $('#toggle-key').addEventListener('click', () => {
    keyInput.type = keyInput.type === 'password' ? 'text' : 'password';
  });
  $('#test-key').addEventListener('click', testKey);

  const modelInput = $('#set-model');
  modelInput.placeholder = PROVIDER.defaultModel;
  modelInput.addEventListener('change', () => {
    const model = modelInput.value.trim().replace(/^models\//, '');
    modelInput.value = model;
    store.saveSettings({ model });
    renderModelHint();
  });

  bindRadios('level', (v) => {
    store.saveSettings({ level: v });
    renderLevelDesc();
  });
  bindRadios('minutes', (v) => store.saveSettings({ sessionMinutes: Number(v) }));
  bindRadios('clang', (v) => store.saveSettings({ correctionLang: v }));
  bindRadios('theme', (v) => {
    store.saveSettings({ theme: v });
    applyTheme(v);
  });
  $('#set-live').addEventListener('change', (e) => store.saveSettings({ liveCorrections: e.target.checked }));
  $('#set-voice').addEventListener('change', (e) => store.saveSettings({ voiceURI: e.target.value }));
  $('#set-rate').addEventListener('input', (e) => {
    store.saveSettings({ rate: Number(e.target.value) });
    renderRate();
  });
  $('#test-voice').addEventListener('click', testVoice);
  $('#clear-data').addEventListener('click', clearData);
  $('#settings-back').addEventListener('click', () => hooks.onBack());
  $('#back-to-session').addEventListener('click', () => hooks.onBackToSession());

  speaker.onVoices = () => renderVoices();
}

export function showSettings({ inSession = false } = {}) {
  const s = store.getSettings();
  const key = store.getApiKey();
  $('#set-apikey').value = key;
  $('#set-apikey').type = 'password';
  $('#key-help').open = !key;
  $('#set-model').value = s.model;
  setRadio('level', s.level);
  setRadio('minutes', String(s.sessionMinutes));
  setRadio('clang', s.correctionLang);
  setRadio('theme', s.theme);
  $('#set-live').checked = s.liveCorrections;
  $('#set-rate').value = String(s.rate);
  $('#requests-today').textContent = store.getRequestsToday();
  $('#back-to-session').hidden = !inSession;
  $('#voice-card').classList.toggle('disabled', !support.tts);
  setKeyStatus('');
  fillModelList();
  renderModelHint();
  renderLevelDesc();
  renderVoices();
  renderRate();
}

/* ---------- utilidades de formulario ---------- */

function bindRadios(name, onChange) {
  $$(`input[name="${name}"]`).forEach((input) => {
    input.addEventListener('change', () => input.checked && onChange(input.value));
  });
}

function setRadio(name, value) {
  $$(`input[name="${name}"]`).forEach((input) => {
    input.checked = input.value === value;
  });
}

/* ---------- clave y modelo ---------- */

function setKeyStatus(text, kind = '') {
  const el = $('#key-status');
  el.textContent = text;
  el.className = `small key-status ${kind ? `key-${kind}` : ''}`;
}

async function testKey() {
  const key = store.setApiKey($('#set-apikey').value);
  $('#set-apikey').value = key;
  if (!key) {
    setKeyStatus('Pega primero tu clave.', 'err');
    return;
  }
  const btn = $('#test-key');
  btn.disabled = true;
  setKeyStatus('Comprobando…');
  try {
    const client = createClient({ apiKey: key, model: store.getSettings().model, onRequest: store.countRequest });
    discoveredModels = await client.listModels();
    fillModelList();
    // Listar modelos es gratis incluso sin saldo: una respuesta mínima comprueba que la clave puede conversar.
    setKeyStatus('Clave correcta. Probando una respuesta del modelo…');
    await client.complete({ messages: [{ role: 'user', content: 'Reply with just: OK' }], temperature: 0, maxTokens: 16 });
    $('#requests-today').textContent = store.getRequestsToday();
    setKeyStatus(`✓ Todo listo: la clave funciona con ${client.model}.`, 'ok');
  } catch (err) {
    setKeyStatus(err.message || 'No se pudo comprobar la clave.', 'err');
  } finally {
    btn.disabled = false;
  }
}

function fillModelList() {
  const ids = [...new Set([...PROVIDER.suggestedModels.map((m) => m.id), ...discoveredModels])];
  $('#model-list').replaceChildren(...ids.map((id) => h('option', { value: id })));
}

function renderModelHint() {
  const model = store.getSettings().model || PROVIDER.defaultModel;
  const known = PROVIDER.suggestedModels.find((m) => m.id === model);
  $('#model-hint').textContent = known
    ? known.note
    : 'Modelo personalizado. Si da errores, deja el campo vacío para usar el recomendado.';
}

/* ---------- nivel y voz ---------- */

function renderLevelDesc() {
  const level = store.getSettings().level;
  $('#level-desc').textContent = `${LEVELS[level]?.name}: ${LEVELS[level]?.desc}`;
}

function renderVoices() {
  const select = $('#set-voice');
  if (!select) return;
  const current = store.getSettings().voiceURI;
  const voices = speaker.englishVoices();
  select.replaceChildren(
    h('option', { value: '' }, 'Automática (recomendada)'),
    ...voices.map((v) => h('option', { value: v.voiceURI }, `${v.name} · ${v.lang}${v.localService ? '' : ' · online'}`)),
  );
  select.value = voices.some((v) => v.voiceURI === current) ? current : '';
  select.disabled = !support.tts;
}

function renderRate() {
  const s = store.getSettings();
  $('#rate-value').textContent = `${Number(s.rate).toFixed(2)}× (efectiva ${speechRate(s).toFixed(2)}× en ${s.level})`;
}

function testVoice() {
  if (!support.tts) {
    toast('Tu navegador no puede leer en voz alta.');
    return;
  }
  const s = store.getSettings();
  speaker.unlock();
  speaker.speak("Hi! I'm Alex, your English coach. Shall we practice a little today?", {
    voiceURI: s.voiceURI,
    rate: speechRate(s),
  });
}

/* ---------- datos ---------- */

function clearData() {
  if (!confirm('Se borrarán tu clave, tus ajustes y tu historial de este dispositivo. ¿Continuar?')) return;
  store.clearAll();
  location.replace(location.pathname + location.search);
}
