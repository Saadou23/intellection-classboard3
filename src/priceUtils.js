// Prix des cours : prix par défaut (settings/prices) + prix spécifiques par filiale
// (settings/prices__<filiale>). Structure identique : { niveau: { matière: { prof: { unitPrice, packPrice } } } }
import { db } from './firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';

export const DEFAULT_PRICES_DOC = 'prices';
export const branchPricesDocId = (branch) => `prices__${branch}`;

const pricesDocId = (branch) => (branch ? branchPricesDocId(branch) : DEFAULT_PRICES_DOC);

export const hasPriceValue = (p) =>
  !!p && ((p.unitPrice !== '' && p.unitPrice != null) || (p.packPrice !== '' && p.packPrice != null));

// branch vide/null = prix par défaut
export const loadPriceDoc = async (branch = null) => {
  const snap = await getDoc(doc(db, 'settings', pricesDocId(branch)));
  return snap.exists() ? snap.data() : {};
};

export const savePriceDoc = async (prices, branch = null) => {
  await setDoc(doc(db, 'settings', pricesDocId(branch)), prices);
};

const isSet = (v) => v !== '' && v != null;

// Prix effectifs : chaque prix (unitaire, pack) de la filiale remplace le prix par défaut quand il est renseigné
export const mergePrices = (defaults = {}, overrides = {}) => {
  const result = {};
  [defaults, overrides].forEach((source, isOverride) => {
    Object.entries(source || {}).forEach(([level, subjects]) => {
      if (!subjects || typeof subjects !== 'object') return;
      Object.entries(subjects).forEach(([subject, profs]) => {
        if (!profs || typeof profs !== 'object') return;
        Object.entries(profs).forEach(([prof, price]) => {
          if (isOverride && !hasPriceValue(price)) return;
          result[level] = result[level] || {};
          result[level][subject] = result[level][subject] || {};
          const base = result[level][subject][prof] || {};
          result[level][subject][prof] = {
            ...base,
            ...price,
            unitPrice: isSet(price.unitPrice) ? price.unitPrice : (base.unitPrice ?? ''),
            packPrice: isSet(price.packPrice) ? price.packPrice : (base.packPrice ?? ''),
          };
        });
      });
    });
  });
  return result;
};

// Prix à appliquer pour une filiale (par défaut + spécifiques à la filiale)
export const loadEffectivePrices = async (branch) => {
  const [defaults, overrides] = await Promise.all([
    loadPriceDoc(null),
    branch ? loadPriceDoc(branch) : Promise.resolve({}),
  ]);
  return mergePrices(defaults, overrides);
};
