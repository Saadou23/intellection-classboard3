import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Plus, Edit2, Trash2, Save, X, Monitor, Settings, AlertCircle, Maximize, Clock, BarChart3, Sliders, Building2, Calendar, Printer, Moon, FileDown, MapPin, BookOpen, Users, Bell, MessageSquare, MessageCircle, Shield, CheckCircle, Upload, Smartphone, DollarSign, FileSpreadsheet } from 'lucide-react';
import { db, auth, SESSION_ADMIN_EMAIL } from './firebase';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import SecurityService from './SecurityService';
import { doc, setDoc, getDoc, onSnapshot, collection, deleteDoc } from 'firebase/firestore';
import Dashboard from './DashboardOptimized';
import SettingsManager from './SettingsManager';
import SearchableSelect from './SearchableSelect';
import MultiLevelSelect from './MultiLevelSelect';
import MultiLevelSelectCategorized from './MultiLevelSelectCategorized';
import LevelCategoriesManager from './LevelCategoriesManager';
import BranchManager from './BranchManager';
import ConflictDetector, { hasConflicts } from './ConflictDetector';
import ExceptionalSessionManager from './ExceptionalSessionManager';
import CopyNormalToPeriodModal from './CopyNormalToPeriodModal';
import { filterSessionsForDate, getTodaySessions, getSessionDisplayStatus } from './sessionFilters';
import { getAllPeriods, getActivePeriodId, filterSessionsByPeriod, getPeriodIcon, getPeriodName } from './periodUtils';
import { getSessionLevels, sessionIncludesLevel } from './levelUtils';
import SessionExceptionModal, { UpcomingExceptionsList } from './SessionExceptionModal';
import {
  listenExceptionsFrom, deleteExceptions, getExceptionsForSession, dateKeyInCasablanca,
  applyExceptionsForDate, applyExceptionsNextOccurrence, applyMakeupChanges, toTemplateSession, formatDateKeyFr,
} from './sessionExceptions';

// Champs de statut d'une séance hebdomadaire : toujours « prévue ».
// Les absences / retards / annulations sont des exceptions datées (collection exceptionsSeances).
const TEMPLATE_STATUS_FIELDS = { status: 'normal', statusDate: null, delayedStartTime: '', makeupDate: '', makeupTime: '' };
import AvailableRoomsViewer from './AvailableRoomsViewer';
import SoundTester from './SoundTester';
import UpcomingSessionsPreview from './UpcomingSessionsPreview';
import useSessionNotifications from './useSessionNotifications';
import SoundSystem from './SoundSystem';
import ThermalPrintSchedule from './ThermalPrintSchedule';
import WhatsAppAutomationAdmin from './WhatsAppAutomationAdmin';
import PDFExportModal from './PDFExportModal';
import ScheduleExcelExport from './ScheduleExcelExport';
import DisciplineBoard from './DisciplineBoard';
import ProfPresenceModal from './ProfPresenceModal';
import { ProfessorAbsenceService } from './ProfessorAbsenceService';
import ProfessorSettingsManager from './ProfessorSettingsManager';
import StudentIndividualLessonsManager from './StudentIndividualLessonsManager';
import MessageManager from './MessageManager';
import AdvertisementManager from './AdvertisementManager';
import AppAdvertisement from './AppAdvertisement';
import ConcoursPrepAd from './ConcoursPrepAd';
import LanguagesCoursesAd from './LanguagesCoursesAd';
import CustomAdsDisplay from './CustomAdsDisplay';
import { loadTodayRecords, createDisciplineRecord } from './disciplineService';
import { Volume2, VolumeX, Eye } from 'lucide-react';
import SecurityDashboard from './SecurityDashboard';
import OTPSystemAdmin from './OTPSystemAdmin';
import OTPDashboard from './OTPDashboard';
import EduTicketPrinter from './EduTicketPrinter';
import SupervisionScheduleAdmin from './SupervisionScheduleAdmin';
import GroupConstitution from './GroupConstitution';
import GroupAttendanceControl from './GroupAttendanceControl';
import StudentDataImporter from './StudentDataImporter';
import BlancExamAdmin from './BlancExamAdmin';
import BlancExamStudent from './BlancExamStudent';
import PromotionManager from './PromotionManager';
import SubjectScheduleMatrix from './SubjectScheduleMatrix';
import RoomFloorPlan from './RoomFloorPlan';
import { isChristmasSeason, getNewYear, Snowfall, Garland, SantaHat, ChristmasStyles } from './ChristmasTheme';

const ClassBoard = () => {
  const [isAdmin, setIsAdmin] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [selectedBranch, setSelectedBranch] = useState('');
  const [password, setPassword] = useState('');
  const [sessions, setSessions] = useState({});
  const [editingSession, setEditingSession] = useState(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [adminMessage, setAdminMessage] = useState('');
  const [currentTime, setCurrentTime] = useState(new Date());
  const [view, setView] = useState('login');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [timeOffset, setTimeOffset] = useState(0);
  const [showTimeSettings, setShowTimeSettings] = useState(false);
  const [showSettingsManager, setShowSettingsManager] = useState(false);
  const [showProfessorSettings, setShowProfessorSettings] = useState(false);
  const [showStudentIndividualLessons, setShowStudentIndividualLessons] = useState(false);
  const [showBranchManager, setShowBranchManager] = useState(false);
  const [showExceptionalSession, setShowExceptionalSession] = useState(false);
  const [showCopyModal, setShowCopyModal] = useState(false);
  const [professors, setProfessors] = useState([]);
  const [levels, setLevels] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [maxGroups, setMaxGroups] = useState(6);
  const [customGroups, setCustomGroups] = useState([]); // Groupes personnalisés sauvegardés
  const [availableRooms, setAvailableRooms] = useState([]);
  const [showSoundTester, setShowSoundTester] = useState(false);
  const [showMessage, setShowMessage] = useState(false);
  const [currentMessage, setCurrentMessage] = useState('');
  const [allMessages, setAllMessages] = useState([]);
  // Un seul verrou partagé entre les 3 pubs plein écran pour éviter qu'elles se superposent
  const adLockRef = useRef(null);
  const [appAdShown, setAppAdShown] = useState(false);
  const [concoursAdShown, setConcoursAdShown] = useState(false);
  const [languagesAdShown, setLanguagesAdShown] = useState(false);
  const [customAdShown, setCustomAdShown] = useState(false);
  const isAdDisplayed = appAdShown || concoursAdShown || languagesAdShown || customAdShown;
  const [branches, setBranches] = useState(['Hay Salam', 'Doukkali', 'Saada']); // Valeurs par défaut
  const [scrollPosition, setScrollPosition] = useState(0);
  const [shouldAutoScroll, setShouldAutoScroll] = useState(false);
  const [branchesData, setBranchesData] = useState([]);
const [showAvailableRooms, setShowAvailableRooms] = useState(false);
const [showRoomSwapManager, setShowRoomSwapManager] = useState(false);
const [soundEnabled, setSoundEnabled] = useState(true);
const [showThermalPrint, setShowThermalPrint] = useState(false);
const [showWhatsAppAutomation, setShowWhatsAppAutomation] = useState(false);
  const [showPDFExport, setShowPDFExport] = useState(false);
  const [showExcelExport, setShowExcelExport] = useState(false);
  const [showDisciplineBoard, setShowDisciplineBoard] = useState(false);
  const [presenceRecordId, setPresenceRecordId] = useState(null);
  const [showPresenceModal, setShowPresenceModal] = useState(false);
  const [presenceRecord, setPresenceRecord] = useState(null);
  const [periodMode, setPeriodMode] = useState(null); // null = normal, "ramadan-2025" = période
  const [availablePeriods, setAvailablePeriods] = useState([]);
  const [showPeriodSelector, setShowPeriodSelector] = useState(false);
  const [viewPeriodFilter, setViewPeriodFilter] = useState(null); // null = toutes, "normal" = normales, "period-id" = période spécifique
  const [viewDayFilter, setViewDayFilter] = useState(null); // null = tous les jours, 0-6 = jour spécifique
  const [viewLevelFilter, setViewLevelFilter] = useState(null); // null = tous, "1BAC" = niveau spécifique
  const [viewGroupFilter, setViewGroupFilter] = useState(null); // null = tous, "G1" = groupe spécifique
  const [viewSubjectFilter, setViewSubjectFilter] = useState(null); // null = tous, "Mathématiques" = matière spécifique
  const [showMessageManager, setShowMessageManager] = useState(false);
  const [showAdvertisementManager, setShowAdvertisementManager] = useState(false);
  const [showPromotionManager, setShowPromotionManager] = useState(false);
  const [showSecurityDashboard, setShowSecurityDashboard] = useState(false);
  const [showOTPSystem, setShowOTPSystem] = useState(false);
  const [showOTPDashboard, setShowOTPDashboard] = useState(false);
  const [showEduTicket, setShowEduTicket] = useState(false);
  const [showSupervisionAdmin, setShowSupervisionAdmin] = useState(false);
  const [customGroupInput, setCustomGroupInput] = useState(''); // Pour saisir un groupe personnalisé
  const [showGroupConstitution, setShowGroupConstitution] = useState(false);
  const [showGroupAttendanceControl, setShowGroupAttendanceControl] = useState(false);
  const [showStudentDataImporter, setShowStudentDataImporter] = useState(false);
  const [showBlancExamAdmin, setShowBlancExamAdmin] = useState(false);
  const [showBlancExamStudent, setShowBlancExamStudent] = useState(false);
  const [studentMatricule, setStudentMatricule] = useState('');
  const [showSubjectScheduleMatrix, setShowSubjectScheduleMatrix] = useState(false);
  const [showStudentMatriculeModal, setShowStudentMatriculeModal] = useState(false);
  const [timeOffsetTemp, setTimeOffsetTemp] = useState(timeOffset);
  const [timeOffsetSaved, setTimeOffsetSaved] = useState(false);
  const [showLevelCategoriesManager, setShowLevelCategoriesManager] = useState(false);

  // Synchroniser timeOffsetTemp avec timeOffset
  useEffect(() => {
    setTimeOffsetTemp(timeOffset);
  }, [timeOffset]);

  // Écoute temps réel des filiales et périodes : une période ajoutée pendant
  // que le planning est ouvert apparaît sans recharger la page
  useEffect(() => {
    const unsubscribe = onSnapshot(doc(db, 'settings', 'branches'), (snap) => {
      if (snap.exists()) {
        const branchesArray = snap.data().branches || [];
        setBranchesData(branchesArray);
        const branchNames = branchesArray.map(b => b.name);
        if (branchNames.length > 0) {
          setBranches(branchNames);
        }
      }
    }, (error) => {
      console.error('Erreur écoute settings/branches:', error);
    });
    return () => unsubscribe();
  }, []);

  // ========== SÉCURITÉ - PROTECTION ANTI-BRUTE FORCE ==========
  const [loginAttempts, setLoginAttempts] = useState(0);
  const [isAccountLocked, setIsAccountLocked] = useState(false);
  const [lockoutTime, setLockoutTime] = useState(null);
  const [loginError, setLoginError] = useState('');
  const MAX_LOGIN_ATTEMPTS = 5;
  const LOCKOUT_DURATION = 15 * 60 * 1000; // 15 minutes en millisecondes

  // 📅 Exceptions datées (absences, retards, annulations) — collection exceptionsSeances
  const [exceptions, setExceptions] = useState([]);
  const [exceptionModal, setExceptionModal] = useState(null); // { session, centreId, action }
  const todayKey = dateKeyInCasablanca(currentTime); // date du jour au Maroc
  const periodsByCentre = useMemo(
    () => Object.fromEntries((branchesData || []).map(b => [b.name, b.exceptionalPeriods || []])),
    [branchesData]
  );
  // Semaine type (sans statut ponctuel) : pour les vues hebdomadaires, exports, impressions
  const templateSessions = useMemo(() => {
    const out = {};
    Object.keys(sessions).forEach(b => { out[b] = (sessions[b] || []).map(toTemplateSession); });
    return out;
  }, [sessions]);
  // Séances avec le statut d'aujourd'hui (exception du jour, sinon « prévue »)
  const todaySessionsWithStatus = useMemo(() => {
    const out = {};
    Object.keys(sessions).forEach(b => { out[b] = applyExceptionsForDate(sessions[b] || [], exceptions, todayKey); });
    return out;
  }, [sessions, exceptions, todayKey]);

  useEffect(() => listenExceptionsFrom(todayKey, setExceptions), [todayKey]);

// Hook pour les notifications sonores
useSessionNotifications(todaySessionsWithStatus, selectedBranch, currentTime, soundEnabled);

  const daysOfWeek = [
    { value: 0, label: 'Dimanche' },
    { value: 1, label: 'Lundi' },
    { value: 2, label: 'Mardi' },
    { value: 3, label: 'Mercredi' },
    { value: 4, label: 'Jeudi' },
    { value: 5, label: 'Vendredi' },
    { value: 6, label: 'Samedi' }
  ];
  const statuses = [
    { value: 'normal', label: 'PRÉVU', color: 'text-white', bg: '' },
    { value: 'cancelled', label: 'ANNULÉE', color: 'text-red-400', bg: 'bg-red-900/30' },
    { value: 'delayed', label: 'RETARDÉE', color: 'text-red-400', bg: 'bg-red-900/30' },
    { value: 'absent', label: 'PROF ABSENT', color: 'text-red-400', bg: 'bg-red-900/30' },
    { value: 'ongoing', label: 'EN COURS', color: 'text-green-400', bg: 'bg-green-900/30' },
    { value: 'finished', label: 'TERMINÉ', color: 'text-gray-400', bg: 'bg-gray-900/30' }
  ];

  const formInitialState = {
    dayOfWeek: new Date().getDay(),
    startTime: '19:00',
    endTime: '20:30',
    levels: [], // Changé de 'level' à 'levels' en tableau
    subject: '',
    groupes: [], // Changé de 'groupe' (string) à 'groupes' (array)
    professor: '',
    room: '',
    status: 'normal',
    makeupDate: '',
    makeupTime: '',
    period: null,
    delayedStartTime: '' // Heure de début prévisionnel pour les séances retardées
  };

  const [formData, setFormData] = useState(formInitialState);

  // ========== FONCTIONS FIREBASE ==========
  const loadTimeOffset = async () => {
    try {
      const docRef = doc(db, 'settings', 'timeOffset');
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        setTimeOffset(docSnap.data().value || 0);
      }
    } catch (error) {
      console.log('Pas de réglage horaire');
    }
  };

  const saveTimeOffset = async (offset) => {
    try {
      await setDoc(doc(db, 'settings', 'timeOffset'), {
        value: offset
      });
      setTimeOffset(offset);
    } catch (error) {
      console.error('Erreur de sauvegarde:', error);
    }
  };

  const loadGlobalSettings = async () => {
    try {
      const docRef = doc(db, 'settings', 'global');
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const data = docSnap.data();
        setProfessors(data.professors || []);
        setLevels(data.levels || []);
        setSubjects(data.subjects || []);
        setMaxGroups(data.maxGroups || 6);
        setCustomGroups(data.customGroups || []);
      }
    } catch (error) {
      console.log('Pas de paramètres globaux');
    }

    // Charger les branches
    try {
      const branchesRef = doc(db, 'settings', 'branches');
      const branchesSnap = await getDoc(branchesRef);
      
      if (branchesSnap.exists()) {
        const branchesData = branchesSnap.data();
    const data2 = branchesSnap.data();
const branchesArray = data2.branches || [];
setBranchesData(branchesArray);
console.log('🔧 BranchesData loaded:', branchesArray);
const branchNames = branchesArray.map(b => b.name) || [];
        if (branchNames.length > 0) {
          setBranches(branchNames);
        }
      }
    } catch (error) {
      console.log('Pas de configuration des branches, utilisation des valeurs par défaut');
    }
  };

  const loadBranchData = (branch) => {
    const docRef = doc(db, 'branches', branch);
    
    const unsubscribe = onSnapshot(docRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setSessions(prev => ({ ...prev, [branch]: data.sessions || [] }));
        setAdminMessage(data.adminMessage || '');
      }
    }, (error) => {
      console.error('Erreur Firebase:', error);
    });

    return unsubscribe;
  };

  const saveBranchData = async (branch, branchSessions) => {
    try {
      await setDoc(doc(db, 'branches', branch), {
        sessions: branchSessions,
        adminMessage: adminMessage,
        lastUpdated: new Date().toISOString()
      });
    } catch (error) {
      console.error('Erreur de sauvegarde:', error);
      alert('Erreur lors de la sauvegarde. Vérifiez votre connexion.');
    }
  };

  const handleRoomSwap = async (swappedSession1, swappedSession2, branchName) => {
    try {
      console.log('🔄 handleRoomSwap reçu:', { swappedSession1, swappedSession2, branchName });
      console.log('📍 Sessions disponibles:', Object.keys(sessions));
      const branch = branchName || selectedBranch;
      console.log('🏢 Branch utilisée:', branch);
      const branchSessions = sessions[branch] || [];
      console.log('📋 Branch sessions:', branchSessions);

      // Mettre à jour les séances
      const updatedSessions = branchSessions.map(s => {
        if (s.id === swappedSession1.id) {
          console.log('✏️ Mise à jour session1:', swappedSession1);
          return swappedSession1;
        }
        // Si swappedSession2 n'existe pas, c'est un simple déplacement
        if (swappedSession2 && s.id === swappedSession2.id) {
          console.log('✏️ Mise à jour session2:', swappedSession2);
          return swappedSession2;
        }
        return s;
      });

      console.log('💾 Sessions mise à jour:', updatedSessions);

      // Sauvegarder en Firebase
      await saveBranchData(branch, updatedSessions);

      // Mettre à jour l'état local
      setSessions({
        ...sessions,
        [branch]: updatedSessions
      });

      console.log('✅ Sauvegarde réussie');
      return true;
    } catch (error) {
      console.error('❌ Erreur lors de la permutation/déplacement:', error);
      alert('Erreur lors de la modification des salles');
      return false;
    }
  };

  const addCustomGroup = async (groupName) => {
    try {
      const updatedCustomGroups = [...customGroups, groupName];
      setCustomGroups(updatedCustomGroups);

      // Sauvegarder dans Firebase
      const globalRef = doc(db, 'settings', 'global');
      const globalSnap = await getDoc(globalRef);

      if (globalSnap.exists()) {
        await setDoc(globalRef, {
          ...globalSnap.data(),
          customGroups: updatedCustomGroups
        }, { merge: true });
      } else {
        await setDoc(globalRef, {
          customGroups: updatedCustomGroups
        });
      }
    } catch (error) {
      console.error('Erreur lors de la sauvegarde du groupe personnalisé:', error);
    }
  };

  const updateLevelInAllSessions = async (oldLevel, newLevel) => {
    try {
      // Mettre à jour les niveaux dans toutes les branches
      const allBranches = Object.keys(sessions);

      for (const branch of allBranches) {
        const branchSessions = sessions[branch];
        const updatedSessions = branchSessions.map(session => {
          let updatedSession = { ...session };

          // Mettre à jour 'level' si c'est un string
          if (updatedSession.level === oldLevel) {
            updatedSession.level = newLevel;
          }

          // Mettre à jour 'levels' si c'est un array
          if (Array.isArray(updatedSession.levels)) {
            updatedSession.levels = updatedSession.levels.map(l => l === oldLevel ? newLevel : l);
          }

          return updatedSession;
        });

        // Sauvegarder les sessions mises à jour
        await setDoc(doc(db, 'branches', branch), {
          sessions: updatedSessions,
          adminMessage: adminMessage,
          lastUpdated: new Date().toISOString()
        });
      }
    } catch (error) {
      console.error('Erreur lors de la mise à jour des niveaux:', error);
    }
  };

  // ========== EFFECTS ==========
  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      now.setMinutes(now.getMinutes() + timeOffset);
      setCurrentTime(now);
    }, 1000);
    return () => clearInterval(timer);
  }, [timeOffset]);

  useEffect(() => {
    if (selectedBranch) {
      const unsubscribe = loadBranchData(selectedBranch);
      return () => unsubscribe && unsubscribe();
    }
  }, [selectedBranch]);

  // Charger toutes les branches au démarrage pour le Dashboard
  useEffect(() => {
    const unsubscribes = [];
    
    // Charger les données de toutes les branches
    branches.forEach(branch => {
      const unsubscribe = loadBranchData(branch);
      if (unsubscribe) {
        unsubscribes.push(unsubscribe);
      }
    });

    // Cleanup
    return () => {
      unsubscribes.forEach(unsub => unsub && unsub());
    };
  }, [branches]); // Se déclenche quand les branches sont chargées

  // Charger les périodes disponibles
  useEffect(() => {
    if (branchesData && branchesData.length > 0) {
      const periods = getAllPeriods(branchesData);
      setAvailablePeriods(periods);
    }
  }, [branchesData]);

  // Charger les salles disponibles pour le centre sélectionné
  useEffect(() => {
    if (selectedBranch && branchesData.length > 0) {
      const branchConfig = branchesData.find(b => b.name === selectedBranch);
      if (branchConfig && branchConfig.rooms) {
        // Générer la liste des salles : Salle 1, Salle 2, etc.
        const roomsList = [];
        for (let i = 1; i <= branchConfig.rooms; i++) {
          roomsList.push(`Salle ${i}`);
        }
        setAvailableRooms(roomsList);
        console.log(`🏢 ${selectedBranch} : ${branchConfig.rooms} salles disponibles`);
      } else {
        setAvailableRooms([]);
      }
    } else {
      setAvailableRooms([]);
    }
  }, [selectedBranch, branchesData]);

  useEffect(() => {
    loadTimeOffset();
    loadGlobalSettings();
  }, []);

  // 🧹 Nettoyer les séances exceptionnelles terminées toutes les minutes
  useEffect(() => {
    const cleanupExceptionalSessions = async () => {
      const currentH = currentTime.getHours();
      const currentM = currentTime.getMinutes();
      const currentMinutes = currentH * 60 + currentM;

      // Vérifier chaque branche
      for (const branch of Object.keys(sessions)) {
        const branchSessions = sessions[branch] || [];
        const updatedSessions = branchSessions.filter(session => {
          // Garder les séances qui ne sont pas exceptionnelles
          if (!session.isExceptional) return true;

          // Pour les séances exceptionnelles, les garder si elles ne sont pas terminées
          // (une séance datée d'un jour futur est toujours conservée)
          const todayStr = `${currentTime.getFullYear()}-${String(currentTime.getMonth() + 1).padStart(2, '0')}-${String(currentTime.getDate()).padStart(2, '0')}`;
          if (session.specificDate && session.specificDate > todayStr) return true;
          if (session.specificDate && session.specificDate < todayStr) return false;
          const [endH, endM] = session.endTime.split(':').map(Number);
          const endMinutes = endH * 60 + endM;
          return currentMinutes < endMinutes;
        });

        // Si des séances ont été supprimées, sauvegarder les changements
        if (updatedSessions.length < branchSessions.length) {
          await saveBranchData(branch, updatedSessions);
          console.log(`🧹 ${updatedSessions.length} séance(s) exceptionnelle(s) terminée(s) supprimée(s) de ${branch}`);
        }
      }
    };

    // Exécuter le nettoyage toutes les minutes
    const interval = setInterval(cleanupExceptionalSessions, 60000); // 60000ms = 1 minute

    // Exécuter une première fois au chargement
    cleanupExceptionalSessions();

    return () => clearInterval(interval);
  }, [sessions, currentTime]);

  // Défilement automatique pour l'affichage public
  useEffect(() => {
    if ((view !== 'public' && view !== 'display') || !selectedBranch) return;

    const scrollContainer = document.getElementById('sessions-scroll-container');
    if (!scrollContainer) return;

    // Vérifier si le contenu dépasse le conteneur
    const needsScroll = scrollContainer.scrollHeight > scrollContainer.clientHeight;
    setShouldAutoScroll(needsScroll);

    if (!needsScroll) {
      // Si pas besoin de scroll, remonter en haut
      scrollContainer.scrollTop = 0;
      return;
    }

    let scrollDirection = 1; // 1 = vers le bas, -1 = vers le haut
    let scrollSpeed = 0.5; // pixels par frame
    let pauseTime = 3000; // pause en millisecondes en haut/bas
    let isPaused = false;
    let pauseTimeout = null;

    const autoScroll = () => {
      if (isPaused) return;

      const currentScroll = scrollContainer.scrollTop;
      const maxScroll = scrollContainer.scrollHeight - scrollContainer.clientHeight;

      // Atteint le bas
      if (currentScroll >= maxScroll - 5 && scrollDirection === 1) {
        isPaused = true;
        pauseTimeout = setTimeout(() => {
          scrollDirection = -1;
          isPaused = false;
        }, pauseTime);
        return;
      }

      // Atteint le haut
      if (currentScroll <= 5 && scrollDirection === -1) {
        isPaused = true;
        pauseTimeout = setTimeout(() => {
          scrollDirection = 1;
          isPaused = false;
        }, pauseTime);
        return;
      }

      // Défiler
      scrollContainer.scrollTop += scrollSpeed * scrollDirection;
      setScrollPosition(scrollContainer.scrollTop);
    };

    const intervalId = setInterval(autoScroll, 16); // ~60fps

    return () => {
      clearInterval(intervalId);
      if (pauseTimeout) clearTimeout(pauseTimeout);
    };
  }, [view, selectedBranch, sessions]);

  // Load messages from Firebase
  useEffect(() => {
    const loadMessages = async () => {
      try {
        const docRef = doc(db, 'settings', 'publicTodayMessages');
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
          setAllMessages(docSnap.data().messages || []);
        }
      } catch (error) {
        console.error('Erreur lors du chargement des messages:', error);
      }
    };

    loadMessages();

    // Listen for announcement triggers
    const unsubscribe = onSnapshot(
      collection(db, 'announcement_trigger'),
      (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'added') {
            const triggerData = change.doc.data();
            setCurrentMessage({
              text: triggerData.text,
              createdAt: triggerData.createdAt
            });
            setShowMessage(true);

            // Hide message after 1 minute (60000ms)
            const hideTimeout = setTimeout(() => {
              setShowMessage(false);
            }, 60000);

            // Delete the trigger doc after 1 minute
            const deleteTimeout = setTimeout(() => {
              deleteDoc(doc(db, 'announcement_trigger', change.doc.id)).catch(err =>
                console.error('Erreur suppression trigger:', err)
              );
            }, 65000);

            return () => {
              clearTimeout(hideTimeout);
              clearTimeout(deleteTimeout);
            };
          }
        });
      }
    );

    return () => unsubscribe();
  }, []);

  // Display message every 15 minutes for 1 minute
  useEffect(() => {
    if (allMessages.length === 0) return;

    // Show message immediately on first load
    const randomMessage = allMessages[Math.floor(Math.random() * allMessages.length)];
    setCurrentMessage(randomMessage);
    setShowMessage(true);

    // Hide message after 1 minute
    const hideTimeout = setTimeout(() => {
      setShowMessage(false);
    }, 60000); // 1 minute

    // Show new message every 15 minutes
    const intervalId = setInterval(() => {
      const newRandomMessage = allMessages[Math.floor(Math.random() * allMessages.length)];
      setCurrentMessage(newRandomMessage);
      setShowMessage(true);

      setTimeout(() => {
        setShowMessage(false);
      }, 60000); // 1 minute
    }, 900000); // 15 minutes

    return () => {
      clearTimeout(hideTimeout);
      clearInterval(intervalId);
    };
  }, [allMessages]);

  // ========== HANDLERS ==========
  const handleLogin = async () => {
    // Vérifier si le compte est verrouillé
    if (isAccountLocked) {
      const timeRemaining = Math.ceil((lockoutTime - Date.now()) / 1000);
      if (timeRemaining > 0) {
        setLoginError(`🔒 Compte verrouillé. Réessayez dans ${timeRemaining}s`);
        await SecurityService.logBlockedAttempt('Account locked - cooldown period');
        return;
      } else {
        // Le lockout a expiré
        setIsAccountLocked(false);
        setLoginAttempts(0);
        setLockoutTime(null);
        setLoginError('');
      }
    }

    // Vérifier le mot de passe avec Firebase Auth (compte administrateur des séances).
    // Ce compte est le seul autorisé à écrire les exceptions de séances (firestore.rules).
    let loginOk = false;
    try {
      await signInWithEmailAndPassword(auth, SESSION_ADMIN_EMAIL, password);
      loginOk = true;
    } catch (err) {
      const badPassword = ['auth/invalid-credential', 'auth/invalid-login-credentials', 'auth/wrong-password', 'auth/user-not-found'];
      if (!badPassword.includes(err.code)) {
        console.error('Erreur de connexion:', err);
        setLoginError(err.code === 'auth/too-many-requests'
          ? '🔒 Trop de tentatives. Réessayez dans quelques minutes.'
          : '⚠️ Connexion impossible (réseau ?). Réessayez.');
        setPassword('');
        return;
      }
    }

    if (loginOk) {
      setIsAuthenticated(true);
      setIsAdmin(true);
      setView('admin');
      setLoginAttempts(0);
      setLoginError('');
      setPassword('');
      await SecurityService.logLoginAttempt(password, true);
      await SecurityService.logSuccessfulAccess();
      console.log('✅ Login réussi à', new Date().toLocaleString());
    } else {
      const newAttempts = loginAttempts + 1;
      setLoginAttempts(newAttempts);

      // Enregistrer la tentative échouée
      await SecurityService.logLoginAttempt(password, false);

      console.log('❌ Tentative de login échouée - Tentative', newAttempts);

      if (newAttempts >= MAX_LOGIN_ATTEMPTS) {
        // Verrouiller le compte
        const lockoutStart = Date.now();
        setIsAccountLocked(true);
        setLockoutTime(lockoutStart + LOCKOUT_DURATION);
        setLoginError(`🚨 Compte verrouillé après ${MAX_LOGIN_ATTEMPTS} tentatives. Réessayez dans 15 minutes.`);
        await SecurityService.logBlockedAttempt('Max login attempts exceeded');
        console.log('🔒 Compte verrouillé pour 15 minutes');
      } else {
        const remainingAttempts = MAX_LOGIN_ATTEMPTS - newAttempts;
        setLoginError(`❌ Mot de passe incorrect. ${remainingAttempts} tentative(s) restante(s)`);
      }
      setPassword('');
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  // 📅 Effets d'un changement d'exceptions datées :
  // - séance de rattrapage éphémère (séance exceptionnelle datée) ajoutée / retirée
  // - absence reportée / retirée dans le module Gestion des absences
  const handleExceptionsApplied = async ({ saved, removed }) => {
    const byCentre = {};
    const add = (centre, change) => { (byCentre[centre] = byCentre[centre] || []).push(change); };
    saved.forEach(({ exception, session, centreId, previous }) => {
      if (exception.makeupDate || previous?.makeupDate) {
        add(centreId, { session, date: exception.date, makeupDate: exception.makeupDate, makeupTime: exception.makeupTime });
      }
    });
    removed.forEach(({ session, centreId, date, previous }) => {
      if (previous?.makeupDate) add(centreId, { session, date, makeupDate: null });
    });

    const problems = [];
    for (const [centre, changes] of Object.entries(byCentre)) {
      try {
        const next = applyMakeupChanges(sessions[centre] || [], changes, centre, periodsByCentre[centre]);
        await setDoc(doc(db, 'branches', centre), { sessions: next, lastUpdated: new Date().toISOString() }, { merge: true });
      } catch (e) {
        console.error('Erreur séance de rattrapage:', e);
        problems.push(`séance de rattrapage (${centre})`);
      }
    }
    try {
      for (const { exception, session } of saved) {
        if (exception.type === 'prof_absent') await ProfessorAbsenceService.syncFromException(exception, session);
        else await ProfessorAbsenceService.removeExceptionAbsence(exception.seanceId, exception.date);
      }
      for (const { session, date } of removed) await ProfessorAbsenceService.removeExceptionAbsence(session.id, date);
    } catch (e) {
      console.error('Erreur synchronisation Gestion des absences:', e);
      problems.push('module Gestion des absences');
    }
    if (problems.length) alert(`⚠️ Changement enregistré, mais la mise à jour a échoué pour : ${problems.join(', ')}.`);
  };

  // « Rétablir » depuis la liste des changements à venir
  const restoreException = async (exception, session) => {
    if (!confirm(`Rétablir la séance du ${formatDateKeyFr(exception.date)} (${exception.centreId}) ?`)) return;
    try {
      await deleteExceptions([{ seanceId: exception.seanceId, date: exception.date }]);
      await handleExceptionsApplied({
        saved: [],
        removed: [{ session: session || { id: exception.seanceId }, centreId: exception.centreId, date: exception.date, previous: exception }],
      });
    } catch (e) {
      alert(`❌ ${e.message}`);
    }
  };

  const addOrUpdateSession = async () => {
    if (!selectedBranch) {
      alert('Veuillez sélectionner une filiale');
      return;
    }

    // Vérifier qu'au moins un niveau est sélectionné
    if (!formData.levels || formData.levels.length === 0) {
      alert('⚠️ Veuillez sélectionner au moins un niveau');
      return;
    }

    // Vérifier que au moins un groupe est sélectionné (OBLIGATOIRE)
    if (!formData.groupes || formData.groupes.length === 0) {
      alert('⚠️ Veuillez sélectionner au moins un groupe');
      return;
    }

    const branchSessions = sessions[selectedBranch] || [];

    if (editingSession) {
      // MODE ÉDITION : Mettre à jour la session existante
      // On garde un seul niveau pour l'édition (le premier sélectionné)
      const sessionToCheck = {
        ...formData,
        level: formData.levels[0], // Utiliser le premier niveau pour la compatibilité
        id: editingSession.id,
        period: periodMode
      };

      if (hasConflicts(sessions, sessionToCheck, selectedBranch)) {
        alert('⛔ Impossible d\'enregistrer : Des conflits critiques ont été détectés.\n\n' +
              'Veuillez résoudre les conflits affichés en rouge avant de sauvegarder.');
        return;
      }

      const updatedSession = {
        ...formData,
        level: formData.levels.join(' + '), // Combiner les niveaux : "1BAC + 2BAC"
        groupes: formData.groupes,  // 📌 Ajouter explicitement les groupes (array)
        filiale: selectedBranch,  // 📌 SYNC: Ajouter centre/filiale
        ...TEMPLATE_STATUS_FIELDS, // statut ponctuel => exception datée, jamais sur la séance hebdomadaire
        id: editingSession.id,
        period: periodMode
      };

      const updatedSessions = branchSessions.map(s => s.id === editingSession.id ? updatedSession : s);

      await saveBranchData(selectedBranch, updatedSessions);
      
    } else {
      // MODE AJOUT : Créer une session par niveau + groupes
      const sessionsToAdd = [];

      for (const level of formData.levels) {
        const sessionToCheck = {
          ...formData,
          level: level,
          id: `${Date.now()}-${level}`,
          period: periodMode
        };

        if (hasConflicts(sessions, sessionToCheck, selectedBranch)) {
          alert(`⛔ Conflit détecté pour ${level}.\n\nVeuillez résoudre les conflits avant de sauvegarder.`);
          return;
        }

        sessionsToAdd.push({
          ...formData,
          level: level,
          groupes: formData.groupes,  // 📌 Ajouter explicitement les groupes (array)
          filiale: selectedBranch,  // 📌 SYNC: Ajouter centre/filiale
          ...TEMPLATE_STATUS_FIELDS,
          id: `${Date.now()}-${level}`,
          period: periodMode
        });
      }

      await saveBranchData(selectedBranch, [...branchSessions, ...sessionsToAdd]);

      alert(`✅ ${sessionsToAdd.length} cours créé(s) avec succès !`);
    }
    
    setFormData(formInitialState);
    setEditingSession(null);
    setShowAddForm(false);
  };

  // Copie les séances choisies (normal) dans la période active du formulaire
  const copySessionsToPeriod = async (newSessions) => {
    const branchSessions = sessions[selectedBranch] || [];
    await saveBranchData(selectedBranch, [...branchSessions, ...newSessions]);
    setShowCopyModal(false);
    alert(`✅ ${newSessions.length} séance(s) copiée(s) vers la période`);
  };

  const addExceptionalSession = async (exceptionalSession) => {
    if (!selectedBranch) {
      alert('Veuillez sélectionner une filiale');
      return;
    }

    const branchSessions = sessions[selectedBranch] || [];
    const updatedSessions = [...branchSessions, exceptionalSession];

    // Sauvegarder immédiatement dans Firebase
    await saveBranchData(selectedBranch, updatedSessions);
    
    setShowExceptionalSession(false);
    alert('✅ Séance exceptionnelle ajoutée avec succès !');
  };

  const deleteSession = async (id) => {
    if (confirm('Confirmer la suppression ?')) {
      const branchSessions = sessions[selectedBranch] || [];
      const updatedSessions = branchSessions.filter(s =>
        s.id !== id && s.id !== `makeup_${id}` && s.linkedToSession !== id
      );
      
      // Sauvegarder immédiatement dans Firebase
      await saveBranchData(selectedBranch, updatedSessions);

      // Supprimer les exceptions datées de cette séance (et les absences liées)
      try {
        const related = await getExceptionsForSession(id);
        if (related.length > 0) {
          await deleteExceptions(related.map(e => ({ seanceId: e.seanceId, date: e.date })));
          for (const e of related) await ProfessorAbsenceService.removeExceptionAbsence(e.seanceId, e.date);
        }
      } catch (e) {
        console.error('Erreur suppression des exceptions de la séance:', e);
        alert("⚠️ Séance supprimée, mais ses absences/retards datés n'ont pas pu être supprimés.");
      }
    }
  };

  // Supprime en une fois toutes les séances d'une période exceptionnelle (filiale courante)
  const deletePeriodSessions = async (periodId) => {
    const branchSessions = sessions[selectedBranch] || [];
    const toDelete = branchSessions.filter(s => s.period === periodId);
    const periodName = getPeriodName(branchesData, periodId);

    if (toDelete.length === 0) {
      alert(`Aucune séance à supprimer pour ${periodName}.`);
      return;
    }

    if (!confirm(`⚠️ Supprimer les ${toDelete.length} séance(s) de "${periodName}" pour ${selectedBranch} ?\n\nCette action est irréversible.`)) {
      return;
    }

    await saveBranchData(selectedBranch, branchSessions.filter(s => s.period !== periodId));
    alert(`✅ ${toDelete.length} séance(s) supprimée(s)`);
  };

  const editSession = (session) => {
    // Convertir level en tableau levels
    const levelsArray = session.level ? session.level.split(' + ') : [];
    
    setFormData({
      dayOfWeek: session.dayOfWeek,
      startTime: session.startTime,
      endTime: session.endTime,
      levels: levelsArray, // Convertir en tableau
      subject: session.subject,
      groupes: session.groupes || (session.groupe ? [session.groupe] : []), // 📌 Charger les groupes (avec rétro-compatibilité pour groupe)
      professor: session.professor,
      room: session.room,
      ...TEMPLATE_STATUS_FIELDS,
      period: session.period || null
    });
    setPeriodMode(session.period || null);
    setEditingSession(session);
    setShowAddForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Libellé de période affiché au-dessus de la filiale (Normal ou période exceptionnelle)
  const getHeaderPeriodLabel = () => {
    const cfg = branchesData.find(b => b.name === selectedBranch);
    const todayStart = new Date(currentTime);
    todayStart.setHours(0, 0, 0, 0);
    const active = (cfg?.exceptionalPeriods || []).find(p => {
      const start = new Date(p.startDate);
      start.setHours(0, 0, 0, 0);
      const end = new Date(p.endDate);
      end.setHours(23, 59, 59, 999);
      return todayStart >= start && todayStart <= end;
    });
    return active ? `${active.type === 'ramadan' ? '🌙' : '📅'} Période : ${active.name}` : '📅 Période : Normale';
  };

  const getTodaySessionsForDisplay = () => {
  const branchSessions = sessions[selectedBranch] || [];
  // Date locale (toISOString donnerait la veille entre minuit et 1h au Maroc)
  const today = todayKey; // date du jour au Maroc

  // 🆕 CORRECTION : Détection de la période active POUR CETTE BRANCHE SPÉCIFIQUE
  const branchDataForPeriod = branchesData.find(b => b.name === selectedBranch);
  let activePeriodId = null;
  
  if (branchDataForPeriod && branchDataForPeriod.exceptionalPeriods) {
    const todayDate = new Date();
    todayDate.setHours(0, 0, 0, 0);
    
    // Chercher période active DANS CETTE BRANCHE UNIQUEMENT
    const activePeriod = branchDataForPeriod.exceptionalPeriods.find(period => {
      const startDate = new Date(period.startDate);
      const endDate = new Date(period.endDate);
      startDate.setHours(0, 0, 0, 0);
      endDate.setHours(23, 59, 59, 999);
      
      const isActive = todayDate >= startDate && todayDate <= endDate;
      
      return isActive;
    });

    activePeriodId = activePeriod ? activePeriod.id : null;
  }

  // Filtrer par période AVANT de filtrer par date
  const periodFilteredSessions = filterSessionsByPeriod(branchSessions, activePeriodId);

  // Filtrer avec les règles intelligentes
  // Statut du jour = exception datée (absence, retard, annulation), sinon « prévue »
  const todaySessions = applyExceptionsForDate(filterSessionsForDate(periodFilteredSessions, today), exceptions, today);

  // Trier par heure
  let sorted = todaySessions.sort((a, b) => a.startTime.localeCompare(b.startTime));

  // Calculer l'heure actuelle en minutes une fois
  const currentH = currentTime.getHours();
  const currentM = currentTime.getMinutes();
  const currentMinutes = currentH * 60 + currentM;

  // MASQUER LES COURS TERMINÉS
  sorted = sorted.filter(session => {
    const [endH, endM] = session.endTime.split(':').map(Number);
    const endMinutes = endH * 60 + endM;

    // Pour les séances exceptionnelles : toujours les masquer si terminées
    if (session.isExceptional) {
      return currentMinutes < endMinutes;
    }

    // Pour les séances normales : masquer si terminées en affichage étudiant
    if (view === 'display') {
      return currentMinutes < endMinutes;
    }

    // En affichage admin, garder toutes les séances normales
    return true;
  });

  // Pour l'affichage public/display : TOUTES les séances actives (pas de limite)
  // Pour l'admin : limiter à 6 séances pour ne pas surcharger
  return (view === 'public' || view === 'display') ? sorted : sorted.slice(0, 6);
};


  const isSessionOngoing = (session) => {
    const [startHour, startMin] = session.startTime.split(':').map(Number);
    const [endHour, endMin] = session.endTime.split(':').map(Number);
    const currentHour = currentTime.getHours();
    const currentMin = currentTime.getMinutes();

    const currentMinutes = currentHour * 60 + currentMin;
    const startMinutes = startHour * 60 + startMin;
    const endMinutes = endHour * 60 + endMin;

    // EN COURS si : (début <= maintenant) ET (maintenant < fin)
    return currentMinutes >= startMinutes && currentMinutes < endMinutes;
  };

  const getSessionStatus = (session) => {
    const [startHour, startMin] = session.startTime.split(':').map(Number);
    const [endHour, endMin] = session.endTime.split(':').map(Number);
    const currentHour = currentTime.getHours();
    const currentMin = currentTime.getMinutes();

    const currentMinutes = currentHour * 60 + currentMin;
    const startMinutes = startHour * 60 + startMin;
    const endMinutes = endHour * 60 + endMin;

    // Vérifier d'abord si la séance est terminée
    if (currentMinutes >= endMinutes) {
      // Si terminée, retourner 'finished' indépendamment du statut
      return 'finished';
    }

    // Avant la fin : utiliser les statuts manuels
    if (session.status === 'cancelled' || session.status === 'delayed' || session.status === 'absent') {
      return session.status;
    }

    // EN COURS si l'heure actuelle est entre le début et la fin
    if (currentMinutes >= startMinutes && currentMinutes < endMinutes) {
      return 'ongoing';
    }

    // PRÉVU si avant le début
    return 'normal';
  };

  const formatTime = (time) => {
    return time;
  };

  const truncateText = (text, maxLength) => {
    if (!text) return '';
    return text.length > maxLength ? text.substring(0, maxLength - 2) + '..' : text;
  };

  // ========== ÉCRAN CONCOURS BLANC ÉTUDIANT ==========
  if (showBlancExamStudent) {
    return <BlancExamStudent studentMatricule={studentMatricule} onClose={() => {
      setShowBlancExamStudent(false);
      setStudentMatricule('');
    }} />;
  }

  // ========== MATRICE DES HORAIRES ==========
  if (showSubjectScheduleMatrix) {
    return <SubjectScheduleMatrix onClose={() => setShowSubjectScheduleMatrix(false)} />
  }

  // ========== ÉCRAN DE LOGIN ==========
  if (view === 'login') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-900 via-blue-800 to-blue-900 flex items-center justify-center p-4">
        <div className="bg-white/10 backdrop-blur-lg rounded-2xl p-8 max-w-md w-full border border-white/20 shadow-2xl">
          <div className="text-center mb-8">
            <div className="bg-blue-500 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4">
              <Monitor className="w-10 h-10 text-white" />
            </div>
            <h1 className="text-3xl font-bold text-white mb-1">INTELLECTION</h1>
            <h2 className="text-2xl font-semibold text-blue-200 mb-2">CLASSBOARD</h2>
            <p className="text-blue-300 text-sm">Système d'affichage dynamique</p>
          </div>

          <div className="space-y-4">
            <button
              onClick={() => setView('display')}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white py-4 rounded-lg font-semibold transition-all transform hover:scale-105 flex items-center justify-center gap-2"
            >
              <Monitor className="w-5 h-5" />
              Affichage Étudiant
            </button>

            <button
              onClick={() => window.location.href = '/manuels'}
              className="w-full bg-green-600 hover:bg-green-700 text-white py-4 rounded-lg font-semibold transition-all transform hover:scale-105 flex items-center justify-center gap-2"
            >
              <FileDown className="w-5 h-5" />
              Manuels d'Utilisation
            </button>

            <button
              onClick={() => setShowStudentMatriculeModal(true)}
              className="hidden w-full bg-purple-600/80 hover:bg-purple-500 text-white py-4 rounded-lg font-semibold transition-all border border-purple-400/30 flex items-center justify-center gap-2"
            >
              <BookOpen className="w-5 h-5" />
              Passer un Concours Blanc
            </button>
            <button
              onClick={() => setView('adminLogin')}
              className="w-full bg-white/20 hover:bg-white/30 text-white py-4 rounded-lg font-semibold transition-all border border-white/30 flex items-center justify-center gap-2"
            >
              <Settings className="w-5 h-5" />
              Interface Administrateur
            </button>
          </div>
        </div>

        {/* Modal Concours Blanc - Saisir Matricule */}
        {showStudentMatriculeModal && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
              <h2 className="text-2xl font-bold text-gray-900 mb-4">Passer un Concours Blanc</h2>
              <p className="text-gray-600 mb-6">Entrez votre matricule étudiant:</p>

              <input
                type="text"
                value={studentMatricule}
                onChange={(e) => setStudentMatricule(e.target.value.toUpperCase())}
                placeholder="Ex: 99173449"
                className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 mb-4 font-mono text-lg"
                onKeyPress={(e) => {
                  if (e.key === 'Enter' && studentMatricule.trim()) {
                    setShowBlancExamStudent(true);
                    setShowStudentMatriculeModal(false);
                  }
                }}
                autoFocus
              />

              <div className="flex gap-3">
                <button
                  onClick={() => {
                    setShowStudentMatriculeModal(false);
                    setStudentMatricule('');
                  }}
                  className="flex-1 px-4 py-3 bg-gray-400 hover:bg-gray-500 text-white rounded-lg transition font-semibold"
                >
                  Annuler
                </button>
                <button
                  onClick={() => {
                    if (studentMatricule.trim()) {
                      console.log('📝 Matricule saisi:', studentMatricule);
                      setShowBlancExamStudent(true);
                      setShowStudentMatriculeModal(false);
                    }
                  }}
                  disabled={!studentMatricule.trim()}
                  className={`flex-1 px-4 py-3 rounded-lg transition font-semibold text-white ${
                    studentMatricule.trim()
                      ? 'bg-blue-600 hover:bg-blue-700'
                      : 'bg-gray-400 cursor-not-allowed'
                  }`}
                >
                  Continuer
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ========== ÉCRAN DE LOGIN ADMIN ==========
  if (view === 'adminLogin') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-900 via-blue-800 to-blue-900 flex items-center justify-center p-4">
        <div className="bg-white/10 backdrop-blur-lg rounded-2xl p-8 max-w-md w-full border border-white/20 shadow-2xl">
          <button
            onClick={() => setView('login')}
            className="text-blue-200 hover:text-white mb-6 flex items-center gap-2"
          >
            ← Retour
          </button>
          
          <div className="text-center mb-8">
            <div className="bg-blue-500 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4">
              <Settings className="w-10 h-10 text-white" />
            </div>
            <h2 className="text-3xl font-bold text-white mb-2">Authentification</h2>
            <p className="text-blue-200">Accès réservé aux administrateurs</p>
          </div>

          <div className="space-y-4">
            <input
              type="password"
              placeholder="Mot de passe"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && handleLogin()}
              disabled={isAccountLocked}
              className="w-full bg-white/10 border border-white/30 text-white placeholder-blue-300 px-4 py-3 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:opacity-50"
            />

            <button
              onClick={handleLogin}
              disabled={isAccountLocked}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-lg font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Se connecter
            </button>

            {loginError && (
              <div className={`p-3 rounded-lg text-sm font-semibold ${
                isAccountLocked
                  ? 'bg-red-900/30 border border-red-500 text-red-300'
                  : 'bg-orange-900/30 border border-orange-500 text-orange-300'
              }`}>
                {loginError}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ========== ÉCRAN D'AFFICHAGE ÉTUDIANT ==========
  if (view === 'display') {
    const xmas = isChristmasSeason(currentTime);
    return (
      <div className="min-h-screen bg-blue-950 text-white overflow-hidden">
        {xmas && <ChristmasStyles />}
        {xmas && selectedBranch && <Snowfall />}
        {!isFullscreen && (
          <button
            onClick={() => setView('login')}
            className="absolute top-2 right-2 text-blue-300 hover:text-white text-xs z-50 bg-black/20 px-2 py-1 rounded"
          >
            ← Retour
          </button>
        )}

        <button
          onClick={toggleFullscreen}
          className="absolute top-2 left-2 text-blue-300 hover:text-white text-xs z-50 bg-black/20 px-3 py-2 rounded flex items-center gap-2"
        >
          <Maximize className="w-4 h-4" />
          {isFullscreen ? 'Quitter' : 'Plein écran'}
        </button>

        {!selectedBranch ? (
          <div className="flex items-center justify-center min-h-screen">
            <div className="text-center">
              <h2 className="text-3xl font-bold mb-8">Sélectionnez votre filiale</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {branches.map(branch => (
                  <button
                    key={branch}
                    onClick={() => setSelectedBranch(branch)}
                    className="bg-blue-800 hover:bg-blue-700 px-8 py-6 rounded-xl font-semibold text-xl transition-all transform hover:scale-105"
                  >
                    {branch}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="h-screen flex flex-col">

            {/* Publicité Application Mobile */}
            <AppAdvertisement adLockRef={adLockRef} onAdVisibilityChange={setAppAdShown} />
            <ConcoursPrepAd adLockRef={adLockRef} onAdVisibilityChange={setConcoursAdShown} />
            <LanguagesCoursesAd adLockRef={adLockRef} onAdVisibilityChange={setLanguagesAdShown} />
            <CustomAdsDisplay adLockRef={adLockRef} onAdVisibilityChange={setCustomAdShown} />

            <div className={`${xmas ? 'bg-gradient-to-r from-red-900 via-red-800 to-green-900 border-yellow-500' : 'bg-gradient-to-r from-blue-950 to-blue-900 border-blue-700'} py-3 px-6 shadow-lg border-b-2`}>
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-4">
                  <div className="xmas-logo-wrap">
                    {xmas && <SantaHat />}
                    <img src="/logo.png" alt="Logo" className="h-20 w-20" style={{filter: 'drop-shadow(0 0 35px rgba(255,255,255,1)) drop-shadow(0 0 22px rgba(100,200,255,0.95)) drop-shadow(0 0 12px rgba(255,255,255,0.85))'}} />
                  </div>
                  <div>
                    <div className="bebas-neue text-4xl text-white">
                      GROUPE INTELLECTION
                    </div>
                    {xmas && (
                      <div className="xmas-greeting text-lg font-black tracking-wide">
                        ✨ BONNE ANNÉE {getNewYear(currentTime)} ✨
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-6">
                  <div className="flex flex-col items-end">
                    <div className="text-sm font-bold text-yellow-300 mb-1">
                      {getHeaderPeriodLabel()}
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="text-sm font-bold text-blue-100 tracking-wide">
                        FILIALE :
                      </div>
                      <div className="text-lg font-black text-white">
                        {selectedBranch}
                      </div>
                    </div>
                  </div>
                  <div className="w-1 h-7 bg-blue-400 rounded-full opacity-50"></div>
                  <div className="flex flex-col items-center">
                    <div className="text-xs font-semibold text-blue-200 uppercase">Heure</div>
                    <div className="text-3xl font-mono font-black text-yellow-400">
                      {currentTime.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                  <div className="w-1 h-7 bg-blue-400 rounded-full opacity-50"></div>
                  <div className="flex flex-col items-center">
                    <div className="text-lg font-bold text-white">
                      {daysOfWeek.find(d => d.value === currentTime.getDay())?.label.toUpperCase()}
                    </div>
                    <div className="text-xs font-semibold text-blue-200">
                      {currentTime.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {xmas && <Garland />}

            <div className={`${xmas ? 'bg-green-900 border-red-700' : 'bg-blue-800 border-blue-600'} py-3 px-6 border-b-2`}>
              <div className="grid gap-2 text-sm font-bold tracking-wider text-white" style={{gridTemplateColumns: '1fr 1.5fr 1.5fr 1fr 1.5fr 1fr 1fr'}}>
                <div>🕐 HORAIRE</div>
                <div>🎓 NIVEAU / FILIÈRE</div>
                <div>📖 MATIÈRE</div>
                <div>👥 GROUPES</div>
                <div>👨‍🏫 PROFESSEUR</div>
                <div>🏛️ SALLE</div>
                <div>✅ STATUT</div>
              </div>
            </div>

            {showMessage && currentMessage && !isAdDisplayed && (
              <>
                <style>{`
                  @keyframes fadeInScale {
                    from {
                      opacity: 0;
                      transform: scale(0.95);
                    }
                    to {
                      opacity: 1;
                      transform: scale(1);
                    }
                  }
                  .message-container {
                    animation: fadeInScale 0.5s ease-out;
                    position: fixed;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -50%);
                    z-index: 50;
                    max-width: 90vw;
                    width: auto;
                    max-height: 80vh;
                    border-radius: 16px;
                    box-shadow: 0 20px 60px rgba(0,0,0,0.4);
                  }
                  .message-overlay {
                    position: fixed;
                    inset: 0;
                    background: rgba(0,0,0,0.4);
                    z-index: 40;
                  }
                `}</style>

                <div className="message-overlay" onClick={() => setShowMessage(false)}></div>

                <div className="message-container bg-gradient-to-r from-red-700 via-red-600 to-red-700 py-8 px-8">
                  {/* Close button */}
                  <button
                    onClick={() => setShowMessage(false)}
                    className="absolute top-4 right-4 p-2 hover:bg-white/20 rounded-full transition"
                  >
                    <X className="w-5 h-5 text-white" />
                  </button>

                  {/* Content */}
                  <div className="max-w-4xl mx-auto text-center">
                    {/* URGENT Label */}
                    <div className="inline-block mb-3 px-4 py-2 bg-white/20 backdrop-blur rounded-full border border-white/30">
                      <p className="text-white font-black text-sm tracking-wider">⚠️ ANNONCE IMPORTANTE</p>
                    </div>

                    {/* Message */}
                    <p className="text-white font-bold text-2xl mb-4 leading-relaxed drop-shadow-lg">
                      {currentMessage.text}
                    </p>

                    {/* Footer */}
                    <div className="flex items-center justify-center gap-3 text-white/80 text-sm">
                      <span className="text-white/60">•</span>
                      <span>{currentMessage.createdAt}</span>
                      <span className="text-white/60">•</span>
                      <span className="font-semibold">Direction de l'établissement</span>
                    </div>
                  </div>
                </div>
              </>
            )}

            <div 
              className="flex-1 overflow-hidden relative"
              style={{ scrollBehavior: 'auto' }}
            >
              <div 
                id="sessions-scroll-container"
                className="h-full overflow-y-auto"
              >
                {getTodaySessionsForDisplay().length === 0 ? (
                  <div className="flex items-center justify-center h-full">
                    <div className="text-center text-blue-300 text-2xl">
                      AUCUNE SÉANCE PROGRAMMÉE POUR CE {daysOfWeek.find(d => d.value === currentTime.getDay())?.label.toUpperCase()}
                    </div>
                  </div>
                ) : (
                  <div className="divide-y divide-blue-800/50">{getTodaySessionsForDisplay().map((session, idx) => {
                    const status = getSessionStatus(session);
                    const statusInfo = statuses.find(s => s.value === status);
                    const isOngoing = status === 'ongoing';
                    const isExceptional = session.isExceptional;

                    return (
                      <div
                        key={session.id}
                        className={`py-3 px-6 transition-all duration-300 ${statusInfo?.bg} ${
                          isOngoing ? 'border-l-8 border-green-400 bg-green-900/20 shadow-lg shadow-green-500/50' : ''
                        } ${isExceptional ? 'border-r-8 border-purple-500' : ''} ${idx % 2 === 0 ? 'bg-opacity-60' : 'bg-opacity-40'} hover:shadow-md animate-slideDown opacity-0`}
                        style={{
                          animation: `slideDown 0.5s ease-out ${idx * 0.15}s forwards`,
                        }}
                      >
                        <div className="grid gap-2 items-start" style={{gridTemplateColumns: '1fr 1.5fr 1.5fr 1fr 1.5fr 1fr 1fr'}}>
                          <div className="text-lg font-bold font-mono break-words">
                            <div>{formatTime(session.startTime)}</div>
                            <div className="text-xs text-gray-400 mt-0.5">→ {formatTime(session.endTime)}</div>
                            {isExceptional && (
                              <div className="text-xs font-bold text-purple-300 mt-0.5">
                                {session.reason === 'makeup' && '🔄 RATTRAPAGE'}
                                {session.reason === 'extra' && '➕ EXTRA'}
                                {session.reason === 'exam' && '📝 EXAMEN'}
                                {session.reason === 'makeup_student' && '👥 RATTRAPAGE'}
                                {session.reason === 'other' && '📌 SPÉCIAL'}
                              </div>
                            )}
                          </div>
                          <div className="text-sm font-semibold break-words leading-tight">
                            {session.level}
                          </div>
                          <div className="text-sm break-words leading-tight">
                            {session.subject}
                          </div>
                          <div className="text-sm font-semibold text-blue-300 break-words leading-tight">
                            {session.groupes?.length > 0 ? session.groupes.join(', ') : session.groupe || '-'}
                          </div>
                          <div className="text-sm break-words leading-tight">
                            {session.professor}
                          </div>
                          <div className="text-lg font-bold text-yellow-400 break-words">
                            {session.room}
                          </div>
                          <div>
                            <div className={`text-sm font-bold ${statusInfo?.color} break-words leading-tight`}>
                              {statusInfo?.label}
                            </div>
                            {session.status === 'absent' && session.makeupDate && (
                              <div className="text-xs text-yellow-300 mt-1 break-words">
                                RATTRAPAGE: {new Date(session.makeupDate).toLocaleDateString('fr-FR')} à {formatTime(session.makeupTime)}
                              </div>
                            )}
                            {session.status === 'delayed' && session.delayedStartTime && (
                              <div className="text-xs text-orange-300 mt-1 break-words font-semibold">
                                🕐 Début: {formatTime(session.delayedStartTime)}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              </div>
              
              {/* Indicateur de défilement */}
              {shouldAutoScroll && (
                <div className="absolute bottom-4 right-4 bg-blue-900/80 text-white px-3 py-1 rounded-full text-xs flex items-center gap-2 animate-pulse">
                  <div className="w-2 h-2 bg-green-400 rounded-full"></div>
                  Défilement automatique
                </div>
              )}
            </div>

            {adminMessage && (
              <div className="bg-red-600 text-white py-2 px-4 overflow-hidden relative">
                <div className="flex items-center gap-2 whitespace-nowrap animate-scroll">
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <div className="w-6 h-6 bg-yellow-400 rounded-full flex items-center justify-center flex-shrink-0">
                      <AlertCircle className="w-4 h-4 text-red-600" />
                    </div>
                    <div className="text-base font-semibold tracking-wide">
                      {adminMessage.toUpperCase()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0 ml-20">
                    <div className="w-6 h-6 bg-yellow-400 rounded-full flex items-center justify-center flex-shrink-0">
                      <AlertCircle className="w-4 h-4 text-red-600" />
                    </div>
                    <div className="text-base font-semibold tracking-wide">
                      {adminMessage.toUpperCase()}
                    </div>
                  </div>
                </div>
              </div>
            )}
            
            <style>{`
              @keyframes slideDown {
                from {
                  opacity: 0;
                  transform: translateY(-20px);
                }
                to {
                  opacity: 1;
                  transform: translateY(0);
                }
              }
              
              @keyframes scroll {
                0% {
                  transform: translateX(100%);
                }
                100% {
                  transform: translateX(-100%);
                }
              }
              
              .animate-scroll {
                animation: scroll 20s linear infinite;
              }
            `}</style>
          </div>
        )}
      </div>
    );
  }

  // ========== INTERFACE ADMIN ==========
  // Si on est sur le tableau de bord de sécurité
  if (showSecurityDashboard) {
    return <SecurityDashboard onBack={() => setShowSecurityDashboard(false)} />;
  }

  // Si on est sur le dashboard
  if (view === 'dashboard') {
    return <Dashboard sessions={templateSessions} onBack={() => setView('admin')} />;
  }

  // Si on est sur le tableau de discipline
  if (showDisciplineBoard) {
    return (
      <DisciplineBoard
        sessions={templateSessions}
        branches={branchesData}
        selectedBranch={selectedBranch}
        onBack={() => setShowDisciplineBoard(false)}
      />
    );
  }

  // Si on est sur la gestion OTP
  if (showOTPSystem) {
    return <OTPSystemAdmin onClose={() => setShowOTPSystem(false)} />;
  }

  // Si on est sur le dashboard pointages
  if (showOTPDashboard) {
    return <OTPDashboard onBack={() => setShowOTPDashboard(false)} />;
  }

  // Si on est sur la gestion des supervision schedules
  if (showSupervisionAdmin) {
    return <SupervisionScheduleAdmin onClose={() => setShowSupervisionAdmin(false)} />;
  }

  // Si on est sur la constitution des groupes
  if (showGroupConstitution) {
    return <GroupConstitution onClose={() => setShowGroupConstitution(false)} />;
  }

  // Si on est sur le contrôle de séance
  if (showGroupAttendanceControl) {
    return <GroupAttendanceControl onClose={() => setShowGroupAttendanceControl(false)} />;
  }

  // Si on est sur l'import de données étudiants
  if (showStudentDataImporter) {
    return <StudentDataImporter onClose={() => setShowStudentDataImporter(false)} />;
  }

  // Si on est sur les examens blancs (admin)
  if (showBlancExamAdmin) {
    return <BlancExamAdmin onClose={() => setShowBlancExamAdmin(false)} />;
  }

  // Si on est sur la gestion des messages
  if (showMessageManager) {
    return (
      <div className="min-h-screen bg-gray-50 p-6">
        <div className="max-w-7xl mx-auto">
          <button
            onClick={() => setShowMessageManager(false)}
            className="mb-6 flex items-center gap-2 text-blue-900 hover:text-blue-700 font-semibold"
          >
            <X className="w-5 h-5" />
            Retour
          </button>
          <MessageManager />
        </div>
      </div>
    );
  }

  // Si on est sur la gestion des publicités
  if (showAdvertisementManager) {
    return (
      <div className="min-h-screen bg-gray-50 p-6">
        <div className="max-w-7xl mx-auto">
          <button
            onClick={() => setShowAdvertisementManager(false)}
            className="mb-6 flex items-center gap-2 text-blue-900 hover:text-blue-700 font-semibold"
          >
            <X className="w-5 h-5" />
            Retour
          </button>
          <AdvertisementManager />
        </div>
      </div>
    );
  }

  // Si on est sur la gestion des promotions
  if (showPromotionManager) {
    return (
      <div className="min-h-screen bg-gray-50 p-6">
        <div className="max-w-7xl mx-auto">
          <PromotionManager
            onClose={() => setShowPromotionManager(false)}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-blue-900 text-white p-4 shadow-lg">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold">INTELLECTION CLASSBOARD</h1>
            <p className="text-blue-200 text-sm">Interface de gestion</p>
          </div>

          {/* Admin Menu - Grouped by Theme */}
          <div className="space-y-3">
            {/* Gestion des Filiales & Salles */}
            <div className="flex gap-3 items-center flex-wrap">
              <div className="text-xs font-semibold text-gray-600 uppercase px-2 py-2 bg-gray-200 rounded">🏢 Filiales & Salles</div>
              <button
                onClick={() => setShowBranchManager(true)}
                className="bg-indigo-600 hover:bg-indigo-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <Building2 className="w-4 h-4" />
                Gérer Filiales
              </button>
              <button
                onClick={() => setShowAvailableRooms(true)}
                className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-all text-sm"
              >
                <MapPin className="w-4 h-4" />
                Vérifier les Salles Disponibles
              </button>
              <button
                onClick={() => setShowRoomSwapManager(true)}
                className="bg-cyan-600 hover:bg-cyan-700 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-all text-sm"
              >
                <Building2 className="w-4 h-4" />
                Permutation des Salles
              </button>
            </div>

            {/* Configuration du Système */}
            <div className="flex gap-3 items-center flex-wrap">
              <div className="text-xs font-semibold text-gray-600 uppercase px-2 py-2 bg-gray-200 rounded">⚙️ Configuration</div>
              <button
                onClick={() => setShowSettingsManager(true)}
                className="bg-purple-600 hover:bg-purple-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <Sliders className="w-4 h-4" />
                Profs, Niveaux Profs & Niveaux Matières
              </button>
              <button
                onClick={() => setShowProfessorSettings(true)}
                className="bg-pink-600 hover:bg-pink-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <BookOpen className="w-4 h-4" />
                Professeurs - Cours Individuels
              </button>
              <button
                onClick={() => setShowStudentIndividualLessons(true)}
                className="bg-cyan-600 hover:bg-cyan-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <Users className="w-4 h-4" />
                Étudiants - Accès Cours Individuels
              </button>
              <button
                onClick={() => window.location.href = '/admin/prix'}
                className="bg-amber-600 hover:bg-amber-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm text-white"
              >
                <DollarSign className="w-4 h-4" />
                Gestion des Prix
              </button>
              <button
                onClick={() => window.location.href = '/absences'}
                className="bg-red-600 hover:bg-red-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm text-white"
              >
                <AlertCircle className="w-4 h-4" />
                Gestion des Absences
              </button>
            </div>

            {/* Communications */}
            <div className="flex gap-3 items-center flex-wrap">
              <div className="text-xs font-semibold text-gray-600 uppercase px-2 py-2 bg-gray-200 rounded">💬 Communications</div>
              <button
                onClick={() => setShowMessageManager(true)}
                className="bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <MessageSquare className="w-4 h-4" />
                Messages & Réglages Pubs (photos, fréquence, activer/désactiver)
              </button>
              <button
                onClick={() => setShowPromotionManager(true)}
                className="bg-orange-600 hover:bg-orange-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm text-white"
              >
                📢 Gestion des Promotions
              </button>
              <button
                onClick={() => setShowAdvertisementManager(true)}
                className="bg-teal-600 hover:bg-teal-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm text-white"
              >
                <Smartphone className="w-4 h-4" />
                Lancer une Pub Maintenant
              </button>
            </div>

            {/* Rapports & Exports */}
            <div className="flex gap-3 items-center flex-wrap">
              <div className="text-xs font-semibold text-gray-600 uppercase px-2 py-2 bg-gray-200 rounded">📊 Rapports & Exports</div>
              <button
                onClick={() => setView('dashboard')}
                className="bg-green-600 hover:bg-green-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <BarChart3 className="w-4 h-4" />
                Dashboard
              </button>
              <button
                onClick={() => window.open('/catalogue-profs', '_blank')}
                className="bg-orange-600 hover:bg-orange-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm text-white"
              >
                <Users className="w-4 h-4" />
                Catalogue Profs
              </button>
              <button
                onClick={() => setShowThermalPrint(true)}
                className="bg-purple-600 hover:bg-purple-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <Printer className="w-4 h-4" />
                Ticket Thermique
              </button>
              <button
                onClick={() => setShowWhatsAppAutomation(true)}
                className="bg-green-600 hover:bg-green-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <MessageCircle className="w-4 h-4" />
                WhatsApp Auto
              </button>
              <button
                onClick={() => setShowPDFExport(true)}
                className="bg-red-600 hover:bg-red-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <FileDown className="w-4 h-4" />
                📄 Export PDF
              </button>
              <button
                onClick={() => setShowExcelExport(true)}
                className="bg-emerald-600 hover:bg-emerald-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <FileSpreadsheet className="w-4 h-4" />
                📊 Export Excel
              </button>
            </div>

            {/* Groupes & Contrôle */}
            <div className="flex gap-3 items-center flex-wrap">
              <div className="text-xs font-semibold text-gray-600 uppercase px-2 py-2 bg-gray-200 rounded">👥 Groupes & Présences</div>
              <button
                onClick={() => setShowGroupConstitution(true)}
                className="bg-indigo-600 hover:bg-indigo-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <Users className="w-4 h-4" />
                Constitution Groupes
              </button>
              <button
                onClick={() => setShowGroupAttendanceControl(true)}
                className="bg-cyan-600 hover:bg-cyan-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <CheckCircle className="w-4 h-4" />
                Contrôle Séance
              </button>
              <button
                onClick={() => setShowStudentDataImporter(true)}
                className="bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <Upload className="w-4 h-4" />
                Importer Étudiants
              </button>
              <button
                onClick={() => setShowBlancExamAdmin(true)}
                className="bg-indigo-600 hover:bg-indigo-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <BookOpen className="w-4 h-4" />
                Concours Blancs (Admin)
              <button
                onClick={() => setShowSubjectScheduleMatrix(true)}
                className="bg-cyan-600 hover:bg-cyan-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <BookOpen className="w-4 h-4" />
                Matrice Horaires
              </button>
              </button>
            </div>

            {/* Étudiant - Passer un concours blanc */}
            <div className="flex gap-3 items-center flex-wrap">
              <div className="text-xs font-semibold text-gray-600 uppercase px-2 py-2 bg-gray-200 rounded">👨‍🎓 Étudiant</div>
              <button
                onClick={() => setShowStudentMatriculeModal(true)}
                className="bg-purple-600 hover:bg-purple-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm text-white"
              >
                <BookOpen className="w-4 h-4" />
                Passer un Concours Blanc
              </button>
            </div>

            {/* Supervision & Sécurité */}
            <div className="flex gap-3 items-center flex-wrap">
              <div className="text-xs font-semibold text-gray-600 uppercase px-2 py-2 bg-gray-200 rounded">🔒 Supervision & Sécurité</div>
              <button
                onClick={() => setShowDisciplineBoard(true)}
                className="bg-orange-600 hover:bg-orange-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                📊 Discipline
              </button>
              <button
                onClick={() => setShowSecurityDashboard(true)}
                className="bg-red-600 hover:bg-red-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                🔒 Sécurité
              </button>
              <button
                onClick={() => setShowOTPSystem(true)}
                className="bg-teal-600 hover:bg-teal-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <Shield className="w-4 h-4" />
                Gestion OTP
              </button>
              <button
                onClick={() => setShowOTPDashboard(true)}
                className="bg-emerald-600 hover:bg-emerald-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <Clock className="w-4 h-4" />
                Pointages
              </button>
              <button
                onClick={() => setShowSupervisionAdmin(true)}
                className="bg-purple-600 hover:bg-purple-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <Calendar className="w-4 h-4" />
                Supervision
              </button>
            </div>

            {/* Communication & Affichage */}
            <div className="flex gap-3 items-center flex-wrap">
              <div className="text-xs font-semibold text-gray-600 uppercase px-2 py-2 bg-gray-200 rounded">📢 Communication</div>
              <button
                onClick={() => setShowEduTicket(true)}
                className="bg-indigo-600 hover:bg-indigo-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <Printer className="w-4 h-4" />
                Ticket Éducatif
              </button>
            </div>

            {/* Paramètres */}
            <div className="flex gap-3 items-center flex-wrap">
              <div className="text-xs font-semibold text-gray-600 uppercase px-2 py-2 bg-gray-200 rounded">⚙️ Paramètres</div>
              <button
                onClick={() => setShowTimeSettings(!showTimeSettings)}
                className="bg-blue-700 hover:bg-blue-600 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <Clock className="w-4 h-4" />
                Régler l'heure
              </button>
              <button
                onClick={() => setShowLevelCategoriesManager(true)}
                className="bg-purple-700 hover:bg-purple-600 px-4 py-2 rounded-lg transition-all flex items-center gap-2 text-sm"
              >
                <BookOpen className="w-4 h-4" />
                Catégories de niveaux
              </button>
              <button
                onClick={() => {
                  setView('login');
                  setIsAuthenticated(false);
                  setPassword('');
                  signOut(auth).catch(() => {});
                }}
                className="bg-blue-700 hover:bg-blue-600 px-4 py-2 rounded-lg transition-all text-sm"
              >
                Déconnexion
              </button>
            </div>
          </div>
        </div>
      </div>

      {showTimeSettings && (
        <div className="bg-yellow-50 border-b border-yellow-200 p-4">
          <div className="max-w-7xl mx-auto">
            <h3 className="text-lg font-bold text-gray-800 mb-3">⏱️ Réglage de l'heure</h3>
            <div className="flex flex-wrap items-center gap-4">
              <div className="text-sm text-gray-600">
                <span className="font-medium">Heure système:</span> {new Date().toLocaleTimeString('fr-FR')}
              </div>
              <div className="text-sm text-gray-600">
                <span className="font-medium">Heure affichée:</span> {new Date(new Date().getTime() + timeOffset * 60000).toLocaleTimeString('fr-FR')}
              </div>
              <div className="flex items-center gap-2">
                <label className="text-sm font-medium text-gray-700">Décalage (minutes):</label>
                <input
                  type="number"
                  value={timeOffsetTemp}
                  onChange={(e) => {
                    setTimeOffsetTemp(parseInt(e.target.value) || 0);
                    setTimeOffsetSaved(false);
                  }}
                  className="border-2 border-gray-300 rounded px-3 py-1 w-24 text-sm focus:border-blue-500 outline-none"
                  placeholder="0"
                />
              </div>
              <button
                onClick={() => {
                  saveTimeOffset(timeOffsetTemp);
                  setTimeOffsetSaved(true);
                  setTimeout(() => setTimeOffsetSaved(false), 3000);
                }}
                className="bg-green-600 hover:bg-green-700 text-white px-4 py-1 rounded text-sm font-medium transition-all"
              >
                ✅ Enregistrer
              </button>
              <button
                onClick={() => {
                  setTimeOffsetTemp(0);
                  saveTimeOffset(0);
                  setTimeOffsetSaved(true);
                  setTimeout(() => setTimeOffsetSaved(false), 3000);
                }}
                className="bg-gray-600 hover:bg-gray-700 text-white px-4 py-1 rounded text-sm font-medium transition-all"
              >
                🔄 Réinitialiser
              </button>
              {timeOffsetSaved && (
                <span className="text-sm text-green-600 font-semibold animate-pulse">
                  ✓ Sauvegardé !
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      <div className={`${view === 'display' ? 'w-full' : 'max-w-7xl mx-auto'} p-6`}>
        {!selectedBranch ? (
          <div className="bg-white rounded-xl shadow-lg p-8">
            <h2 className="text-2xl font-bold mb-6 text-gray-800">Sélectionnez une filiale</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {branches.map(branch => (
                <button
                  key={branch}
                  onClick={() => setSelectedBranch(branch)}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-8 rounded-xl font-semibold text-xl transition-all transform hover:scale-105"
                >
                  {branch}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="mb-6 bg-white rounded-xl shadow p-4 flex items-center justify-between">
              <div className="flex items-center gap-4">
                <button
                  onClick={() => setSelectedBranch('')}
                  className="text-blue-600 hover:text-blue-800"
                >
                  ← Changer de filiale
                </button>
                <div className="text-xl font-bold text-gray-800">{selectedBranch}</div>
              </div>
            </div>

            <div className="bg-white rounded-xl shadow-lg p-6 mb-6">
              <h3 className="text-xl font-bold mb-4 text-gray-800">Message administratif</h3>
              <div className="flex gap-4">
                <input
                  type="text"
                  value={adminMessage}
                  onChange={(e) => setAdminMessage(e.target.value)}
                  placeholder="Message à afficher en bas de l'écran étudiant..."
                  className="flex-1 border border-gray-300 rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  onClick={() => saveBranchData(selectedBranch, sessions[selectedBranch] || [])}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg flex items-center gap-2"
                >
                  <Save className="w-4 h-4" />
                  Enregistrer
                </button>
              </div>
            </div>

            <div className="bg-white rounded-xl shadow-lg p-6 mb-6">
              <div className="flex justify-between items-center mb-6">
                <div>
                  <h2 className="text-2xl font-bold text-gray-800">Emploi du temps hebdomadaire</h2>
                  <p className="text-gray-600 text-sm mt-1">Les séances se répètent chaque semaine automatiquement</p>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => setShowExceptionalSession(true)}
                    className="bg-purple-600 hover:bg-purple-700 text-white px-6 py-3 rounded-lg flex items-center gap-2 transition-all"
                  >
                    <Calendar className="w-5 h-5" />
                    Séance Exceptionnelle
                  </button>
                  <button
                    onClick={() => setShowAddForm(!showAddForm)}
                    className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg flex items-center gap-2 transition-all"
                  >
                    {showAddForm ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
                    {showAddForm ? 'Annuler' : 'Nouvelle séance'}
                  </button>
                </div>
              </div>

              {showAddForm && (
                <div className="bg-blue-50 p-6 rounded-xl mb-6 border border-blue-200">
                  <h3 className="text-lg font-bold mb-4 text-gray-800">
                    {editingSession ? 'Modifier la séance' : 'Ajouter une séance récurrente'}
                  </h3>
                  <p className="text-sm text-gray-600 mb-4">
                    Cette séance se répétera automatiquement chaque semaine
                  </p>
                  
                  {/* Sélecteur de période */}
                  <div className="mb-6 bg-gradient-to-r from-purple-50 to-indigo-50 border-2 border-purple-200 rounded-xl p-5">
                    <div className="flex items-start gap-4">
                      <div className="flex-shrink-0 mt-1">
                        <Moon className="w-6 h-6 text-purple-600" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={periodMode !== null}
                              onChange={(e) => {
                                if (e.target.checked && availablePeriods.length > 0) {
                                  // Sélectionner automatiquement la première période
                                  setPeriodMode(availablePeriods[0].id);
                                } else {
                                  setPeriodMode(null);
                                }
                              }}
                              className="w-5 h-5 text-purple-600"
                            />
                            <span className="font-bold text-purple-900 text-lg">
                              Saisir pour une période exceptionnelle
                            </span>
                          </label>
                        </div>
                        
                        {periodMode === null ? (
                          <p className="text-sm text-purple-700">
                            📅 Mode Normal : Cette séance sera active toute l'année (sauf pendant les périodes exceptionnelles)
                          </p>
                        ) : (
                          <div className="space-y-3">
                            <div className="flex items-center gap-2">
                              <label className="text-sm font-medium text-purple-900">Période :</label>
                              <select
                                value={periodMode || ''}
                                onChange={(e) => setPeriodMode(e.target.value || null)}
                                className="border-2 border-purple-300 rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-purple-500 bg-white font-medium"
                              >
                                {availablePeriods.map(period => (
                                  <option key={period.id} value={period.id}>
                                    {getPeriodIcon(period.type)} {period.name} ({new Date(period.startDate).toLocaleDateString('fr-FR')} → {new Date(period.endDate).toLocaleDateString('fr-FR')})
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="bg-purple-100 border border-purple-300 rounded-lg p-3">
                              <p className="text-sm text-purple-900 font-medium">
                                ✨ Cette séance sera active UNIQUEMENT pendant {getPeriodName(branchesData, periodMode)}
                              </p>
                              <p className="text-xs text-purple-700 mt-1">
                                Elle apparaîtra automatiquement aux dates définies et sera masquée le reste de l'année.
                              </p>
                              <button
                                type="button"
                                onClick={() => setShowCopyModal(true)}
                                className="mt-3 flex items-center gap-2 bg-white border-2 border-purple-400 text-purple-700 hover:bg-purple-100 px-4 py-2 rounded-lg text-sm font-bold"
                              >
                                📋 Copier les horaires du normal
                              </button>
                            </div>
                          </div>
                        )}
                        
                        {availablePeriods.length === 0 && (
                          <p className="text-sm text-purple-600 mt-2">
                            💡 Aucune période configurée. Créez-en une dans "Gestion des Filiales" pour saisir des emplois Ramadan, vacances, etc.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Jour de la semaine</label>
                      <select
                        value={formData.dayOfWeek}
                        onChange={(e) => setFormData({ ...formData, dayOfWeek: parseInt(e.target.value) })}
                        className="w-full border border-gray-300 rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        {daysOfWeek.map(day => (
                          <option key={day.value} value={day.value}>{day.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="text-xs text-gray-600 bg-blue-50 border border-blue-200 rounded-lg p-2 self-end">
                      📅 Absence, retard ou annulation : utilisez les boutons de la liste des séances.
                      Ils s'appliquent à une date précise, pas à toutes les semaines.
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Heure début</label>
                      <input
                        type="time"
                        value={formData.startTime}
                        onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
                        className="w-full border border-gray-300 rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Heure fin</label>
                      <input
                        type="time"
                        value={formData.endTime}
                        onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                        className="w-full border border-gray-300 rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <MultiLevelSelectCategorized
                        levels={levels}
                        selectedLevels={formData.levels}
                        onChange={(selectedLevels) => setFormData({ ...formData, levels: selectedLevels })}
                      />
                      {levels.length === 0 && (
                        <p className="text-xs text-orange-600 mt-1">
                          ⚠️ Configurez d'abord les niveaux dans les paramètres
                        </p>
                      )}
                    </div>
                    <div>
                      <SearchableSelect
                        label="Matière"
                        options={subjects}
                        value={formData.subject}
                        onChange={(value) => setFormData({ ...formData, subject: value })}
                        placeholder={subjects.length > 0 ? "Sélectionner une matière" : "Aucune matière configurée"}
                        required
                      />
                      {subjects.length === 0 && (
                        <p className="text-xs text-orange-600 mt-1">
                          ⚠️ Configurez d'abord les matières dans les paramètres
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Groupes <span className="text-red-500">*</span>
                      </label>

                      {/* Groupes prédéfinis G1, G2, etc. + Groupes personnalisés sauvegardés */}
                      <div className="mb-3">
                        <p className="text-xs text-gray-600 mb-2">Groupes disponibles:</p>
                        <div className="grid grid-cols-3 gap-3 border border-gray-300 rounded-lg p-3 bg-white">
                          {/* Groupes G1, G2, G3... */}
                          {Array.from({ length: maxGroups }, (_, i) => {
                            const groupId = `G${i + 1}`;
                            const isSelected = formData.groupes.includes(groupId);
                            return (
                              <label key={i + 1} className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 p-2 rounded">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setFormData({
                                        ...formData,
                                        groupes: [...formData.groupes, groupId]
                                      });
                                    } else {
                                      setFormData({
                                        ...formData,
                                        groupes: formData.groupes.filter(g => g !== groupId)
                                      });
                                    }
                                  }}
                                  className="w-4 h-4 rounded border-gray-300 text-blue-600 cursor-pointer"
                                />
                                <span className="text-sm">{groupId}</span>
                              </label>
                            );
                          })}
                          {/* Groupes personnalisés sauvegardés */}
                          {customGroups.map((customGroup, idx) => {
                            const isSelected = formData.groupes.includes(customGroup);
                            return (
                              <label key={`custom-${idx}`} className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 p-2 rounded">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setFormData({
                                        ...formData,
                                        groupes: [...formData.groupes, customGroup]
                                      });
                                    } else {
                                      setFormData({
                                        ...formData,
                                        groupes: formData.groupes.filter(g => g !== customGroup)
                                      });
                                    }
                                  }}
                                  className="w-4 h-4 rounded border-gray-300 text-green-600 cursor-pointer"
                                />
                                <span className="text-sm text-green-700 font-medium">{customGroup}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      {/* Ajouter un nouveau groupe personnalisé */}
                      <div className="mb-3 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                        <p className="text-xs text-gray-600 mb-2">Ajouter un groupe personnalisé (sera sauvegardé):</p>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={customGroupInput}
                            onChange={(e) => setCustomGroupInput(e.target.value)}
                            placeholder="Ex: Groupe A, TS1, Classe avancée..."
                            onKeyPress={(e) => {
                              if (e.key === 'Enter' && customGroupInput.trim()) {
                                if (!formData.groupes.includes(customGroupInput.trim()) && !customGroups.includes(customGroupInput.trim())) {
                                  addCustomGroup(customGroupInput.trim());
                                  setFormData({
                                    ...formData,
                                    groupes: [...formData.groupes, customGroupInput.trim()]
                                  });
                                  setCustomGroupInput('');
                                }
                              }
                            }}
                            className="flex-1 border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (customGroupInput.trim() && !formData.groupes.includes(customGroupInput.trim()) && !customGroups.includes(customGroupInput.trim())) {
                                addCustomGroup(customGroupInput.trim());
                                setFormData({
                                  ...formData,
                                  groupes: [...formData.groupes, customGroupInput.trim()]
                                });
                                setCustomGroupInput('');
                              }
                            }}
                            className="bg-green-600 text-white px-4 py-2 rounded text-sm font-medium hover:bg-green-700 transition"
                          >
                            Ajouter & Sauvegarder
                          </button>
                        </div>
                      </div>

                      {/* Affichage des groupes sélectionnés avec option de suppression */}
                      {formData.groupes.length > 0 && (
                        <div className="p-3 bg-gray-50 border border-gray-300 rounded-lg">
                          <p className="text-xs text-gray-600 mb-2">Groupes sélectionnés ({formData.groupes.length}):</p>
                          <div className="flex flex-wrap gap-2">
                            {formData.groupes.map((groupe, idx) => (
                              <div
                                key={idx}
                                className="bg-blue-600 text-white px-3 py-1 rounded-full text-sm flex items-center gap-2 hover:bg-blue-700 transition"
                              >
                                <span>{groupe}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFormData({
                                      ...formData,
                                      groupes: formData.groupes.filter((_, i) => i !== idx)
                                    });
                                  }}
                                  className="text-xs hover:text-red-200 font-bold"
                                >
                                  ✕
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                    <div>
                      <SearchableSelect
                        label="Professeur"
                        options={professors}
                        value={formData.professor}
                        onChange={(value) => setFormData({ ...formData, professor: value })}
                        placeholder={professors.length > 0 ? "Sélectionner un professeur" : "Aucun professeur configuré"}
                        required
                      />
                      {professors.length === 0 && (
                        <p className="text-xs text-orange-600 mt-1">
                          ⚠️ Configurez d'abord les professeurs dans les paramètres
                        </p>
                      )}
                    </div>
                    <div>
                      <SearchableSelect
                        label="Salle"
                        options={availableRooms}
                        value={formData.room}
                        onChange={(value) => setFormData({ ...formData, room: value })}
                        placeholder={availableRooms.length > 0 ? "Sélectionner une salle" : "Aucune salle configurée"}
                      />
                      {availableRooms.length === 0 && (
                        <p className="text-xs text-orange-600 mt-1">
                          ⚠️ Configurez d'abord les salles dans les paramètres (Gérer les filiales)
                        </p>
                      )}
                    </div>

                  </div>

                  {/* Détecteur de conflits */}
                  <ConflictDetector
                    sessions={templateSessions}
                    currentSession={{
                      ...formData,
                      id: editingSession?.id,
                      period: periodMode
                    }}
                    currentBranch={selectedBranch}
                  />

                  <div className="mt-6 flex gap-4">
                    <button
                      onClick={addOrUpdateSession}
                      className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg flex items-center gap-2"
                    >
                      <Save className="w-4 h-4" />
                      {editingSession ? 'Mettre à jour' : 'Ajouter'}
                    </button>
                    <button
                      onClick={() => {
                        setFormData(formInitialState);
                        setEditingSession(null);
                        setShowAddForm(false);
                      }}
                      className="bg-gray-300 hover:bg-gray-400 text-gray-800 px-6 py-2 rounded-lg"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              )}

              
              {/* Filtres de visualisation */}
              <div className="mb-6 bg-gradient-to-r from-blue-50 to-indigo-50 border-2 border-blue-200 rounded-xl p-5">
                <h3 className="font-bold text-gray-800 mb-4 flex items-center gap-2">
                  <Sliders className="w-5 h-5 text-blue-600" />
                  Filtres d'affichage
                </h3>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Filtre par période */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      📅 Afficher les sessions :
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => setViewPeriodFilter(null)}
                        className={`px-4 py-2 rounded-lg font-medium transition-all ${
                          viewPeriodFilter === null
                            ? 'bg-blue-600 text-white shadow-lg'
                            : 'bg-white text-gray-700 border-2 border-gray-300 hover:border-blue-400'
                        }`}
                      >
                        📊 Toutes les périodes
                      </button>
                      <button
                        onClick={() => setViewPeriodFilter('normal')}
                        className={`px-4 py-2 rounded-lg font-medium transition-all ${
                          viewPeriodFilter === 'normal'
                            ? 'bg-green-600 text-white shadow-lg'
                            : 'bg-white text-gray-700 border-2 border-gray-300 hover:border-green-400'
                        }`}
                      >
                        📅 Emploi Normal
                      </button>
                      {availablePeriods.map(period => (
                        <button
                          key={period.id}
                          onClick={() => setViewPeriodFilter(period.id)}
                          className={`px-4 py-2 rounded-lg font-medium transition-all ${
                            viewPeriodFilter === period.id
                              ? 'bg-purple-600 text-white shadow-lg'
                              : 'bg-white text-gray-700 border-2 border-gray-300 hover:border-purple-400'
                          }`}
                        >
                          {getPeriodIcon(period.type)} {period.name}
                        </button>
                      ))}
                    </div>
                    {viewPeriodFilter && viewPeriodFilter !== 'normal' && (
                      <button
                        onClick={() => deletePeriodSessions(viewPeriodFilter)}
                        className="mt-3 bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg font-medium flex items-center gap-2 transition-all"
                      >
                        <Trash2 className="w-4 h-4" />
                        Supprimer toutes les séances de {getPeriodName(branchesData, viewPeriodFilter)}
                        ({(sessions[selectedBranch] || []).filter(s => s.period === viewPeriodFilter).length})
                      </button>
                    )}
                  </div>
                  
                  {/* Filtre par jour */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      🗓️ Filtrer par jour :
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => setViewDayFilter(null)}
                        className={`px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                          viewDayFilter === null
                            ? 'bg-blue-600 text-white'
                            : 'bg-white text-gray-700 border border-gray-300 hover:border-blue-400'
                        }`}
                      >
                        Tous
                      </button>
                      {daysOfWeek.map(day => (
                        <button
                          key={day.value}
                          onClick={() => setViewDayFilter(day.value)}
                          className={`px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                            viewDayFilter === day.value
                              ? 'bg-blue-600 text-white'
                              : 'bg-white text-gray-700 border border-gray-300 hover:border-blue-400'
                          }`}
                        >
                          {day.label.substring(0, 3)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Filtre par niveau */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      🎓 Filtrer par niveau :
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => { setViewLevelFilter(null); setViewGroupFilter(null); }}
                        className={`px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                          viewLevelFilter === null
                            ? 'bg-green-600 text-white'
                            : 'bg-white text-gray-700 border border-gray-300 hover:border-green-400'
                        }`}
                      >
                        Tous
                      </button>
                      {(() => {
                        const levelsSet = new Set();
                        (sessions[selectedBranch] || []).forEach(s => {
                          const sessionLevels = getSessionLevels(s);
                          sessionLevels.forEach(l => levelsSet.add(l));
                        });
                        const levelsList = [...levelsSet].sort();
                        return levelsList.map(level => (
                          <button
                            key={level}
                            onClick={() => { setViewLevelFilter(level); setViewGroupFilter(null); }}
                            className={`px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                              viewLevelFilter === level
                                ? 'bg-green-600 text-white'
                                : 'bg-white text-gray-700 border border-gray-300 hover:border-green-400'
                            }`}
                          >
                            {level}
                          </button>
                        ));
                      })()}
                    </div>
                  </div>

                  {/* Filtre par matière */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      📚 Filtrer par matière :
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => setViewSubjectFilter(null)}
                        className={`px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                          viewSubjectFilter === null
                            ? 'bg-orange-600 text-white'
                            : 'bg-white text-gray-700 border border-gray-300 hover:border-orange-400'
                        }`}
                      >
                        Tous
                      </button>
                      {(() => {
                        const subjectsSet = new Set();
                        (sessions[selectedBranch] || []).forEach(s => {
                          if (s.subject) {
                            subjectsSet.add(s.subject);
                          }
                        });
                        const subjectsList = [...subjectsSet].sort();
                        return subjectsList.map(subject => (
                          <button
                            key={subject}
                            onClick={() => setViewSubjectFilter(subject)}
                            className={`px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                              viewSubjectFilter === subject
                                ? 'bg-orange-600 text-white'
                                : 'bg-white text-gray-700 border border-gray-300 hover:border-orange-400'
                            }`}
                          >
                            {subject}
                          </button>
                        ));
                      })()}
                    </div>
                  </div>

                  {/* Filtre par groupe (dépend du niveau) */}
                  {viewLevelFilter && (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        👥 Filtrer par groupe ({viewLevelFilter}) :
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => setViewGroupFilter(null)}
                          className={`px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                            viewGroupFilter === null
                              ? 'bg-blue-600 text-white'
                              : 'bg-white text-gray-700 border border-gray-300 hover:border-blue-400'
                          }`}
                        >
                          Tous
                        </button>
                        {(() => {
                          const groupsSet = new Set();
                          (sessions[selectedBranch] || []).forEach(s => {
                            if (sessionIncludesLevel(s, viewLevelFilter)) {
                              if (s.groupes?.length > 0) {
                                s.groupes.forEach(g => groupsSet.add(g));
                              } else if (s.groupe) {
                                groupsSet.add(s.groupe);
                              }
                            }
                          });
                          const groups = [...groupsSet].sort((a, b) => {
                            const numA = parseInt(a.replace(/\D/g, '')) || 0;
                            const numB = parseInt(b.replace(/\D/g, '')) || 0;
                            return numA - numB;
                          });
                          return groups.map(group => (
                            <button
                              key={group}
                              onClick={() => setViewGroupFilter(group)}
                              className={`px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                                viewGroupFilter === group
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-white text-gray-700 border border-gray-300 hover:border-blue-400'
                              }`}
                            >
                              {group}
                            </button>
                          ));
                        })()}
                      </div>
                    </div>
                  )}
                </div>

                {/* Statistiques filtrées */}
                <div className="mt-4 pt-4 border-t border-blue-200">
                  <div className="flex items-center gap-4 text-sm">
                    <span className="font-medium text-gray-700">
                      Sessions affichées : 
                      <span className="ml-2 text-blue-600 font-bold text-lg">
                        {(() => {
                          let filtered = sessions[selectedBranch] || [];
                          
                          // Filtre par période
                          if (viewPeriodFilter === 'normal') {
                            filtered = filtered.filter(s => !s.period || s.period === null);
                          } else if (viewPeriodFilter) {
                            filtered = filtered.filter(s => s.period === viewPeriodFilter);
                          }
                          
                          // Filtre par jour
                          if (viewDayFilter !== null) {
                            filtered = filtered.filter(s => s.dayOfWeek === viewDayFilter);
                          }

                          // Filtre par niveau
                          if (viewLevelFilter !== null) {
                            filtered = filtered.filter(s => sessionIncludesLevel(s, viewLevelFilter));
                          }

                          // Filtre par groupe
                          if (viewGroupFilter !== null) {
                            filtered = filtered.filter(s => {
                              if (s.groupes?.length > 0) {
                                return s.groupes.includes(viewGroupFilter);
                              } else if (s.groupe) {
                                return s.groupe === viewGroupFilter;
                              }
                              return false;
                            });
                          }

                          // Filtre par matière
                          if (viewSubjectFilter !== null) {
                            filtered = filtered.filter(s => s.subject === viewSubjectFilter);
                          }

                          return filtered.length;
                        })()}
                      </span>
                    </span>
                    
                    {(viewPeriodFilter !== null || viewDayFilter !== null || viewLevelFilter !== null || viewGroupFilter !== null || viewSubjectFilter !== null) && (
                      <button
                        onClick={() => {
                          setViewPeriodFilter(null);
                          setViewDayFilter(null);
                          setViewLevelFilter(null);
                          setViewGroupFilter(null);
                          setViewSubjectFilter(null);
                        }}
                        className="text-xs bg-red-100 text-red-700 px-3 py-1 rounded-full hover:bg-red-200 transition-all"
                      >
                        🔄 Réinitialiser les filtres
                      </button>
                    )}
                  </div>
                </div>
              </div>

<div className="overflow-x-auto">
                <div className="mb-4 flex gap-2 flex-wrap">
                  {daysOfWeek.map(day => {
                    const daySessionsCount = (sessions[selectedBranch] || []).filter(s => s.dayOfWeek === day.value).length;
                    return (
                      <div key={day.value} className="bg-blue-100 px-4 py-2 rounded-lg">
                        <span className="font-semibold text-gray-800">{day.label}</span>
                        <span className="ml-2 text-sm text-gray-600">({daySessionsCount} séance{daySessionsCount > 1 ? 's' : ''})</span>
                      </div>
                    );
                  })}
                </div>
                
                <UpcomingExceptionsList
                  exceptions={exceptions}
                  sessionsByCentre={sessions}
                  centreFilter={selectedBranch}
                  onRestore={restoreException}
                />

                <table className="w-full text-xs">
                  <thead className="bg-gray-100 sticky top-0">
                    <tr>
                      <th className="px-2 py-2 text-left text-xs font-semibold text-gray-700">Jour</th>
                      <th className="px-2 py-2 text-left text-xs font-semibold text-gray-700">Horaire</th>
                      <th className="px-2 py-2 text-left text-xs font-semibold text-gray-700">Filière</th>
                      <th className="px-2 py-2 text-left text-xs font-semibold text-gray-700">Matière</th>
                      <th className="px-2 py-2 text-left text-xs font-semibold text-gray-700">👥 Groupes</th>
                      <th className="px-2 py-2 text-left text-xs font-semibold text-gray-700">Professeur</th>
                      <th className="px-2 py-2 text-left text-xs font-semibold text-gray-700">Salle</th>
                      <th className="px-2 py-2 text-left text-xs font-semibold text-gray-700">Statut</th>
                      <th className="px-2 py-2 text-left text-xs font-semibold text-gray-700">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {(() => {
                      // Statut affiché = exception de la prochaine date de chaque séance
                      let filtered = applyExceptionsNextOccurrence(
                        sessions[selectedBranch] || [], exceptions, todayKey, periodsByCentre[selectedBranch]
                      );
                      
                      // Filtre par période
                      if (viewPeriodFilter === 'normal') {
                        filtered = filtered.filter(s => !s.period || s.period === null);
                      } else if (viewPeriodFilter) {
                        filtered = filtered.filter(s => s.period === viewPeriodFilter);
                      }
                      
                      // Filtre par jour
                      if (viewDayFilter !== null) {
                        filtered = filtered.filter(s => s.dayOfWeek === viewDayFilter);
                      }

                      // Filtre par niveau
                      if (viewLevelFilter !== null) {
                        filtered = filtered.filter(s => sessionIncludesLevel(s, viewLevelFilter));
                      }

                      // Filtre par groupe
                      if (viewGroupFilter !== null) {
                        filtered = filtered.filter(s => {
                          if (s.groupes?.length > 0) {
                            return s.groupes.includes(viewGroupFilter);
                          } else if (s.groupe) {
                            return s.groupe === viewGroupFilter;
                          }
                          return false;
                        });
                      }

                      // Filtre par matière
                      if (viewSubjectFilter !== null) {
                        filtered = filtered.filter(s => s.subject === viewSubjectFilter);
                      }

                      return filtered.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
                    })().map(session => (
                      <tr 
                        key={session.id} 
                        className={`hover:bg-gray-50 ${session.isExceptional ? 'bg-purple-50 border-l-4 border-purple-500' : ''}`}
                      >
                        <td className="px-2 py-2 text-xs">
                          <div className="flex items-center gap-1">
                            {session.period && (
                              <span className="text-xs font-bold bg-purple-500 text-white px-1 py-0.5 rounded">
                                {getPeriodIcon(availablePeriods.find(p => p.id === session.period)?.type || 'autre')} {getPeriodName(branchesData, session.period)}
                              </span>
                            )}
                            {session.isExceptional && session.specificDate && (
                              <span className="text-purple-600 font-bold text-xs bg-purple-100 px-1 py-0.5 rounded">
                                📅 {new Date(session.specificDate + 'T00:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}
                              </span>
                            )}
                            {!session.isExceptional && (
                              <span className="text-xs">{daysOfWeek.find(d => d.value === session.dayOfWeek)?.label}</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm">
                          {formatTime(session.startTime)} - {formatTime(session.endTime)}
                        </td>
                        <td className="px-4 py-3 text-sm">{session.level}</td>
                        <td className="px-4 py-3 text-sm">{session.subject}</td>
                        <td className="px-2 py-2 text-xs font-semibold text-blue-600">
                          {session.groupes?.length > 0 ? session.groupes.join(', ') : session.groupe || '-'}
                        </td>
                        <td className="px-4 py-3 text-sm">{session.professor}</td>
                        <td className="px-4 py-3 text-sm font-semibold">{session.room}</td>
                        <td className="px-4 py-3 text-sm">
                          {session.isExceptional && session.reason && (
                            <div className="mb-1">
                              <span className="text-xs font-bold bg-purple-600 text-white px-2 py-1 rounded">
                                {session.reason === 'makeup' && '🔄 RATTRAPAGE'}
                                {session.reason === 'extra' && '➕ SUPPLÉMENTAIRE'}
                                {session.reason === 'exam' && '📝 EXAMEN'}
                                {session.reason === 'makeup_student' && '👥 RATTRAPAGE'}
                                {session.reason === 'other' && '📌 EXCEPTIONNEL'}
                              </span>
                            </div>
                          )}
                          <span className={`font-semibold ${statuses.find(s => s.value === session.status)?.color}`}>
                            {statuses.find(s => s.value === session.status)?.label}
                          </span>
                          {session.exception && session.occurrenceDate && (
                            <div className="text-xs text-gray-500">le {formatDateKeyFr(session.occurrenceDate)}</div>
                          )}
                          {session.status === 'delayed' && session.delayedStartTime && (
                            <div className="text-xs text-orange-600 mt-1">Début : {session.delayedStartTime}</div>
                          )}
                          {session.status === 'absent' && session.makeupDate && (
                            <div className="text-xs text-yellow-600 mt-1">
                              Rattrapage : {formatDateKeyFr(session.makeupDate)} {session.makeupTime || ''}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-sm">
                          <div className="flex gap-2">
                            <button
                              onClick={() => setShowDisciplineBoard(true)}
                              className="bg-blue-600 hover:bg-blue-700 text-white px-2 py-1 rounded text-xs font-medium transition-all"
                              title="Pointer présence/absence"
                            >
                              📍
                            </button>
                            {!String(session.id).startsWith('makeup_') && (
                              <>
                                <button
                                  onClick={() => setExceptionModal({ session, centreId: selectedBranch, action: 'prof_absent' })}
                                  className="bg-gray-700 hover:bg-gray-800 text-white px-2 py-1 rounded text-xs"
                                  title="Marquer le prof absent (pour une date)"
                                >Absent</button>
                                <button
                                  onClick={() => setExceptionModal({ session, centreId: selectedBranch, action: 'retardee' })}
                                  className="bg-orange-600 hover:bg-orange-700 text-white px-2 py-1 rounded text-xs"
                                  title="Retarder (pour une date)"
                                >Retard</button>
                                <button
                                  onClick={() => setExceptionModal({ session, centreId: selectedBranch, action: 'annulee' })}
                                  className="bg-red-600 hover:bg-red-700 text-white px-2 py-1 rounded text-xs"
                                  title="Annuler (pour une date)"
                                >Annuler</button>
                                <button
                                  onClick={() => setExceptionModal({ session, centreId: selectedBranch, action: 'retablir' })}
                                  className="bg-green-600 hover:bg-green-700 text-white px-2 py-1 rounded text-xs"
                                  title="Rétablir la séance (pour une date)"
                                >Rétablir</button>
                              </>
                            )}
                            <button
                              onClick={() => editSession(session)}
                              className="text-blue-600 hover:text-blue-800"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => deleteSession(session.id)}
                              className="text-red-600 hover:text-red-800"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Modal de gestion des catégories de niveaux */}
      {showLevelCategoriesManager && (
        <LevelCategoriesManager
          allLevels={levels}
          onClose={() => setShowLevelCategoriesManager(false)}
        />
      )}

      {/* Modal de gestion des paramètres */}
      {showSettingsManager && (
        <SettingsManager
          onClose={() => {
            setShowSettingsManager(false);
            loadGlobalSettings(); // Recharger après modification
          }}
          onUpdateLevel={updateLevelInAllSessions}
        />
      )}

      {/* Modal de gestion des cours individuels pour les profs */}
      {showProfessorSettings && (
        <ProfessorSettingsManager
          professors={professors}
          onClose={() => setShowProfessorSettings(false)}
        />
      )}

      {/* Modal de gestion de l'accès aux cours individuels pour les étudiants */}
      {showStudentIndividualLessons && (
        <StudentIndividualLessonsManager
          onClose={() => setShowStudentIndividualLessons(false)}
        />
      )}

{/* Modal Test Sons */}
{showSoundTester && (
  <SoundTester onClose={() => setShowSoundTester(false)} />
)}
{showAvailableRooms && (
  <>
    {console.log('📊 Données envoyées:', { sessions, branches, branchesData })}
    <AvailableRoomsViewer
      sessions={templateSessions}
      branches={branches}
      branchesData={branchesData}
      onClose={() => setShowAvailableRooms(false)}
    />
  </>
)}
{/* Modal Salles Libres */}
{showAvailableRooms && (
  <AvailableRoomsViewer
    sessions={templateSessions}
    branches={branches}
    branchesData={branchesData}
    onClose={() => setShowAvailableRooms(false)}
  />
)}

{/* Aperçu automatique des cours à venir */}
{view === 'display' && selectedBranch && (
  <UpcomingSessionsPreview
    sessions={templateSessions}
    branch={selectedBranch}
    currentTime={currentTime}
  />
)}
      {/* Modal de gestion des filiales */}
      {showBranchManager && (
        <BranchManager
          onClose={() => setShowBranchManager(false)}
        />
      )}

      {/* Modal Plan du Centre - Permutation des Salles */}
      {showRoomSwapManager && (
        <RoomFloorPlan
          sessions={templateSessions}
          branches={branches}
          branchesData={branchesData}
          initialBranch={selectedBranch}
          onSwap={handleRoomSwap}
          onClose={() => setShowRoomSwapManager(false)}
        />
      )}

      {/* Modal de séance exceptionnelle */}
      {showCopyModal && periodMode && (
        <CopyNormalToPeriodModal
          branchName={selectedBranch}
          sessions={templateSessions[selectedBranch] || []}
          periodId={periodMode}
          periodName={getPeriodName(branchesData, periodMode)}
          onClose={() => setShowCopyModal(false)}
          onCopy={copySessionsToPeriod}
        />
      )}

      {showExceptionalSession && (
        <ExceptionalSessionManager
          selectedBranch={selectedBranch}
          professors={professors}
          levels={levels}
          subjects={subjects}
          maxGroups={maxGroups}
          onAddSession={addExceptionalSession}
          onClose={() => setShowExceptionalSession(false)}
        />
        
      )}

      {/* Modal d'impression thermique */}
      {showThermalPrint && (
        <ThermalPrintSchedule
          sessions={templateSessions}
          branches={branches}
          branchesData={branchesData}
          onClose={() => setShowThermalPrint(false)}
        />
      )}

      {/* Modal WhatsApp Automation */}
      {showWhatsAppAutomation && (
        <WhatsAppAutomationAdmin
          sessions={templateSessions}
          branches={branches}
          branchesData={branchesData}
          onClose={() => setShowWhatsAppAutomation(false)}
        />
      )}

      {showPDFExport && (
        <PDFExportModal
          sessions={templateSessions}
          branches={branches}
          branchesData={branchesData}
          onClose={() => setShowPDFExport(false)}
        />
      )}

      {showExcelExport && (
        <ScheduleExcelExport
          sessions={templateSessions}
          branches={branches}
          branchesData={branchesData}
          onClose={() => setShowExcelExport(false)}
        />
      )}

      {/* Modal de pointage présence */}
      {showPresenceModal && presenceRecord && (
        <ProfPresenceModal
          record={presenceRecord}
          onClose={() => {
            setShowPresenceModal(false);
            setPresenceRecord(null);
          }}
          onSuccess={() => {
            setShowPresenceModal(false);
            setPresenceRecord(null);
          }}
        />
      )}

      {/* 📅 Absence / retard / annulation / rétablissement pour une date */}
      {exceptionModal && (
        <SessionExceptionModal
          session={exceptionModal.session}
          centreId={exceptionModal.centreId}
          initialAction={exceptionModal.action}
          sessionsByCentre={sessions}
          periodsByCentre={periodsByCentre}
          exceptions={exceptions}
          todayKey={todayKey}
          onClose={() => setExceptionModal(null)}
          onApplied={handleExceptionsApplied}
        />
      )}

      {/* Modal Ticket Éducatif */}
      {showEduTicket && <EduTicketPrinter onClose={() => setShowEduTicket(false)} />}

    </div>
  );
};

export default ClassBoard;