// Statut des séances hebdomadaires.
//
// Depuis le passage aux exceptions datées (collection « exceptionsSeances », voir
// sessionExceptionsCore.js), une séance hebdomadaire ne porte plus de statut ponctuel :
// elle décrit seulement la semaine type. Les vues de la semaine type (emploi du temps,
// impressions, PDF…) l'affichent donc toujours « prévue ».
// Un ancien statut resté sur la séance (absent, retardée, annulée) est ignoré.
import { toTemplateSession, dateKeyInCasablanca } from './sessionExceptionsCore.js';

// Date du jour au Maroc, format YYYY-MM-DD
export const todayKey = (d = new Date()) => dateKeyInCasablanca(d);

export const normalizeSessionStatus = (session) => (session ? toTemplateSession(session) : session);

export const normalizeSessionsStatus = (sessions) =>
  Array.isArray(sessions) ? sessions.map(toTemplateSession) : [];
