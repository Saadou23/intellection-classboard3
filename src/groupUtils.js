import { getSessionLevels } from './levelUtils';

// Groupes d'une séance (tableau `groupes`, ou ancien champ `groupe`), normalisés : "g1 " -> "G1"
export const getSessionGroups = (s) => {
  const raw = s.groupes?.length > 0 ? s.groupes : (s.groupe ? [s.groupe] : []);
  return raw.map(g => String(g).trim().toUpperCase()).filter(Boolean);
};

const groupNumber = (g) => parseInt(g.replace(/\D/g, ''), 10) || 0;

/**
 * « Dernier groupe » : pour chaque filiale + période + niveau + matière + professeur,
 * ne garde que les séances du groupe au numéro le plus élevé.
 * - Le niveau fait partie de la clé : un prof qui a G2 en 2BAC SEXP ne masque plus son G1 en 2BAC ECO.
 * - Une séance multi-niveaux est gardée si elle contient le dernier groupe pour au moins un de ses niveaux.
 * - Une séance sans groupe n'est jamais masquée (elle reste visible pour être corrigée).
 * @param onlyLevel si un niveau est filtré, seul ce niveau sert de clé
 */
export const applyLastGroupFilter = (sessions, onlyLevel = null) => {
  const keysOf = (s) => {
    const levels = onlyLevel ? [onlyLevel] : getSessionLevels(s);
    return (levels.length ? levels : ['?']).map(l =>
      [s.branch || '', s.period || 'normal', l, s.subject || '', s.professor || ''].join('__')
    );
  };

  const lastByKey = {};
  sessions.forEach(s => {
    const groups = getSessionGroups(s);
    if (!groups.length) return;
    const top = Math.max(...groups.map(groupNumber));
    keysOf(s).forEach(k => {
      if (lastByKey[k] === undefined || top > lastByKey[k]) lastByKey[k] = top;
    });
  });

  return sessions.filter(s => {
    const groups = getSessionGroups(s);
    if (!groups.length) return true;
    const nums = groups.map(groupNumber);
    return keysOf(s).some(k => nums.includes(lastByKey[k]));
  });
};
