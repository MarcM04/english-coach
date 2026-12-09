/**
 * done.js — Pantalla de fin de sesión (Fase 1: estadísticas, correcciones y vocabulario).
 */

import { $, h, formatClock } from '../ui.js';
import * as store from '../storage.js';
import { speechRate } from '../teacher.js';
import { speaker } from '../speech.js';
import { correctionCard } from './correction.js';

function say(text) {
  const s = store.getSettings();
  speaker.speak(text, { voiceURI: s.voiceURI, rate: speechRate(s) });
}

const stat = (value, label) => h('div', { class: 'stat' }, h('b', {}, value), h('span', {}, label));

export function showDone(record) {
  const body = $('#done-body');
  if (!record) {
    body.replaceChildren();
    return;
  }
  const { stats } = record;
  const reviewed = stats.ok + stats.minor + stats.major;
  const accuracy = reviewed ? `${Math.round((stats.ok / reviewed) * 100)}%` : '—';
  const corrections = record.turns
    .filter((t) => t.role === 'learner' && (t.correction?.severity === 'major' || t.correction?.severity === 'minor'))
    .map((t) => t.correction)
    .sort((a, b) => (a.severity === 'major' ? 0 : 1) - (b.severity === 'major' ? 0 : 1));

  const blocks = [
    h('div', { class: 'done-hero' },
      h('div', { class: 'done-badge', 'aria-hidden': 'true' }, '✓'),
      h('h1', {}, '¡Sesión completada!'),
      h('p', { class: 'muted' }, `${record.topic.title} · Nivel ${record.level}`),
      record.topicsSeen?.length
        ? h('div', { class: 'topics-seen', 'aria-label': 'Temas de los que habéis hablado' },
          record.topicsSeen.map((t) => h('span', { class: 'chip chip-muted' }, t)))
        : null),
    h('div', { class: 'stats' },
      stat(formatClock(record.durationSec), 'duración'),
      stat(String(stats.learnerTurns), 'intervenciones'),
      stat(String(stats.words), 'palabras dichas'),
      stat(accuracy, 'frases sin errores')),
    h('h2', { class: 'section-title' }, `Tus correcciones${corrections.length ? ` (${corrections.length})` : ''}`),
    corrections.length
      ? h('div', { class: 'done-list' }, corrections.map((c) => correctionCard(c, { onSpeak: say })))
      : h('p', { class: 'muted' }, reviewed ? 'Ningún error destacable. ¡Muy bien!' : 'No hubo mensajes que revisar.'),
    record.vocab.length ? h('h2', { class: 'section-title' }, 'Vocabulario de hoy') : null,
    record.vocab.length
      ? h('div', { class: 'vocab' }, record.vocab.map((v) =>
        h('button', { class: 'vocab-chip', type: 'button', onclick: () => say(v.term) },
          h('b', { lang: 'en' }, v.term), v.meaning ? ` · ${v.meaning}` : '')))
      : null,
  ];
  body.replaceChildren(...blocks.filter(Boolean)); // replaceChildren pintaría "null"
  body.scrollTop = 0;
}
