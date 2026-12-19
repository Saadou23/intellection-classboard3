#!/usr/bin/env node
// Tests des exceptions datées de séances (sans framework, sans écriture Firestore).
//   node scripts/test-session-exceptions.mjs [fichier-de-sauvegarde-branches.json]
// Utilise les vraies séances (sauvegarde produite par migrate-session-exceptions.mjs) si fournie.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  dateKeyInCasablanca, applyExceptionsForDate, applyExceptionsNextOccurrence, buildException,
  collectTargets, validateDateForSession, exceptionDocId, toTemplateSession, nextOccurrence,
} from '../src/sessionExceptionsCore.js';
import { filterSessionsForDate } from '../src/sessionFilters.js';
import { normalizeSessionsStatus } from '../src/sessionStatus.js';

const require = createRequire(import.meta.url);
const { buildHoraires, horairesHandler } = require('../firebase/functions/horaires.js');

// ---------------------------------------------------------------- données
const backupFile = process.argv[2] || (() => {
  const files = readdirSync('backups').filter((f) => f.startsWith('branches-') && f.endsWith('.json')).sort();
  return files.length ? `backups/${files[files.length - 1]}` : null;
})();
const real = backupFile ? JSON.parse(readFileSync(backupFile, 'utf8')) : null;
const sessionsOf = (c) => (real?.[c]?.sessions) || [];
const find = (c, pred, label) => {
  const s = sessionsOf(c).find(pred);
  assert.ok(s, `séance introuvable : ${label}`);
  return s;
};

// Les séances réelles citées dans le problème
const lazrekSaada1630 = find('Saada', (s) => s.professor === 'LAZREK MOHAMED' && s.dayOfWeek === 0 && s.startTime === '16:30', 'Saada dim 16:30 LAZREK');
const lazrekSaada1830 = find('Saada', (s) => s.professor === 'LAZREK MOHAMED' && s.dayOfWeek === 0 && s.startTime === '18:30', 'Saada dim 18:30 LAZREK');
const jamaledine = find('Hay Salam', (s) => s.professor === 'JAMALEDINE MAROUANE' && s.dayOfWeek === 6 && s.startTime === '14:30', 'Hay Salam sam 14:30 JAMALEDINE');

// Séances en mémoire = semaine type ; statut hérité laissé tel quel pour vérifier qu'il est ignoré
const sessionsByCentre = { 'Hay Salam': sessionsOf('Hay Salam'), Doukkali: sessionsOf('Doukkali'), Saada: sessionsOf('Saada') };
// Périodes réelles (settings/branches au 2026-12-19) : « Vacance 12/ 2026 » du 07 au 13/12 dans les 3 centres
const VACANCES = [{ id: '1792185994750', name: 'Vacance 12/ 2026', startDate: '2026-12-07', endDate: '2026-12-13' }];
const periodsByCentre = { 'Hay Salam': VACANCES, Doukkali: VACANCES, Saada: VACANCES };

// « Base » d'exceptions simulée : Map id -> document (comme Firestore, id = seanceId_date)
const store = new Map();
const save = (items) => items.forEach((it) => { const { id, data } = buildException(it); store.set(id, { ...data, creePar: 'admin', creeLe: 'ts' }); });
const remove = (items) => items.forEach(({ seanceId, date }) => store.delete(exceptionDocId(seanceId, date)));
const excList = () => [...store.values()];

// Statut tel que vu par chaque écran pour (centre, séance, date)
const viaAdmin = (c, s, date) => applyExceptionsNextOccurrence([s], excList(), date, periodsByCentre[c])[0];
const viaDisplay = (c, s, date) => {
  const today = filterSessionsForDate(sessionsByCentre[c], date);
  return applyExceptionsForDate(today, excList(), date).find((x) => x.id === s.id);
};
const viaHoraires = (c, s, date) => {
  const res = buildHoraires({ centre: c, branchData: { sessions: sessionsByCentre[c] }, periods: periodsByCentre[c], dateKey: date, exceptions: excList().filter((e) => e.centreId === c && e.date === date) });
  return res.seances.find((x) => x.debut === s.startTime && x.professeur === s.professor && x.salle === (s.room || null));
};
const STATUT = { normal: 'prévue', absent: 'prof absent', delayed: 'retardée', cancelled: 'annulée' };

// Vérifie que l'admin, l'écran en salle et « horaires » donnent le même statut
const expectStatus = (c, s, date, expected, extra = {}) => {
  const a = viaAdmin(c, s, date);
  const d = viaDisplay(c, s, date);
  const h = viaHoraires(c, s, date);
  assert.ok(d, `écran en salle : séance absente le ${date}`);
  assert.ok(h, `horaires : séance absente le ${date}`);
  assert.equal(a.occurrenceDate, date, `admin : prochaine date ${a.occurrenceDate} ≠ ${date}`);
  assert.equal(STATUT[a.status], expected, `admin ${date}`);
  assert.equal(STATUT[d.status], expected, `écran ${date}`);
  assert.equal(h.statut, expected, `horaires ${date}`);
  if ('debutRetarde' in extra) {
    assert.equal(d.delayedStartTime || undefined, extra.debutRetarde || undefined, `écran debutRetarde ${date}`);
    assert.equal(h.debutRetarde, extra.debutRetarde, `horaires debutRetarde ${date}`);
  }
};

const results = [];
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---------------------------------------------------------------- tests
test('Absence le 2026-12-20 : « prof absent » ce jour-là, « prévue » le 27/12 et le 17/01', () => {
  assert.equal(lazrekSaada1630.status, 'absent', 'la donnée réelle porte bien le statut hérité (doit être ignoré)');
  save([{ session: lazrekSaada1630, centreId: 'Saada', date: '2026-12-20', type: 'prof_absent' }]);
  expectStatus('Saada', lazrekSaada1630, '2026-12-20', 'prof absent');
  expectStatus('Saada', lazrekSaada1630, '2026-12-27', 'prévue');
  expectStatus('Saada', lazrekSaada1630, '2027-01-17', 'prévue');
  expectStatus('Saada', lazrekSaada1830, '2026-12-20', 'prévue'); // l'autre séance n'est pas touchée
});

test('Retard le 2026-12-19 : visible ce jour-là avec debutRetarde 17:30, absent le 2026-12-26', () => {
  save([{ session: jamaledine, centreId: 'Hay Salam', date: '2026-12-19', type: 'retardee', debutRetarde: '17:30' }]);
  expectStatus('Hay Salam', jamaledine, '2026-12-19', 'retardée', { debutRetarde: '17:30' });
  expectStatus('Hay Salam', jamaledine, '2026-12-26', 'prévue', { debutRetarde: undefined });
});

test('Absence du 21 au 23 décembre : uniquement les séances de ces dates, rien après', () => {
  // séance de LAZREK du lundi à Hay Salam + toutes ses séances ces jours-là dans les 3 centres
  const lundi = find('Hay Salam', (s) => s.professor === 'LAZREK MOHAMED' && s.dayOfWeek === 1, 'Hay Salam lundi LAZREK');
  const targets = collectTargets({ session: lundi, centreId: 'Hay Salam', fromKey: '2026-12-21', toKey: '2026-12-23', allProfessorSessions: true, sessionsByCentre, periodsByCentre });
  assert.ok(targets.length > 0, 'aucune cible');
  targets.forEach((t) => {
    assert.ok(t.date >= '2026-12-21' && t.date <= '2026-12-23', `date hors plage ${t.date}`);
    assert.equal(t.session.professor, 'LAZREK MOHAMED');
  });
  save(targets.map((t) => ({ session: t.session, centreId: t.centreId, date: t.date, type: 'prof_absent' })));
  targets.forEach((t) => expectStatus(t.centreId, t.session, t.date, 'prof absent'));
  // une semaine plus tard : tout est « prévue »
  targets.forEach((t) => {
    const later = nextOccurrence(t.session, '2026-12-24', periodsByCentre[t.centreId]);
    expectStatus(t.centreId, t.session, later, 'prévue');
  });
  // les séances de LAZREK du dimanche 20 et du dimanche 27 ne sont pas touchées
  expectStatus('Saada', lazrekSaada1630, '2026-12-20', 'prévue');
  expectStatus('Saada', lazrekSaada1630, '2026-12-27', 'prévue');
  results.push(['  ', `     ${targets.length} séance(s) : ${targets.map((t) => `${t.centreId} ${t.date} ${t.session.startTime}`).join(' ; ')}`]);
});

test('Rétablir une séance : retour à « prévue » pour cette seule date', () => {
  save([
    { session: lazrekSaada1630, centreId: 'Saada', date: '2026-12-20', type: 'prof_absent' },
    { session: lazrekSaada1630, centreId: 'Saada', date: '2026-12-27', type: 'prof_absent' },
  ]);
  remove([{ seanceId: lazrekSaada1630.id, date: '2026-12-20' }]);
  expectStatus('Saada', lazrekSaada1630, '2026-12-20', 'prévue');
  expectStatus('Saada', lazrekSaada1630, '2026-12-27', 'prof absent');
});

test('Action entre 23:00 et 01:00 heure du Maroc : la bonne date', () => {
  // Instant correspondant à une heure LOCALE du Maroc (quel que soit le décalage UTC en vigueur)
  const atMorocco = (local) => {
    const guess = new Date(local + ':00Z');
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(guess).map((p) => [p.type, p.value]));
    const shown = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
    return new Date(guess.getTime() - (shown - guess.getTime()));
  };
  const { resolveDate } = require('../firebase/functions/horaires.js');
  // décembre 2026 (tzdata 2026c : Maroc UTC+0) et juin 2026 (Maroc UTC+1)
  for (const [d1, d2] of [['2026-12-19', '2026-12-20'], ['2026-06-13', '2026-06-14']]) {
    for (const t of ['23:00', '23:30', '23:59']) assert.equal(dateKeyInCasablanca(atMorocco(`${d1}T${t}`)), d1, `${d1} ${t}`);
    for (const t of ['00:00', '00:30', '00:59']) {
      const instant = atMorocco(`${d2}T${t}`);
      assert.equal(dateKeyInCasablanca(instant), d2, `${d2} ${t}`);
      assert.equal(resolveDate({}, instant).dateKey, d2, `horaires « aujourdhui » ${d2} ${t}`);
    }
  }
  // contrôle : en juin, à 00:30 au Maroc, la date UTC est encore la veille (l'ancien code se trompait)
  assert.equal(atMorocco('2026-06-14T00:30').toISOString().slice(0, 10), '2026-06-13');
  // la date par défaut proposée à 00:30 (heure du Maroc) le dimanche 20 est bien le 20
  const today = dateKeyInCasablanca(atMorocco('2026-12-20T00:30'));
  assert.equal(nextOccurrence(lazrekSaada1630, today, []), '2026-12-20');
  assert.equal(resolveDate({ jour: 'dimanche' }, atMorocco('2026-12-20T00:30')).dateKey, '2026-12-20');
  assert.equal(resolveDate({ jour: 'dimanche' }, atMorocco('2026-12-19T23:30')).dateKey, '2026-12-20');
});

test('Séance de période (vacances 07–13/12) : une absence longue ne touche que les dates de la période', () => {
  const badri = find('Saada', (s) => s.professor === 'BADRI OUSSAMA' && s.dayOfWeek === 1 && s.startTime === '10:30', 'Saada lun 10:30 BADRI (vacances)');
  const t = collectTargets({ session: badri, centreId: 'Saada', fromKey: '2026-12-01', toKey: '2026-12-31', allProfessorSessions: false, sessionsByCentre, periodsByCentre });
  assert.deepEqual(t.map((x) => x.date), ['2026-12-07']);
  assert.match(validateDateForSession(badri, '2026-12-21', VACANCES), /période/);
});

test('Deux absences identiques : pas de doublon', () => {
  const a = { session: lazrekSaada1630, centreId: 'Saada', date: '2026-12-20', type: 'prof_absent' };
  save([a]); save([a]); save([{ ...a, motif: 'deuxième saisie' }]);
  assert.equal(store.size, 1);
  assert.equal(buildException(a).id, `${lazrekSaada1630.id}_2026-12-20`);
  // plage + « toutes les séances du prof » qui retombe sur la même séance : dédoublonné
  const t = collectTargets({ session: lazrekSaada1630, centreId: 'Saada', fromKey: '2026-12-20', toKey: '2026-12-20', allProfessorSessions: true, sessionsByCentre, periodsByCentre });
  assert.equal(new Set(t.map((x) => exceptionDocId(x.session.id, x.date))).size, t.length);
});

test('Date qui ne correspond pas au jour de la séance : refusée avec un message clair', () => {
  const msg = validateDateForSession(lazrekSaada1630, '2026-12-21', []);
  assert.match(msg, /n'est pas un dimanche/);
  assert.equal(validateDateForSession(lazrekSaada1630, '2026-12-20', []), null);
  assert.throws(() => buildException({ session: jamaledine, centreId: 'Hay Salam', date: '2026-12-19', type: 'retardee' }), /retardé/);
});

test('Ancien statut resté sur la séance hebdomadaire : ignoré partout (semaine type = prévue)', () => {
  // les 16 « prof absent » + 1 « retardée » de la base actuelle
  const legacy = Object.entries(sessionsByCentre).flatMap(([c, l]) => l.filter((s) => s.status && s.status !== 'normal').map((s) => [c, s]));
  assert.ok(legacy.length >= 17, `attendu ≥ 17 statuts hérités, trouvé ${legacy.length}`);
  legacy.forEach(([c, s]) => {
    const d = nextOccurrence(s, '2026-12-20', undefined);
    const shown = applyExceptionsForDate([s], [], d)[0];
    assert.equal(shown.status, 'normal');
    assert.equal(normalizeSessionsStatus([s])[0].status, 'normal');
    assert.equal(toTemplateSession(s).delayedStartTime, '');
  });
});

test('Fonction « horaires » : même format, nombreSeances = longueur de seances, ni motif ni creePar', async () => {
  save([{ session: lazrekSaada1630, centreId: 'Saada', date: '2026-12-20', type: 'prof_absent', motif: 'malade' }]);
  const fakeDb = makeFakeDb();
  const res = await callHandler(fakeDb, { centre: 'saada', date: '2026-12-20' });
  assert.equal(res.code, 200);
  assert.deepEqual(Object.keys(res.body), ['centre', 'date', 'jour', 'periode', 'nombreSeances', 'seances']);
  assert.equal(res.body.nombreSeances, res.body.seances.length);
  const json = JSON.stringify(res.body);
  assert.ok(!json.includes('malade') && !json.includes('creePar') && !json.includes('motif'), 'champ interne exposé');
  const keys = new Set(res.body.seances.flatMap((s) => Object.keys(s)));
  [...keys].forEach((k) => assert.ok(['debut', 'fin', 'professeur', 'matiere', 'niveau', 'niveaux', 'groupes', 'salle', 'statut', 'debutRetarde', 'exceptionnelle'].includes(k), `champ inattendu ${k}`));
  assert.equal(res.body.seances.find((s) => s.debut === '16:30' && s.professeur === 'LAZREK MOHAMED').statut, 'prof absent');
  assert.equal(fakeDb.queries.length, 1, 'une seule requête d\'exceptions');
  assert.deepEqual(fakeDb.queries[0], [['centreId', '==', 'Saada'], ['date', '==', '2026-12-20']]);
});

// ---------------------------------------------------------------- utilitaires « horaires »
function makeFakeDb() {
  const queries = [];
  const docs = {
    'settings/branches': { branches: [{ name: 'Hay Salam' }, { name: 'Doukkali' }, { name: 'Saada' }].map((b) => ({ ...b, exceptionalPeriods: [] })) },
    ...Object.fromEntries(Object.entries(sessionsByCentre).map(([c, l]) => [`branches/${c}`, { sessions: l }])),
  };
  return {
    queries,
    doc: (p) => ({ get: async () => ({ exists: !!docs[p], data: () => docs[p] }) }),
    collection: (name) => {
      assert.equal(name, 'exceptionsSeances');
      const filters = [];
      const q = {
        where: (f, op, v) => { filters.push([f, op, v]); return q; },
        get: async () => {
          queries.push(filters);
          const list = excList().filter((e) => filters.every(([f, , v]) => e[f] === v));
          return { docs: list.map((e) => ({ data: () => e })) };
        },
      };
      return q;
    },
  };
}
function callHandler(db, query) {
  return new Promise((resolve) => {
    const res = { code: 0, set() {}, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); }, send() { resolve({ code: this.code }); } };
    horairesHandler(db)({ method: 'GET', query }, res);
  });
}

for (const [name, fn] of tests) {
  store.clear();
  try { await fn(); results.push(['✅', name]); }
  catch (e) { results.push(['❌', `${name}\n     ${e.message}`]); }
}
console.log(`Données : ${backupFile || 'aucune sauvegarde'}\n`);
results.forEach(([s, n]) => console.log(`${s} ${n}`));
const failed = results.filter(([s]) => s === '❌').length;
console.log(`\n${results.filter(([s]) => s !== '  ').length - failed} réussi(s), ${failed} échoué(s)`);
process.exit(failed ? 1 : 0);
