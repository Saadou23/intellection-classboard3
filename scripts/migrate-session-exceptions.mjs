#!/usr/bin/env node
// ============================================================================
// Migration : statuts ponctuels portés par les séances hebdomadaires
//             -> exceptions datées (collection « exceptionsSeances »)
//
// SIMULATION (par défaut, n'écrit RIEN dans Firestore) :
//   node scripts/migrate-session-exceptions.mjs
//   -> sauvegarde complète des documents branches/* dans backups/
//   -> liste chaque séance dont le statut n'est pas « prévue »
//
// APPLICATION (uniquement après validation) :
//   set CLASSBOARD_ADMIN_PASSWORD=...        (PowerShell : $env:CLASSBOARD_ADMIN_PASSWORD="...")
//   node scripts/migrate-session-exceptions.mjs --apply --validated scripts/migration-validated.json
//   1. nouvelle sauvegarde
//   2. crée les exceptions datées listées dans le fichier validé (aucune date devinée)
//   3. remet toutes les séances hebdomadaires à « prévue » (status, statusDate, delayedStartTime,
//      makeupDate, makeupTime), en transaction pour ne pas écraser une modification concurrente
//   Relançable sans doublon : id d'exception = seanceId_date (écrasé à l'identique) et
//   l'étape 3 ne touche que les séances qui ont encore un statut.
//
// Fichier validé : tableau JSON, vide ([]) si aucune exception n'est à recréer :
//   [{ "centreId": "Saada", "seanceId": "...", "date": "2026-12-20", "type": "prof_absent",
//      "debutRetarde": null, "makeupDate": null, "makeupTime": null }]
// ============================================================================
import { initializeApp } from 'firebase/app';
import { getFirestore, doc, getDoc, runTransaction, writeBatch, serverTimestamp } from 'firebase/firestore';
import { getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  EXCEPTIONS_COLLECTION, buildException, validateDateForSession, formatDateKeyFr, toTemplateSession,
} from '../src/sessionExceptionsCore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyBCs8NEqVhBEupD48_FkABzywF6ZH1d9i4',
  authDomain: 'intellectionclasseboard-v2-u.firebaseapp.com',
  projectId: 'intellectionclasseboard-v2-u',
};
const ADMIN_EMAIL = 'admin.classboard@intellectiongroupe.ma';
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const STATUS_LABEL = { absent: 'prof absent', delayed: 'retardée', cancelled: 'annulée' };

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const validatedPath = args.includes('--validated') ? args[args.indexOf('--validated') + 1] : null;

const db = getFirestore(initializeApp(firebaseConfig));

const hasPunctualStatus = (s) =>
  (s.status && s.status !== 'normal') || !!s.statusDate || !!s.delayedStartTime || !!s.makeupDate || !!s.makeupTime;

const loadCentres = async () => {
  const settings = await getDoc(doc(db, 'settings', 'branches'));
  const names = settings.exists()
    ? (settings.data().branches || []).filter((b) => b && b.name).map((b) => b.name)
    : ['Hay Salam', 'Doukkali', 'Saada'];
  const periods = Object.fromEntries(
    (settings.exists() ? settings.data().branches || [] : []).map((b) => [b.name, b.exceptionalPeriods || []])
  );
  const data = {};
  for (const name of names) {
    const snap = await getDoc(doc(db, 'branches', name));
    data[name] = snap.exists() ? snap.data() : null;
  }
  return { names, periods, data };
};

const backup = (data, label) => {
  mkdirSync('backups', { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = join('backups', `branches-${label}-${stamp}.json`);
  writeFileSync(file, JSON.stringify(data, null, 2));
  return file;
};

const listPunctual = (names, data) => {
  const rows = [];
  for (const centre of names) {
    for (const s of data[centre]?.sessions || []) {
      if (!hasPunctualStatus(s)) continue;
      rows.push({
        centre,
        jour: s.isExceptional && s.specificDate ? formatDateKeyFr(s.specificDate) : JOURS[s.dayOfWeek],
        heure: `${s.startTime}-${s.endTime}`,
        professeur: s.professor || '',
        statut: STATUS_LABEL[s.status] || s.status || 'prévue',
        debutRetarde: s.delayedStartTime || '',
        rattrapage: s.makeupDate ? `${s.makeupDate} ${s.makeupTime || ''}`.trim() : '',
        periode: s.period || 'normale',
        seanceId: s.id,
      });
    }
  }
  return rows.sort((a, b) => a.centre.localeCompare(b.centre) || a.jour.localeCompare(b.jour) || a.heure.localeCompare(b.heure));
};

const main = async () => {
  console.log(APPLY ? '=== MIGRATION RÉELLE ===' : '=== SIMULATION (aucune écriture dans Firestore) ===');
  const { names, periods, data } = await loadCentres();
  const file = backup(data, APPLY ? 'avant-migration' : 'simulation');
  const total = names.reduce((n, c) => n + (data[c]?.sessions || []).length, 0);
  console.log(`Sauvegarde : ${file} (${names.length} centres, ${total} séances)\n`);

  const rows = listPunctual(names, data);
  console.log(`${rows.length} séance(s) hebdomadaire(s) avec un statut autre que « prévue » :`);
  console.table(rows.map(({ seanceId, ...r }) => r));
  writeFileSync(join('backups', 'statuts-a-migrer.json'), JSON.stringify(rows, null, 2));
  console.log('Détail avec identifiants : backups/statuts-a-migrer.json');

  if (!APPLY) {
    console.log('\nSimulation terminée. Rien n\'a été modifié.');
    process.exit(0);
  }

  // ---------------------------------------------------------------- application
  if (!validatedPath) throw new Error('--validated <fichier.json> est obligatoire avec --apply (tableau vide [] si aucune exception).');
  const validated = JSON.parse(readFileSync(validatedPath, 'utf8'));
  if (!Array.isArray(validated)) throw new Error('Le fichier validé doit contenir un tableau JSON.');

  // Vérifie tout avant d'écrire quoi que ce soit
  const toWrite = validated.map((v, i) => {
    const session = (data[v.centreId]?.sessions || []).find((s) => s.id === v.seanceId);
    if (!session) throw new Error(`Ligne ${i + 1} : séance ${v.seanceId} introuvable dans ${v.centreId}.`);
    const err = validateDateForSession(session, v.date, periods[v.centreId]);
    if (err) throw new Error(`Ligne ${i + 1} (${v.centreId}, ${session.professor}) : ${err}`);
    return buildException({ ...v, session });
  });

  const password = process.env.CLASSBOARD_ADMIN_PASSWORD;
  if (!password) throw new Error('Variable CLASSBOARD_ADMIN_PASSWORD manquante (mot de passe du compte admin des séances).');
  const auth = getAuth();
  await signInWithEmailAndPassword(auth, ADMIN_EMAIL, password);

  // 1) exceptions validées (id fixe => relançable sans doublon)
  for (let i = 0; i < toWrite.length; i += 400) {
    const batch = writeBatch(db);
    toWrite.slice(i, i + 400).forEach(({ id, data: d }) =>
      batch.set(doc(db, EXCEPTIONS_COLLECTION, id), { ...d, creePar: ADMIN_EMAIL, creeLe: serverTimestamp() })
    );
    await batch.commit();
  }
  console.log(`\n${toWrite.length} exception(s) datée(s) créée(s) ou confirmée(s).`);

  // 2) remise à « prévue » des séances hebdomadaires (transaction par centre)
  for (const centre of names) {
    const changed = await runTransaction(db, async (tx) => {
      const ref = doc(db, 'branches', centre);
      const snap = await tx.get(ref);
      if (!snap.exists()) return 0;
      const sessions = snap.data().sessions || [];
      let n = 0;
      const next = sessions.map((s) => (hasPunctualStatus(s) ? (n++, toTemplateSession(s)) : s));
      if (n > 0) tx.update(ref, { sessions: next, lastUpdated: new Date().toISOString() });
      return n;
    });
    console.log(`${centre} : ${changed} séance(s) remise(s) à « prévue ».`);
  }

  await signOut(auth);
  console.log('\nMigration terminée. Relancer le script ne crée aucun doublon.');
  process.exit(0);
};

main().catch((e) => {
  console.error('\n❌', e.message);
  process.exit(1);
});
