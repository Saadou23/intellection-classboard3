#!/usr/bin/env node
// Teste firestore.rules avec l'API Firebase Rules (projects:test) — RIEN n'est déployé.
// Nécessite d'être connecté à la CLI Firebase (firebase login).
//   node scripts/test-firestore-rules.mjs
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const PROJECT = 'intellectionclasseboard-v2-u';
const ADMIN = 'admin.classboard@intellectiongroupe.ma';
const T = '2026-12-19T12:00:00Z';

const getToken = async () => {
  const cfg = JSON.parse(readFileSync(join(homedir(), '.config', 'configstore', 'firebase-tools.json'), 'utf8'));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token', refresh_token: cfg.tokens.refresh_token,
      // identifiants OAuth publics de la CLI Firebase
      client_id: '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com',
      client_secret: 'j9iVZfS8kkCEFUPaAeJV0sAi',
    }),
  });
  return (await r.json()).access_token;
};

const path = (p) => `/databases/(default)/documents/${p}`;
const auth = (email) => (email ? { uid: 'u1', token: { email } } : null);
const exc = (over = {}) => ({
  seanceId: 'S1', centreId: 'Saada', date: '2026-12-20', type: 'prof_absent',
  debutRetarde: null, motif: null, makeupDate: null, makeupTime: null,
  creePar: ADMIN, creeLe: T, ...over,
});
const write = (name, expectation, email, p, data, method = 'create') => ({
  name,
  tc: {
    expectation,
    request: { auth: auth(email), path: path(p), method, time: T, ...(data ? { resource: { data } } : {}) },
    ...(method === 'update' || method === 'delete' ? { resource: { data: exc() } } : {}),
  },
});

const cases = [
  write('Public : lecture exceptionsSeances', 'ALLOW', null, 'exceptionsSeances/S1_2026-12-20', null, 'get'),
  write('Public : liste exceptionsSeances', 'ALLOW', null, 'exceptionsSeances/S1_2026-12-20', null, 'list'),
  write('Anonyme : création refusée', 'DENY', null, 'exceptionsSeances/S1_2026-12-20', exc()),
  write('Autre compte : création refusée', 'DENY', 'test@example.com', 'exceptionsSeances/S1_2026-12-20', exc({ creePar: 'test@example.com' })),
  write('Admin : création valide', 'ALLOW', ADMIN, 'exceptionsSeances/S1_2026-12-20', exc()),
  write('Admin : retard valide', 'ALLOW', ADMIN, 'exceptionsSeances/S1_2026-12-19', exc({ date: '2026-12-19', type: 'retardee', debutRetarde: '17:30' })),
  write('Admin : mise à jour valide', 'ALLOW', ADMIN, 'exceptionsSeances/S1_2026-12-20', exc({ motif: 'x' }), 'update'),
  write('Admin : id ≠ seanceId_date refusé (doublon)', 'DENY', ADMIN, 'exceptionsSeances/autre-id', exc()),
  write('Admin : type inconnu refusé', 'DENY', ADMIN, 'exceptionsSeances/S1_2026-12-20', exc({ type: 'vacances' })),
  write('Admin : retard sans heure refusé', 'DENY', ADMIN, 'exceptionsSeances/S1_2026-12-20', exc({ type: 'retardee' })),
  write('Admin : date mal formée refusée', 'DENY', ADMIN, 'exceptionsSeances/S1_20-12-2026', exc({ date: '20-12-2026' })),
  write('Admin : champ en trop refusé', 'DENY', ADMIN, 'exceptionsSeances/S1_2026-12-20', exc({ eleve: 'X' })),
  write('Admin : creePar usurpé refusé', 'DENY', ADMIN, 'exceptionsSeances/S1_2026-12-20', exc({ creePar: 'quelquun@x.ma' })),
  write('Admin : suppression (rétablir)', 'ALLOW', ADMIN, 'exceptionsSeances/S1_2026-12-20', null, 'delete'),
  write('Anonyme : suppression refusée', 'DENY', null, 'exceptionsSeances/S1_2026-12-20', null, 'delete'),
  // autres collections : accès inchangé (comme en production)
  write('Inchangé : écriture anonyme branches/Saada', 'ALLOW', null, 'branches/Saada', { sessions: [] }, 'update'),
  write('Inchangé : lecture anonyme settings/branches', 'ALLOW', null, 'settings/branches', null, 'get'),
  write('Inchangé : écriture anonyme professor_absences', 'ALLOW', null, 'professor_absences/a1', { x: 1 }),
  write('Inchangé : sous-collection users/u/tokens', 'ALLOW', null, 'users/u/tokens/t', { x: 1 }),
];

const token = await getToken();
const res = await fetch(`https://firebaserules.googleapis.com/v1/projects/${PROJECT}:test`, {
  method: 'POST',
  headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  body: JSON.stringify({
    source: { files: [{ name: 'firestore.rules', content: readFileSync('firestore.rules', 'utf8') }] },
    testSuite: { testCases: cases.map((c) => c.tc) },
  }),
});
const body = await res.json();
if (body.error) { console.error(body.error); process.exit(1); }
if (body.issues?.length) console.log('Avertissements du compilateur :', body.issues.map((i) => i.description));
let failed = 0;
body.testResults.forEach((r, i) => {
  const ok = r.state === 'SUCCESS';
  if (!ok) failed++;
  console.log(`${ok ? '✅' : '❌'} ${cases[i].name} (attendu ${cases[i].tc.expectation})${ok ? '' : ' — ' + JSON.stringify(r.debugMessages || r.errorPosition || r)}`);
});
console.log(`\n${body.testResults.length - failed} réussi(s), ${failed} échoué(s)`);
process.exit(failed ? 1 : 0);
