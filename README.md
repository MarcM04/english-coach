# English Coach

Profesor personal de inglés conversacional: 10 minutos al día hablando con voz, con correcciones en pantalla.
Por defecto es una **charla libre**: Alex va sacando temas variados y puedes cambiar de tema cuando quieras
(diciéndolo o con el botón **Tema**); también hay situaciones concretas (entrevista, reunión, restaurante…).
PWA 100 % frontend (HTML/CSS/JS sin dependencias ni compilación). Usa la API gratuita de Google Gemini.

## 1. Consigue tu clave gratuita de Gemini

1. Entra en [Google AI Studio → API keys](https://aistudio.google.com/apikey) con tu cuenta de Google.
2. Pulsa **Create API key** y cópiala.
3. Abre la app → **Ajustes** → pega la clave → **Guardar y comprobar**.

La clave se guarda solo en el `localStorage` de tu navegador; nunca va en el código ni en el repositorio.

**Límites de la capa gratuita.** Cambian a menudo; consúltalos en
[ai.google.dev/gemini-api/docs/rate-limits](https://ai.google.dev/gemini-api/docs/rate-limits)
o en AI Studio. Cada mensaje tuyo es **una** petición (respuesta + corrección van juntas).
El modelo por defecto, `gemini-flash-lite-latest`, es el que más peticiones diarias permite; los modelos
Flash normales dan muy pocas al día en la capa gratuita. Si llegas al límite por minuto, la app espera y
reintenta sola; si agotas el diario, te lo dice y puedes cambiar de modelo en Ajustes.

> En la capa gratuita Google puede usar lo que envías para mejorar sus productos: no compartas datos sensibles.

**¿Error 402?** Tu clave pertenece a un proyecto con facturación de prepago y el saldo está a 0. Crea la clave en
un proyecto **sin facturación** (capa gratuita): en AI Studio → *Create API key* → *Create API key in new project*.
"Guardar y comprobar" en Ajustes hace una respuesta de prueba y te avisa si pasa esto.

## 2. Ejecutar en local

Los módulos ES no funcionan abriendo el archivo directamente: hace falta un servidor estático.

```powershell
python -m http.server 8080
```

o, con Node:

```powershell
npx serve .
```

Abre <http://localhost:8080>. El micrófono funciona en `localhost`; para probar desde el móvil hace falta HTTPS (despliega).

## 3. Desplegar gratis (HTTPS)

**GitHub Pages**
1. Sube esta carpeta a un repositorio de GitHub.
2. *Settings → Pages → Build and deployment*: **Deploy from a branch**, rama `main`, carpeta `/ (root)`.
3. En un minuto estará en `https://TU_USUARIO.github.io/NOMBRE_REPO/`.

**Netlify**
- Arrastra la carpeta a <https://app.netlify.com/drop>, o conecta el repositorio (sin comando de build; directorio de publicación: `.`).

**Instalar en el móvil:** en Chrome Android, menú ⋮ → *Instalar aplicación*. En iPhone, Safari → Compartir → *Añadir a pantalla de inicio*.

**Al publicar cambios** sube `VERSION` en `sw.js` para que los móviles descarten la caché antigua.

## Compatibilidad de voz

| Navegador | Hablar (reconocimiento) | Voz del profesor |
|---|---|---|
| Chrome / Edge (Android, escritorio) | ✅ | ✅ |
| Safari iOS / iPadOS | ⚠️ poco fiable: usa el dictado del teclado si falla | ✅ |
| Firefox | ❌ (puedes escribir) | ✅ |

Siempre puedes escribir o corregir la transcripción antes de enviarla. Atajos en escritorio: **Espacio** = micro, **Enter** = enviar.

## Estructura

```
index.html            pantallas (inicio, sesión, ajustes, resumen)
css/app.css           estilos (mobile-first, oscuro/claro)
js/llm.js             ← ÚNICO archivo que conoce el proveedor (Gemini)
js/teacher.js         prompt del profesor, esquema JSON y validación
js/speech.js          voz a texto y texto a voz
js/storage.js         ajustes, clave e historial en localStorage
js/topics.js          temas y roleplays
js/views/*.js         lógica de cada pantalla
sw.js, manifest.webmanifest, icons/   PWA
```

### Cambiar de proveedor (Groq, Claude, Ollama…)

Reescribe solo `js/llm.js` respetando su interfaz (documentada al principio del archivo):
`createClient({ apiKey, model })` → `{ complete({ system, messages, schema, temperature, maxTokens, signal, onRetry }), listModels() }`
y errores `LLMError` con `kind` (`rate_limit`, `quota_daily`, `auth`…). El resto de la app no cambia.
