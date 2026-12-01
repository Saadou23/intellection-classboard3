// Statuts « du jour » : valables uniquement le jour où l'agent les a définis.
// Dès minuit, la séance redevient « normal » (elle réapparaît dans les tickets, horaires, etc.).
export const DAILY_STATUSES = ['cancelled'];

// Date locale du jour au format YYYY-MM-DD (pas toISOString, qui est en UTC)
export const todayKey = (d = new Date()) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

// Vrai si le statut du jour a expiré (défini un jour précédent, ou ancienne donnée sans date)
export const isDailyStatusExpired = (session, now = new Date()) =>
  !!session &&
  DAILY_STATUSES.includes(session.status) &&
  (!session.statusDate || session.statusDate < todayKey(now));

// Retourne la séance avec le statut remis à « normal » si le statut du jour a expiré
export const normalizeSessionStatus = (session, now = new Date()) =>
  isDailyStatusExpired(session, now)
    ? { ...session, status: 'normal', statusDate: null }
    : session;

export const normalizeSessionsStatus = (sessions, now = new Date()) =>
  Array.isArray(sessions) ? sessions.map(s => normalizeSessionStatus(s, now)) : [];

// Date à enregistrer avec le statut lors d'une sauvegarde depuis le formulaire
export const statusDateFor = (newStatus, previousSession = null) => {
  if (!DAILY_STATUSES.includes(newStatus)) return null;
  if (previousSession && previousSession.status === newStatus && previousSession.statusDate) {
    return previousSession.statusDate;
  }
  return todayKey();
};
