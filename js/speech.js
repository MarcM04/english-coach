/**
 * speech.js — Voz a texto (Web Speech API) y texto a voz (speechSynthesis).
 */

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const ua = navigator.userAgent || '';

export const platform = {
  isIOS: /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  isAndroid: /Android/i.test(ua),
};

export const support = {
  stt: Boolean(SR),
  tts: 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window,
};

/* ------------------------------------------------------------------ */
/* Reconocimiento de voz                                               */
/* ------------------------------------------------------------------ */

const STT_ERRORS = {
  'not-allowed':
    'Permiso de micrófono denegado. Actívalo en los permisos del navegador (icono junto a la dirección web → Micrófono → Permitir) y vuelve a intentarlo. Mientras, puedes escribir.',
  'service-not-allowed':
    'El navegador no permite el reconocimiento de voz aquí. Prueba con Chrome o Edge, o escribe tu respuesta.',
  'audio-capture':
    'No se detecta ningún micrófono. Comprueba que esté conectado y que ninguna otra app lo esté usando.',
  network:
    'El reconocimiento de voz necesita internet y ha fallado la conexión. Inténtalo de nuevo o escribe tu respuesta.',
  'language-not-supported': 'Tu navegador no admite reconocimiento de voz en inglés (en-US). Escribe tu respuesta.',
  unsupported: 'Tu navegador no admite reconocimiento de voz. Escribe tu respuesta (o usa Chrome o Edge).',
  loop: 'El reconocimiento de voz se corta continuamente. Vuelve a intentarlo o escribe tu respuesta.',
  'no-audio':
    'El micro se ha quedado sin recibir audio. Vuelve a tocarlo; si se repite, cierra otras apps que usen el micro (o desconecta los auriculares Bluetooth) o escribe tu respuesta.',
};

/* Tiempos del vigilante de escucha (ms). */
const GAP_AFTER_TTS = platform.isAndroid ? 700 : platform.isIOS ? 300 : 250; // silencio antes de abrir el micro
const RESPAWN_DELAY = platform.isAndroid ? 250 : 120;  // entre un tramo de escucha y el siguiente
const NO_AUDIO_MS = 4000;      // el micro no empieza a captar
const STUCK_SPEECH_MS = 6000;  // detecta voz pero no devuelve texto
const IDLE_MS = platform.isAndroid ? 12000 : 25000; // tramo sin ningún evento (Android corta solo antes)

export function sttErrorMessage(code) {
  return STT_ERRORS[code] || `El reconocimiento de voz ha fallado (${code}). Puedes escribir tu respuesta.`;
}

export async function micPermissionState() {
  try {
    const status = await navigator.permissions.query({ name: 'microphone' });
    return status.state; // granted | denied | prompt
  } catch {
    return 'unknown';
  }
}

const join = (...parts) => parts.map((p) => String(p || '').trim()).filter(Boolean).join(' ');

let audioEventsSeen = false; // este navegador avisa con 'audiostart' cuando el micro empieza a captar

/**
 * Pulsar para hablar / pulsar para terminar.
 * El navegador corta la escucha tras una pausa (sobre todo en Android y Safari):
 * mientras el usuario no pulse "parar", se reabre sola y se acumula el texto.
 *
 * Estados (onState): 'listening' (abriendo el micro) → 'ready' (ya capta audio),
 * 'recovering' (se había quedado sordo y se está reabriendo) e 'idle'.
 * Un vigilante reabre la escucha si el micro queda "encendido" pero sin audio
 * (pasa en Android justo después de que suene la voz del profesor).
 */
export class Recognizer {
  constructor({ lang = 'en-US', onUpdate, onState, onError } = {}) {
    this.lang = lang;
    this.onUpdate = onUpdate;
    this.onState = onState;
    this.onError = onError;
    this.rec = null;
    this.wanted = false;
    this.ready = false;
    this.committed = '';
    this.current = '';
    this.interim = '';
    this.fatal = null;
    this.restarts = [];
    this.stalls = 0;
    this.waiters = [];
    this.spawnTimer = null;
    this.watchTimer = null;
  }

  get listening() {
    return this.wanted || Boolean(this.rec);
  }

  get text() {
    return join(this.committed, this.current, this.interim);
  }

  /**
   * Empieza a escuchar; `prefix` es el texto que ya había (se añade lo nuevo detrás).
   * `delay`: espera antes de abrir el micro (p. ej. para que el altavoz suelte el audio).
   */
  start(prefix = '', { delay = 0 } = {}) {
    if (!SR) {
      this.onError?.('unsupported', sttErrorMessage('unsupported'));
      return false;
    }
    if (this.listening) return true;
    this.wanted = true;
    this.ready = false;
    this.committed = String(prefix || '').trim();
    this.current = '';
    this.interim = '';
    this.fatal = null;
    this.restarts = [];
    this.stalls = 0;
    this.onState?.('listening');
    if (delay > 0) this.schedule(delay);
    else this.spawn(); // sin espera: dentro del toque del usuario (Safari lo prefiere)
    return this.listening;
  }

  schedule(delay) {
    clearTimeout(this.spawnTimer);
    this.spawnTimer = setTimeout(() => {
      this.spawnTimer = null;
      if (this.wanted && !this.rec) this.spawn();
    }, delay);
  }

  markReady() {
    if (this.ready || !this.wanted) return;
    this.ready = true;
    this.onState?.('ready');
  }

  spawn() {
    const rec = new SR();
    rec.lang = this.lang;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    // En Android el modo continuo duplica resultados: allí se usan tramos cortos que se reabren solos.
    rec.continuous = !platform.isAndroid;

    const now = Date.now();
    const session = { born: now, last: now, audio: false, speechAt: 0 };
    const mine = () => this.rec === rec;
    const touch = () => { session.last = Date.now(); };

    rec.onstart = () => {
      if (!mine()) return;
      touch();
      if (!audioEventsSeen) this.markReady(); // navegadores que no avisan de 'audiostart'
    };
    rec.onaudiostart = () => {
      if (!mine()) return;
      touch();
      audioEventsSeen = true;
      session.audio = true;
      this.markReady();
    };
    rec.onsoundstart = rec.onspeechstart = () => {
      if (!mine()) return;
      touch();
      if (!session.speechAt) session.speechAt = Date.now();
    };
    rec.onnomatch = () => { if (mine()) touch(); };

    rec.onresult = (event) => {
      if (this.rec !== rec) return;
      touch();
      session.audio = true;
      session.speechAt = 0;
      this.stalls = 0;
      this.markReady();
      let finalText = '';
      let interimText = '';
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0]?.transcript || '';
        if (result.isFinal) finalText = join(finalText, transcript);
        else interimText = join(interimText, transcript);
      }
      this.current = finalText;
      this.interim = interimText;
      this.onUpdate?.(this.text);
    };

    rec.onerror = (event) => {
      if (this.rec !== rec) return;
      if (event.error === 'no-speech' || event.error === 'aborted') return; // se reabre sola si seguimos escuchando
      this.fatal = event.error;
    };

    rec.onend = () => {
      if (this.rec !== rec) return;
      this.stopWatch();
      this.rec = null;
      this.committed = this.text; // consolida también lo provisional: algunos navegadores no lo finalizan
      this.current = '';
      this.interim = '';

      if (this.fatal) {
        const code = this.fatal;
        this.fatal = null;
        this.finish();
        this.onError?.(code, sttErrorMessage(code));
        return;
      }
      if (this.wanted) {
        const now = Date.now();
        this.restarts = this.restarts.filter((t) => now - t < 4000);
        this.restarts.push(now);
        if (this.restarts.length > 4) {
          this.finish();
          this.onError?.('loop', sttErrorMessage('loop'));
          return;
        }
        this.schedule(RESPAWN_DELAY);
        return;
      }
      this.finish();
    };

    this.rec = rec;
    try {
      rec.start();
    } catch (err) {
      this.rec = null;
      this.finish();
      this.onError?.('start', `No se pudo activar el micrófono (${err.message}). Puedes escribir tu respuesta.`);
      return;
    }
    this.watch(rec, session);
  }

  /** Vigila el tramo de escucha: si el micro no capta o se atasca, lo reabre. */
  watch(rec, session) {
    this.stopWatch();
    this.watchTimer = setInterval(() => {
      if (this.rec !== rec || !this.wanted) {
        this.stopWatch();
        return;
      }
      const now = Date.now();
      if (audioEventsSeen && !session.audio && now - session.born > NO_AUDIO_MS) this.stall('no-audio');
      else if (session.speechAt && now - session.speechAt > STUCK_SPEECH_MS) this.stall('stuck');
      else if (now - session.last > IDLE_MS) this.stall('idle');
    }, 500);
  }

  stopWatch() {
    clearInterval(this.watchTimer);
    this.watchTimer = null;
  }

  /** Descarta el tramo atascado (conservando lo ya reconocido) y abre otro. */
  stall(reason) {
    const rec = this.rec;
    this.stopWatch();
    this.rec = null;
    try { rec?.abort(); } catch { /* nada */ }
    this.committed = this.text;
    this.current = '';
    this.interim = '';
    if (!this.wanted) {
      this.finish();
      return;
    }
    if (reason !== 'idle') {
      this.stalls++;
      if (this.stalls >= 3) {
        this.finish();
        this.onError?.('no-audio', sttErrorMessage('no-audio'));
        return;
      }
      this.ready = false;
      this.onState?.('recovering');
    }
    this.schedule(GAP_AFTER_TTS);
  }

  /** Deja de escuchar y devuelve (promesa) el texto final. */
  stop() {
    return new Promise((resolve) => {
      if (!this.listening) {
        resolve(this.text);
        return;
      }
      this.wanted = false;
      this.waiters.push(resolve);
      this.stopWatch();
      if (!this.rec) {
        this.finish();
        return;
      }
      try { this.rec.stop(); } catch { /* ya parado */ }
      // Safari a veces no dispara 'end': cerramos nosotros tras un margen.
      clearTimeout(this.stopTimer);
      this.stopTimer = setTimeout(() => {
        if (!this.rec) return;
        const rec = this.rec;
        this.rec = null;
        try { rec.abort(); } catch { /* nada */ }
        this.committed = this.text;
        this.current = '';
        this.interim = '';
        this.finish();
      }, 1500);
    });
  }

  /** Cancela sin esperar resultados. */
  abort() {
    this.wanted = false;
    const rec = this.rec;
    this.rec = null;
    try { rec?.abort(); } catch { /* nada */ }
    this.finish();
  }

  finish() {
    clearTimeout(this.stopTimer);
    clearTimeout(this.spawnTimer);
    this.spawnTimer = null;
    this.stopWatch();
    this.wanted = false;
    this.ready = false;
    const text = this.text;
    const waiters = this.waiters;
    this.waiters = [];
    this.onState?.('idle');
    waiters.forEach((resolve) => resolve(text));
  }
}

/* ------------------------------------------------------------------ */
/* Síntesis de voz                                                     */
/* ------------------------------------------------------------------ */

const isEnglish = (voice) => /^en([-_]|$)/i.test(voice.lang || '');

function voiceScore(voice) {
  let score = 0;
  const lang = (voice.lang || '').replace('_', '-').toLowerCase();
  if (lang === 'en-us') score += 4;
  else if (lang === 'en-gb') score += 3;
  else score += 1;
  if (/natural|neural|enhanced|premium|online/i.test(voice.name)) score += 3;
  if (/google|samantha|aria|jenny|ava|allison|guy|daniel|serena/i.test(voice.name)) score += 2;
  if (/compact|novelty|whisper|bells|bad news|jester|zarvox|trinoids|bubbles|albert|cellos|organ|boing|wobble/i.test(voice.name)) score -= 6;
  if (voice.default) score += 1;
  return score;
}

/** Trocea el texto por frases: Chrome corta las locuciones largas. */
function splitForSpeech(text, max = 180) {
  const sentences = String(text).match(/[^.!?]+[.!?]*["')\]]*\s*/g) || [String(text)];
  const chunks = [];
  let buffer = '';
  for (const sentence of sentences) {
    if ((buffer + sentence).length > max && buffer) {
      chunks.push(buffer.trim());
      buffer = '';
    }
    buffer += sentence;
  }
  if (buffer.trim()) chunks.push(buffer.trim());
  return chunks;
}

class Speaker {
  constructor() {
    this.supported = support.tts;
    this.voices = [];
    this.token = 0;
    this.pending = null;
    this.onVoices = null;
    if (this.supported) {
      this.loadVoices();
      speechSynthesis.addEventListener?.('voiceschanged', () => this.loadVoices());
    }
  }

  loadVoices() {
    try {
      this.voices = speechSynthesis.getVoices().filter(isEnglish);
    } catch {
      this.voices = [];
    }
    this.onVoices?.(this.voices);
  }

  englishVoices() {
    if (!this.voices.length && this.supported) this.loadVoices();
    return [...this.voices].sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
  }

  pickVoice(voiceURI) {
    if (voiceURI) {
      const chosen = this.voices.find((v) => v.voiceURI === voiceURI);
      if (chosen) return chosen;
    }
    return [...this.voices].sort((a, b) => voiceScore(b) - voiceScore(a))[0] || null;
  }

  /** En iOS la voz debe activarse desde un toque del usuario: llamar dentro de un 'click'. */
  unlock() {
    if (!this.supported || this.unlocked) return;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
      this.unlocked = true;
    } catch { /* nada */ }
  }

  get speaking() {
    return this.supported && Boolean(this.pending);
  }

  /** ms en silencio desde la última locución (0 si está hablando; Infinity si aún no ha hablado). */
  quietFor() {
    if (this.speaking) return 0;
    return this.lastSoundAt ? Date.now() - this.lastSoundAt : Infinity;
  }

  cancel() {
    this.token++;
    if (this.supported) {
      try { speechSynthesis.cancel(); } catch { /* nada */ }
    }
    this.pending?.();
  }

  /** Lee el texto. Resuelve true si terminó, false si se interrumpió. */
  speak(text, { voiceURI = '', rate = 1 } = {}) {
    if (!this.supported || !String(text || '').trim()) return Promise.resolve(false);
    this.cancel();
    const token = ++this.token;
    const voice = this.pickVoice(voiceURI);
    const chunks = splitForSpeech(text);

    return new Promise((resolve) => {
      let index = 0;
      let done = false;
      let watchdog = null;
      const finish = (ok) => {
        if (done) return;
        done = true;
        clearTimeout(watchdog);
        this.lastSoundAt = Date.now();
        if (this.pending === cancelThis) this.pending = null;
        resolve(ok);
      };
      const cancelThis = () => finish(false);
      this.pending = cancelThis;

      const next = () => {
        clearTimeout(watchdog);
        if (token !== this.token) return finish(false);
        if (index >= chunks.length) return finish(true);
        const utterance = new SpeechSynthesisUtterance(chunks[index++]);
        if (voice) {
          utterance.voice = voice;
          utterance.lang = voice.lang;
        } else {
          utterance.lang = 'en-US';
        }
        utterance.rate = rate;
        utterance.onend = next;
        utterance.onerror = (e) => {
          if (e.error === 'interrupted' || e.error === 'canceled') finish(false);
          else next();
        };
        this.current = utterance; // referencia viva: evita que Chrome la recoja y no dispare 'end'
        // Vigilante: algunos navegadores no disparan 'end' nunca.
        const words = utterance.text.split(/\s+/).length;
        watchdog = setTimeout(next, (words / (2.4 * rate)) * 1000 + 4000);
        speechSynthesis.speak(utterance);
      };
      // Pequeña pausa: hablar justo después de cancel() falla en algunos Chrome.
      setTimeout(next, 60);
    });
  }
}

export const speaker = new Speaker();

/**
 * Cuánto esperar antes de abrir el micro: justo después de que suene la voz,
 * Android (y a veces iOS) abre el micro "sordo". Llamar después de speaker.cancel().
 */
export function micDelay() {
  return Math.max(0, Math.round(GAP_AFTER_TTS - speaker.quietFor()));
}
