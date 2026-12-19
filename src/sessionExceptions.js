// ============================================================================
// Exceptions de séances : accès Firestore (collection « exceptionsSeances »)
// La logique pure (dates, statuts) est dans sessionExceptionsCore.js.
// ============================================================================
import { db, auth } from './firebase';
import {
  collection, doc, query, where, orderBy, onSnapshot, getDocs,
  writeBatch, serverTimestamp,
} from 'firebase/firestore';
import { EXCEPTIONS_COLLECTION, buildException, exceptionDocId } from './sessionExceptionsCore.js';

export * from './sessionExceptionsCore.js';

const col = () => collection(db, EXCEPTIONS_COLLECTION);
const withId = (d) => ({ id: d.id, ...d.data() });

/**
 * Écoute en une seule requête les exceptions à partir d'une date (tous centres).
 * Utilisé par ClassBoard (affichage du jour + liste des absences/retards à venir).
 */
export const listenExceptionsFrom = (fromKey, callback, onError) =>
  onSnapshot(
    query(col(), where('date', '>=', fromKey), orderBy('date', 'asc')),
    (snap) => callback(snap.docs.map(withId)),
    (err) => { console.error('Erreur lecture exceptionsSeances:', err); onError && onError(err); }
  );

/** Écoute en une seule requête les exceptions d'un centre pour une date. */
export const listenExceptionsForCentreDate = (centreId, dateKey, callback) =>
  onSnapshot(
    query(col(), where('centreId', '==', centreId), where('date', '==', dateKey)),
    (snap) => callback(snap.docs.map(withId)),
    (err) => { console.error('Erreur lecture exceptionsSeances:', err); callback([]); }
  );

/** Toutes les exceptions d'une séance (pour nettoyage à la suppression de la séance). */
export const getExceptionsForSession = async (seanceId) => {
  const snap = await getDocs(query(col(), where('seanceId', '==', seanceId)));
  return snap.docs.map(withId);
};

const requireAdmin = () => {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error("Session administrateur expirée : reconnectez-vous pour modifier les séances.");
  }
  return user.email;
};

const commitInChunks = async (ops) => {
  for (let i = 0; i < ops.length; i += 450) {
    const batch = writeBatch(db);
    ops.slice(i, i + 450).forEach((op) => op(batch));
    await batch.commit();
  }
};

/**
 * Crée ou remplace des exceptions (une par séance et par date : id = seanceId_date,
 * donc relancer la même action ne crée jamais de doublon).
 * @param items [{ session, centreId, date, type, debutRetarde, motif, makeupDate, makeupTime }]
 * @returns les documents écrits ({ id, ...data })
 */
export const saveExceptions = async (items) => {
  const creePar = requireAdmin();
  const built = items.map((it) => buildException(it)); // valide tout avant d'écrire
  await commitInChunks(
    built.map(({ id, data }) => (batch) =>
      batch.set(doc(db, EXCEPTIONS_COLLECTION, id), { ...data, creePar, creeLe: serverTimestamp() })
    )
  );
  return built.map(({ id, data }) => ({ id, ...data }));
};

/** Supprime les exceptions (« Rétablir la séance ») pour des couples séance/date. */
export const deleteExceptions = async (items) => {
  requireAdmin();
  await commitInChunks(
    items.map(({ seanceId, date }) => (batch) =>
      batch.delete(doc(db, EXCEPTIONS_COLLECTION, exceptionDocId(seanceId, date)))
    )
  );
};
