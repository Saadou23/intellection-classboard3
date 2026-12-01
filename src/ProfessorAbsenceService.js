import { db } from './firebase';
import {
  collection,
  addDoc,
  updateDoc,
  doc,
  query,
  where,
  getDocs,
  orderBy,
  serverTimestamp,
  deleteDoc,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';

const ABSENCES_COLLECTION = 'professor_absences';

// Date/heure de la séance concernée par l'absence :
// date précise pour une séance exceptionnelle, sinon la prochaine occurrence
// de son jour de semaine (aujourd'hui inclus), à l'heure de début.
const getSessionOccurrenceDate = (session, now = new Date()) => {
  const [h, m] = (session.startTime || '00:00').split(':').map(Number);
  const specific = session.specificDate || session.sessionDate;
  if (specific) {
    const [y, mo, d] = specific.split('-').map(Number);
    return new Date(y, mo - 1, d, h || 0, m || 0);
  }
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h || 0, m || 0);
  if (typeof session.dayOfWeek === 'number') {
    date.setDate(date.getDate() + ((session.dayOfWeek - date.getDay() + 7) % 7));
  }
  return date;
};

export const ProfessorAbsenceService = {
  // Enregistrer une absence
  async recordAbsence(absenceData) {
    try {
      const docRef = await addDoc(collection(db, ABSENCES_COLLECTION), {
        ...absenceData,
        status: 'absent',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return docRef.id;
    } catch (error) {
      console.error('Erreur lors de l\'enregistrement de l\'absence:', error);
      throw error;
    }
  },

  // Planifier un rattrapage
  async scheduleMakeup(absenceId, makeupDate) {
    try {
      const absenceRef = doc(db, ABSENCES_COLLECTION, absenceId);
      await updateDoc(absenceRef, {
        makeupDate: Timestamp.fromDate(new Date(makeupDate)),
        status: 'scheduled_makeup',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      console.error('Erreur lors de la planification du rattrapage:', error);
      throw error;
    }
  },

  // Marquer un rattrapage comme complété
  async completeMakeup(absenceId) {
    try {
      const absenceRef = doc(db, ABSENCES_COLLECTION, absenceId);
      await updateDoc(absenceRef, {
        status: 'completed',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      console.error('Erreur lors de la complétion du rattrapage:', error);
      throw error;
    }
  },

  // Supprimer la date de rattrapage (retour au statut absent)
  async clearMakeup(absenceId) {
    try {
      const absenceRef = doc(db, ABSENCES_COLLECTION, absenceId);
      await updateDoc(absenceRef, {
        makeupDate: null,
        status: 'absent',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      console.error('Erreur lors de la suppression du rattrapage:', error);
      throw error;
    }
  },

  // Récupérer les absences d'une date
  async getAbsencesForDate(date) {
    try {
      const startOfDay = new Date(date);
      startOfDay.setHours(0, 0, 0, 0);

      const endOfDay = new Date(date);
      endOfDay.setHours(23, 59, 59, 999);

      const q = query(
        collection(db, ABSENCES_COLLECTION),
        where('date', '>=', Timestamp.fromDate(startOfDay)),
        where('date', '<=', Timestamp.fromDate(endOfDay)),
        where('status', '==', 'absent'),
        orderBy('date', 'asc')
      );

      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
      }));
    } catch (error) {
      console.error('Erreur lors de la récupération des absences:', error);
      throw error;
    }
  },

  // Récupérer toutes les absences actives (non expirées)
  async getActiveAbsences() {
    try {
      const now = new Date();
      const q = query(
        collection(db, ABSENCES_COLLECTION),
        where('status', 'in', ['absent', 'scheduled_makeup']),
        where('date', '>=', Timestamp.fromDate(new Date(now.getTime() - 24 * 60 * 60 * 1000))),
        orderBy('date', 'desc')
      );

      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
      }));
    } catch (error) {
      console.error('Erreur lors de la récupération des absences actives:', error);
      throw error;
    }
  },

  // Récupérer l'historique complet
  async getAbsenceHistory(filters = {}) {
    try {
      // Seul le tri par date est fait dans Firestore (pas d'index composite requis).
      // Les filtres sont appliqués ici pour éviter une erreur "requires an index".
      const q = query(collection(db, ABSENCES_COLLECTION), orderBy('date', 'desc'));

      const snapshot = await getDocs(q);
      return snapshot.docs
        .map(doc => ({
          id: doc.id,
          ...doc.data(),
        }))
        .filter(absence =>
          (!filters.status || absence.status === filters.status) &&
          (!filters.professorId || absence.professorId === filters.professorId) &&
          (!filters.center || absence.center === filters.center)
        );
    } catch (error) {
      console.error('Erreur lors de la récupération de l\'historique:', error);
      throw error;
    }
  },

  // Récupérer les séances annulées pour une date (affichage étudiant)
  async getCancelledSessionsForDate(date) {
    try {
      const startOfDay = new Date(date);
      startOfDay.setHours(0, 0, 0, 0);

      const endOfDay = new Date(date);
      endOfDay.setHours(23, 59, 59, 999);

      const q = query(
        collection(db, ABSENCES_COLLECTION),
        where('date', '>=', Timestamp.fromDate(startOfDay)),
        where('date', '<=', Timestamp.fromDate(endOfDay)),
        where('status', 'in', ['absent', 'scheduled_makeup']),
        orderBy('date', 'asc')
      );

      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
      }));
    } catch (error) {
      console.error('Erreur lors de la récupération des séances annulées:', error);
      return [];
    }
  },

  // Expirer les absences de plus de 24h (à appeler via Cloud Function)
  async expireOldAbsences() {
    try {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);

      const q = query(
        collection(db, ABSENCES_COLLECTION),
        where('status', 'in', ['absent']),
        where('date', '<', Timestamp.fromDate(yesterday))
      );

      const snapshot = await getDocs(q);
      const batch = writeBatch(db);

      snapshot.docs.forEach(doc => {
        batch.delete(doc.ref);
      });

      await batch.commit();
      return snapshot.docs.length;
    } catch (error) {
      console.error('Erreur lors de l\'expiration des absences:', error);
      throw error;
    }
  },

  // Supprimer une absence
  async deleteAbsence(absenceId) {
    try {
      await deleteDoc(doc(db, ABSENCES_COLLECTION, absenceId));
    } catch (error) {
      console.error('Erreur lors de la suppression de l\'absence:', error);
      throw error;
    }
  },

  // Synchroniser une séance ClassBoard avec le module de gestion des absences.
  // - statut « absent » : crée ou met à jour l'absence du jour de la séance (avec la date/heure de rattrapage)
  // - autre statut alors qu'elle était « absent » : supprime l'absence créée depuis ClassBoard
  async syncFromClassBoard(session, branch, previousStatus = null) {
    const isAbsent = session.status === 'absent';
    if (!isAbsent && previousStatus !== 'absent') return;

    const occurrence = getSessionOccurrenceDate(session);
    const dayStart = new Date(occurrence);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(occurrence);
    dayEnd.setHours(23, 59, 59, 999);

    // Requête sur un seul champ (pas d'index composite), filtre sur le jour côté client
    const snapshot = await getDocs(
      query(collection(db, ABSENCES_COLLECTION), where('sessionId', '==', session.id))
    );
    const existing = snapshot.docs.find(d => {
      const date = d.data().date?.toDate?.();
      return date && date >= dayStart && date <= dayEnd;
    });

    if (!isAbsent) {
      if (existing && existing.data().source === 'classboard') {
        await deleteDoc(existing.ref);
      }
      return;
    }

    const makeup = session.makeupDate
      ? new Date(`${session.makeupDate}T${session.makeupTime || '00:00'}`)
      : null;
    const makeupDate = makeup && !isNaN(makeup) ? Timestamp.fromDate(makeup) : null;

    const data = {
      sessionId: session.id,
      professorId: session.professorId || 'unknown',
      professorName: session.professor || session.professorName || 'Professeur',
      date: Timestamp.fromDate(occurrence),
      center: session.filiale || branch || '',
      niveau: session.level || '',
      matiere: session.subject || '',
      groupe: Array.isArray(session.groupes) ? session.groupes.join(', ') : (session.groupe || ''),
      room: session.room || '',
      makeupDate,
      updatedAt: serverTimestamp(),
    };

    if (existing) {
      // Ne pas rétrograder une absence déjà marquée « complétée » dans le module
      const status = existing.data().status === 'completed'
        ? 'completed'
        : (makeupDate ? 'scheduled_makeup' : 'absent');
      await updateDoc(existing.ref, { ...data, status });
    } else {
      await addDoc(collection(db, ABSENCES_COLLECTION), {
        ...data,
        status: makeupDate ? 'scheduled_makeup' : 'absent',
        notes: '',
        source: 'classboard',
        createdAt: serverTimestamp(),
      });
    }
  },

  // Vérifier si une séance est annulée
  async isSessionCancelled(sessionId) {
    try {
      const q = query(
        collection(db, ABSENCES_COLLECTION),
        where('sessionId', '==', sessionId),
        where('status', 'in', ['absent', 'scheduled_makeup'])
      );

      const snapshot = await getDocs(q);
      return snapshot.docs.length > 0 ? snapshot.docs[0].data() : null;
    } catch (error) {
      console.error('Erreur lors de la vérification de l\'annulation:', error);
      return null;
    }
  },
};
