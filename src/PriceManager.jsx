import React, { useState, useEffect } from 'react';
import { db } from './firebase';
import { doc, getDoc } from 'firebase/firestore';
import { ArrowLeft, Download } from 'lucide-react';
import { getSessionLevels } from './levelUtils';
import { loadPriceDoc, savePriceDoc } from './priceUtils';

const DEFAULT_SCOPE = ''; // '' = prix par défaut (toutes filiales)

const PriceManager = ({ onBack }) => {
  const [sessions, setSessions] = useState({});
  const [defaultPrices, setDefaultPrices] = useState({});
  // Prix spécifiques par filiale, chargés à la demande : { filiale: prices }
  const [branchPrices, setBranchPrices] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [branches, setBranches] = useState([]);
  const [selectedBranch, setSelectedBranch] = useState(DEFAULT_SCOPE);
  const [dirty, setDirty] = useState(false);

  const isDefaultScope = selectedBranch === DEFAULT_SCOPE;
  const currentPrices = isDefaultScope ? defaultPrices : (branchPrices[selectedBranch] || {});

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      // Charger les branches depuis settings/global
      const globalSnap = await getDoc(doc(db, 'settings', 'global'));
      let branchList = ['Hay Salam', 'Doukkali', 'Saada'];
      if (globalSnap.exists()) {
        branchList = globalSnap.data().branches || branchList;
      }
      setBranches(branchList);

      // Charger les sessions de toutes les branches
      const allSessions = {};
      for (const branch of branchList) {
        const branchSnap = await getDoc(doc(db, 'branches', branch));
        if (branchSnap.exists()) {
          allSessions[branch] = branchSnap.data().sessions || [];
        }
      }
      setSessions(allSessions);

      setDefaultPrices(await loadPriceDoc(null));
    } catch (error) {
      console.error('Erreur chargement données:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleChangeScope = async (scope) => {
    if (scope === selectedBranch) return;
    if (dirty && !window.confirm('⚠️ Des modifications ne sont pas enregistrées. Changer de filiale quand même ?\n(Elles resteront en mémoire tant que la page est ouverte.)')) {
      return;
    }
    setSelectedBranch(scope);
    if (scope !== DEFAULT_SCOPE && !branchPrices[scope]) {
      try {
        const data = await loadPriceDoc(scope);
        setBranchPrices(prev => ({ ...prev, [scope]: data }));
      } catch (error) {
        console.error('Erreur chargement prix filiale:', error);
      }
    }
  };

  // Combinaisons niveau/matière/prof : toutes les filiales (prix par défaut) ou la filiale choisie
  const priceTable = (() => {
    const combinations = new Map();
    const source = isDefaultScope ? sessions : { [selectedBranch]: sessions[selectedBranch] || [] };

    Object.values(source).forEach(branchSessions => {
      if (!Array.isArray(branchSessions)) return;
      branchSessions.forEach(session => {
        if (!session.subject || !session.professor) return;
        getSessionLevels(session).forEach(level => {
          const normalizedLevel = level.trim();
          const key = `${normalizedLevel}|${session.subject}|${session.professor}`;
          if (!combinations.has(key)) {
            combinations.set(key, { level: normalizedLevel, subject: session.subject, professor: session.professor });
          }
        });
      });
    });

    return Array.from(combinations.values()).sort((a, b) => {
      if (a.level !== b.level) return a.level.localeCompare(b.level);
      if (a.subject !== b.subject) return a.subject.localeCompare(b.subject);
      return a.professor.localeCompare(b.professor);
    });
  })();

  const getPrice = (prices, level, subject, professor) =>
    prices[level]?.[subject]?.[professor] || { unitPrice: '', packPrice: '' };

  const updatePrice = (row, field, value) => {
    const updated = { ...currentPrices };
    updated[row.level] = { ...(updated[row.level] || {}) };
    updated[row.level][row.subject] = { ...(updated[row.level][row.subject] || {}) };
    updated[row.level][row.subject][row.professor] = {
      ...getPrice(currentPrices, row.level, row.subject, row.professor),
      [field]: value !== '' ? parseFloat(value) : '',
      updatedAt: new Date().toISOString(),
    };

    if (isDefaultScope) {
      setDefaultPrices(updated);
    } else {
      setBranchPrices(prev => ({ ...prev, [selectedBranch]: updated }));
    }
    setDirty(true);
  };

  const handleSaveAll = async () => {
    // Pour les prix par défaut, exiger au moins un prix ; une filiale peut être vidée (retour aux prix par défaut)
    const hasPrices = Object.values(currentPrices).some(level =>
      Object.values(level || {}).some(subject =>
        Object.values(subject || {}).some(prof => prof.unitPrice || prof.packPrice)
      )
    );
    if (isDefaultScope && !hasPrices) {
      alert('⚠️ Aucun prix à sauvegarder. Veuillez d\'abord remplir au moins un prix!');
      return;
    }

    setSaving(true);
    try {
      await savePriceDoc(currentPrices, isDefaultScope ? null : selectedBranch);
      setDirty(false);
      alert(isDefaultScope
        ? '✅ Prix par défaut enregistrés !'
        : `✅ Prix de la filiale « ${selectedBranch} » enregistrés !`);
    } catch (error) {
      console.error('❌ Erreur sauvegarde:', error);
      alert('Erreur sauvegarde: ' + error.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-gray-600">Chargement...</div>
      </div>
    );
  }

  const overrideCount = isDefaultScope ? 0 : priceTable.filter(row => {
    const p = getPrice(currentPrices, row.level, row.subject, row.professor);
    return p.unitPrice || p.packPrice;
  }).length;

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-600 to-blue-700 text-white p-6">
        <div className="flex items-center justify-between max-w-7xl mx-auto gap-4 flex-wrap">
          <div className="flex items-center gap-4">
            <button
              onClick={onBack}
              className="hover:bg-blue-800 p-2 rounded-lg transition"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <div>
              <h1 className="text-3xl font-bold">💰 Gestion des Prix</h1>
              <p className="text-blue-200 text-sm">Basé sur les emplois du temps saisies</p>
            </div>
          </div>
          <button
            onClick={handleSaveAll}
            disabled={saving}
            className="bg-green-600 hover:bg-green-700 disabled:bg-gray-500 text-white px-6 py-3 rounded-lg flex items-center gap-2 font-bold transition"
          >
            <Download className="w-5 h-5" />
            {saving ? 'Enregistrement...' : (isDefaultScope ? 'Enregistrer les prix par défaut' : `Enregistrer — ${selectedBranch}`)}
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto p-6">
        {/* Choix de la filiale */}
        <div className="bg-white rounded-lg shadow p-4 mb-6">
          <p className="text-sm font-bold text-gray-700 mb-3">🏢 Prix pour :</p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => handleChangeScope(DEFAULT_SCOPE)}
              className={`px-4 py-2 rounded-lg font-semibold text-sm transition ${isDefaultScope ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
            >
              🌐 Toutes les filiales (par défaut)
            </button>
            {branches.map(branch => (
              <button
                key={branch}
                onClick={() => handleChangeScope(branch)}
                className={`px-4 py-2 rounded-lg font-semibold text-sm transition ${selectedBranch === branch ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
              >
                {branch}
              </button>
            ))}
          </div>
          {dirty && <p className="text-orange-600 text-sm mt-3 font-semibold">● Modifications non enregistrées</p>}
        </div>

        {/* Info */}
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
          {isDefaultScope ? (
            <>
              <p className="text-blue-900 font-bold">📋 Prix par défaut — appliqués à toutes les filiales</p>
              <p className="text-blue-800 text-sm mt-2">Une filiale utilise ces prix sauf si un prix spécifique lui est saisi.</p>
            </>
          ) : (
            <>
              <p className="text-blue-900 font-bold">📋 Prix spécifiques à « {selectedBranch} »</p>
              <p className="text-blue-800 text-sm mt-2">
                Laissez une case vide pour appliquer le prix par défaut (affiché en gris).
                Prix spécifiques saisis : <strong>{overrideCount}</strong>
              </p>
            </>
          )}
          <p className="text-blue-800 text-sm mt-2">Total: <strong>{priceTable.length}</strong> combinaisons niveau/matière/professeur</p>
          {priceTable.length === 0 && (
            <p className="text-red-600 text-sm mt-2 font-bold">⚠️ Aucune combinaison trouvée! Vérifiez que vous avez des séances.</p>
          )}
        </div>

        {/* Table Section */}
        <div className="bg-white rounded-lg shadow overflow-hidden">
          {priceTable.length === 0 ? (
            <div className="p-12 text-center text-gray-500">
              <p className="text-lg font-bold mb-2">Aucune combinaison trouvée</p>
              <p>Veuillez d'abord ajouter des séances dans l'emploi du temps</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead className="bg-blue-600 text-white sticky top-0 z-10">
                  <tr>
                    <th className="px-6 py-4 text-left text-sm font-bold border border-blue-700">Niveau</th>
                    <th className="px-6 py-4 text-left text-sm font-bold border border-blue-700">Matière</th>
                    <th className="px-6 py-4 text-left text-sm font-bold border border-blue-700">Professeur</th>
                    <th className="px-6 py-4 text-center text-sm font-bold border border-blue-700">Prix Unitaire (DH)</th>
                    <th className="px-6 py-4 text-center text-sm font-bold border border-blue-700">Prix Pack +3 (DH)</th>
                  </tr>
                </thead>
                <tbody>
                  {priceTable.map((row, idx) => {
                    const priceData = getPrice(currentPrices, row.level, row.subject, row.professor);
                    const fallback = getPrice(defaultPrices, row.level, row.subject, row.professor);
                    const renderInput = (field) => {
                      const isOverride = !isDefaultScope && priceData[field] !== '' && priceData[field] != null;
                      return (
                        <input
                          type="number"
                          value={priceData[field] ?? ''}
                          onChange={(e) => updatePrice(row, field, e.target.value)}
                          placeholder={isDefaultScope ? '0' : (fallback[field] ? String(fallback[field]) : '—')}
                          title={!isDefaultScope ? `Prix par défaut : ${fallback[field] || 'non défini'}` : undefined}
                          className={`w-24 px-3 py-2 border rounded text-center focus:ring-2 focus:ring-blue-500 focus:outline-none ${isOverride ? 'border-orange-400 bg-orange-50 font-bold' : 'border-gray-300'}`}
                        />
                      );
                    };
                    return (
                      <tr
                        key={`${row.level}-${row.subject}-${row.professor}`}
                        className={idx % 2 === 0 ? 'bg-white hover:bg-blue-50 border' : 'bg-gray-50 hover:bg-blue-50 border'}
                      >
                        <td className="px-6 py-4 text-sm font-semibold text-blue-700 border border-gray-200">{row.level}</td>
                        <td className="px-6 py-4 text-sm border border-gray-200">{row.subject}</td>
                        <td className="px-6 py-4 text-sm border border-gray-200">{row.professor}</td>
                        <td className="px-6 py-4 text-center border border-gray-200">{renderInput('unitPrice')}</td>
                        <td className="px-6 py-4 text-center border border-gray-200">{renderInput('packPrice')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default PriceManager;
