// ============================================================================
// API publique JSON : séances d'un centre pour un jour donné
//
//   GET /horaires                                  -> liste des centres + exemples
//   GET /horaires?centre=hay-salam                 -> séances d'aujourd'hui
//   GET /horaires?centre=hay-salam&jour=lundi      -> séances du prochain lundi (ou aujourd'hui si lundi)
//   GET /horaires?centre=hay-salam&date=2026-12-21 -> séances d'une date précise
//
// Mêmes règles que PublicToday / sessionFilters.js :
//   - période (normale ou exceptionnelle, ex. Ramadan) active à la date demandée
//   - séances exceptionnelles uniquement à leur date (specificDate)
//   - statut = exception datée de la collection « exceptionsSeances » (id = seanceId_date),
//     sinon « prévue ». Le statut éventuellement resté sur la séance hebdomadaire est ignoré.
//     (même règle que src/sessionExceptionsCore.js — garder les deux en phase)
//   - motif, creePar et autres champs internes ne sont jamais exposés
// ============================================================================

const TZ = 'Africa/Casablanca';
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const DEFAULT_CENTRES = ['Hay Salam', 'Doukkali', 'Saada'];

const EXCEPTIONS_COLLECTION = 'exceptionsSeances';
// type d'exception -> statut
const EXCEPTION_TYPES = { prof_absent: 'absent', retardee: 'delayed', annulee: 'cancelled' };

const STATUTS = {
  normal: 'prévue',
  cancelled: 'annulée',
  delayed: 'retardée',
  absent: 'prof absent',
};

// "Hay Salam", "hay-salam", "HAY_SALAM", "haysalam" -> "haysalam"
const slug = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const urlSlug = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-');

// Date du jour à Casablanca au format YYYY-MM-DD (la fonction tourne en UTC)
const todayKeyCasablanca = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

// Jour de la semaine (0 = dimanche) d'une date YYYY-MM-DD
const dayOfWeekOf = (dateKey) => new Date(dateKey + 'T12:00:00Z').getUTCDay();

const addDays = (dateKey, n) => {
  const d = new Date(dateKey + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * Détermine la date cible à partir des paramètres.
 * Retourne { dateKey } ou { error }.
 */
const resolveDate = ({ jour, date }, now = new Date()) => {
  const today = todayKeyCasablanca(now);

  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(new Date(date + 'T12:00:00Z'))) {
      return { error: `Date invalide « ${date} ». Format attendu : AAAA-MM-JJ.` };
    }
    return { dateKey: date };
  }

  if (!jour || ['aujourdhui', 'today'].includes(slug(jour))) return { dateKey: today };
  if (['demain', 'tomorrow'].includes(slug(jour))) return { dateKey: addDays(today, 1) };

  const target = JOURS.indexOf(slug(jour));
  if (target === -1) {
    return { error: `Jour inconnu « ${jour} ». Valeurs possibles : ${JOURS.join(', ')}, aujourdhui, demain.` };
  }
  // Prochaine occurrence de ce jour (aujourd'hui inclus)
  const delta = (target - dayOfWeekOf(today) + 7) % 7;
  return { dateKey: addDays(today, delta) };
};

// Période exceptionnelle active à une date donnée (sinon null = période normale)
const activePeriodAt = (periods, dateKey) =>
  (periods || []).find((p) => {
    if (!p || !p.startDate || !p.endDate) return false;
    return String(p.startDate).slice(0, 10) <= dateKey && dateKey <= String(p.endDate).slice(0, 10);
  }) || null;

const sessionLevels = (s) => {
  if (Array.isArray(s.levels) && s.levels.length) return s.levels;
  if (!s.level) return [];
  return String(s.level).split(' + ').map((l) => l.trim()).filter(Boolean);
};

const sessionGroups = (s) => {
  const raw = Array.isArray(s.groupes) && s.groupes.length ? s.groupes : s.groupe ? [s.groupe] : [];
  return raw.map((g) => String(g).trim().toUpperCase()).filter(Boolean);
};


/**
 * Construit la réponse pour un centre et une date (logique pure, sans Firestore).
 * @param centre       nom du centre (ex. "Hay Salam")
 * @param branchData   document branches/{centre}
 * @param periods      périodes exceptionnelles du centre (settings/branches)
 * @param dateKey      date cible YYYY-MM-DD
 * @param exceptions   exceptions de ce centre pour cette date (collection exceptionsSeances)
 */
const buildHoraires = ({ centre, branchData, periods, dateKey, exceptions = [] }) => {
  const excBySeance = new Map(
    exceptions.filter((e) => e && e.date === dateKey && e.seanceId).map((e) => [e.seanceId, e])
  );
  const dow = dayOfWeekOf(dateKey);
  const period = activePeriodAt(periods ?? branchData.exceptionalPeriods, dateKey);
  const periodId = period ? period.id : null;

  const seances = (branchData.sessions || [])
    .filter((s) => (periodId ? s.period === periodId : !s.period))
    .filter((s) => {
      if (s.isExceptional && s.specificDate) return s.specificDate === dateKey;
      if (s.dayOfWeek !== dow) return false;
      if (s.isExceptional && s.expiresAfter) return dateKey <= s.expiresAfter;
      return true;
    })
    .sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)))
    .map((s) => {
      const exc = excBySeance.get(s.id);
      const statut = exc ? EXCEPTION_TYPES[exc.type] || 'normal' : 'normal';
      const niveaux = sessionLevels(s);
      return {
        debut: s.startTime || null,
        fin: s.endTime || null,
        professeur: s.professor || null,
        matiere: s.subject || null,
        niveau: niveaux.join(' + ') || null,
        niveaux,
        groupes: sessionGroups(s),
        salle: s.room || null,
        statut: STATUTS[statut] || statut,
        ...(statut === 'delayed' && exc.debutRetarde ? { debutRetarde: exc.debutRetarde } : {}),
        exceptionnelle: !!s.isExceptional,
      };
    });

  return {
    centre,
    date: dateKey,
    jour: JOURS[dow],
    periode: period ? { id: period.id, nom: period.name || null, type: period.type || null } : 'normale',
    nombreSeances: seances.length,
    seances,
  };
};

/**
 * Handler HTTP. `db` = instance Firestore (firebase-admin).
 */
const horairesHandler = (db) => async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.set('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Méthode non autorisée (GET uniquement).' });

  try {
    const settingsSnap = await db.doc('settings/branches').get();
    const configs = settingsSnap.exists ? settingsSnap.data().branches || [] : [];
    const centres = configs.length
      ? configs.filter((b) => b && b.name && b.active !== false).map((b) => b.name)
      : DEFAULT_CENTRES;

    const { centre: centreParam, jour, date } = req.query;

    // Sans centre : liste des centres disponibles
    if (!centreParam) {
      return res.status(200).json({
        centres: centres.map((c) => ({
          nom: c,
          id: urlSlug(c),
          exemple: `?centre=${urlSlug(c)}&jour=lundi`,
        })),
        parametres: {
          centre: 'obligatoire (ex. hay-salam)',
          jour: 'optionnel : lundi … dimanche, aujourdhui (défaut), demain',
          date: 'optionnel : AAAA-MM-JJ (prioritaire sur jour)',
        },
      });
    }

    const centre = centres.find((c) => slug(c) === slug(centreParam));
    if (!centre) {
      return res.status(404).json({
        error: `Centre inconnu « ${centreParam} ».`,
        centresDisponibles: centres.map(urlSlug),
      });
    }

    const resolved = resolveDate({ jour, date });
    if (resolved.error) return res.status(400).json({ error: resolved.error });

    // Séances du centre + exceptions du centre pour la date : 2 lectures, quel que soit le nombre de séances
    const [branchSnap, excSnap] = await Promise.all([
      db.doc(`branches/${centre}`).get(),
      db.collection(EXCEPTIONS_COLLECTION)
        .where('centreId', '==', centre)
        .where('date', '==', resolved.dateKey)
        .get(),
    ]);
    if (!branchSnap.exists) {
      return res.status(404).json({ error: `Aucune donnée pour le centre « ${centre} ».` });
    }

    const config = configs.find((b) => b && b.name === centre);
    const result = buildHoraires({
      centre,
      branchData: branchSnap.data(),
      periods: config ? config.exceptionalPeriods || [] : undefined,
      dateKey: resolved.dateKey,
      exceptions: excSnap.docs.map((d) => d.data()),
    });

    res.set('Cache-Control', 'public, max-age=60, s-maxage=60');
    return res.status(200).json(result);
  } catch (error) {
    console.error('Erreur horaires:', error);
    return res.status(500).json({ error: 'Erreur serveur.' });
  }
};

module.exports = { horairesHandler, buildHoraires, resolveDate, todayKeyCasablanca };
