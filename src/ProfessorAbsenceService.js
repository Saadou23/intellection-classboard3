import { db } from './firebase';
import {
  collection,
  addDoc,
  updateDoc,
  doc,
  getDoc,
  setDoc,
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

  // Reporter une exception « prof absent » de ClassBoard dans le module Gestion des absences.
  // Identifiant fixe `cb_{seanceId}_{date}` : une seule absence par séance et par date.
  async syncFromException(exception, session) {
    const ref = doc(db, ABSENCES_COLLECTION, `cb_${exception.seanceId}_${exception.date}`);
    const [h, m] = (session.startTime || '00:00').split(':').map(Number);
    const [y, mo, d] = exception.date.split('-').map(Number);
    const makeup = exception.makeupDate
      ? new Date(`${exception.makeupDate}T${exception.makeupTime || '00:00'}`)
      : null;
    const makeupDate = makeup && !isNaN(makeup) ? Timestamp.fromDate(makeup) : null;

    const existing = await getDoc(ref);
    const status = existing.exists() && existing.data().status === 'completed'
      ? 'completed' // ne pas rétrograder une absence déjà marquée « complétée »
      : (makeupDate ? 'scheduled_makeup' : 'absent');

    await setDoc(ref, {
      sessionId: session.id,
      exceptionId: `${exception.seanceId}_${exception.date}`,
      professorId: session.professorId || 'unknown',
      professorName: session.professor || session.professorName || 'Professeur',
      date: Timestamp.fromDate(new Date(y, mo - 1, d, h || 0, m || 0)),
      center: exception.centreId || session.filiale || '',
      niveau: session.level || '',
      matiere: session.subject || '',
      groupe: Array.isArray(session.groupes) ? session.groupes.join(', ') : (session.groupe || ''),
      room: session.room || '',
      makeupDate,
      status,
      source: 'classboard',
      updatedAt: serverTimestamp(),
      ...(existing.exists() ? {} : { notes: '', createdAt: serverTimestamp() }),
    }, { merge: true });
  },

  // L'exception « prof absent » a été retirée (séance rétablie ou autre statut) :
  // supprimer l'absence créée depuis ClassBoard pour cette date.
  async removeExceptionAbsence(seanceId, date) {
    const ref = doc(db, ABSENCES_COLLECTION, `cb_${seanceId}_${date}`);
    const existing = await getDoc(ref);
    if (existing.exists() && existing.data().source === 'classboard' && existing.data().status !== 'completed') {
      await deleteDoc(ref);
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
