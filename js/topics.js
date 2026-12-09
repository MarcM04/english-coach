/**
 * topics.js — Modos de conversación.
 *
 *  - FREE_CHAT: charla libre (modo por defecto). Alex va sacando temas variados y se puede
 *    cambiar de tema en cualquier momento, hablando o con el botón "Tema".
 *  - ROLEPLAYS: situaciones concretas para practicar (entrevista, restaurante…).
 *  - FREE_TOPICS: ideas de temas para la charla libre (es = etiqueta, en = lo que recibe el modelo).
 */

export const FREE_CHAT = Object.freeze({
  id: 'free',
  kind: 'free',
  title: 'Charla libre',
  desc: 'Alex saca temas variados y podéis cambiar cuando quieras: díselo hablando o toca «Tema».',
});

export const FREE_TOPICS = [
  { es: 'Viajes', en: 'travel: best trips, dream destinations, travel mishaps' },
  { es: 'Comida', en: 'food: favourite dishes, cooking, restaurants, food from Spain' },
  { es: 'Tu trabajo', en: 'the learner\'s job: what they do, a typical day, colleagues' },
  { es: 'Series y pelis', en: 'TV series and films watched lately, recommendations' },
  { es: 'Música', en: 'music: what they listen to, concerts, songs with memories' },
  { es: 'Deporte', en: 'sport, exercise and staying active' },
  { es: 'Tecnología e IA', en: 'technology and AI in everyday life and at work' },
  { es: 'Tu ciudad', en: 'the learner\'s city or neighbourhood and what to do there' },
  { es: 'Infancia', en: 'childhood memories and how things have changed' },
  { es: 'Planes de futuro', en: 'plans and goals for the next few years' },
  { es: 'Fin de semana', en: 'weekend plans and how they like to relax' },
  { es: 'Libros y podcasts', en: 'books and podcasts' },
  { es: 'Redes sociales', en: 'social media, phones and screen time' },
  { es: 'Animales', en: 'pets and animals' },
  { es: 'Hábitos', en: 'daily habits and routines (morning person or night owl?)' },
  { es: 'Aprender cosas', en: 'learning new skills and hobbies' },
  { es: '¿Y si…?', en: 'fun hypotheticals: winning the lottery, superpowers, living abroad' },
  { es: 'Teletrabajo', en: 'remote work versus working at the office' },
  { es: 'Compras', en: 'shopping habits, online shopping, best and worst purchases' },
  { es: 'Fiestas y tradiciones', en: 'festivals, holidays and traditions in Spain and abroad' },
  { es: 'Naturaleza', en: 'nature: mountains or beach, hiking, the outdoors' },
  { es: 'Salud y descanso', en: 'sleep, health and wellbeing' },
  { es: 'Amigos', en: 'friendship and social life' },
  { es: 'Dinero', en: 'money habits: saving, spending, budgeting' },
  { es: 'Transporte', en: 'commuting and getting around the city' },
  { es: 'El tiempo', en: 'weather, seasons and climate' },
  { es: 'Curiosidades', en: 'interesting facts or news they heard recently' },
  { es: '¿Qué prefieres?', en: '"would you rather" dilemmas and quick opinion questions' },
  { es: 'Idiomas y culturas', en: 'learning languages and cultural differences' },
  { es: 'Ideas y proyectos', en: 'side projects, startups and business ideas' },
  { es: 'Coches y motos', en: 'cars, motorbikes and driving' },
  { es: 'Casa', en: 'home: where they live, decoration, dream house' },
];

export const ROLEPLAYS = [
  {
    id: 'job-interview', kind: 'roleplay',
    title: 'Entrevista de trabajo',
    desc: 'Te entrevistan para un puesto de tu sector en una empresa internacional.',
    brief: 'A job interview for a role in the learner\'s field at an international company. Ask typical interview questions one at a time: background, strengths, a problem they solved, teamwork, why this job.',
    teacher: 'the hiring manager (friendly but professional)', learner: 'the candidate',
  },
  {
    id: 'team-meeting', kind: 'roleplay',
    title: 'Reunión de equipo',
    desc: 'Das tu actualización semanal: en qué trabajas, qué te bloquea y próximos pasos.',
    brief: 'A weekly team sync. The learner gives a status update: what they are working on, blockers, next steps. Ask clarifying questions like a real team lead would.',
    teacher: 'the team lead running the meeting', learner: 'a team member',
  },
  {
    id: 'coffee-small-talk', kind: 'roleplay',
    title: 'Small talk con un compañero',
    desc: 'Charla informal en la máquina de café un lunes por la mañana.',
    brief: 'Casual small talk at the office coffee machine on a Monday morning: the weekend, plans, office news, light topics.',
    teacher: 'a friendly coworker from another team', learner: 'themselves',
  },
  {
    id: 'explain-project', kind: 'roleplay',
    title: 'Explica tu proyecto',
    desc: 'Un compañero nuevo quiere entender en qué consiste tu proyecto o tu trabajo.',
    brief: 'A new colleague asks the learner to explain their current project or work: the goal, who it is for, how it works and the main challenges. Ask curious follow-up questions.',
    teacher: 'a curious new colleague', learner: 'themselves',
  },
  {
    id: 'deadline', kind: 'roleplay',
    title: 'Negociar un plazo',
    desc: 'Necesitas más tiempo para una entrega y lo hablas con tu responsable.',
    brief: 'The learner needs more time for a deliverable and has to explain why to their manager and agree on a new plan. Push back a little, realistically.',
    teacher: 'the learner\'s manager', learner: 'themselves',
  },
  {
    id: 'networking', kind: 'roleplay',
    title: 'Evento de networking',
    desc: 'Conoces a alguien en una conferencia de tu sector.',
    brief: 'Meeting someone new at an industry conference: introductions, what each person does, interesting talks, and exchanging contacts.',
    teacher: 'a professional you just met at the coffee break', learner: 'themselves',
  },
  {
    id: 'restaurant', kind: 'roleplay',
    title: 'En un restaurante',
    desc: 'Pides la comida en el extranjero, preguntas por los platos y resuelves un imprevisto.',
    brief: 'Dinner at a restaurant abroad: recommending dishes, dietary needs, a small problem with the order, and paying.',
    teacher: 'the waiter', learner: 'a customer',
  },
  {
    id: 'travel-problem', kind: 'roleplay',
    title: 'Problema en el aeropuerto',
    desc: 'Tu maleta no ha llegado: lo explicas en el mostrador y buscáis una solución.',
    brief: 'At the airport lost-luggage desk: the learner\'s suitcase didn\'t arrive. They must explain what happened, describe the bag and arrange delivery.',
    teacher: 'the airline agent at the lost-luggage desk', learner: 'a traveller',
  },
  {
    id: 'hotel', kind: 'roleplay',
    title: 'Check-in en el hotel',
    desc: 'Llegas al hotel y hay un problema con tu reserva.',
    brief: 'Checking in at a hotel; there is a problem with the reservation (wrong dates or room type) and the learner has to sort it out politely.',
    teacher: 'the hotel receptionist', learner: 'a guest',
  },
];

function shuffled(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** n temas al azar para la charla libre, evitando los que se indiquen (por etiqueta). */
export function randomFreeTopics(n, exclude = []) {
  const skip = new Set(exclude.map((s) => s.toLowerCase()));
  return shuffled(FREE_TOPICS.filter((t) => !skip.has(t.es.toLowerCase()))).slice(0, n);
}

/** Crea la configuración de una sesión de charla libre con ideas de temas distintas cada vez. */
export function newFreeChat() {
  return { ...FREE_CHAT, seeds: randomFreeTopics(6) };
}
