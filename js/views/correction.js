/**
 * correction.js — Tarjeta de corrección (se usa en la conversación y en el resumen).
 */

import { h, icon } from '../ui.js';
import { wordDiff } from '../diff.js';

const CATEGORY_LABEL = { grammar: 'Gramática', vocabulary: 'Vocabulario', naturalness: 'Naturalidad' };

function renderTokens(tokens, tag) {
  const out = [];
  tokens.forEach((token, i) => {
    if (i) out.push(' ');
    out.push(token.ch ? h(tag, {}, token.t) : token.t);
  });
  return out;
}

/**
 * @param {object} c  corrección normalizada { severity, category, original, improved, explanation }
 * @param {object} opts.onSpeak  función para escuchar la versión mejorada
 */
export function correctionCard(c, { onSpeak } = {}) {
  if (!c) return null;
  if (c.severity === 'none') {
    return h('div', { class: 'corr corr-ok' }, icon('check'), h('span', {}, c.explanation || '¡Bien dicho!'));
  }
  if (c.severity === 'unknown') {
    return h('div', { class: 'corr corr-na' }, 'Esta vez no hay corrección disponible.');
  }

  const diff = wordDiff(c.original, c.improved);
  const major = c.severity === 'major';
  return h('div', { class: `corr corr-${major ? 'major' : 'minor'}` },
    h('div', { class: 'corr-head' },
      h('span', { class: 'sev' }, major ? 'A corregir' : 'Detalle'),
      CATEGORY_LABEL[c.category] ? h('span', { class: 'cat' }, `· ${CATEGORY_LABEL[c.category]}`) : null),
    c.original
      ? h('div', { class: 'corr-line said' }, h('span', { class: 'lbl' }, 'Dijiste'), h('span', { class: 'txt' }, renderTokens(diff.a, 'del')))
      : null,
    h('div', { class: 'corr-line better' },
      h('span', { class: 'lbl' }, 'Mejor'),
      h('span', { class: 'txt', lang: 'en' }, renderTokens(diff.b, 'ins')),
      onSpeak
        ? h('button', { class: 'mini-btn', type: 'button', 'aria-label': 'Escuchar la versión mejorada', onclick: () => onSpeak(c.improved) }, icon('speaker'))
        : null),
    c.explanation ? h('p', { class: 'corr-expl' }, c.explanation) : null);
}
