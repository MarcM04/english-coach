/**
 * topics.js — Temas de conversación y roleplays.
 * (Banco inicial; en la Fase 2 se amplía y se evita repetir temas recientes.)
 *
 * Campos:
 *  - title / desc: lo que ve el usuario (español)
 *  - en / brief:  lo que recibe el profesor (inglés)
 *  - teacher / learner: papeles en los roleplays
 */

export const TOPICS = [
  {
    id: 'job-interview', kind: 'roleplay',
    title: 'Entrevista de trabajo',
    desc: 'Te entrevistan para un puesto de tu sector en una empresa internacional.',
    en: 'Job interview',
    brief: 'A job interview for a role in the learner\'s field at an international company. Ask typical interview questions one at a time: background, strengths, a problem they solved, teamwork, why this job.',
    teacher: 'the hiring manager (friendly but professional)', learner: 'the candidate',
  },
  {
    id: 'my-job', kind: 'topic',
    title: 'Tu trabajo y tu día a día',
    desc: 'Qué haces, cómo es un día normal y qué es lo que más (y menos) te gusta.',
    en: 'Your job and your daily routine',
    brief: 'What the learner does, what a typical workday looks like, what they enjoy and what they find hard.',
  },
  {
    id: 'team-meeting', kind: 'roleplay',
    title: 'Reunión de equipo',
    desc: 'Das tu actualización semanal: en qué trabajas, qué te bloquea y próximos pasos.',
    en: 'Team meeting',
    brief: 'A weekly team sync. The learner gives a status update: what they are working on, blockers, next steps. Ask clarifying questions like a real team lead would.',
    teacher: 'the team lead running the meeting', learner: 'a team member',
  },
  {
    id: 'weekend', kind: 'topic',
    title: 'Fin de semana y aficiones',
    desc: 'Qué hiciste, qué planes tienes y a qué dedicas tu tiempo libre.',
    en: 'Weekends and hobbies',
    brief: 'What the learner did last weekend or plans to do, and their hobbies and free time.',
  },
  {
    id: 'coffee-small-talk', kind: 'roleplay',
    title: 'Small talk con un compañero',
    desc: 'Charla informal en la máquina de café un lunes por la mañana.',
    en: 'Small talk at the coffee machine',
    brief: 'Casual small talk at the office coffee machine on a Monday morning: the weekend, plans, office news, light topics.',
    teacher: 'a friendly coworker from another team', learner: 'themselves',
  },
  {
    id: 'travel', kind: 'topic',
    title: 'Viajes y lugares',
    desc: 'Tu mejor viaje, el próximo que quieres hacer y cómo te gusta viajar.',
    en: 'Travel',
    brief: 'The learner\'s best trip, places they want to visit, and how they like to travel.',
  },
  {
    id: 'restaurant', kind: 'roleplay',
    title: 'En un restaurante',
    desc: 'Pides la comida en el extranjero, preguntas por los platos y resuelves un imprevisto.',
    en: 'Ordering at a restaurant',
    brief: 'Dinner at a restaurant abroad: recommending dishes, dietary needs, a small problem with the order, and paying.',
    teacher: 'the waiter', learner: 'a customer',
  },
  {
    id: 'tech-ai', kind: 'topic',
    title: 'Tecnología e IA en el trabajo',
    desc: 'Qué herramientas usas, cómo está cambiando tu trabajo y qué opinas.',
    en: 'Technology and AI at work',
    brief: 'Tools the learner uses, how technology and AI are changing their work, and their opinions about it.',
  },
  {
    id: 'explain-project', kind: 'roleplay',
    title: 'Explica tu proyecto',
    desc: 'Un compañero nuevo quiere entender en qué consiste tu proyecto o tu trabajo.',
    en: 'Explaining your project',
    brief: 'A new colleague asks the learner to explain their current project or work: the goal, who it is for, how it works and the main challenges. Ask curious follow-up questions.',
    teacher: 'a curious new colleague', learner: 'themselves',
  },
  {
    id: 'food', kind: 'topic',
    title: 'Comida y cocina',
    desc: 'Tus platos favoritos, si cocinas y la comida de tu país.',
    en: 'Food and cooking',
    brief: 'Favourite dishes, cooking habits, food from the learner\'s country and eating out.',
  },
  {
    id: 'travel-problem', kind: 'roleplay',
    title: 'Problema en el aeropuerto',
    desc: 'Tu maleta no ha llegado: lo explicas en el mostrador y buscáis una solución.',
    en: 'Lost luggage at the airport',
    brief: 'At the airport lost-luggage desk: the learner\'s suitcase didn\'t arrive. They must explain what happened, describe the bag and arrange delivery.',
    teacher: 'the airline agent at the lost-luggage desk', learner: 'a traveller',
  },
  {
    id: 'series-books', kind: 'topic',
    title: 'Series, películas y libros',
    desc: 'Qué estás viendo o leyendo y qué recomendarías.',
    en: 'Series, films and books',
    brief: 'What the learner is watching or reading, favourites, and recommendations.',
  },
  {
    id: 'deadline', kind: 'roleplay',
    title: 'Negociar un plazo',
    desc: 'Necesitas más tiempo para una entrega y lo hablas con tu responsable.',
    en: 'Negotiating a deadline',
    brief: 'The learner needs more time for a deliverable and has to explain why to their manager and agree on a new plan. Push back a little, realistically.',
    teacher: 'the learner\'s manager', learner: 'themselves',
  },
  {
    id: 'goals', kind: 'topic',
    title: 'Metas y aprendizaje',
    desc: 'Qué quieres conseguir este año, qué estás aprendiendo y por qué.',
    en: 'Goals and learning',
    brief: 'The learner\'s goals for this year, what they are learning, and why it matters to them.',
  },
  {
    id: 'hotel', kind: 'roleplay',
    title: 'Check-in en el hotel',
    desc: 'Llegas al hotel y hay un problema con tu reserva.',
    en: 'Hotel check-in',
    brief: 'Checking in at a hotel; there is a problem with the reservation (wrong dates or room type) and the learner has to sort it out politely.',
    teacher: 'the hotel receptionist', learner: 'a guest',
  },
  {
    id: 'city', kind: 'topic',
    title: 'Tu ciudad',
    desc: 'Dónde vives, qué recomendarías a un visitante y qué cambiarías.',
    en: 'Your city',
    brief: 'Where the learner lives, what they would recommend to a visitor, and what they would change about it.',
  },
  {
    id: 'networking', kind: 'roleplay',
    title: 'Evento de networking',
    desc: 'Conoces a alguien en una conferencia de tu sector.',
    en: 'Networking at a conference',
    brief: 'Meeting someone new at an industry conference: introductions, what each person does, interesting talks, and exchanging contacts.',
    teacher: 'a professional you just met at the coffee break', learner: 'themselves',
  },
];

export function topicById(id) {
  return TOPICS.find((t) => t.id === id) || null;
}

/** Tema del día: cambia cada día y alterna conversación y roleplay. */
export function topicOfTheDay(date = new Date()) {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  return TOPICS[day % TOPICS.length];
}

export function randomTopic(exceptId) {
  const pool = TOPICS.filter((t) => t.id !== exceptId);
  return pool[Math.floor(Math.random() * pool.length)];
}
