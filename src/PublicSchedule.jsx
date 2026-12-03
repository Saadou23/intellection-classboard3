import React, { useState, useEffect, useMemo } from 'react';
import { getAllPeriods, getPeriodIcon } from './periodUtils';
import { sessionIncludesLevel, getSessionLevels } from './levelUtils';
import { Clock, MapPin, BookOpen, User, Home, ChevronRight, ChevronLeft, Phone, Users, FileDown } from 'lucide-react';
import { db } from './firebase';
import { normalizeSessionsStatus } from './sessionStatus';
import { doc, getDoc } from 'firebase/firestore';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import PromotionDisplay from './PromotionDisplay';
import CategoryLevelSelect from './CategoryLevelSelect';
import CascadeLevelSelector from './CascadeLevelSelector';
import { applyLastGroupFilter } from './groupUtils';
import { loadEffectivePrices, hasPriceValue } from './priceUtils';

const daysOfWeek = [
  { value: 1, label: 'Lundi',    ar: 'الإثنين' },
  { value: 2, label: 'Mardi',    ar: 'الثلاثاء' },
  { value: 3, label: 'Mercredi', ar: 'الأربعاء' },
  { value: 4, label: 'Jeudi',    ar: 'الخميس' },
  { value: 5, label: 'Vendredi', ar: 'الجمعة' },
  { value: 6, label: 'Samedi',   ar: 'السبت' },
  { value: 0, label: 'Dimanche', ar: 'الأحد' },
];

const COLORS = [
  { border: 'border-l-red-500',    badge: 'bg-red-100 text-red-800' },
  { border: 'border-l-blue-500',   badge: 'bg-blue-100 text-blue-800' },
  { border: 'border-l-green-500',  badge: 'bg-green-100 text-green-800' },
  { border: 'border-l-purple-500', badge: 'bg-purple-100 text-purple-800' },
  { border: 'border-l-orange-500', badge: 'bg-orange-100 text-orange-800' },
  { border: 'border-l-teal-500',   badge: 'bg-teal-100 text-teal-800' },
  { border: 'border-l-pink-500',   badge: 'bg-pink-100 text-pink-800' },
  { border: 'border-l-yellow-500', badge: 'bg-yellow-100 text-yellow-800' },
];

const BRANCH_INFO = {
  'Hay Salam': {
    img: '/branch-hay-salam.jpg',
    fr: 'Hay Salam, à côté du café Qualita',
    ar: 'حي السلام، بجانب مقهى كواليتا',
  },
  'Doukkali': {
    img: '/branch-doukkali.jpg',
    fr: 'Av. Chouaib Doukkali, en face clinique Sekkat',
    ar: 'ش. شعيب الدكالي، فوق جمعية محاربة السكري',
  },
  'Saada': {
    img: '/branch-saada.jpg',
    fr: 'En face école Ilyas, à côté de l\'auto école',
    ar: 'أمام مدرسة إلياس، بجانب مدرسة تعليم السياقة',
  },
};


/* ── Bilingual label ─────────────────────────────────────── */
const Bi = ({ fr, ar, className = '' }) => (
  <div className={className}>
    <span className="block">{fr}</span>
    <span className="block text-right" dir="rtl" style={{ fontFamily: "'Cairo', 'Segoe UI', sans-serif" }}>{ar}</span>
  </div>
);

/* ── Tri personnalisé des niveaux ─────────────────────────────── */
const sortLevelsByOrder = (levels) => {
  const categorizeLevel = (level) => {
    // Primaire
    if (level.includes('PRIMAIRE') || level.includes('6')) {
      return { category: 0, section: 'Primaire', priority: 1, branch: null };
    }

    // Collège
    if (level.match(/^[123]AC/)) {
      const match = level.match(/^(\d)AC/);
      const year = match ? parseInt(match[1]) : 0;
      return { category: 1, section: 'Collège', priority: year, branch: null };
    }

    // Lycée - TRONC COMMUN
    if (level === 'TC' || level === 'TRONC COMMUN') {
      return { category: 2, section: 'Lycée', priority: 1, branch: null };
    }

    // Lycée - 1BAC avec branches
    if (level.startsWith('1BAC')) {
      const branch = level.substring(4).trim() || 'Général';
      return { category: 2, section: 'Lycée', priority: 2, year: 1, branch };
    }

    // Lycée - 2BAC avec branches
    if (level.startsWith('2BAC')) {
      const branch = level.substring(4).trim() || 'Général';
      return { category: 2, section: 'Lycée', priority: 3, year: 2, branch };
    }

    // Autres niveaux
    return { category: 999, section: 'Autre', priority: 999, branch: null };
  };

  return [...levels].sort((a, b) => {
    const catA = categorizeLevel(a);
    const catB = categorizeLevel(b);

    // Comparer par catégorie d'abord
    if (catA.category !== catB.category) {
      return catA.category - catB.category;
    }

    // Même catégorie - comparer par priority (year pour collège)
    if (catA.priority !== catB.priority) {
      return catA.priority - catB.priority;
    }

    // Si c'est un BAC avec branches
    if (catA.branch && catB.branch) {
      return catA.branch.localeCompare(catB.branch);
    }

    // Fallback: tri alphabétique
    return a.localeCompare(b);
  });
};

/* ── Contact footer strip ────────────────────────────────── */
const ContactStrip = () => (
  <div className="mt-6 flex flex-col items-center gap-1">
    <a
      href="tel:0649698737"
      className="flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white px-4 py-2 rounded-full text-sm font-semibold transition-colors"
    >
      <Phone className="w-4 h-4" />
      0649 69 87 37
    </a>
    <p className="text-white/50 text-xs" dir="rtl">للمزيد من المعلومات · Pour plus d'informations</p>
  </div>
);

/* ═══════════════════════════════════════════════════════════ */
const PublicSchedule = () => {
  const [allSessions, setAllSessions]           = useState([]);
  const [loading, setLoading]                   = useState(true);
  const [branches, setBranches]                 = useState([]);
  const [availablePeriods, setAvailablePeriods] = useState([]);

  /* wizard */
  const [showWizard, setShowWizard]   = useState(true);
  const [wizardStep, setWizardStep]   = useState(1);
  const [tempBranch, setTempBranch]   = useState(null);
  const [tempCategory, setTempCategory] = useState(null);
  const [tempLevel, setTempLevel]     = useState(null);
  const [tempGroup, setTempGroup]     = useState(null);
  const [tempGroupsForWizard, setTempGroupsForWizard] = useState([]);
  const [allLevels, setAllLevels]     = useState([]);
  const [levelCategories, setLevelCategories] = useState({});

  /* schedule filters */
  const [filterBranch, setFilterBranch]               = useState('');
  const [filterLevel, setFilterLevel]                 = useState('');
  const [filterCategory, setFilterCategory]           = useState(null);
  const [filterPeriod, setFilterPeriod]               = useState('normal');
  const [filterLastGroupOnly, setFilterLastGroupOnly] = useState(false);
  const [filterGroup, setFilterGroup]                 = useState('');
  const [availableGroups, setAvailableGroups]         = useState([]);
  const [availableLevelsForFilter, setAvailableLevelsForFilter] = useState([]);
  const [prices, setPrices]                           = useState({});

  // Prix effectifs de la filiale (prix par défaut + prix spécifiques à la filiale)
  useEffect(() => {
    if (!filterBranch) { setPrices({}); return; }
    let cancelled = false;
    loadEffectivePrices(filterBranch)
      .then(p => { if (!cancelled) setPrices(p || {}); })
      .catch(e => { console.error('Erreur chargement prix:', e); if (!cancelled) setPrices({}); });
    return () => { cancelled = true; };
  }, [filterBranch]);

  // Prix d'une séance : niveau filtré en priorité, sinon les niveaux de la séance
  const getSessionPrice = (session) => {
    if (!session?.subject || !session?.professor) return null;
    const levels = [];
    if (filterLevel && sessionIncludesLevel(session, filterLevel)) levels.push(filterLevel);
    getSessionLevels(session).forEach(l => { if (!levels.includes(l)) levels.push(l); });
    for (const level of levels) {
      const p = prices[level.trim()]?.[session.subject]?.[session.professor];
      if (hasPriceValue(p)) return p;
    }
    return null;
  };

  const hasValue = (v) => v !== '' && v != null;



  // Charger les catégories depuis Firebase
  useEffect(() => {
    const loadCategories = async () => {
      try {
        const docRef = doc(db, 'settings', 'levelCategories');
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          setLevelCategories(docSnap.data().categories || getDefaultCategories());
        } else {
          setLevelCategories(getDefaultCategories());
        }
      } catch (error) {
        console.error('Erreur chargement catégories:', error);
        setLevelCategories(getDefaultCategories());
      }
    };
    loadCategories();
  }, []);

  const getDefaultCategories = () => ({
    '🏫 Primaire': ['6 PRIMAIRE'],
    '🎓 Collège': ['1AC', '2AC', '3AC'],
    '📚 Lycée': ['TRONC COMMUN', '1 BAC SC ECO', '1 BAC SEXP', '1 BAC SM', '2 BAC S.EXP & TECH', '2 BAC ECO', '2 BAC SM A & B'],
  });

  // Fermer le wizard quand le centre est sélectionné
  useEffect(() => {
    if (filterBranch) {
      setShowWizard(false);
    }
  }, [filterBranch]);

  /* ── Load all data on mount ── */
  useEffect(() => {
    const init = async () => {
      setLoading(true);
      try {
        const settingsSnap = await getDoc(doc(db, 'settings', 'branches'));
        let branchList = [];
        if (settingsSnap.exists()) {
          const data = settingsSnap.data();
          const arr  = data.branches || [];
          branchList = arr.map(b => (typeof b === 'string' ? b : b.name)).filter(Boolean);
          setAvailablePeriods(getAllPeriods(arr));
        }
        if (!branchList.length) branchList = ['Hay Salam', 'Doukkali', 'Saada'];
        setBranches(branchList);

        const results = await Promise.all(
          branchList.map(branch =>
            getDoc(doc(db, 'branches', branch)).then(snap =>
              snap.exists() ? normalizeSessionsStatus(snap.data().sessions || []).map(s => ({ ...s, branch })) : []
            )
          )
        );
        setAllSessions(results.flat());
      } catch (e) {
        console.error('Erreur chargement:', e);
      } finally {
        setLoading(false);
      }
    };

    /* URL params → skip wizard */
    const params = new URLSearchParams(window.location.search);
    const bp = params.get('branch'), lp = params.get('level'), pp = params.get('period');
    if (bp && lp) {
      setFilterBranch(bp); setFilterLevel(lp);
      if (pp) setFilterPeriod(pp);
      setShowWizard(false);
    }

    init();
  }, []);

  /* levels for the selected branch */
  useEffect(() => {
    if (!tempBranch) return;
    const src = allSessions.filter(s => s.branch === tempBranch);
    const set = new Set();
    src.forEach(s => getSessionLevels(s).forEach(l => set.add(l)));
    setAllLevels(sortLevelsByOrder([...set]));
  }, [tempBranch, allSessions]);

  /* groups for the selected branch and level in wizard */
  useEffect(() => {
    if (!tempBranch || !tempLevel) {
      setTempGroupsForWizard([]);
      return;
    }

    let filtered = allSessions.filter(s => s.branch === tempBranch && s.status !== 'cancelled');
    filtered = filtered.filter(s => sessionIncludesLevel(s, tempLevel));

    const groupsSet = new Set();
    filtered.forEach(s => {
      if (s.groupes?.length > 0) {
        s.groupes.forEach(g => groupsSet.add(g));
      } else if (s.groupe) {
        groupsSet.add(s.groupe);
      }
    });

    const groups = [...groupsSet].sort((a, b) => {
      const numA = parseInt(a.replace(/\D/g, '')) || 0;
      const numB = parseInt(b.replace(/\D/g, '')) || 0;
      return numA - numB;
    });

    setTempGroupsForWizard(groups);
  }, [tempBranch, tempLevel, allSessions]);

  // Charger les niveaux disponibles selon la branche sélectionnée
  useEffect(() => {
    if (!filterBranch) {
      setAvailableLevelsForFilter([]);
      return;
    }

    const branchSessions = allSessions.filter(s => s.branch === filterBranch && s.status !== 'cancelled');
    const levelsSet = new Set();
    branchSessions.forEach(s => {
      const sessionLevels = getSessionLevels(s);
      sessionLevels.forEach(level => levelsSet.add(level));
    });

    const levels = sortLevelsByOrder([...levelsSet]);
    setAvailableLevelsForFilter(levels);
  }, [filterBranch, allSessions]);

  // Charger les groupes disponibles selon la branche et le niveau
  useEffect(() => {
    if (!filterBranch) {
      setAvailableGroups([]);
      setFilterGroup('');
      return;
    }

    let filtered = allSessions.filter(s => s.branch === filterBranch && s.status !== 'cancelled');

    if (filterLevel) {
      filtered = filtered.filter(s => sessionIncludesLevel(s, filterLevel));
    }

    const groupsSet = new Set();
    filtered.forEach(s => {
      if (s.groupes?.length > 0) {
        s.groupes.forEach(g => groupsSet.add(g));
      } else if (s.groupe) {
        groupsSet.add(s.groupe);
      }
    });

    const groups = [...groupsSet].sort((a, b) => {
      const numA = parseInt(a.replace(/\D/g, '')) || 0;
      const numB = parseInt(b.replace(/\D/g, '')) || 0;
      return numA - numB;
    });

    setAvailableGroups(groups);
  }, [filterBranch, filterLevel, allSessions]);

  /* subject → color map */
  const subjectColorMap = useMemo(() => {
    const map = {}; let ci = 0;
    allSessions.forEach(s => { if (s.subject && !map[s.subject]) map[s.subject] = COLORS[ci++ % COLORS.length]; });
    return map;
  }, [allSessions]);

  /* filtered sessions (client-side, reactive) */
  const filteredSessions = useMemo(() => {
    let list = allSessions.filter(s => s.status !== 'cancelled');
    list = filterPeriod === 'normal'
      ? list.filter(s => !s.period || s.period === null)
      : list.filter(s => s.period === filterPeriod);
    if (filterBranch) list = list.filter(s => s.branch === filterBranch);
    if (filterLevel)  list = list.filter(s => sessionIncludesLevel(s, filterLevel));
    if (filterGroup) {
      list = list.filter(s => {
        if (s.groupes?.length > 0) {
          return s.groupes.includes(filterGroup);
        } else if (s.groupe) {
          return s.groupe === filterGroup;
        }
        return false;
      });
    }
    if (filterLastGroupOnly) list = applyLastGroupFilter(list, filterLevel || null);
    list.sort((a, b) =>
      a.dayOfWeek !== b.dayOfWeek ? a.dayOfWeek - b.dayOfWeek : a.startTime.localeCompare(b.startTime)
    );
    return list;
  }, [allSessions, filterBranch, filterLevel, filterPeriod, filterLastGroupOnly, filterGroup]);

  /* Détecteur de doublons de matière */
  const hasDuplicateSubjects = useMemo(() => {
    const subjectProfessors = {};
    filteredSessions.forEach(session => {
      if (session.subject) {
        if (!subjectProfessors[session.subject]) {
          subjectProfessors[session.subject] = new Set();
        }
        if (session.professor) {
          subjectProfessors[session.subject].add(session.professor);
        }
      }
    });
    // Vérifier s'il y a une matière avec 2+ professeurs
    return Object.values(subjectProfessors).some(professors => professors.size > 1);
  }, [filteredSessions]);

  const handleWizardComplete = (period) => {
    setFilterBranch(tempBranch);
    setFilterCategory(tempCategory);
    setFilterLevel(tempLevel);
    setFilterGroup(tempGroup);
    setFilterPeriod(period);
    setShowWizard(false);
    setWizardStep(1);
  };

  // Trouver les branches où un niveau est disponible
  const getBranchesWithLevel = (level) => {
    if (!level) return [];
    const branchesSet = new Set();
    allSessions.forEach(s => {
      if (s.status !== 'cancelled' && sessionIncludesLevel(s, level)) {
        branchesSet.add(s.branch);
      }
    });
    return Array.from(branchesSet).sort();
  };

  const handleReset = () => {
    setShowWizard(true);
    setWizardStep(1);
    setTempBranch(null);
    setTempLevel(null);
    setTempGroup(null);
    setFilterBranch('');
    setFilterLevel('');
    setFilterGroup('');
    setFilterPeriod('normal');
    setFilterLastGroupOnly(false);
  };

  // Charge une image publique en dataURL (pour le logo du PDF)
  const loadImageForPdf = (src) => new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext('2d').drawImage(img, 0, 0);
        resolve({ data: canvas.toDataURL('image/png'), ratio: img.naturalWidth / img.naturalHeight });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });

  const exportScheduleToPDF = async () => {
    try {
      if (filteredSessions.length === 0) {
        alert('Aucune séance à exporter');
        return;
      }

      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const PAGE_W = 297;
      const PAGE_H = 210;
      const M = 14; // marge
      const RED = [220, 38, 38];
      const DARK = [17, 24, 39];
      const GRAY = [107, 114, 128];
      const LIGHT = [249, 250, 251];
      const GREEN = [21, 128, 61];
      const AMBER = [180, 83, 9];

      /* ── En-tête ── */
      const HEADER_H = 30;
      pdf.setFillColor(...DARK);
      pdf.rect(0, 0, PAGE_W, HEADER_H, 'F');
      pdf.setFillColor(...RED);
      pdf.rect(0, HEADER_H, PAGE_W, 1.5, 'F');

      let textX = M;
      const logo = await loadImageForPdf('/logo-intellection.png');
      if (logo) {
        const h = 22;
        const w = Math.min(h * logo.ratio, 60);
        pdf.setFillColor(255, 255, 255);
        pdf.roundedRect(M, 4, w + 6, h, 3, 3, 'F');
        pdf.addImage(logo.data, 'PNG', M + 3, 4, w, h);
        textX = M + w + 14;
      }

      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(20);
      pdf.text('EMPLOI DU TEMPS', textX, 14);

      const pdfPeriod = filterPeriod !== 'normal' ? availablePeriods.find(p => p.id === filterPeriod)?.name : null;
      const subtitle = [filterBranch, filterLevel, filterGroup, pdfPeriod].filter(Boolean).join('  ·  ');
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(11);
      pdf.setTextColor(209, 213, 219);
      pdf.text(subtitle, textX, 22);

      pdf.setFontSize(8.5);
      pdf.text(`Édité le ${new Date().toLocaleDateString('fr-FR')}`, PAGE_W - M, 12, { align: 'right' });
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(11);
      pdf.setTextColor(255, 255, 255);
      pdf.text('0649 69 87 37', PAGE_W - M, 20, { align: 'right' });

      let y = HEADER_H + 9;

      /* ── Avertissement doublons ── */
      if (hasDuplicateSubjects) {
        pdf.setFillColor(254, 242, 242);
        pdf.setDrawColor(...RED);
        pdf.setLineWidth(0.4);
        pdf.roundedRect(M, y - 5, PAGE_W - 2 * M, 10, 2, 2, 'FD');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9);
        pdf.setTextColor(...RED);
        pdf.text('ATTENTION :', M + 4, y + 1.2);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(...DARK);
        pdf.text(
          "Si deux professeurs s'affichent pour la même matière, assistez chez le professeur choisi lors de votre inscription.",
          M + 27, y + 1.2
        );
        y += 12;
      }

      /* ── Séances par jour ── */
      const anyPrice = filteredSessions.some(s => hasValue(getSessionPrice(s)?.unitPrice));
      const anyPack = filteredSessions.some(s => hasValue(getSessionPrice(s)?.packPrice));

      daysOfWeek.forEach(day => {
        const daySessions = filteredSessions.filter(s => s.dayOfWeek === day.value);
        if (!daySessions.length) return;

        // Garder le titre du jour avec au moins 2 lignes du tableau
        if (y > PAGE_H - 40) {
          pdf.addPage();
          y = 18;
        }

        // Pastille du jour
        const label = day.label.toUpperCase();
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10);
        const pillW = pdf.getTextWidth(label) + 10;
        pdf.setFillColor(...RED);
        pdf.roundedRect(M, y - 4.5, pillW, 7, 3.5, 3.5, 'F');
        pdf.setTextColor(255, 255, 255);
        pdf.text(label, M + 5, y + 0.4);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8.5);
        pdf.setTextColor(...GRAY);
        pdf.text(`${daySessions.length} cours`, M + pillW + 3, y + 0.4);
        pdf.setDrawColor(229, 231, 235);
        pdf.setLineWidth(0.3);
        pdf.line(M + pillW + 20, y - 1, PAGE_W - M, y - 1);
        y += 5;

        const head = ['Horaire', 'Matière', 'Professeur', 'Groupe(s)', 'Salle'];
        if (anyPrice) head.push('Prix');
        if (anyPack) head.push('Pack +3');

        autoTable(pdf, {
          startY: y,
          head: [head],
          body: daySessions.map(s => {
            const row = [
              `${s.startTime?.substring(0, 5) || ''} - ${s.endTime?.substring(0, 5) || ''}`,
              s.subject || '-',
              s.professor || '-',
              s.groupes?.length > 0 ? s.groupes.join(', ') : (s.groupe || '-'),
              s.room ? `Salle ${s.room}` : '-',
            ];
            const p = getSessionPrice(s);
            if (anyPrice) row.push(hasValue(p?.unitPrice) ? `${p.unitPrice} DH` : '-');
            if (anyPack) row.push(hasValue(p?.packPrice) ? `${p.packPrice} DH` : '-');
            return row;
          }),
          theme: 'plain',
          margin: { left: M, right: M, top: 18, bottom: 16 },
          styles: { font: 'helvetica', fontSize: 9.5, cellPadding: { top: 3, bottom: 3, left: 4, right: 4 }, textColor: DARK, valign: 'middle', lineColor: [229, 231, 235] },
          headStyles: { fillColor: [243, 244, 246], textColor: GRAY, fontStyle: 'bold', fontSize: 8.5 },
          alternateRowStyles: { fillColor: LIGHT },
          columnStyles: {
            0: { cellWidth: 32, fontStyle: 'bold' },
            1: { fontStyle: 'bold' },
            4: { cellWidth: 28 },
            ...(anyPrice ? { 5: { cellWidth: 28, halign: 'right', fontStyle: 'bold', textColor: GREEN } } : {}),
            ...(anyPack ? { [anyPrice ? 6 : 5]: { cellWidth: 28, halign: 'right', fontStyle: 'bold', textColor: AMBER } } : {}),
          },
          didParseCell: (data) => {
            if (data.section === 'body') {
              data.cell.styles.lineWidth = { bottom: 0.2 };
            }
          },
          didDrawCell: (data) => {
            // Liseré rouge à gauche de chaque ligne
            if (data.section === 'body' && data.column.index === 0) {
              pdf.setFillColor(...RED);
              pdf.rect(data.cell.x, data.cell.y, 1, data.cell.height, 'F');
            }
          },
        });

        y = pdf.lastAutoTable.finalY + 10;
      });

      /* ── Pied de page sur chaque page ── */
      const pageCount = pdf.getNumberOfPages();
      for (let i = 1; i <= pageCount; i++) {
        pdf.setPage(i);
        pdf.setDrawColor(229, 231, 235);
        pdf.setLineWidth(0.3);
        pdf.line(M, PAGE_H - 10, PAGE_W - M, PAGE_H - 10);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(...GRAY);
        pdf.text('INTELLECTION · Centre de Soutien · 0649 69 87 37', M, PAGE_H - 5.5);
        pdf.text(`Page ${i} / ${pageCount}`, PAGE_W - M, PAGE_H - 5.5, { align: 'right' });
      }

      const safe = (v) => (v || '').toString().replace(/[^\w-]+/g, '_');
      const fileName = `emploi_${safe(filterBranch) || 'public'}_${safe(filterLevel)}${filterGroup ? '_' + safe(filterGroup) : ''}_${new Date().toISOString().split('T')[0]}.pdf`;
      pdf.save(fileName);
    } catch (error) {
      console.error('Erreur génération PDF:', error);
      alert(`Erreur lors de la génération du PDF: ${error.message}`);
    }
  };


  /* ── LOADING ─────────────────────────────────────────────── */
  if (loading) {
    return (
      <div className="min-h-screen bg-gray-900 flex flex-col items-center justify-center gap-6">
        <img src="/logo-intellection.png" alt="Intellection" className="h-40 object-contain" style={{ filter: 'brightness(0) invert(1)' }} />
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-red-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-white/60 text-sm">Chargement… / جارٍ التحميل…</p>
        </div>
      </div>
    );
  }

  /* ── WIZARD ──────────────────────────────────────────────── */
  if (showWizard) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-4"
        style={{ background: 'linear-gradient(135deg, #111827 0%, #1f1f1f 60%, #7f1d1d 100%)' }}
      >
        {/* Logo */}
        <img src="/logo-intellection.png" alt="Intellection" className="h-40 object-contain mb-6" style={{ filter: 'brightness(0) invert(1)' }} />

        {/* Card */}
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">

          {/* Red progress bar header */}
          <div className="bg-red-600 px-6 pt-5 pb-4">
            <Bi
              fr="Emploi du Temps"
              ar="جدول الدروس"
              className="text-center text-white font-bold text-lg leading-snug"
            />
            <div className="flex justify-center mt-3 gap-1.5">
              {[1, 2, 3, 4].map(s => (
                <div key={s} className={`h-1 rounded-full transition-all duration-300 ${s <= wizardStep ? 'bg-white w-10' : 'bg-red-400 w-4'}`} />
              ))}
            </div>
          </div>

          <div className="p-6">

            {/* ── Step 1 : Centre ── */}
            {wizardStep === 1 && (
              <div>
                <Bi
                  fr="Choisissez votre centre"
                  ar="اختر المركز الأقرب إليك"
                  className="text-center text-gray-800 font-bold text-lg mb-1"
                />
                <p className="text-center text-xs text-gray-400 mb-5">Étape 1 / 4 · الخطوة 1 من 4</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {branches.map(branch => (
                    <button
                      key={branch}
                      onClick={() => { setTempBranch(branch); setWizardStep(2); }}
                      className="rounded-xl overflow-hidden border-2 border-gray-200 hover:border-red-500 transition-all group shadow-sm hover:shadow-md"
                    >
                      {/* Photo en haut */}
                      <div className="relative w-full h-32 overflow-hidden bg-gray-200">
                        <img
                          src={BRANCH_INFO[branch]?.img}
                          alt={branch}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        {/* Overlay gradient + text */}
                        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/60 flex items-end">
                          <div className="w-full p-3">
                            <h3 className="font-bold text-white text-lg">{branch}</h3>
                          </div>
                        </div>
                      </div>

                      {/* Adresse en dessous */}
                      <div className="p-4 bg-white">
                        <div className="text-xs text-gray-600 leading-tight font-medium">
                          {BRANCH_INFO[branch]?.fr}
                        </div>
                        <div className="text-xs text-gray-400 leading-tight mt-2" dir="rtl" style={{ fontFamily: "'Cairo','Segoe UI',sans-serif" }}>
                          {BRANCH_INFO[branch]?.ar}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* ── Step 2 : Catégorie ── */}
            {wizardStep === 2 && (
              <div>
                <Bi
                  fr="Sélectionnez une catégorie"
                  ar="اختر الفئة"
                  className="text-center text-gray-900 font-black text-2xl mb-3"
                />
                <p className="text-center text-sm text-gray-500 mb-5 font-semibold">Étape 2 / 4 · الخطوة 2 من 4</p>
                <div className="flex justify-center mb-6">
                  <span className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-red-50 to-red-100 text-red-700 text-sm rounded-full font-bold border-2 border-red-200">
                    <MapPin className="w-4 h-4" /> {tempBranch}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-4 mb-6">
                  {Object.entries(levelCategories).map(([category, levels]) => (
                    <button
                      key={category}
                      onClick={() => { setTempCategory(category); setWizardStep(3); }}
                      className="p-6 border-3 border-green-200 rounded-2xl hover:border-red-500 hover:bg-gradient-to-br hover:from-red-50 hover:to-red-100 transition-all group text-center shadow-md hover:shadow-lg"
                    >
                      <div className="w-14 h-14 bg-green-100 group-hover:bg-red-200 rounded-2xl mx-auto mb-3 flex items-center justify-center transition-colors shadow-sm">
                        <BookOpen className="w-7 h-7 text-green-600 group-hover:text-red-700 transition-colors" />
                      </div>
                      <div className="font-black text-gray-900 text-sm group-hover:text-red-700 transition-colors">{category}</div>
                      <div className="text-xs text-gray-500 mt-1">({levels.length} niveau{levels.length > 1 ? 'x' : ''})</div>
                    </button>
                  ))}
                </div>

                <button
                  onClick={() => { setWizardStep(1); setTempBranch(null); setTempCategory(null); }}
                  className="w-full py-2.5 flex items-center justify-center gap-1.5 text-sm text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" /> Retour · رجوع
                </button>
              </div>
            )}

            {/* ── Step 3 : Niveau ── */}
            {wizardStep === 3 && (
              <div>
                <Bi
                  fr="Choisissez votre niveau"
                  ar="اختر مستواك الدراسي"
                  className="text-center text-gray-900 font-black text-2xl mb-3"
                />
                <p className="text-center text-sm text-gray-500 mb-5 font-semibold">Étape 3 / 4 · الخطوة 3 من 4</p>
                <div className="flex justify-center flex-wrap gap-2 mb-4">
                  <span className="px-3 py-1 bg-red-50 text-red-700 text-xs rounded-full font-semibold">{tempBranch}</span>
                  <span className="px-3 py-1 bg-green-100 text-green-700 text-xs rounded-full font-semibold">{tempCategory}</span>
                </div>

                {levelCategories[tempCategory]?.length === 0 ? (
                  <p className="text-center text-gray-400 text-sm py-8">Aucun niveau disponible</p>
                ) : (
                  <div className="grid grid-cols-2 gap-4 mb-6">
                    {levelCategories[tempCategory]?.map(level => (
                      <button
                        key={level}
                        onClick={() => { setTempLevel(level); setWizardStep(4); }}
                        className="p-6 border-3 border-blue-200 rounded-2xl hover:border-red-500 hover:bg-gradient-to-br hover:from-red-50 hover:to-red-100 transition-all group text-center shadow-md hover:shadow-lg"
                      >
                        <div className="w-14 h-14 bg-blue-100 group-hover:bg-red-200 rounded-2xl mx-auto mb-3 flex items-center justify-center transition-colors shadow-sm">
                          <BookOpen className="w-7 h-7 text-blue-600 group-hover:text-red-700 transition-colors" />
                        </div>
                        <div className="font-black text-gray-900 text-lg group-hover:text-red-700 transition-colors">{level}</div>
                      </button>
                    ))}
                  </div>
                )}

                <button
                  onClick={() => { setWizardStep(2); setTempCategory(null); }}
                  className="w-full py-2.5 flex items-center justify-center gap-1.5 text-sm text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" /> Retour · رجوع
                </button>
              </div>
            )}

            {/* ── Step 4 : Groupe ── */}
            {wizardStep === 4 && (
              <div>
                <Bi
                  fr="Choisissez votre groupe"
                  ar="اختر مجموعتك"
                  className="text-center text-gray-900 font-black text-2xl mb-3"
                />
                <p className="text-center text-sm text-gray-500 mb-5 font-semibold">Étape 4 / 4 · الخطوة 4 من 4</p>
                <div className="flex justify-center flex-wrap gap-2 mb-4">
                  <span className="px-3 py-1 bg-red-50 text-red-700 text-xs rounded-full font-semibold">{tempBranch}</span>
                  <span className="px-3 py-1 bg-green-100 text-green-700 text-xs rounded-full font-semibold">{tempCategory}</span>
                  <span className="px-3 py-1 bg-blue-100 text-blue-700 text-xs rounded-full font-semibold">{tempLevel}</span>
                </div>

                {tempGroupsForWizard.length === 0 ? (
                  <div className="text-center py-8">
                    <p className="text-gray-400 text-sm">Aucun groupe disponible pour ce niveau</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 mb-6">
                    {tempGroupsForWizard.map(group => (
                      <button
                        key={group}
                        onClick={() => { setTempGroup(group); setWizardStep(4); }}
                        className="p-4 border-3 border-purple-200 rounded-xl hover:border-red-500 hover:bg-gradient-to-br hover:from-red-50 hover:to-red-100 transition-all group text-center shadow-md hover:shadow-lg"
                      >
                        <div className="w-12 h-12 bg-purple-100 group-hover:bg-red-200 rounded-xl mx-auto mb-2 flex items-center justify-center transition-colors shadow-sm">
                          <Users className="w-6 h-6 text-purple-600 group-hover:text-red-700 transition-colors" />
                        </div>
                        <div className="font-bold text-gray-900 text-lg group-hover:text-red-700 transition-colors">{group}</div>
                      </button>
                    ))}
                  </div>
                )}

                <button
                  onClick={() => { setWizardStep(2); setTempLevel(null); }}
                  className="w-full py-2.5 flex items-center justify-center gap-1.5 text-sm text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" /> Retour · رجوع
                </button>
              </div>
            )}

            {/* ── Step 4 : Période ── */}
            {wizardStep === 4 && (
              <div>
                <Bi
                  fr="Choisissez la période"
                  ar="اختر الفترة الزمنية"
                  className="text-center text-gray-800 font-bold text-lg mb-1"
                />
                <p className="text-center text-xs text-gray-400 mb-2">Étape 4 / 4 · الخطوة 4 من 4</p>
                <div className="flex justify-center flex-wrap gap-2 mb-4">
                  <span className="px-3 py-1 bg-red-50 text-red-700 text-xs rounded-full font-semibold">{tempBranch}</span>
                  <span className="px-3 py-1 bg-blue-100 text-blue-700 text-xs rounded-full font-semibold">{tempLevel}</span>
                  <span className="px-3 py-1 bg-purple-100 text-purple-700 text-xs rounded-full font-semibold">{tempGroup}</span>
                </div>

                <div className="space-y-3 mb-4">
                  <button
                    onClick={() => handleWizardComplete('normal')}
                    className="w-full flex items-center justify-between p-4 border-2 border-gray-100 rounded-xl hover:border-red-500 hover:bg-red-50 transition-all group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-blue-50 group-hover:bg-red-100 rounded-xl flex items-center justify-center transition-colors">
                        <Clock className="w-5 h-5 text-blue-500 group-hover:text-red-600 transition-colors" />
                      </div>
                      <div className="text-left">
                        <div className="font-bold text-gray-800">Emploi Normal · الجدول العادي</div>
                        <div className="text-xs text-gray-400">Horaires habituels · المواعيد المعتادة</div>
                      </div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-gray-300 group-hover:text-red-500 transition-colors" />
                  </button>

                  {availablePeriods.map(period => (
                    <button
                      key={period.id}
                      onClick={() => handleWizardComplete(period.id)}
                      className="w-full flex items-center justify-between p-4 border-2 border-gray-100 rounded-xl hover:border-red-500 hover:bg-red-50 transition-all group"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-purple-50 group-hover:bg-red-100 rounded-xl flex items-center justify-center text-xl transition-colors">
                          {getPeriodIcon(period.type)}
                        </div>
                        <div className="text-left">
                          <div className="font-bold text-gray-800">{period.name}</div>
                          <div className="text-xs text-gray-400">
                            {new Date(period.startDate).toLocaleDateString('fr-FR')} → {new Date(period.endDate).toLocaleDateString('fr-FR')}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-5 h-5 text-gray-300 group-hover:text-red-500 transition-colors" />
                    </button>
                  ))}
                </div>

                <button
                  onClick={() => { setWizardStep(3); setTempGroup(null); }}
                  className="w-full py-2.5 flex items-center justify-center gap-1.5 text-sm text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" /> Retour · رجوع
                </button>
              </div>
            )}

          </div>
        </div>

        {/* Contact */}
        <ContactStrip />
      </div>
    );
  }

  /* ── SCHEDULE VIEW ───────────────────────────────────────── */
  const periodLabel = filterPeriod !== 'normal'
    ? availablePeriods.find(p => p.id === filterPeriod)?.name
    : null;

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Affichage des promotions */}
      <PromotionDisplay audience="students" />

      {/* Header */}
      <header className="bg-white border-b border-gray-200 shadow-sm">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center gap-4">
          <img src="/logo-intellection.png" alt="Intellection" className="h-32 object-contain" />

          {/* Branch thumbnail */}
          {BRANCH_INFO[filterBranch]?.img && (
            <div className="flex-shrink-0">
              <img
                src={BRANCH_INFO[filterBranch]?.img}
                alt={filterBranch}
                className="w-16 h-16 rounded-full object-cover border-2 border-red-500 shadow-sm"
              />
            </div>
          )}

          <div className="border-l border-gray-200 pl-4 flex-1">
            <h1 className="text-lg font-bold text-gray-900 leading-tight">
              Emploi du Temps · <span dir="rtl" style={{ fontFamily: "'Cairo','Segoe UI',sans-serif" }}>جدول الدروس</span>
            </h1>
            <p className="text-xs text-gray-400">{filterBranch} · {filterLevel}{filterGroup ? ` · ${filterGroup}` : ''}{periodLabel ? ` · ${periodLabel}` : ''}</p>
          </div>
          <a href="tel:0649698737" className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-red-600 transition-colors">
            <Phone className="w-3.5 h-3.5" /> 0649 69 87 37
          </a>
        </div>
      </header>

      {/* Cascade Level Selector: Centre → Catégorie → Niveau (seulement après sélection du centre) */}
      {filterBranch && (
        <div className="max-w-4xl mx-auto px-4 py-4">
          <CascadeLevelSelector
            branches={branches}
            selectedBranch={filterBranch}
            onBranchChange={(branch) => {
              setFilterBranch(branch);
              setFilterCategory(null);
              setFilterLevel('');
            }}
            selectedCategory={filterCategory}
            onCategoryChange={setFilterCategory}
            selectedLevel={filterLevel}
            onLevelChange={setFilterLevel}
            allSessions={allSessions}
          />
        </div>
      )}

      {/* Afficher l'emploi du temps seulement si centre, catégorie et niveau sont sélectionnés */}
      {filterBranch && filterCategory && filterLevel ? (
        <>
          {/* Avertissement: Deux professeurs pour la même matière */}
          {hasDuplicateSubjects && (
            <div className="bg-red-100 border-l-4 border-red-600 p-4 max-w-4xl mx-auto">
              <p className="text-red-800 font-semibold text-sm flex items-start gap-3">
                <span className="text-xl">⚠️</span>
                <span>
                  <strong>Attention:</strong> Si deux professeurs s'affichent de la même matière, assistez chez le professeur que vous avez choisi lors de votre inscription.
                </span>
              </p>
            </div>
          )}
        </>
      ) : null}

      {/* Sub-bar: filters et Sessions - affichés seulement si centre, catégorie et niveau sélectionnés */}
      {filterBranch && filterCategory && filterLevel ? (
        <>
          {/* Sub-bar: filters (level + group) */}
          <div className="bg-gradient-to-r from-gray-50 to-blue-50 border-b border-gray-200 sticky top-0 z-10 shadow-sm">
            <div className="max-w-4xl mx-auto px-4 py-3 flex flex-wrap items-center gap-3">
              <span className="text-sm font-semibold text-gray-700 mr-auto">
                📚 {filteredSessions.length} cours
              </span>

          {/* Level filter with categories */}
          {availableLevelsForFilter.length > 0 && (
            <CategoryLevelSelect
              availableLevels={availableLevelsForFilter}
              selectedLevel={filterLevel}
              onChange={setFilterLevel}
            />
          )}

          {/* Group filter */}
          {availableGroups.length > 0 && (
            <select
              value={filterGroup}
              onChange={e => setFilterGroup(e.target.value)}
              className="text-sm bg-white border-2 border-blue-300 text-gray-800 px-3 py-2 rounded-lg hover:border-blue-400 hover:bg-blue-50 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 font-semibold"
            >
              <option value="">👥 Tous les groupes</option>
              {availableGroups.map(group => (
                <option key={group} value={group}>{group}</option>
              ))}
            </select>
          )}

          <label className="flex items-center gap-2 cursor-pointer bg-orange-100 border-2 border-orange-300 px-3 py-2 rounded-lg hover:bg-orange-200 transition-colors select-none font-semibold text-sm text-orange-800">
            <input
              type="checkbox"
              checked={filterLastGroupOnly}
              onChange={e => setFilterLastGroupOnly(e.target.checked)}
              className="w-4 h-4 accent-orange-600 cursor-pointer"
            />
            <span>
              Dernier groupe · <span dir="rtl" style={{ fontFamily: "'Cairo','Segoe UI',sans-serif" }}>المجموعة الأخيرة</span>
            </span>
          </label>

          {/* Export PDF Button */}
          <button
            onClick={exportScheduleToPDF}
            className="flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg transition-colors font-semibold text-sm shadow-sm"
          >
            <FileDown className="w-4 h-4" />
            Télécharger PDF
          </button>

          {/* Reset Button */}
          <button
            onClick={handleReset}
            className="flex items-center gap-2 bg-gray-400 hover:bg-gray-500 text-white px-4 py-2 rounded-lg transition-colors font-semibold text-sm"
          >
            ↻ Réinitialiser
          </button>
        </div>
      </div>

      {/* Sessions */}
      <main className="max-w-4xl mx-auto px-4 py-6">
        {filteredSessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-28 gap-4">
            <div className="w-16 h-16 bg-gray-200 rounded-full flex items-center justify-center">
              <BookOpen className="w-8 h-8 text-gray-400" />
            </div>
            <p className="text-gray-500 font-semibold">Aucun cours programmé</p>
            <p className="text-gray-400 text-sm" dir="rtl" style={{ fontFamily: "'Cairo','Segoe UI',sans-serif" }}>لا توجد حصص مبرمجة</p>

            {filterLevel && filterBranch && (
              (() => {
                const branchesWithLevel = getBranchesWithLevel(filterLevel);
                const otherBranches = branchesWithLevel.filter(b => b !== filterBranch);

                return otherBranches.length > 0 ? (
                  <div className="mt-6 p-5 bg-blue-50 rounded-xl border-2 border-blue-200 max-w-md">
                    <p className="text-center text-sm text-blue-900 font-semibold mb-3">
                      ℹ️ {filterLevel} n'est pas disponible à {filterBranch}
                    </p>
                    <p className="text-center text-sm text-blue-700 mb-3">Disponible à :</p>
                    <div className="flex flex-wrap gap-2 justify-center">
                      {otherBranches.map(branch => (
                        <button
                          key={branch}
                          onClick={() => {
                            setFilterBranch(branch);
                            setFilterGroup('');
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-lg font-semibold transition-colors"
                        >
                          {branch}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null;
              })()
            )}
          </div>
        ) : (
          <div className="space-y-8">
            {daysOfWeek.map(day => {
              const daySessions = filteredSessions.filter(s => s.dayOfWeek === day.value);
              if (!daySessions.length) return null;
              return (
                <section key={day.value}>
                  <div className="flex items-center gap-3 mb-3">
                    <div className="flex items-center gap-2 bg-gray-900 text-white pl-4 pr-3 py-1.5 rounded-full">
                      <span className="text-xs font-bold tracking-widest">{day.label.toUpperCase()}</span>
                      <span className="text-gray-400 text-xs" dir="rtl" style={{ fontFamily: "'Cairo','Segoe UI',sans-serif" }}>{day.ar}</span>
                    </div>
                    <div className="flex-1 h-px bg-gray-200" />
                    <span className="text-xs text-gray-400 font-medium">{daySessions.length} cours</span>
                  </div>

                  <div className="space-y-2">
                    {daySessions.map((session, idx) => {
                      const color = subjectColorMap[session.subject] || COLORS[0];
                      return (
                        <div key={idx} className={`bg-white rounded-xl border-l-4 ${color.border} shadow-sm hover:shadow-lg transition-all border-r-2 border-r-gray-200`}>
                          <div className="p-4">
                            {/* First row: Time + Subject + Group */}
                            <div className="flex flex-wrap items-start gap-3 mb-3">
                              <div className="flex items-center gap-1.5 font-bold text-gray-900 text-base min-w-[110px]">
                                <Clock className="w-5 h-5 text-gray-400 flex-shrink-0" />
                                {session.startTime?.substring(0, 5)} – {session.endTime?.substring(0, 5)}
                              </div>
                              <div className="flex-1">
                                <div className="font-bold text-gray-900 text-base">{session.subject}</div>
                                {session.level && <div className="text-sm text-gray-500 mt-1">{session.level}</div>}
                              </div>
                              {(session.groupes?.length > 0 || session.groupe) && (
                                <span className={`px-3 py-1 rounded-lg text-sm font-black ${color.badge} border border-opacity-30 border-gray-900`}>
                                  👥 {session.groupes?.length > 0 ? session.groupes.join(', ') : session.groupe}
                                </span>
                              )}
                            </div>
                            {/* Second row: Professor + Room */}
                            <div className="flex flex-wrap items-center gap-4 text-sm">
                              <div className="flex items-center gap-1.5 text-gray-600">
                                <User className="w-4 h-4 text-gray-400 flex-shrink-0" />
                                <span className="font-medium">{session.professor}</span>
                              </div>
                              {session.room && (
                                <div className="flex items-center gap-1.5 text-gray-600">
                                  <MapPin className="w-4 h-4 text-gray-400 flex-shrink-0" />
                                  <span className="font-medium">Salle {session.room}</span>
                                </div>
                              )}
                              {(() => {
                                const p = getSessionPrice(session);
                                if (!p) return null;
                                return (
                                  <div className="flex flex-wrap items-center gap-2 ml-auto">
                                    {hasValue(p.unitPrice) && (
                                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-green-100 text-green-800 border border-green-300 font-bold">
                                        💰 {p.unitPrice} DH
                                      </span>
                                    )}
                                    {hasValue(p.packPrice) && (
                                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-amber-100 text-amber-800 border border-amber-300 font-bold">
                                        📦 Pack +3 : {p.packPrice} DH
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {/* Footer */}
        <div className="mt-12 border-t border-gray-200 pt-8 text-center space-y-4">
          <img src="/logo-intellection.png" alt="Intellection" className="h-28 object-contain mx-auto" />

          <a
            href="tel:0649698737"
            className="inline-flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white px-5 py-2.5 rounded-full text-sm font-semibold transition-colors"
          >
            <Phone className="w-4 h-4" />
            0649 69 87 37 · للمزيد من المعلومات
          </a>

          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <button
              onClick={handleReset}
              className="flex items-center gap-2 text-sm text-red-600 hover:text-red-800 font-semibold transition-colors"
            >
              Modifier ma sélection · <span dir="rtl" style={{ fontFamily: "'Cairo','Segoe UI',sans-serif" }}>تغيير الاختيار</span>
            </button>
            <span className="text-gray-300">|</span>
            <button
              onClick={() => window.location.href = '/'}
              className="flex items-center gap-1.5 text-sm text-gray-400 hover:text-gray-600 transition-colors"
            >
              <Home className="w-4 h-4" /> Accueil
            </button>
          </div>
          <p className="text-xs text-gray-400">Centre de Soutien Intellection</p>
        </div>
      </main>
        </>
      ) : null}
    </div>
  );
};

export default PublicSchedule;
