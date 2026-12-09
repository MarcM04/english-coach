/**
 * session.js — La conversación: turnos, voz, correcciones y temporizador.
 */

import { $, h, icon, ICONS, toast, vibrate, formatClock } from '../ui.js';
import * as store from '../storage.js';
import { createClient } from '../llm.js';
import { askTeacher, speechRate, topicChangeMessage } from '../teacher.js';
import { Recognizer, speaker, support, platform, micPermissionState, micDelay } from '../speech.js';
import { newFreeChat, randomFreeTopics } from '../topics.js';
import { correctionCard } from './correction.js';

const els = {};
let hooks = {};
let S = null;            // estado de la sesión activa (null si no hay)
let tickTimer = null;
let retryTimer = null;
let wakeLock = null;
let speakSeq = 0;        // identifica la locución en curso para no pisar estados

const uid = () => `m${Math.random().toString(36).slice(2, 10)}`;

const recognizer = new Recognizer({
  lang: 'en-US',
  onUpdate(text) {
    els.draft.value = text;
    autoresize();
  },
  onState(state) {
    updateComposer();
    if (state === 'listening' || state === 'ready' || state === 'recovering') setStatus('listening', { state });
    else if (S && !S.busy) setStatus(speaker.speaking ? 'speaking' : 'ready');
  },
  onError(code, message) {
    updateComposer();
    setStatus('error', { message });
  },
});

/* ------------------------------------------------------------------ */
/* API del módulo                                                      */
/* ------------------------------------------------------------------ */

export function initSession(opts) {
  hooks = opts;
  Object.assign(els, {
    chat: $('#chat'),
    draft: $('#draft'),
    mic: $('#mic-btn'),
    send: $('#send-btn'),
    clear: $('#clear-btn'),
    status: $('#status'),
    hint: $('#session-hint'),
    timer: $('#timer'),
    progress: $('#progress-bar'),
    topic: $('#session-topic'),
    timeup: $('#timeup-banner'),
    topicBtn: $('#topic-btn'),
    changeDialog: $('#change-dialog'),
    changeList: $('#change-list'),
  });

  els.mic.addEventListener('click', onMic);
  els.send.addEventListener('click', onSend);
  els.clear.addEventListener('click', onClear);
  els.topicBtn.addEventListener('click', openTopicChooser);
  $('#change-surprise').addEventListener('click', () => changeTopic(null));
  $('#change-close').addEventListener('click', () => els.changeDialog.close());
  els.changeDialog.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) e.currentTarget.close(); // toque fuera del panel
  });
  els.timer.addEventListener('click', togglePause);
  els.draft.addEventListener('input', () => {
    autoresize();
    updateComposer();
  });
  els.draft.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      onSend();
    }
  });
  $('#end-btn').addEventListener('click', () => hooks.onFinish());
  $('#timeup-end').addEventListener('click', () => hooks.onFinish({ confirmed: true }));
  document.addEventListener('keydown', onGlobalKey);
  document.addEventListener('visibilitychange', onVisibility);
}

export const isSessionActive = () => Boolean(S);
export const sessionLearnerTurns = () => (S ? S.history.filter((e) => e.role === 'learner').length : 0);
export const isTimeUp = () => Boolean(S?.timeUp);

export function startSession(chosen) {
  const settings = store.getSettings();
  const topic = chosen.kind === 'free' ? newFreeChat() : chosen;
  S = {
    id: `s${Date.now().toString(36)}`,
    topic,
    currentTopic: '',  // etiqueta del tema del que se habla ahora (la da el modelo)
    topicsSeen: [],
    settings,
    client: makeClient(settings),
    startedAt: new Date().toISOString(),
    history: [],
    vocab: [],
    elapsedMs: 0,
    lastTick: performance.now(),
    started: false,   // el reloj arranca con el primer mensaje del profesor
    paused: false,
    timeUp: false,
    busy: false,
    abort: null,
  };

  speaker.unlock(); // dentro del toque del usuario (necesario en iOS)
  renderHeaderTopic();
  els.chat.replaceChildren(
    h('div', { class: 'chat-note' },
      `${topic.kind === 'roleplay' ? `Roleplay: ${topic.title}` : 'Charla libre'} · Nivel ${settings.level} · ${settings.sessionMinutes} min`),
  );
  els.draft.value = '';
  els.timeup.hidden = true;
  autoresize();
  updateTimer();
  renderHint();
  updateComposer();
  clearInterval(tickTimer);
  tickTimer = setInterval(tick, 250);
  keepAwake();
  requestTeacher();
}

/** Termina la sesión y devuelve el registro para guardar/mostrar. */
export function endSession() {
  if (!S) return null;
  const sess = S;
  S = null;
  sess.abort?.abort();
  recognizer.abort();
  speakSeq++;
  speaker.cancel();
  if (els.changeDialog.open) els.changeDialog.close();
  clearInterval(tickTimer);
  stopRetry();
  releaseWakeLock();
  return buildRecord(sess);
}

export function onSessionShown() {
  if (!S) return;
  const previous = S.settings;
  S.settings = store.getSettings();
  if (!S.busy) S.client = makeClient(S.settings);
  S.lastTick = performance.now();
  if (previous.liveCorrections !== S.settings.liveCorrections) {
    S.history.filter((e) => e.role === 'learner').forEach(renderCorrection);
  }
  updateTimer();
  updateComposer();
  renderHint();
  keepAwake();
  scrollChat(false);
}

export function onSessionHidden() {
  if (!S) return;
  if (recognizer.listening) recognizer.stop().then(applyTranscript);
  speakSeq++;
  speaker.cancel();
}

/* ------------------------------------------------------------------ */
/* Turnos                                                              */
/* ------------------------------------------------------------------ */

function makeClient(settings) {
  return createClient({ apiKey: store.getApiKey(), model: settings.model, onRequest: store.countRequest });
}

async function requestTeacher() {
  const sess = S;
  if (!sess || sess.busy) return;
  if (navigator.onLine === false) {
    setStatus('error', { message: 'Sin conexión a internet. Conéctate y pulsa Reintentar.', retry: true });
    return;
  }

  const last = sess.history[sess.history.length - 1];
  const learner = last?.role === 'learner' ? last : null;
  sess.busy = true;
  sess.abort = new AbortController();
  setStatus('thinking');
  updateComposer();

  try {
    const result = await askTeacher(sess.client, {
      settings: sess.settings,
      topic: sess.topic,
      history: sess.history,
      usedVocab: sess.vocab.map((v) => v.term),
      signal: sess.abort.signal,
      onRetry: showRetry,
    });
    if (S !== sess) return; // la sesión terminó mientras esperábamos

    const entry = { role: 'teacher', id: uid(), ...result };
    sess.history.push(entry);
    for (const v of result.new_vocab) {
      if (!sess.vocab.some((x) => x.term.toLowerCase() === v.term.toLowerCase())) sess.vocab.push(v);
    }
    sess.started = true;
    sess.busy = false;
    sess.abort = null;
    stopRetry();

    if (learner) {
      learner.correction = result.correction;
      renderCorrection(learner);
    }
    noteTopic(result.topic);
    renderTeacher(entry);
    updateComposer();
    speakEntry(entry); // la voz solo lee "reply": la corrección no la alarga
  } catch (err) {
    if (S !== sess) return;
    sess.busy = false;
    sess.abort = null;
    stopRetry();
    if (learner) renderCorrection(learner); // quita el "revisando…"
    updateComposer();
    showError(err);
  }
}

/* ------------------------------------------------------------------ */
/* Cambio de tema                                                      */
/* ------------------------------------------------------------------ */

function openTopicChooser() {
  if (!S || S.busy) return;
  const chip = (t) => h('button', { class: 'topic-chip', type: 'button', onclick: () => changeTopic(t) }, t.es);
  els.changeList.replaceChildren(...randomFreeTopics(8, [S.currentTopic, ...S.topicsSeen]).map(chip));
  els.changeDialog.showModal();
}

/** seed = { es, en } para un tema concreto, o null para que Alex elija uno nuevo. */
async function changeTopic(seed) {
  if (els.changeDialog.open) els.changeDialog.close();
  if (!S || S.busy) return;
  if (recognizer.listening) applyTranscript(await recognizer.stop()); // lo dictado se queda en el cuadro
  speakSeq++;
  speaker.cancel();
  if (S.topic.kind === 'roleplay') {
    S.topic = newFreeChat(); // salir del roleplay pasa a charla libre
    renderHeaderTopic();
  }
  S.history.push({ role: 'control', id: uid(), text: topicChangeMessage(seed) });
  S.pendingTopicNote = h('div', { class: 'chat-note topic-note' }, seed ? `Cambio de tema: ${seed.es}` : 'Cambio de tema…');
  els.chat.append(S.pendingTopicNote);
  scrollChat();
  requestTeacher();
}

/** Muestra un separador cuando cambia el tema de la conversación. */
function noteTopic(label) {
  if (!S) return;
  const pending = S.pendingTopicNote;
  S.pendingTopicNote = null;
  const clean = String(label || '').trim();
  if (!clean) {
    pending?.remove();
    return;
  }
  const changed = clean.toLowerCase() !== S.currentTopic.toLowerCase();
  if (changed) {
    const isFirst = !S.currentTopic;
    S.currentTopic = clean;
    if (!S.topicsSeen.some((t) => t.toLowerCase() === clean.toLowerCase())) S.topicsSeen.push(clean);
    renderHeaderTopic();
    if (pending) pending.textContent = `Nuevo tema: ${clean}`;
    else if (!isFirst && S.topic.kind === 'free') {
      els.chat.append(h('div', { class: 'chat-note topic-note' }, `Nuevo tema: ${clean}`));
    }
  } else {
    pending?.remove();
  }
}

function renderHeaderTopic() {
  if (!S) return;
  const base = S.topic.kind === 'roleplay' ? S.topic.title : 'Charla libre';
  els.topic.textContent = S.currentTopic && S.topic.kind !== 'roleplay' ? `${base} · ${S.currentTopic}` : base;
}

function sendLearner(raw) {
  const text = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!S || S.busy || !text) return;
  speakSeq++;
  speaker.cancel();
  els.draft.value = '';
  autoresize();
  const entry = { role: 'learner', id: uid(), text, correction: null };
  S.history.push(entry);
  renderLearner(entry);
  requestTeacher();
}

/* ------------------------------------------------------------------ */
/* Controles                                                           */
/* ------------------------------------------------------------------ */

async function onMic() {
  if (!S) return;
  if (recognizer.listening) {
    applyTranscript(await recognizer.stop());
    return;
  }
  if (!support.stt) {
    toast('Tu navegador no admite reconocimiento de voz. Escribe tu respuesta.');
    els.draft.focus();
    return;
  }
  if (S.busy) return;
  speakSeq++;
  speaker.cancel(); // pulsar el micro interrumpe al profesor
  // Si la voz acaba de sonar, espera un instante: en Android el micro se abriría "sordo".
  recognizer.start(els.draft.value, { delay: micDelay() });
  updateComposer();
}

async function onSend() {
  if (!S || S.busy) return;
  let text = els.draft.value;
  if (recognizer.listening) text = await recognizer.stop();
  sendLearner(text);
  updateComposer();
}

function onClear() {
  if (recognizer.listening) recognizer.abort();
  els.draft.value = '';
  autoresize();
  updateComposer();
}

function applyTranscript(text) {
  els.draft.value = text;
  autoresize();
  updateComposer();
}

function onGlobalKey(e) {
  // Escritorio: barra espaciadora = micro (si no estás escribiendo).
  if (!S || hooks.currentRoute?.() !== 'session') return;
  if (e.code !== 'Space' || e.repeat) return;
  if (e.target.closest?.('input, textarea, select, button, a, [contenteditable]')) return;
  e.preventDefault();
  onMic();
}

function onVisibility() {
  if (!S) return;
  if (document.hidden) {
    if (recognizer.listening) recognizer.stop().then(applyTranscript);
  } else {
    S.lastTick = performance.now();
    keepAwake();
  }
}

function updateComposer() {
  if (!els.mic) return;
  const listening = recognizer.listening;
  const busy = Boolean(S?.busy);
  els.mic.classList.toggle('rec', listening);
  els.mic.classList.toggle('warming', listening && !recognizer.ready);
  els.mic.classList.toggle('unsupported', !support.stt);
  els.mic.innerHTML = listening ? ICONS.stop : ICONS.mic;
  els.mic.setAttribute('aria-label', listening ? 'Terminar de hablar' : 'Hablar');
  els.mic.setAttribute('aria-pressed', String(listening));
  els.mic.disabled = busy && !listening;
  els.send.disabled = busy || (!listening && !els.draft.value.trim());
  els.clear.hidden = !els.draft.value && !listening;
  els.topicBtn.disabled = busy || !S;
  els.draft.readOnly = listening;
  els.draft.classList.toggle('listening', listening);
  els.draft.placeholder = support.stt ? 'Pulsa el micro y habla… o escribe aquí' : 'Escribe tu respuesta en inglés…';
}

function autoresize() {
  const el = els.draft;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight + 2, 160)}px`;
}

/* ------------------------------------------------------------------ */
/* Voz del profesor                                                    */
/* ------------------------------------------------------------------ */

async function speakEntry(entry) {
  if (!S) return;
  if (!support.tts) {
    setStatus('ready');
    return;
  }
  if (recognizer.listening) return;
  const my = ++speakSeq;
  const node = document.getElementById(entry.id);
  node?.classList.add('speaking');
  setStatus('speaking');
  await speaker.speak(entry.reply, { voiceURI: S.settings.voiceURI, rate: speechRate(S.settings) });
  node?.classList.remove('speaking');
  if (my === speakSeq && S && !S.busy && !recognizer.listening) setStatus('ready');
}

async function sayText(text) {
  if (!S || !support.tts || recognizer.listening) return;
  const my = ++speakSeq;
  await speaker.speak(text, { voiceURI: S.settings.voiceURI, rate: speechRate(S.settings) });
  if (my === speakSeq && S && !S.busy && !recognizer.listening) setStatus('ready');
}

/* ------------------------------------------------------------------ */
/* Pintado de mensajes                                                 */
/* ------------------------------------------------------------------ */

function renderTeacher(entry) {
  const node = h('div', { class: 'msg teacher', id: entry.id },
    h('div', { class: 'who' }, 'Alex'),
    h('div', { class: 'bubble', lang: 'en' },
      h('p', {}, entry.reply),
      support.tts
        ? h('button', { class: 'replay', type: 'button', 'aria-label': 'Escuchar otra vez', onclick: () => speakEntry(entry) }, icon('speaker'))
        : null),
    entry.new_vocab.length
      ? h('div', { class: 'vocab' }, entry.new_vocab.map((v) =>
        h('button', { class: 'vocab-chip', type: 'button', title: 'Escuchar', onclick: () => sayText(v.term) },
          h('b', { lang: 'en' }, v.term), v.meaning ? ` · ${v.meaning}` : '')))
      : null,
    entry.suggestions?.length ? ideasBlock(entry.suggestions) : null);
  els.chat.append(node);
  scrollChat();
}

/** "💡 Ideas": formas de empezar la respuesta, ocultas hasta que el alumno las pide. */
function ideasBlock(suggestions) {
  const list = h('div', { class: 'ideas-list', hidden: true },
    suggestions.map((s) => h('button', { class: 'idea', type: 'button', lang: 'en', title: 'Escuchar', onclick: () => sayText(s.replace(/…$/, '')) },
      icon('speaker'), h('span', {}, s))));
  const toggle = h('button', {
    class: 'ideas-toggle',
    type: 'button',
    'aria-expanded': 'false',
    onclick: () => {
      list.hidden = !list.hidden;
      toggle.setAttribute('aria-expanded', String(!list.hidden));
      toggle.lastChild.textContent = list.hidden ? 'Ideas para responder' : 'Ocultar ideas';
      if (!list.hidden) scrollChat();
    },
  }, h('span', { 'aria-hidden': 'true' }, '💡 '), h('span', {}, 'Ideas para responder'));
  return h('div', { class: 'ideas' }, toggle, list);
}

function renderLearner(entry) {
  const pending = S.settings.liveCorrections
    ? h('div', { class: 'corr-pending' }, h('span', { class: 'dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), 'Revisando…')
    : null;
  const node = h('div', { class: 'msg learner', id: entry.id },
    h('div', { class: 'bubble', lang: 'en' }, h('p', {}, entry.text)),
    h('div', { class: 'corr-slot' }, pending));
  els.chat.append(node);
  scrollChat();
}

function renderCorrection(entry) {
  const slot = document.querySelector(`#${entry.id} .corr-slot`);
  if (!slot) return;
  if (!S?.settings.liveCorrections || !entry.correction) {
    slot.replaceChildren();
    return;
  }
  slot.replaceChildren(correctionCard(entry.correction, { onSpeak: sayText }));
  scrollChat();
}

function scrollChat(smooth = true) {
  requestAnimationFrame(() => {
    els.chat.scrollTo({ top: els.chat.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  });
}

/* ------------------------------------------------------------------ */
/* Estado / errores                                                    */
/* ------------------------------------------------------------------ */

function setStatus(kind, opts = {}) {
  const parts = [];
  switch (kind) {
    case 'thinking':
      parts.push(h('span', { class: 'dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('span', {}, 'Alex está pensando…'));
      break;
    case 'speaking':
      parts.push(icon('speaker'), h('span', {}, 'Hablando · toca el micro para contestar'),
        h('button', { class: 'btn btn-ghost btn-xs', type: 'button', onclick: () => { speakSeq++; speaker.cancel(); setStatus('ready'); } }, 'Silenciar'));
      break;
    case 'listening':
      if (opts.state === 'ready' || (opts.state === undefined && recognizer.ready)) {
        parts.push(h('span', { class: 'rec-dot', 'aria-hidden': 'true' }), h('span', {}, 'Te escucho: habla ahora · ■ para revisar · ➤ para enviar'));
      } else {
        parts.push(h('span', { class: 'dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
          h('span', {}, opts.state === 'recovering'
            ? 'No me llegaba tu voz: reabriendo el micro… repite la frase'
            : 'Abriendo el micro… espera un segundo'));
      }
      break;
    case 'ready':
      parts.push(h('span', {}, support.stt ? 'Tu turno: pulsa el micro y habla' : 'Tu turno: escribe tu respuesta'));
      break;
    case 'retry':
      parts.push(h('span', {}, opts.text),
        h('button', { class: 'btn btn-ghost btn-xs', type: 'button', onclick: () => S?.abort?.abort() }, 'Cancelar'));
      break;
    case 'error':
      parts.push(h('span', { class: 'status-msg' }, opts.message));
      if (opts.retry) parts.push(h('button', { class: 'btn btn-secondary btn-xs', type: 'button', onclick: () => requestTeacher() }, 'Reintentar'));
      if (opts.settings) parts.push(h('a', { class: 'btn btn-secondary btn-xs', href: '#/settings' }, 'Ajustes'));
      break;
    default:
      break;
  }
  els.status.className = `status status-${kind}`;
  els.status.replaceChildren(...parts);
}

function showError(err) {
  const kind = err?.kind || 'unknown';
  const last = S?.history[S.history.length - 1];
  const canRetry = !['auth', 'billing', 'model', 'region'].includes(kind) && last?.role !== 'teacher';
  setStatus('error', {
    message: kind === 'aborted' ? 'Petición cancelada.' : err?.message || 'Algo ha fallado.',
    retry: canRetry,
    settings: ['auth', 'billing', 'model', 'region', 'quota_daily'].includes(kind),
  });
  if (kind !== 'aborted') console.warn('[session]', err);
}

const RETRY_LABEL = {
  rate_limit: 'Límite por minuto de la capa gratuita.',
  overloaded: 'Gemini está saturado.',
  server: 'Error temporal de Gemini.',
  network: 'Conexión inestable.',
  timeout: 'Gemini tarda en responder.',
};

function showRetry({ waitMs, error }) {
  stopRetry();
  const until = Date.now() + waitMs;
  const label = RETRY_LABEL[error?.kind] || 'Problema temporal.';
  const update = () => {
    const seconds = Math.ceil((until - Date.now()) / 1000);
    if (seconds <= 0) {
      stopRetry();
      setStatus('thinking');
      return;
    }
    setStatus('retry', { text: `${label} Reintento automático en ${seconds} s…` });
  };
  update();
  retryTimer = setInterval(update, 1000);
}

function stopRetry() {
  clearInterval(retryTimer);
  retryTimer = null;
}

async function renderHint() {
  let message = '';
  if (!support.stt) message = 'Tu navegador no admite reconocimiento de voz: escribe tus respuestas.';
  else if (platform.isIOS) message = '¿Falla el micro en iPhone? Toca el cuadro de texto y dicta con el micrófono del teclado.';
  if (support.stt && (await micPermissionState()) === 'denied') {
    message = 'El micrófono está bloqueado para esta web. Actívalo en los permisos del navegador o escribe tus respuestas.';
  }
  els.hint.textContent = message;
  els.hint.hidden = !message;
}

/* ------------------------------------------------------------------ */
/* Temporizador                                                        */
/* ------------------------------------------------------------------ */

const limitMs = () => (S?.settings.sessionMinutes || 10) * 60_000;

function tick() {
  if (!S) return;
  const now = performance.now();
  const running = S.started && !S.paused && !document.hidden && hooks.currentRoute?.() === 'session';
  if (running) S.elapsedMs += Math.min(now - S.lastTick, 1000);
  S.lastTick = now;

  if (!S.timeUp && S.elapsedMs >= limitMs()) {
    S.timeUp = true;
    els.timeup.hidden = false;
    vibrate([60, 80, 60]);
  } else if (S.timeUp && S.elapsedMs < limitMs()) {
    S.timeUp = false; // se amplió la duración en Ajustes
    els.timeup.hidden = true;
  }
  updateTimer();
}

function updateTimer() {
  if (!S) return;
  const left = Math.max(0, limitMs() - S.elapsedMs);
  els.timer.textContent = formatClock(Math.ceil(left / 1000));
  els.timer.classList.toggle('paused', S.paused);
  els.timer.classList.toggle('time-up', S.timeUp);
  els.timer.setAttribute('aria-label', S.paused ? 'Temporizador en pausa. Toca para continuar' : 'Tiempo restante. Toca para pausar');
  els.progress.style.width = `${Math.min(100, (S.elapsedMs / limitMs()) * 100)}%`;
}

function togglePause() {
  if (!S) return;
  S.paused = !S.paused;
  S.lastTick = performance.now();
  updateTimer();
  toast(S.paused ? 'Temporizador en pausa' : 'Temporizador en marcha', 1600);
}

/* ------------------------------------------------------------------ */
/* Pantalla encendida durante la sesión                                */
/* ------------------------------------------------------------------ */

async function keepAwake() {
  try {
    if (!S || document.hidden || !('wakeLock' in navigator)) return;
    if (wakeLock && !wakeLock.released) return;
    wakeLock = await navigator.wakeLock.request('screen');
  } catch { /* no soportado o denegado: no es grave */ }
}

function releaseWakeLock() {
  try { wakeLock?.release(); } catch { /* nada */ }
  wakeLock = null;
}

/* ------------------------------------------------------------------ */
/* Registro de la sesión                                               */
/* ------------------------------------------------------------------ */

function buildRecord(sess) {
  const learner = sess.history.filter((e) => e.role === 'learner');
  const corrections = learner.map((e) => e.correction).filter(Boolean);
  const count = (sev) => corrections.filter((c) => c.severity === sev).length;
  return {
    id: sess.id,
    startedAt: sess.startedAt,
    endedAt: new Date().toISOString(),
    durationSec: Math.round(sess.elapsedMs / 1000),
    plannedMin: sess.settings.sessionMinutes,
    level: sess.settings.level,
    model: sess.client.model,
    topic: { id: sess.topic.id, title: sess.topic.title, kind: sess.topic.kind },
    topicsSeen: sess.topicsSeen,
    turns: sess.history
      .filter((e) => e.role !== 'control')
      .map((e) => (e.role === 'teacher'
        ? { role: 'teacher', text: e.reply, topic: e.topic }
        : { role: 'learner', text: e.text, correction: e.correction })),
    vocab: sess.vocab,
    stats: {
      learnerTurns: learner.length,
      words: learner.reduce((n, e) => n + e.text.split(/\s+/).filter(Boolean).length, 0),
      ok: count('none'),
      minor: count('minor'),
      major: count('major'),
    },
  };
}
