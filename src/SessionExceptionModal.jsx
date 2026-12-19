import React, { useMemo, useState } from 'react';
import { X, AlertCircle, CalendarX, Clock, Ban, RotateCcw } from 'lucide-react';
import {
  saveExceptions, deleteExceptions,
  nextOccurrence, validateDateForSession, collectTargets, exceptionDocId,
  formatDateKeyFr, isDateKey, isTime, addDaysKey, EXCEPTION_LABELS,
} from './sessionExceptions';

const ACTIONS = [
  { value: 'prof_absent', label: 'Marquer absent', icon: CalendarX, color: 'bg-gray-700' },
  { value: 'retardee', label: 'Retarder', icon: Clock, color: 'bg-orange-600' },
  { value: 'annulee', label: 'Annuler', icon: Ban, color: 'bg-red-600' },
  { value: 'retablir', label: 'Rétablir la séance', icon: RotateCcw, color: 'bg-green-600' },
];

const MAX_RANGE_DAYS = 120;

/**
 * Fenêtre « Marquer absent / Retarder / Annuler / Rétablir » pour une séance hebdomadaire.
 * Toute action est enregistrée pour une ou plusieurs DATES (collection exceptionsSeances),
 * jamais sur la séance hebdomadaire.
 */
const SessionExceptionModal = ({
  session, centreId, initialAction = 'prof_absent',
  sessionsByCentre, periodsByCentre, exceptions, todayKey,
  onClose, onApplied,
}) => {
  const periods = (periodsByCentre || {})[centreId];
  const defaultDate = nextOccurrence(session, todayKey, periods) || todayKey;

  const [action, setAction] = useState(initialAction);
  const [rangeMode, setRangeMode] = useState(false);
  const [date, setDate] = useState(defaultDate);
  const [fromDate, setFromDate] = useState(defaultDate);
  const [toDate, setToDate] = useState(defaultDate);
  const [debutRetarde, setDebutRetarde] = useState('');
  const [motif, setMotif] = useState('');
  const [makeupDate, setMakeupDate] = useState('');
  const [makeupTime, setMakeupTime] = useState('');
  const [allProfessor, setAllProfessor] = useState(false);
  const [showRecap, setShowRecap] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const excById = useMemo(() => {
    const m = new Map();
    (exceptions || []).forEach(e => m.set(exceptionDocId(e.seanceId, e.date), e));
    return m;
  }, [exceptions]);

  const canAllProfessor = action === 'prof_absent' || action === 'retablir';
  const canMakeup = action === 'prof_absent' && !rangeMode && !allProfessor;

  // Erreur de saisie (date qui ne correspond pas au jour de la séance, etc.)
  const inputError = useMemo(() => {
    if (rangeMode) {
      if (!isDateKey(fromDate) || !isDateKey(toDate)) return 'Choisissez une date de début et une date de fin.';
      if (fromDate > toDate) return 'La date de fin doit être après la date de début.';
      if (toDate > addDaysKey(fromDate, MAX_RANGE_DAYS)) return `Période trop longue (maximum ${MAX_RANGE_DAYS} jours).`;
    } else {
      const err = validateDateForSession(session, date, periods);
      if (err) return err;
    }
    if (action === 'retardee' && !isTime(debutRetarde)) return 'Indiquez la nouvelle heure de début (HH:MM).';
    if (canMakeup && makeupTime && !makeupDate) return "Indiquez la date du rattrapage (ou videz l'heure).";
    return '';
  }, [rangeMode, fromDate, toDate, date, action, debutRetarde, canMakeup, makeupDate, makeupTime, session, periods]);

  const targets = useMemo(() => {
    if (inputError) return [];
    const from = rangeMode ? fromDate : date;
    const to = rangeMode ? toDate : date;
    let list = collectTargets({
      session, centreId, fromKey: from, toKey: to,
      allProfessorSessions: canAllProfessor && allProfessor,
      sessionsByCentre, periodsByCentre,
    });
    if (action === 'retablir') {
      list = list.filter(t => excById.has(exceptionDocId(t.session.id, t.date)));
    }
    return list.map(t => ({ ...t, existing: excById.get(exceptionDocId(t.session.id, t.date)) || null }));
  }, [inputError, rangeMode, fromDate, toDate, date, session, centreId, canAllProfessor, allProfessor, sessionsByCentre, periodsByCentre, action, excById]);

  const noTargetMessage = !inputError && targets.length === 0
    ? (action === 'retablir'
        ? 'Aucune absence, retard ou annulation enregistré pour ces dates : rien à rétablir.'
        : 'Aucune séance concernée sur ces dates.')
    : '';

  const confirm = async () => {
    setSaving(true);
    setError('');
    try {
      if (action === 'retablir') {
        await deleteExceptions(targets.map(t => ({ seanceId: t.session.id, date: t.date })));
        await onApplied({
          saved: [],
          removed: targets.map(t => ({ session: t.session, centreId: t.centreId, date: t.date, previous: t.existing })),
        });
      } else {
        const written = await saveExceptions(targets.map(t => ({
          session: t.session,
          centreId: t.centreId,
          date: t.date,
          type: action,
          debutRetarde: action === 'retardee' ? debutRetarde : null,
          motif,
          makeupDate: canMakeup ? makeupDate : null,
          makeupTime: canMakeup ? makeupTime : null,
        })));
        await onApplied({
          saved: written.map((exception, i) => ({
            exception, session: targets[i].session, centreId: targets[i].centreId, previous: targets[i].existing,
          })),
          removed: [],
        });
      }
      onClose();
    } catch (e) {
      console.error(e);
      setError(e.message || "Erreur lors de l'enregistrement.");
      setSaving(false);
    }
  };

  const actionInfo = ACTIONS.find(a => a.value === action);

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto text-gray-800">
        <div className="flex items-start justify-between p-5 border-b">
          <div>
            <h2 className="text-xl font-bold">Changement ponctuel</h2>
            <p className="text-sm text-gray-600 mt-1">
              {centreId} · {formatTime(session.startTime)}–{formatTime(session.endTime)} · {session.professor}<br />
              {session.level} · {session.subject}
              {session.groupes?.length > 0 && ` · ${session.groupes.join(', ')}`}
            </p>
          </div>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-800"><X className="w-6 h-6" /></button>
        </div>

        <div className="p-5 space-y-5">
          {/* Action */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {ACTIONS.map(a => {
              const Icon = a.icon;
              const active = a.value === action;
              return (
                <button
                  key={a.value}
                  onClick={() => { setAction(a.value); setShowRecap(false); }}
                  className={`flex flex-col items-center gap-1 px-2 py-3 rounded-lg text-sm font-semibold border-2 transition ${
                    active ? `${a.color} text-white border-transparent` : 'bg-white border-gray-200 hover:border-gray-400'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  {a.label}
                </button>
              );
            })}
          </div>

          {/* Dates */}
          <div>
            <div className="flex gap-4 mb-2 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" checked={!rangeMode} onChange={() => { setRangeMode(false); setShowRecap(false); }} />
                Une date
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" checked={rangeMode} onChange={() => { setRangeMode(true); setShowRecap(false); }} />
                Du … au … (absence longue)
              </label>
            </div>
            {!rangeMode ? (
              <div>
                <input
                  type="date" value={date}
                  onChange={e => { setDate(e.target.value); setShowRecap(false); }}
                  className="border border-gray-300 rounded-lg px-3 py-2"
                />
                {isDateKey(date) && <span className="ml-3 text-sm text-gray-600">{formatDateKeyFr(date)}</span>}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm">du</span>
                <input type="date" value={fromDate} onChange={e => { setFromDate(e.target.value); setShowRecap(false); }}
                  className="border border-gray-300 rounded-lg px-3 py-2" />
                <span className="text-sm">au</span>
                <input type="date" value={toDate} onChange={e => { setToDate(e.target.value); setShowRecap(false); }}
                  className="border border-gray-300 rounded-lg px-3 py-2" />
              </div>
            )}
          </div>

          {action === 'retardee' && (
            <div>
              <label className="block text-sm font-medium mb-1">🕐 Nouvelle heure de début</label>
              <input type="time" value={debutRetarde} onChange={e => setDebutRetarde(e.target.value)}
                className="border border-orange-300 bg-orange-50 rounded-lg px-3 py-2" />
            </div>
          )}

          {canMakeup && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Date de rattrapage (optionnel)</label>
                <input type="date" value={makeupDate} onChange={e => setMakeupDate(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Heure de rattrapage (optionnel)</label>
                <input type="time" value={makeupTime} onChange={e => setMakeupTime(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2" />
              </div>
            </div>
          )}

          {action !== 'retablir' && (
            <div>
              <label className="block text-sm font-medium mb-1">Motif (interne, jamais affiché au public)</label>
              <input type="text" value={motif} onChange={e => setMotif(e.target.value)} maxLength={500}
                className="w-full border border-gray-300 rounded-lg px-3 py-2" placeholder="Optionnel" />
            </div>
          )}

          {canAllProfessor && session.professor && (
            <label className="flex items-start gap-2 text-sm bg-blue-50 p-3 rounded-lg">
              <input type="checkbox" checked={allProfessor} className="mt-1"
                onChange={e => { setAllProfessor(e.target.checked); setShowRecap(false); }} />
              <span>
                Appliquer à <strong>toutes les séances de {session.professor}</strong> ce(s) jour(s)-là,
                dans tous les centres
              </span>
            </label>
          )}

          {(inputError || noTargetMessage || error) && (
            <div className="flex items-start gap-2 bg-red-50 text-red-700 p-3 rounded-lg text-sm">
              <AlertCircle className="w-5 h-5 flex-shrink-0" />
              <span>{error || inputError || noTargetMessage}</span>
            </div>
          )}

          {/* Récapitulatif */}
          {showRecap && targets.length > 0 && (
            <div className="border rounded-lg overflow-hidden">
              <div className="bg-gray-100 px-3 py-2 text-sm font-semibold">
                Récapitulatif : {actionInfo.label.toLowerCase()} — {targets.length} séance(s)
              </div>
              <div className="max-h-64 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 text-left">
                    <tr>
                      <th className="px-2 py-1">Date</th><th className="px-2 py-1">Centre</th>
                      <th className="px-2 py-1">Heure</th><th className="px-2 py-1">Niveau · matière</th>
                      <th className="px-2 py-1">Actuellement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {targets.map(t => (
                      <tr key={exceptionDocId(t.session.id, t.date)}>
                        <td className="px-2 py-1 whitespace-nowrap">{formatDateKeyFr(t.date)}</td>
                        <td className="px-2 py-1">{t.centreId}</td>
                        <td className="px-2 py-1">{formatTime(t.session.startTime)}</td>
                        <td className="px-2 py-1">{t.session.level} · {t.session.subject}</td>
                        <td className="px-2 py-1">
                          {t.existing ? EXCEPTION_LABELS[t.existing.type] : 'Prévue'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3 p-5 border-t bg-gray-50 rounded-b-xl">
          <button onClick={onClose} className="px-4 py-2 rounded-lg bg-gray-300 hover:bg-gray-400 font-semibold">
            Fermer
          </button>
          {!showRecap ? (
            <button
              disabled={!!inputError || targets.length === 0}
              onClick={() => setShowRecap(true)}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:bg-gray-400"
            >
              Vérifier ({targets.length})
            </button>
          ) : (
            <button
              disabled={saving || !!inputError || targets.length === 0}
              onClick={confirm}
              className={`px-4 py-2 rounded-lg ${actionInfo.color} hover:opacity-90 text-white font-semibold disabled:bg-gray-400`}
            >
              {saving ? 'Enregistrement…' : `Confirmer (${targets.length})`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

const formatTime = (t) => t || '';

/**
 * Liste des absences / retards / annulations à venir (à partir d'aujourd'hui).
 */
export const UpcomingExceptionsList = ({ exceptions, sessionsByCentre, centreFilter, onRestore }) => {
  const [open, setOpen] = useState(true);
  const rows = (exceptions || [])
    .filter(e => !centreFilter || e.centreId === centreFilter)
    .map(e => ({ e, s: (sessionsByCentre[e.centreId] || []).find(x => x.id === e.seanceId) }))
    .sort((a, b) => a.e.date.localeCompare(b.e.date) || String(a.s?.startTime).localeCompare(String(b.s?.startTime)));

  return (
    <div className="bg-white rounded-lg shadow p-4 mb-4">
      <button onClick={() => setOpen(!open)} className="w-full flex justify-between items-center text-left">
        <h3 className="font-bold text-gray-800">
          📅 Absences, retards et annulations à venir {centreFilter ? `— ${centreFilter}` : ''} ({rows.length})
        </h3>
        <span className="text-gray-500 text-sm">{open ? 'Masquer' : 'Afficher'}</span>
      </button>
      {open && (
        rows.length === 0 ? (
          <p className="text-sm text-gray-500 mt-3">Aucun changement ponctuel à venir.</p>
        ) : (
          <div className="mt-3 max-h-72 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-100 text-left sticky top-0">
                <tr>
                  <th className="px-2 py-1">Date</th><th className="px-2 py-1">Centre</th><th className="px-2 py-1">Heure</th>
                  <th className="px-2 py-1">Professeur</th><th className="px-2 py-1">Niveau · matière</th>
                  <th className="px-2 py-1">Statut</th><th className="px-2 py-1"></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map(({ e, s }) => (
                  <tr key={exceptionDocId(e.seanceId, e.date)}>
                    <td className="px-2 py-1 whitespace-nowrap">{formatDateKeyFr(e.date)}</td>
                    <td className="px-2 py-1">{e.centreId}</td>
                    <td className="px-2 py-1">{s ? `${s.startTime}–${s.endTime}` : '?'}</td>
                    <td className="px-2 py-1">{s?.professor || <span className="text-red-600">séance supprimée</span>}</td>
                    <td className="px-2 py-1">{s ? `${s.level} · ${s.subject}` : ''}</td>
                    <td className="px-2 py-1 font-semibold">
                      {EXCEPTION_LABELS[e.type]}
                      {e.type === 'retardee' && e.debutRetarde && ` (début ${e.debutRetarde})`}
                      {e.type === 'prof_absent' && e.makeupDate && (
                        <div className="text-yellow-700 font-normal">Rattrapage {formatDateKeyFr(e.makeupDate)} {e.makeupTime || ''}</div>
                      )}
                    </td>
                    <td className="px-2 py-1">
                      <button
                        onClick={() => onRestore(e, s)}
                        className="bg-green-600 hover:bg-green-700 text-white px-2 py-1 rounded"
                        title="Rétablir la séance pour cette date"
                      >
                        Rétablir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </div>
  );
};

export default SessionExceptionModal;
