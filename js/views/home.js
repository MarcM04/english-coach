/**
 * home.js — Pantalla de inicio: charla libre (por defecto) o una situación concreta.
 */

import { $, h } from '../ui.js';
import * as store from '../storage.js';
import { FREE_CHAT, ROLEPLAYS } from '../topics.js';
import { LEVELS } from '../teacher.js';
import { support, platform } from '../speech.js';

let mode = FREE_CHAT; // FREE_CHAT o un roleplay
let hooks = {};

export function initHome(opts) {
  hooks = opts;
  $('#start-btn').addEventListener('click', () => hooks.onStart(mode));
  $('#mode-free').addEventListener('click', () => {
    mode = FREE_CHAT;
    renderMode();
  });
  $('#topic-pick').addEventListener('click', openPicker);
  $('#topic-dialog-close').addEventListener('click', () => $('#topic-dialog').close());
  $('#topic-dialog').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) e.currentTarget.close(); // toque fuera del panel
  });
}

export function showHome() {
  const settings = store.getSettings();
  const date = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  $('#home-date').textContent = date.charAt(0).toUpperCase() + date.slice(1);
  $('#home-minutes').textContent = settings.sessionMinutes;
  $('#level-chip').textContent = `Nivel ${settings.level} · ${LEVELS[settings.level]?.name || ''}`;
  renderMode();
  renderNotices();
}

function renderMode() {
  const free = mode.kind === 'free';
  $('#topic-kind').textContent = free ? 'Charla libre' : 'Situación';
  $('#topic-title').textContent = free ? 'Charla libre con Alex' : mode.title;
  $('#topic-desc').textContent = mode.desc;
  $('#mode-free').hidden = free;
  $('#topic-pick').lastChild.textContent = free ? 'Practicar una situación' : 'Otra situación';
  $('#start-btn').textContent = !store.getApiKey()
    ? 'Configurar y empezar'
    : free ? 'Empezar a hablar' : 'Empezar la situación';
}

function notice(kind, title, text, action) {
  return h('div', { class: `notice notice-${kind}` },
    h('b', {}, title),
    h('p', {}, text),
    action ? h('a', { class: 'btn btn-secondary btn-sm', href: action.href }, action.label) : null);
}

function renderNotices() {
  const list = [];
  if (!store.getApiKey()) {
    list.push(notice('warn', 'Falta tu clave de Gemini',
      'Es gratis y se consigue en un minuto. Se guarda solo en este dispositivo.',
      { label: 'Añadir clave', href: '#/settings' }));
  }
  if (!window.isSecureContext) {
    list.push(notice('warn', 'Conexión no segura', 'El micrófono solo funciona con HTTPS (o en localhost).'));
  } else if (!support.stt) {
    list.push(notice('info', 'Sin reconocimiento de voz',
      'Tu navegador no lo admite: podrás escribir tus respuestas. Para hablar, usa Chrome o Edge.'));
  } else if (platform.isIOS) {
    list.push(notice('info', 'Aviso para iPhone y iPad',
      'El reconocimiento de voz de Safari falla a veces. Si te pasa, toca el cuadro de texto y dicta con el micrófono del teclado.'));
  }
  if (!support.tts) {
    list.push(notice('info', 'Sin voz del profesor', 'Tu navegador no puede leer en voz alta: verás las respuestas escritas.'));
  }
  $('#home-notices').replaceChildren(...list);
}

function openPicker() {
  const item = (t) => h('button', {
    class: `topic-item${t.id === mode.id ? ' current' : ''}`,
    type: 'button',
    onclick: () => {
      mode = t;
      renderMode();
      $('#topic-dialog').close();
    },
  }, h('b', {}, t.title), h('span', {}, t.desc));

  $('#topic-list').replaceChildren(...ROLEPLAYS.map(item));
  $('#topic-dialog').showModal();
}
