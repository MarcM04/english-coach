/**
 * llm.js — Capa de abstracción del proveedor del modelo de lenguaje.
 *
 * Es el ÚNICO archivo que conoce la API concreta (hoy: Google Gemini, capa gratuita).
 * Para cambiar a Groq, Claude, Ollama local, etc., reescribe este módulo
 * manteniendo esta interfaz; el resto de la app no necesita cambios.
 *
 *   PROVIDER = { id, name, keyUrl, limitsUrl, defaultModel, suggestedModels: [{ id, note }] }
 *
 *   createClient({ apiKey, model, onRequest? }) → client
 *     client.model                       → id del modelo efectivo
 *     client.complete(options)           → Promise<{ text, truncated }>
 *         options.system       string    instrucciones de sistema
 *         options.messages     [{ role: 'user' | 'assistant', content: string }]
 *         options.schema       objeto tipo JSON Schema (opcional) → fuerza salida JSON
 *         options.temperature  number
 *         options.maxTokens    number
 *         options.signal       AbortSignal (cancelar)
 *         options.onRetry      ({ attempt, waitMs, error }) => void   (aviso de reintento automático)
 *     client.listModels()               → Promise<string[]>  (sirve también para validar la clave)
 *
 *   LLMError { kind, message, status, retryAfterMs, detail, retryable }
 *     kind: 'auth' | 'billing' | 'rate_limit' | 'quota_daily' | 'model' | 'region' | 'overloaded' | 'server'
 *         | 'network' | 'timeout' | 'bad_request' | 'blocked' | 'empty' | 'aborted' | 'unknown'
 *     Los mensajes están en español y se pueden mostrar tal cual al usuario.
 */

export const PROVIDER = Object.freeze({
  id: 'gemini',
  name: 'Google Gemini',
  keyUrl: 'https://aistudio.google.com/apikey',
  limitsUrl: 'https://ai.google.dev/gemini-api/docs/rate-limits',
  // Alias que Google mantiene apuntando al Flash-Lite más reciente: rápido y con la mayor cuota gratuita.
  defaultModel: 'gemini-flash-lite-latest',
  suggestedModels: [
    { id: 'gemini-flash-lite-latest', note: 'Recomendado: rápido y con la mayor cuota gratuita diaria.' },
    { id: 'gemini-flash-latest', note: 'Algo mejor calidad, pero la capa gratuita permite muy pocas peticiones al día.' },
    { id: 'gemini-3.5-flash-lite', note: 'Versión fija de Flash-Lite (no cambia sola).' },
    { id: 'gemini-2.5-flash-lite', note: 'Generación anterior; útil si las demás fallan.' },
  ],
});

export class LLMError extends Error {
  constructor(kind, message, { status = 0, retryAfterMs = 0, detail = '' } = {}) {
    super(message);
    this.name = 'LLMError';
    this.kind = kind;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.detail = detail;
  }

  get retryable() {
    return ['rate_limit', 'overloaded', 'server', 'network', 'timeout'].includes(this.kind);
  }
}

/* ------------------------------------------------------------------ */
/* Política de reintentos (independiente del proveedor)                */
/* ------------------------------------------------------------------ */

const RETRY = {
  maxRetries: 2,          // como mucho 3 intentos en total
  maxWaitMs: 65_000,      // si Google pide esperar más de esto, se lo decimos al usuario
  defaultRateWaitMs: 20_000,
  backoffMs: [2_500, 6_000],
};

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new LLMError('aborted', 'Petición cancelada.'));
    const onAbort = () => {
      clearTimeout(timer);
      reject(new LLMError('aborted', 'Petición cancelada.'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function withRetry(run, { signal, onRetry } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (err) {
      const canRetry =
        err instanceof LLMError && err.retryable && attempt < RETRY.maxRetries && !signal?.aborted &&
        !(err.kind === 'network' && navigator.onLine === false);
      if (!canRetry) throw err;

      let waitMs;
      if (err.kind === 'rate_limit') {
        if (err.retryAfterMs > RETRY.maxWaitMs) throw err;
        waitMs = Math.max(err.retryAfterMs || RETRY.defaultRateWaitMs, 2_000) + 500;
      } else {
        waitMs = err.retryAfterMs || RETRY.backoffMs[attempt] || 6_000;
      }
      onRetry?.({ attempt: attempt + 1, waitMs, error: err });
      await sleep(waitMs, signal);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Cliente público                                                     */
/* ------------------------------------------------------------------ */

export function createClient({ apiKey, model, onRequest } = {}) {
  const key = String(apiKey || '').trim();
  const modelId = normalizeModel(model);
  return {
    provider: PROVIDER,
    model: modelId,
    complete: (options = {}) =>
      withRetry(() => geminiGenerate({ apiKey: key, model: modelId, onRequest, ...options }), options),
    listModels: () => geminiListModels(key),
  };
}

function normalizeModel(model) {
  return String(model || '').trim().replace(/^models\//, '') || PROVIDER.defaultModel;
}

/* ------------------------------------------------------------------ */
/* Implementación Gemini (REST v1beta)                                 */
/* ------------------------------------------------------------------ */

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const COMPAT_KEY = 'ec.llm.compat';
const TIMEOUT_MS = 30_000;

function checkKey(apiKey) {
  if (!apiKey) throw new LLMError('auth', 'Falta la clave de API de Gemini. Añádela en Ajustes.');
  if (/[^\x21-\x7E]/.test(apiKey)) {
    throw new LLMError('auth', 'La clave de API contiene caracteres no válidos. Vuelve a copiarla desde Google AI Studio.');
  }
}

async function request(url, { apiKey, body, signal }) {
  checkKey(apiKey);
  const ctrl = new AbortController();
  const forwardAbort = () => ctrl.abort();
  signal?.addEventListener('abort', forwardAbort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, TIMEOUT_MS);

  let res;
  try {
    res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: {
        'x-goog-api-key': apiKey, // en cabecera, no en la URL, para que no quede en logs
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
  } catch {
    if (signal?.aborted) throw new LLMError('aborted', 'Petición cancelada.');
    if (timedOut) throw new LLMError('timeout', 'Gemini está tardando demasiado en responder.');
    throw new LLMError(
      'network',
      navigator.onLine === false ? 'Sin conexión a internet.' : 'No se pudo conectar con Gemini. Revisa tu conexión.',
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forwardAbort);
  }

  let data = null;
  try { data = await res.json(); } catch { /* cuerpo vacío o no JSON */ }
  if (!res.ok) throw geminiError(res.status, data, res.headers);
  return data;
}

function geminiError(status, data, headers) {
  const e = data?.error || {};
  const msg = String(e.message || '');
  const details = Array.isArray(e.details) ? e.details : [];
  const find = (type) => details.find((d) => String(d['@type'] || '').endsWith(type));
  const reason = find('ErrorInfo')?.reason || '';
  const opts = { status, detail: msg };

  if (status === 402) {
    // Proyecto con facturación de prepago y saldo agotado: no tiene sentido reintentar.
    return new LLMError('billing',
      'Tu clave es de un proyecto de Google con facturación de prepago y el saldo está a 0 (error 402). ' +
      'Crea una clave en un proyecto SIN facturación (capa gratuita) en Google AI Studio y pégala en Ajustes.', opts);
  }
  if (status === 429) {
    const delay = find('RetryInfo')?.retryDelay || headers?.get?.('retry-after');
    const retryAfterMs = delay ? Math.ceil(parseFloat(delay) * 1000) || 0 : 0;
    const violations = find('QuotaFailure')?.violations || [];
    const ids = violations.map((v) => `${v.quotaId || ''} ${v.quotaMetric || ''}`).join(' ');
    if (violations.some((v) => String(v.quotaValue) === '0')) {
      return new LLMError('quota_daily',
        'Este modelo no tiene cuota en la capa gratuita. Elige otro en Ajustes (recomendado: gemini-flash-lite-latest).', opts);
    }
    if (/PerDay/i.test(ids)) {
      return new LLMError('quota_daily',
        'Has agotado la cuota gratuita diaria de este modelo. Se renueva cada día; mientras tanto puedes elegir otro modelo en Ajustes.', opts);
    }
    return new LLMError('rate_limit',
      'Has llegado al límite de peticiones por minuto de la capa gratuita. Espera unos segundos.', { ...opts, retryAfterMs });
  }
  if (reason === 'API_KEY_INVALID' || /api key not valid|api_key_invalid/i.test(msg)) {
    return new LLMError('auth', 'La clave de API no es válida. Revísala en Ajustes.', opts);
  }
  if (/location is not supported/i.test(msg)) {
    return new LLMError('region', 'La API de Gemini no está disponible desde tu ubicación.', opts);
  }
  if (status === 401 || status === 403) {
    return new LLMError('auth',
      'Google ha rechazado la clave (permiso denegado). Revísala o crea una nueva en Google AI Studio.', opts);
  }
  if (status === 404) {
    return new LLMError('model', 'Ese modelo no existe o no está disponible con tu clave. Cámbialo en Ajustes.', opts);
  }
  if (status === 400) {
    return new LLMError('bad_request', `Gemini rechazó la petición: ${msg.slice(0, 160) || 'petición no válida'}.`, opts);
  }
  if (status === 503 || status === 504 || status === 499) {
    return new LLMError('overloaded', 'Gemini está saturado en este momento.', opts);
  }
  if (status >= 500) return new LLMError('server', 'Error temporal en el servidor de Gemini.', opts);
  return new LLMError('unknown', `Error inesperado de Gemini (${status}).`, opts);
}

/* Compatibilidad por modelo: algunos no aceptan thinkingConfig o responseSchema.
   Si un modelo los rechaza, se reintenta sin ellos y se recuerda para la próxima vez. */
function getCompat(model) {
  try { return JSON.parse(localStorage.getItem(COMPAT_KEY) || '{}')[model] || {}; } catch { return {}; }
}

function saveCompat(model, compat) {
  try {
    const all = JSON.parse(localStorage.getItem(COMPAT_KEY) || '{}');
    all[model] = compat;
    localStorage.setItem(COMPAT_KEY, JSON.stringify(all));
  } catch { /* no crítico */ }
}

function thinkingConfigFor(model, compat) {
  if (compat.noThinking || /gemma|gemini-1\.|gemini-2\.0/i.test(model)) return null;
  if (/gemini-2\.5-flash/i.test(model)) return { thinkingBudget: 0 }; // sin razonamiento: respuestas más rápidas
  if (/gemini-2\.5-pro/i.test(model)) return { thinkingBudget: 128 };
  return { thinkingLevel: compat.thinkingLevel || 'minimal' };        // Gemini 3+ y alias *-latest
}

function degrade(compat, detail) {
  if (/thinking/i.test(detail) && !compat.noThinking) {
    // 'minimal' no existe en todos los modelos: se prueba 'low' y, si tampoco, sin thinkingConfig.
    return compat.thinkingLevel ? { ...compat, noThinking: true } : { ...compat, thinkingLevel: 'low' };
  }
  if (/schema|property|enum/i.test(detail) && !compat.noSchema) return { ...compat, noSchema: true };
  if (!compat.noThinking) return { ...compat, noThinking: true };
  if (!compat.noSchema) return { ...compat, noSchema: true };
  return null;
}

/** Convierte un esquema estilo JSON Schema al formato responseSchema de Gemini. */
function toGeminiSchema(s) {
  const out = { type: String(s.type).toUpperCase() };
  if (s.description) out.description = s.description;
  if (s.enum) out.enum = s.enum;
  if (s.properties) {
    out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toGeminiSchema(v)]));
    out.propertyOrdering = Object.keys(s.properties);
  }
  if (s.required) out.required = s.required;
  if (s.items) out.items = toGeminiSchema(s.items);
  return out;
}

function buildBody({ system, messages, schema, temperature, maxTokens }, model, compat) {
  const generationConfig = {
    temperature: temperature ?? 0.8,
    maxOutputTokens: Math.max(maxTokens || 1024, 1024),
  };
  if (schema) {
    generationConfig.responseMimeType = 'application/json';
    if (!compat.noSchema) generationConfig.responseSchema = toGeminiSchema(schema);
  }
  const thinking = thinkingConfigFor(model, compat);
  if (thinking) generationConfig.thinkingConfig = thinking;

  const body = {
    contents: (messages || []).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content ?? '') }],
    })),
    generationConfig,
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  return body;
}

function readText(data) {
  const cand = data?.candidates?.[0];
  if (!cand) {
    if (data?.promptFeedback?.blockReason) {
      throw new LLMError('blocked', 'Gemini bloqueó el mensaje por sus filtros de seguridad. Prueba a decirlo de otra forma.');
    }
    throw new LLMError('empty', 'Gemini devolvió una respuesta vacía.');
  }
  const text = (cand.content?.parts || [])
    .filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text)
    .join('');
  if (!text.trim()) {
    if (['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION'].includes(cand.finishReason)) {
      throw new LLMError('blocked', 'Gemini bloqueó la respuesta por sus filtros de seguridad. Prueba a decirlo de otra forma.');
    }
    throw new LLMError('empty', 'Gemini devolvió una respuesta vacía.');
  }
  return { text, truncated: cand.finishReason === 'MAX_TOKENS' };
}

async function geminiGenerate({ apiKey, model, onRequest, signal, ...opts }) {
  let compat = getCompat(model);
  let changed = false;
  for (let i = 0; i < 4; i++) {
    const body = buildBody(opts, model, compat);
    try {
      onRequest?.();
      const data = await request(`${BASE}/models/${encodeURIComponent(model)}:generateContent`, { apiKey, body, signal });
      if (changed) saveCompat(model, compat);
      return readText(data);
    } catch (err) {
      if (!(err instanceof LLMError) || err.kind !== 'bad_request') throw err;
      const next = degrade(compat, err.detail);
      if (!next) throw err;
      console.info('[llm] Reintentando en modo compatible', next, err.detail);
      compat = next;
      changed = true;
    }
  }
  throw new LLMError('bad_request', 'Gemini rechazó la petición.');
}

async function geminiListModels(apiKey) {
  const data = await request(`${BASE}/models?pageSize=200`, { apiKey });
  return (data?.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => String(m.name || '').replace(/^models\//, ''))
    .filter((name) => /gemini/i.test(name))
    .sort();
}
