/**
 * home.js — Pantalla de inicio: tema del día y botón para empezar.
 */

import { $, h } from '../ui.js';
import * as store from '../storage.js';
import { TOPICS, topicOfTheDay, randomTopic } from '../topics.js';
import { LEVELS } from '../teacher.js';
import { support, platform } from '../speech.js';

let topic = topicOfTheDay();
let hooks = {};

export function initHome(opts) {
  hooks = opts;
  $('#start-btn').addEventListener('click', () => hooks.onStart(topic));
  $('#topic-shuffle').addEventListener('click', () => {
    topic = randomTopic(topic.id);
    renderTopic();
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
  $('#start-btn').textContent = store.getApiKey() ? 'Empezar sesión de hoy' : 'Configurar y empezar';
  renderTopic();
  renderNotices();
}

function renderTopic() {
  $('#topic-kind').textContent = topic.kind === 'roleplay' ? 'Roleplay' : 'Conversación';
  $('#topic-title').textContent = topic.title;
  $('#topic-desc').textContent = topic.desc;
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
    class: `topic-item${t.id === topic.id ? ' current' : ''}`,
    type: 'button',
    onclick: () => {
      topic = t;
      renderTopic();
      $('#topic-dialog').close();
    },
  }, h('b', {}, t.title), h('span', {}, t.desc));

  $('#topic-list').replaceChildren(
    h('h3', {}, 'Roleplays'),
    ...TOPICS.filter((t) => t.kind === 'roleplay').map(item),
    h('h3', {}, 'Conversación'),
    ...TOPICS.filter((t) => t.kind === 'topic').map(item),
  );
  $('#topic-dialog').showModal();
}
