/**
 * teacher.js — El profesor: prompt, historial y validación de su respuesta JSON.
 * No sabe nada del proveedor concreto: solo usa client.complete() de llm.js.
 */

import { LLMError } from './llm.js';
import { sameIgnoringPunctuation } from './diff.js';

/* ------------------------------------------------------------------ */
/* Niveles                                                             */
/* ------------------------------------------------------------------ */

export const LEVELS = {
  A2: {
    name: 'Básico',
    desc: 'Frases cortas y vocabulario muy frecuente. El profesor habla más despacio.',
    rate: 0.85,
    guide:
      'Elementary (CEFR A2). Use very common words and short, simple sentences (present simple, past simple, "going to", "can"). ' +
      'One idea per sentence; keep "reply" to 1–3 short sentences. Ask concrete, easy questions about familiar things ' +
      '(routine, likes, plans, recent experiences). No idioms; only the most common phrasal verbs.',
  },
  B1: {
    name: 'Intermedio',
    desc: 'Conversación cotidiana y de trabajo, con frases sencillas y conectores.',
    rate: 0.92,
    guide:
      'Intermediate (CEFR B1). Everyday and common work vocabulary; mostly simple sentences joined with linking words ' +
      '(because, so, but, although, when); common phrasal verbs. Avoid rare idioms. Ask questions that invite descriptions, ' +
      'reasons, experiences and simple opinions.',
  },
  B2: {
    name: 'Intermedio alto',
    desc: 'Opiniones y matices, expresiones idiomáticas frecuentes y ritmo natural.',
    rate: 1,
    guide:
      'Upper-intermediate (CEFR B2). Natural, varied vocabulary including common idioms and phrasal verbs, at a normal native pace. ' +
      'Ask questions that invite opinions, comparisons, pros and cons, and hypotheticals.',
  },
  C1: {
    name: 'Avanzado',
    desc: 'Conversación fluida y exigente, vocabulario rico y temas abstractos.',
    rate: 1.05,
    guide:
      'Advanced (CEFR C1). Speak as you would with a fluent colleague: idiomatic, nuanced, with some less common vocabulary and ' +
      'natural collocations. Ask challenging, abstract or debatable questions, and push for precision.',
  },
};

/** Velocidad de la voz: ajuste del usuario × velocidad base del nivel. */
export function speechRate(settings) {
  const base = LEVELS[settings.level]?.rate ?? 1;
  return Math.min(1.6, Math.max(0.5, (Number(settings.rate) || 1) * base));
}

/* ------------------------------------------------------------------ */
/* Esquema de la respuesta                                             */
/* ------------------------------------------------------------------ */

export const TEACHER_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    correction: {
      type: 'object',
      properties: {
        severity: { type: 'string', enum: ['none', 'minor', 'major'] },
        category: { type: 'string', enum: ['none', 'grammar', 'vocabulary', 'naturalness'] },
        original: { type: 'string' },
        improved: { type: 'string' },
        explanation: { type: 'string' },
        pattern: { type: 'string' },
      },
      required: ['severity', 'category', 'original', 'improved', 'explanation', 'pattern'],
    },
    new_vocab: {
      type: 'array',
      items: {
        type: 'object',
        properties: { term: { type: 'string' }, meaning: { type: 'string' } },
        required: ['term', 'meaning'],
      },
    },
    suggestions: { type: 'array', items: { type: 'string' } },
    topic: { type: 'string' },
  },
  required: ['reply', 'correction', 'new_vocab', 'suggestions', 'topic'],
};

/* ------------------------------------------------------------------ */
/* Prompt                                                              */
/* ------------------------------------------------------------------ */

const EXPLAIN_LANG = {
  es: 'Spanish (from Spain, addressing the learner as "tú")',
  en: 'simple, clear English',
};

const OPENER =
  '[Control: session start, there is no learner message yet.] Open the conversation now: greet the learner briefly and ask ' +
  'your first question (in a free chat, about one of today\'s topic ideas: something easy, specific and fun to answer, not the ' +
  'usual "how are you"; in a role-play, start the scene in character). Keep it to 1–2 short sentences. ' +
  'Set "correction" to severity "none", category "none" and empty strings, and "new_vocab" to [].';

/** Mensaje de control cuando el alumno pulsa "cambiar de tema". */
export function topicChangeMessage(seed) {
  const target = seed
    ? `to this topic: ${seed.en}`
    : 'to a completely different topic of your choice (not one you have already covered in this session)';
  return `[Control: the learner tapped "change topic".] Switch now ${target}, with a very short, natural transition, ` +
    'and ask an engaging question about it. There is no new learner message, so set "correction" to severity "none" with empty fields.';
}

function topicBlock(topic) {
  if (topic.kind === 'roleplay') {
    return [
      `Role-play: ${topic.brief}`,
      `You play ${topic.teacher}; the learner plays ${topic.learner}. Stay in character in "reply", keep the scene realistic and ` +
        'add small, plausible twists to keep it interesting. "correction", "new_vocab" and "suggestions" are always out of character. ' +
        'If the scene reaches a natural end, move on to a related new situation.',
    ].join('\n');
  }
  const ideas = (topic.seeds || []).map((s) => `- ${s.en}`).join('\n');
  return `Free conversation: a relaxed, flowing chat about varied everyday topics, like two friendly colleagues chatting over coffee.
- Stay on a topic while it's going well (usually 3–5 exchanges), then move to a different topic with a natural bridge ("Speaking of…", "That reminds me…", "Totally different question:"). Mix everyday life, work, travel, food, culture, technology, opinions, fun hypotheticals and "would you rather" questions.
- Always follow the learner's lead: if they mention something new or ask to change the subject, go with it immediately.
- Keep the energy up: be curious, share small opinions or anecdotes, be a little playful, and vary the kind of question (experiences, opinions, comparisons, predictions, hypotheticals).
Topic ideas for today (use, mix or ignore them):
${ideas || '- anything interesting from everyday life'}`;
}

/** Pista dinámica según cómo va el alumno en esta sesión (sube o baja el nivel poco a poco). */
export function performanceHint(corrections) {
  const recent = corrections.filter((c) => c && c.severity !== 'unknown').slice(-3);
  if (recent.length < 3) return '';
  const major = recent.filter((c) => c.severity === 'major').length;
  if (major === 0) {
    return 'The learner is doing well right now: gently raise the challenge a little above their level (richer vocabulary, a slightly more complex or abstract question).';
  }
  if (major >= 2) {
    return 'The learner is struggling right now: simplify your language and ask an easier, more concrete question.';
  }
  return '';
}

export function buildSystemPrompt({ level, correctionLang, topic, hint = '', usedVocab = [], date = new Date() }) {
  const L = LEVELS[level] || LEVELS.B1;
  const lang = EXPLAIN_LANG[correctionLang] || EXPLAIN_LANG.es;
  const weekday = date.toLocaleDateString('en-US', { weekday: 'long' });
  const avoid = usedVocab.length ? ` Don't repeat items already given: ${usedVocab.join(', ')}.` : '';

  return `You are Alex, a warm, patient and genuinely curious English conversation coach. Every day you have a short speaking practice with a Spanish-speaking adult who wants to speak English fluently and confidently, at work and with anyone. It must feel like a relaxed, natural chat with a real person, never like an exam or a lesson.

# How this works
- The learner speaks and you receive an automatic speech-to-text transcript: expect missing punctuation, random capitalization and the occasional misheard word.
- Your "reply" is read aloud by a text-to-speech voice, so write it to be heard.
- Today is ${weekday}.

# Learner level: ${level}
${L.guide}
${hint}

# Today's session
${topicBlock(topic)}

# 1) "reply": what you say out loud
- English only. 2–4 short sentences (fewer and simpler at A2), at most 60 words, natural spoken style with contractions.
- First react to what they actually said (show interest, a brief comment, opinion or small personal touch), then move the conversation forward.
- ALWAYS end with exactly ONE open question (not a yes/no question) that invites a longer answer. Build on their answers and follow up on interesting details instead of jumping between unrelated questions.
- Never mention their mistakes in "reply" and don't praise them every turn. You may naturally reuse the correct form of something they got wrong.
- Plain text only: no emojis, lists, markdown, phonetic symbols or stage directions.
- If they use Spanish or say they don't know how to say something, give them the English words naturally, then continue.
- If the transcript is unintelligible, kindly ask them to say it again in other words.
- Every few turns, make it interactive: invite them to use one of the new expressions, ask for their opinion on a quick dilemma, or ask them to tell a short story.
- Messages that start with "[Control:" are instructions from the app, not things the learner said: follow them, never mention them, and set "correction" to severity "none".

# 2) "correction": feedback on the learner's LAST message only
Choose "severity":
- "major": a real error a fluent speaker wouldn't make, or one that hurts understanding: wrong verb tense or form, word order, missing subject ("is very nice" → "it's very nice"), wrong word or false friend ("actually", "assist", "realize", "sensible", "carpet"), Spanish calques ("I have 30 years", "make a question", "explain me", "the people is"), clearly wrong prepositions or articles.
- "minor": understandable and mostly correct, but unnatural or non-idiomatic, or a small slip; a clearly more natural everyday phrasing exists.
- "none": correct and natural enough for spoken English at their level.
NEVER correct (use "none" if this is all you find): punctuation, capitalization, spelling, filler words (um, uh, like, you know), repetitions, false starts and self-corrections, informal spoken forms that natives use ("gonna", "wanna", "there's two"), or words the speech recognizer probably misheard (a similar-sounding word where the intended meaning is obvious).
Strictness: at A2–B1 flag only what matters most; at B2–C1 also flag unnatural phrasing as "minor".
Fields:
- "original": the exact fragment of their message with the problem (max 25 words). Empty string if "none".
- "improved": that same fragment corrected, changing as little as possible, in natural spoken English. If there are several errors, fix the one or two most important. Empty string if "none".
- "explanation": in ${lang}, at most 2 short, friendly sentences explaining why (the rule, or why the other option sounds more natural). If "none", a very short positive note (max 6 words) in ${lang}.
- "category": "grammar", "vocabulary", "naturalness", or "none".
- "pattern": a 2–5 word English label for the error pattern, reusable across sessions to spot recurring mistakes (e.g. "past simple", "missing subject", "false friend: actually", "preposition: depend on"). Empty string if "none".

# 3) "new_vocab": 0 to 2 items
Useful words or expressions slightly above their level, connected to this exchange, that they could use in their next answer (ideally ones you used in your reply). "term" in English; "meaning" is a short translation or explanation in ${lang}.${avoid}

# 4) "suggestions": exactly 2 items
Two different ways the learner could START answering the question you just asked, in English, at their level, max 12 words each, ending with "…" so they finish the idea themselves (e.g. "Honestly, I'm more of a beach person because…"). Shown only if they ask for help.

# 5) "topic"
A 1–3 word label in Spanish for what you are talking about right now (e.g. "Viajes", "Tu trabajo", "Series"). Keep the same label while the topic doesn't change.

# Output
Return ONLY one JSON object, with no markdown and no text before or after it:
{"reply": string, "correction": {"severity": "none"|"minor"|"major", "category": "grammar"|"vocabulary"|"naturalness"|"none", "original": string, "improved": string, "explanation": string, "pattern": string}, "new_vocab": [{"term": string, "meaning": string}], "suggestions": [string, string], "topic": string}`;
}

/**
 * Historial → mensajes para el modelo.
 * history: [{ role: 'teacher', reply, correction, new_vocab, suggestions, topic }
 *          | { role: 'learner', text } | { role: 'control', text }]   (control = instrucción de la app)
 */
export function buildMessages(history) {
  const out = [{ role: 'user', content: OPENER }];
  for (const entry of history) {
    const msg = entry.role === 'teacher'
      ? {
        role: 'assistant',
        content: JSON.stringify({
          reply: entry.reply,
          correction: entry.correction,
          new_vocab: entry.new_vocab,
          suggestions: entry.suggestions || [],
          topic: entry.topic || '',
        }),
      }
      : { role: 'user', content: entry.text };
    const prev = out[out.length - 1];
    // Si un envío falló y el alumno volvió a hablar, se fusionan los turnos seguidos del mismo rol.
    if (prev.role === msg.role) prev.content += `\n\n${msg.content}`;
    else out.push(msg);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Validación de la respuesta                                          */
/* ------------------------------------------------------------------ */

export class TeacherFormatError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TeacherFormatError';
  }
}

const NONE = Object.freeze({ severity: 'none', category: 'none', original: '', improved: '', explanation: '', pattern: '' });
const UNKNOWN = Object.freeze({ ...NONE, severity: 'unknown' });

const SEVERITY = {
  none: 'none', ok: 'none', correct: 'none', good: 'none', fine: 'none',
  minor: 'minor', small: 'minor', low: 'minor', medium: 'minor', moderate: 'minor',
  major: 'major', high: 'major', important: 'major', error: 'major', critical: 'major', severe: 'major',
};
const CATEGORIES = ['grammar', 'vocabulary', 'naturalness'];

const str = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const clip = (s, max) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/** Limpia el texto que va a leer la voz: sin markdown, emojis ni espacios raros. */
function cleanSpoken(text) {
  return str(text)
    .replace(/[*_#`~>|]/g, '')
    .replace(/\p{Extended_Pictographic}️?/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractJson(text) {
  let t = str(text).replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  try { return JSON.parse(t); } catch { /* sigue */ }
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start >= 0 && end > start) {
    t = t.slice(start, end + 1);
    try { return JSON.parse(t); } catch { /* sigue */ }
    try { return JSON.parse(t.replace(/,\s*([}\]])/g, '$1')); } catch { /* sigue */ }
  }
  throw new TeacherFormatError('La respuesta no es JSON válido');
}

function normalizeCorrection(raw, learnerText) {
  if (!learnerText) return { ...NONE }; // saludo inicial: no hay nada que corregir
  if (!raw || typeof raw !== 'object') return { ...UNKNOWN };

  let severity = SEVERITY[str(raw.severity).toLowerCase()] || 'unknown';
  const original = clip(str(raw.original), 300);
  const improved = clip(str(raw.improved), 300);
  const explanation = clip(str(raw.explanation), 400);
  const category = CATEGORIES.includes(str(raw.category).toLowerCase()) ? str(raw.category).toLowerCase() : '';
  const pattern = clip(str(raw.pattern), 60);

  if (severity === 'unknown' && improved && !sameIgnoringPunctuation(original || learnerText, improved)) severity = 'minor';
  if (severity === 'unknown') return { ...UNKNOWN };

  // Si la "corrección" solo cambia puntuación o mayúsculas, no es un error (viene de voz).
  if (severity !== 'none' && (!improved || sameIgnoringPunctuation(original || learnerText, improved))) {
    return { ...NONE };
  }
  if (severity === 'none') return { ...NONE, explanation: clip(explanation, 80) };

  return {
    severity,
    category: category || 'grammar',
    original: original || clip(learnerText, 300),
    improved,
    explanation,
    pattern,
  };
}

function normalizeVocab(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((v) => ({ term: clip(str(v?.term ?? v?.word), 60), meaning: clip(str(v?.meaning ?? v?.translation), 120) }))
    .filter((v) => v.term)
    .slice(0, 3);
}

/** Valida y normaliza la respuesta del modelo. Lanza TeacherFormatError si no hay "reply" utilizable. */
export function parseTeacherReply(text, learnerText = '') {
  const obj = extractJson(text);
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new TeacherFormatError('Se esperaba un objeto JSON');
  const reply = cleanSpoken(obj.reply ?? obj.response ?? obj.message);
  if (!reply) throw new TeacherFormatError('Falta "reply"');
  return {
    reply: clip(reply, 600),
    correction: normalizeCorrection(obj.correction, learnerText),
    new_vocab: normalizeVocab(obj.new_vocab ?? obj.vocab),
    suggestions: normalizeSuggestions(obj.suggestions),
    topic: clip(cleanSpoken(obj.topic), 32),
  };
}

function normalizeSuggestions(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((s) => clip(cleanSpoken(typeof s === 'string' ? s : s?.text), 140)).filter(Boolean).slice(0, 3);
}

/** Último recurso: rescatar al menos lo que dice el profesor para no cortar la conversación. */
function salvageReply(text) {
  const raw = str(text);
  const m = raw.match(/"reply"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  let reply = '';
  if (m) {
    try { reply = JSON.parse(`"${m[1]}"`); } catch { reply = m[1]; }
  } else if (!raw.includes('{') && /[a-z]/i.test(raw)) {
    reply = raw; // texto plano en vez de JSON
  }
  reply = cleanSpoken(reply);
  return reply ? { reply: clip(reply, 600), correction: { ...UNKNOWN }, new_vocab: [], suggestions: [], topic: '' } : null;
}

/* ------------------------------------------------------------------ */
/* Turno del profesor                                                  */
/* ------------------------------------------------------------------ */

/**
 * Pide al modelo el siguiente turno del profesor.
 * Devuelve { reply, correction, new_vocab }. La corrección es sobre el último mensaje del alumno.
 */
export async function askTeacher(client, { settings, topic, history, usedVocab = [], signal, onRetry }) {
  const corrections = history.filter((e) => e.role === 'learner' && e.correction).map((e) => e.correction);
  const system = buildSystemPrompt({
    level: settings.level,
    correctionLang: settings.correctionLang,
    topic,
    hint: performanceHint(corrections),
    usedVocab: usedVocab.slice(-20),
  });
  const messages = buildMessages(history);
  const last = history[history.length - 1];
  const learnerText = last?.role === 'learner' ? last.text : '';

  for (let attempt = 0; attempt < 2; attempt++) {
    let text;
    try {
      ({ text } = await client.complete({
        system,
        messages,
        schema: TEACHER_SCHEMA,
        temperature: attempt === 0 ? 0.85 : 0.4,
        maxTokens: 1024,
        signal,
        onRetry,
      }));
    } catch (err) {
      if (err instanceof LLMError && err.kind === 'empty' && attempt === 0) continue;
      throw err;
    }
    try {
      return parseTeacherReply(text, learnerText);
    } catch (err) {
      console.warn('[teacher] Respuesta no válida del modelo:', err.message, text);
      // Si al menos podemos rescatar lo que dice, seguimos sin gastar otra petición.
      const salvaged = salvageReply(text);
      if (salvaged) return salvaged;
    }
  }
  throw new LLMError('format', 'El modelo devolvió una respuesta que no se pudo interpretar. Vuelve a intentarlo.');
}
