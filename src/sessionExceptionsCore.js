// ============================================================================
// Exceptions de séances : logique pure (sans Firebase), testable en Node.
//
// La séance hebdomadaire (branches/{centre}.sessions[]) décrit la semaine type.
// Tout changement ponctuel (prof absent, retard, annulation) est une exception
// datée, stockée dans la collection « exceptionsSeances » :
//   id = `${seanceId}_${date}`  (une seule exception par séance et par date)
//   { seanceId, centreId, date: 'AAAA-MM-JJ', type, debutRetarde, motif,
//     makeupDate, makeupTime, creePar, creeLe }
// Le statut affiché pour une date = l'exception de cette date, sinon « prévue ».
//
// ⚠️ La même règle est recopiée dans firebase/functions/horaires.js (CommonJS) :
// garder les deux en phase.
// ============================================================================

export const TZ = 'Africa/Casablanca';
export const EXCEPTIONS_COLLECTION = 'exceptionsSeances';

// type d'exception -> statut historique utilisé par les écrans
export const EXCEPTION_TYPES = {
  prof_absent: 'absent',
  retardee: 'delayed',
  annulee: 'cancelled',
};

export const EXCEPTION_LABELS = {
  prof_absent: 'Prof absent',
  retardee: 'Retardée',
  annulee: 'Annulée',
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const isDateKey = (s) => typeof s === 'string' && DATE_RE.test(s) && !isNaN(new Date(s + 'T12:00:00Z'));
export const isTime = (s) => typeof s === 'string' && TIME_RE.test(s);

// Date AAAA-MM-JJ dans le fuseau du Maroc (jamais en UTC : entre 23:00 et 01:00 les deux diffèrent)
const casablancaDateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
export const dateKeyInCasablanca = (date = new Date()) => casablancaDateFormat.format(date);

// Jour de semaine (0 = dimanche) d'une date AAAA-MM-JJ, indépendant du fuseau de l'appareil
export const dayOfWeekOfKey = (key) => new Date(key + 'T12:00:00Z').getUTCDay();

export const addDaysKey = (key, n) => {
  const d = new Date(key + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const formatDateKeyFr = (key) => {
  if (!isDateKey(key)) return key || '';
  const [y, m, d] = key.split('-');
  const jours = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  return `${jours[dayOfWeekOfKey(key)]} ${d}/${m}/${y}`;
};

export const exceptionDocId = (seanceId, date) => `${seanceId}_${date}`;

// Période exceptionnelle (Ramadan…) active à une date, sinon null (= période normale)
export const activePeriodIdAt = (periods, key) => {
  const p = (periods || []).find(
    (x) => x && x.startDate && x.endDate &&
      String(x.startDate).slice(0, 10) <= key && key <= String(x.endDate).slice(0, 10)
  );
  return p ? p.id : null;
};

/**
 * La séance a-t-elle lieu à cette date ?
 * @param periods périodes exceptionnelles du centre ; si undefined, la période n'est pas vérifiée
 */
export const sessionOccursOn = (session, key, periods) => {
  if (!session || !isDateKey(key)) return false;
  if (session.isExceptional && session.specificDate) return session.specificDate === key;
  if (session.dayOfWeek !== dayOfWeekOfKey(key)) return false;
  if (session.isExceptional && session.expiresAfter && key > session.expiresAfter) return false;
  if (periods !== undefined) {
    const activeId = activePeriodIdAt(periods, key);
    if (activeId ? session.period !== activeId : !!session.period) return false;
  }
  return true;
};

// Prochaine date (incluse) à laquelle la séance a lieu, ou null
export const nextOccurrence = (session, fromKey, periods, maxDays = 400) => {
  for (let i = 0; i <= maxDays; i++) {
    const key = addDaysKey(fromKey, i);
    if (sessionOccursOn(session, key, periods)) return key;
  }
  return null;
};

// Toutes les dates de la séance entre from et to (inclus)
export const occurrencesBetween = (session, fromKey, toKey, periods) => {
  const out = [];
  if (!isDateKey(fromKey) || !isDateKey(toKey) || fromKey > toKey) return out;
  for (let key = fromKey; key <= toKey; key = addDaysKey(key, 1)) {
    if (sessionOccursOn(session, key, periods)) out.push(key);
  }
  return out;
};

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

// Message d'erreur si la date ne correspond pas à la séance, sinon null
export const validateDateForSession = (session, key, periods) => {
  if (!isDateKey(key)) return 'Date invalide.';
  if (session.isExceptional && session.specificDate) {
    return session.specificDate === key
      ? null
      : `Cette séance exceptionnelle a lieu uniquement le ${formatDateKeyFr(session.specificDate)}.`;
  }
  if (session.dayOfWeek !== dayOfWeekOfKey(key)) {
    return `Le ${formatDateKeyFr(key)} n'est pas un ${JOURS[session.dayOfWeek]} : cette séance a lieu le ${JOURS[session.dayOfWeek]}.`;
  }
  if (!sessionOccursOn(session, key, periods)) {
    return `Cette séance n'a pas lieu le ${formatDateKeyFr(key)} (période différente).`;
  }
  return null;
};

const toMap = (exceptions) => {
  if (exceptions instanceof Map) return exceptions;
  const m = new Map();
  (exceptions || []).forEach((e) => {
    if (e && e.seanceId && e.date) m.set(exceptionDocId(e.seanceId, e.date), e);
  });
  return m;
};

/**
 * Séance « telle qu'elle est » à une date : statut = exception de la date, sinon « normal ».
 * Le statut éventuellement resté sur la séance hebdomadaire (ancien fonctionnement) est ignoré.
 */
export const applyExceptionForDate = (session, exceptions, key) => {
  const exc = toMap(exceptions).get(exceptionDocId(session.id, key)) || null;
  const status = exc ? EXCEPTION_TYPES[exc.type] || 'normal' : 'normal';
  return {
    ...session,
    status,
    statusDate: null,
    delayedStartTime: status === 'delayed' ? exc.debutRetarde || '' : '',
    makeupDate: status === 'absent' ? exc.makeupDate || '' : '',
    makeupTime: status === 'absent' ? exc.makeupTime || '' : '',
    occurrenceDate: key,
    exception: exc,
  };
};

export const applyExceptionsForDate = (sessions, exceptions, key) => {
  const map = toMap(exceptions);
  return (sessions || []).map((s) => applyExceptionForDate(s, map, key));
};

// Statut à la prochaine date de chaque séance (vue d'administration de la semaine type)
export const applyExceptionsNextOccurrence = (sessions, exceptions, todayKey, periods) => {
  const map = toMap(exceptions);
  return (sessions || []).map((s) => {
    const key = nextOccurrence(s, todayKey, periods, 60) || nextOccurrence(s, todayKey, undefined, 7);
    return key ? applyExceptionForDate(s, map, key) : { ...applyExceptionForDate(s, map, '0000-00-00'), occurrenceDate: null };
  });
};

// Séance hebdomadaire « semaine type » : aucun statut ponctuel
export const toTemplateSession = (s) => ({
  ...s,
  status: 'normal',
  statusDate: null,
  delayedStartTime: '',
  makeupDate: '',
  makeupTime: '',
});

/**
 * Construit le document d'exception à écrire (sans creePar/creeLe, ajoutés par le service).
 * Lève une erreur si les données sont invalides.
 */
export const buildException = ({ session, centreId, date, type, debutRetarde, motif, makeupDate, makeupTime }) => {
  if (!session || !session.id) throw new Error('Séance inconnue.');
  if (!centreId) throw new Error('Centre manquant.');
  if (!isDateKey(date)) throw new Error('Date invalide.');
  if (!EXCEPTION_TYPES[type]) throw new Error(`Type d'exception inconnu : ${type}`);
  if (type === 'retardee' && !isTime(debutRetarde)) throw new Error("Heure de début retardé invalide (HH:MM).");
  if (type === 'prof_absent' && makeupDate && !isDateKey(makeupDate)) throw new Error('Date de rattrapage invalide.');
  if (makeupTime && !isTime(makeupTime)) throw new Error('Heure de rattrapage invalide (HH:MM).');
  return {
    id: exceptionDocId(session.id, date),
    data: {
      seanceId: session.id,
      centreId,
      date,
      type,
      debutRetarde: type === 'retardee' ? debutRetarde : null,
      motif: motif && String(motif).trim() ? String(motif).trim().slice(0, 500) : null,
      makeupDate: type === 'prof_absent' && makeupDate ? makeupDate : null,
      makeupTime: type === 'prof_absent' && makeupDate && makeupTime ? makeupTime : null,
    },
  };
};

/**
 * Cibles d'une action : pour chaque séance choisie, chaque date de [from, to] où elle a lieu.
 * Si `allProfessorSessions`, ajoute toutes les séances du même professeur ces jours-là, tous centres.
 * @param sessionsByCentre { [centre]: session[] }
 * @param periodsByCentre  { [centre]: periods[] }
 * @returns [{ centreId, session, date }] triés, sans doublon
 */
export const collectTargets = ({ session, centreId, fromKey, toKey, allProfessorSessions, sessionsByCentre, periodsByCentre }) => {
  const seen = new Set();
  const out = [];
  const push = (c, s, d) => {
    const id = exceptionDocId(s.id, d);
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ centreId: c, session: s, date: d });
  };

  const own = occurrencesBetween(session, fromKey, toKey, (periodsByCentre || {})[centreId]);
  own.forEach((d) => push(centreId, session, d));

  if (allProfessorSessions && session.professor) {
    const prof = String(session.professor).trim().toUpperCase();
    Object.entries(sessionsByCentre || {}).forEach(([c, list]) => {
      (list || []).forEach((s) => {
        if (String(s.professor || '').trim().toUpperCase() !== prof) return;
        if (String(s.id).startsWith('makeup_')) return;
        occurrencesBetween(s, fromKey, toKey, (periodsByCentre || {})[c]).forEach((d) => push(c, s, d));
      });
    });
  }

  return out.sort((a, b) =>
    a.date.localeCompare(b.date) ||
    String(a.session.startTime).localeCompare(String(b.session.startTime)) ||
    a.centreId.localeCompare(b.centreId)
  );
};

// ----------------------------------------------------------------------------
// Séance de rattrapage éphémère (séance exceptionnelle datée dans branches/{centre})
// ----------------------------------------------------------------------------
export const makeupSessionIdFor = (seanceId, date) => `makeup_${seanceId}_${date}`;

const toMinutes = (t) => { const [h, m] = (t || '00:00').split(':').map(Number); return h * 60 + m; };
const toTime = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/**
 * Ajoute / retire les séances de rattrapage liées à des exceptions.
 * @param changes [{ session, date, makeupDate, makeupTime }]  (makeupDate vide => retrait)
 */
export const applyMakeupChanges = (branchSessions, changes, centreId, periods) => {
  let result = [...(branchSessions || [])];
  for (const { session, date, makeupDate, makeupTime } of changes) {
    const id = makeupSessionIdFor(session.id, date);
    result = result.filter((s) => s.id !== id);
    if (!makeupDate) continue;
    const startTime = makeupTime || session.startTime;
    const duration = Math.max(toMinutes(session.endTime) - toMinutes(session.startTime), 30);
    result.push({
      id,
      dayOfWeek: dayOfWeekOfKey(makeupDate),
      startTime,
      endTime: toTime(toMinutes(startTime) + duration),
      level: session.level,
      levels: session.levels || undefined,
      subject: session.subject,
      groupes: session.groupes || [],
      professor: session.professor,
      room: session.room,
      filiale: centreId,
      status: 'normal',
      statusDate: null,
      isExceptional: true,
      specificDate: makeupDate,
      reason: 'makeup',
      linkedToSession: session.id,
      linkedToDate: date,
      expiresAfter: makeupDate,
      period: activePeriodIdAt(periods, makeupDate),
    });
    if (result[result.length - 1].levels === undefined) delete result[result.length - 1].levels;
  }
  return result;
};
