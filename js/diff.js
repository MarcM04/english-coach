/**
 * diff.js — Diferencias palabra a palabra (LCS) para resaltar qué cambió
 * entre lo que dijo el alumno y la versión mejorada.
 */

const norm = (word) =>
  word.toLowerCase().replace(/[’‘`]/g, "'").replace(/[^\p{L}\p{N}']/gu, '');

const words = (text) => String(text || '').split(/\s+/).filter(Boolean);

/** Devuelve { a: [{t, ch}], b: [{t, ch}] } donde ch=true marca palabras cambiadas. */
export function wordDiff(a, b) {
  const A = words(a);
  const B = words(b);
  const n = A.length;
  const m = B.length;
  if (n * m > 6000) {
    return { a: A.map((t) => ({ t, ch: false })), b: B.map((t) => ({ t, ch: false })) };
  }
  const NA = A.map(norm);
  const NB = B.map(norm);
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = NA[i] === NB[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ra = [];
  const rb = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (NA[i] === NB[j]) {
      ra.push({ t: A[i++], ch: false });
      rb.push({ t: B[j++], ch: false });
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ra.push({ t: A[i++], ch: true });
    } else {
      rb.push({ t: B[j++], ch: true });
    }
  }
  while (i < n) ra.push({ t: A[i++], ch: true });
  while (j < m) rb.push({ t: B[j++], ch: true });
  return { a: ra, b: rb };
}

/** true si dos frases solo se diferencian en puntuación, mayúsculas o espacios. */
export function sameIgnoringPunctuation(a, b) {
  const flat = (s) => words(s).map(norm).filter(Boolean).join(' ');
  return flat(a) === flat(b);
}
