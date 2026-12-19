#!/usr/bin/env node
// Crée (une seule fois) le compte Firebase Auth « administrateur des séances ».
// C'est le seul compte autorisé à écrire dans exceptionsSeances (firestore.rules)
// et c'est avec son mot de passe que les agents se connectent à ClassBoard.
//   PowerShell : $env:CLASSBOARD_ADMIN_PASSWORD="..." ; node scripts/create-session-admin.mjs
// Relançable : si le compte existe déjà, le script vérifie seulement que le mot de passe fonctionne.
import { initializeApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth';

const ADMIN_EMAIL = 'admin.classboard@intellectiongroupe.ma';
const password = process.env.CLASSBOARD_ADMIN_PASSWORD;
if (!password || password.length < 8) {
  console.error('Définissez CLASSBOARD_ADMIN_PASSWORD (8 caractères minimum).');
  process.exit(1);
}

const auth = getAuth(initializeApp({
  apiKey: 'AIzaSyBCs8NEqVhBEupD48_FkABzywF6ZH1d9i4',
  authDomain: 'intellectionclasseboard-v2-u.firebaseapp.com',
  projectId: 'intellectionclasseboard-v2-u',
}));

try {
  await createUserWithEmailAndPassword(auth, ADMIN_EMAIL, password);
  console.log(`✅ Compte créé : ${ADMIN_EMAIL}`);
} catch (e) {
  if (e.code !== 'auth/email-already-in-use') throw e;
  await signInWithEmailAndPassword(auth, ADMIN_EMAIL, password);
  console.log(`✅ Le compte existe déjà et le mot de passe fonctionne : ${ADMIN_EMAIL}`);
}
await signOut(auth);
process.exit(0);
