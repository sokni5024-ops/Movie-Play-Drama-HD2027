/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Home,
  Play,
  Wallet,
  KeyRound,
  Users,
  Clock,
  Shield,
  Search,
  Lock,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Info,
  X,
  Wrench,
  AlertTriangle,
} from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import type {
  ActivityLog,
  AppSettings,
  DramaFolder,
  LicenseKey,
  PaymentSubmission,
  PricingPlan,
  UserProfile,
  UserTab,
  VaultState,
  WalletTransaction,
} from './types/vault';
import {
  OperationType,
  auth,
  db,
  fetchServerNowMs,
  googleProvider,
  handleFirestoreError,
  isFirebaseConfigured,
  testConnection,
} from './lib/firebase';
import {
  formatCountdownKm,
  formatUsd,
  parseInviteParams,
} from './lib/driveUtils';
import { DEFAULT_APP_SETTINGS, HERO_BANNER_IMAGE } from './lib/defaults';
import {
  approvePaymentTx,
  buyPlanWithWalletTx,
  createManualKeyDoc,
  deleteFolderDoc,
  deletePlanDoc,
  ensureUserProfile,
  redeemKeyTx,
  rejectPaymentTx,
  revokeKeyDoc,
  saveFolderDoc,
  savePlanDoc,
  saveSettingsDoc,
  submitPaymentDoc,
  updateUserAdminTx,
} from './lib/vaultService';
import { PosterImage } from './components/PosterImage';
import { PlayerView } from './components/PlayerView';
import { WalletView } from './components/WalletView';
import { RedeemAndTimerView } from './components/RedeemAndTimerView';
import { InviteFriendsView } from './components/InviteFriendsView';
import { AdminPanel } from './components/AdminPanel';
import { AdminAccessGate } from './components/AdminAccessGate';
import { AuthGateModal } from './components/AuthGateModal';

type ToastState = { message: string; tone: 'info' | 'success' | 'error' } | null;

const EMPTY_VAULT: VaultState = {
  settings: DEFAULT_APP_SETTINGS,
  folders: [],
  plans: [],
  users: [],
  payments: [],
  keys: [],
  transactions: [],
  logs: [],
};

export default function App() {
  const inviteParams = useMemo(() => parseInviteParams(), []);
  const isInvitedSession = inviteParams.isInvited;

  const [vault, setVault] = useState<VaultState>(EMPTY_VAULT);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [currentProfile, setCurrentProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const readUiPrefs = () => {
    try {
      const raw = localStorage.getItem('kdv_ui_prefs_v1');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };
  const uiPrefs = useMemo(() => readUiPrefs(), []);

  const [activeTab, setActiveTab] = useState<UserTab | 'admin'>(() => {
    const saved = uiPrefs?.activeTab as UserTab | 'admin' | undefined;
    if (!saved) return 'home';
    if (saved === 'admin' && isInvitedSession) return 'home';
    return saved;
  });
  const [selectedFolder, setSelectedFolder] = useState<DramaFolder | null>(null);
  const [lastFolderId, setLastFolderId] = useState<string>(uiPrefs?.lastFolderId || '');
  const [genreFilter, setGenreFilter] = useState<string>(uiPrefs?.genreFilter || 'ទាំងអស់');
  const [searchQuery, setSearchQuery] = useState<string>(uiPrefs?.searchQuery || '');
  const [toast, setToast] = useState<ToastState>(null);
  const [refreshingRole, setRefreshingRole] = useState(false);

  // Auto-save UI preferences locally
  useEffect(() => {
    try {
      localStorage.setItem(
        'kdv_ui_prefs_v1',
        JSON.stringify({
          activeTab: activeTab === 'admin' && isInvitedSession ? 'home' : activeTab,
          genreFilter,
          searchQuery,
          lastFolderId: selectedFolder?.id || lastFolderId,
        })
      );
    } catch {
      // Ignore storage access errors
    }
  }, [activeTab, genreFilter, searchQuery, selectedFolder?.id, lastFolderId, isInvitedSession]);

  // Restore last opened folder once Firestore folders load
  useEffect(() => {
    if (!selectedFolder && lastFolderId && vault.folders.length > 0) {
      const found = vault.folders.find((f) => f.id === lastFolderId);
      if (found) setSelectedFolder(found);
    }
  }, [selectedFolder, lastFolderId, vault.folders]);

  // Anti-tamper server clock offset (serverTimeMs - Date.now())
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [tickNow, setTickNow] = useState(Date.now());

  const notify = useCallback(
    (message: string, tone: 'info' | 'success' | 'error' = 'info') => {
      setToast({ message, tone });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Clear any legacy local demo caches once on boot
  useEffect(() => {
    try {
      localStorage.removeItem('kdv_vault_state_v1');
      localStorage.removeItem('kdv_demo_user_id_v1');
    } catch {
      // Ignore storage access errors in restricted iframes
    }
  }, []);

  // Sync authoritative server time on boot & every 60s
  useEffect(() => {
    let active = true;
    const syncClock = async () => {
      const serverMs = await fetchServerNowMs();
      if (active) setServerOffsetMs(serverMs - Date.now());
    };
    syncClock();
    const resync = setInterval(syncClock, 60_000);
    const tick = setInterval(() => setTickNow(Date.now()), 1000);
    return () => {
      active = false;
      clearInterval(resync);
      clearInterval(tick);
    };
  }, []);

  const serverNowMs = tickNow + serverOffsetMs;

  // Apply theme
  useEffect(() => {
    const root = document.documentElement;
    if (vault.settings.defaultTheme === 'light') {
      root.classList.remove('dark');
      root.classList.add('light-theme');
    } else {
      root.classList.add('dark');
      root.classList.remove('light-theme');
    }
  }, [vault.settings.defaultTheme]);

  // Firebase Auth listener & startup connection test
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthReady(true);
      return;
    }
    testConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const profile = await ensureUserProfile(user, {
            referredBy: inviteParams.refCode || '',
          });
          setCurrentProfile(profile);
        } catch (err) {
          console.error('Failed to ensure user profile:', err);
          notify('មានបញ្ហាក្នុងការផ្ទុកគណនី Firestore។', 'error');
        }
      } else {
        setCurrentProfile(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [inviteParams.refCode, notify]);

  // Public real-time settings & plans listeners (works even before login)
  useEffect(() => {
    if (!isFirebaseConfigured || !db) return;
    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'app'),
      (snap) => {
        if (snap.exists()) {
          const remote = snap.data() as AppSettings;
          setVault((prev) => ({
            ...prev,
            settings: {
              ...DEFAULT_APP_SETTINGS,
              ...remote,
              logoUrl: remote.logoUrl?.trim() ? remote.logoUrl : DEFAULT_APP_SETTINGS.logoUrl,
            },
          }));
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'settings/app')
    );

    const unsubPlans = onSnapshot(
      query(collection(db, 'plans'), limit(20)),
      (snap) => {
        setVault((prev) => ({
          ...prev,
          plans: snap.docs.map((d) => d.data() as PricingPlan),
        }));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'plans')
    );

    return () => {
      unsubSettings();
      unsubPlans();
    };
  }, []);

  // Strict RBAC check: role strictly from Firestore users/{uid}.role AND never ADMIN in invited session
  const isAdmin = !isInvitedSession && currentProfile?.role === 'ADMIN';

  // Live listener for current user's own profile (instant wallet, expiresAt, ban, role updates across devices)
  useEffect(() => {
    if (!isFirebaseConfigured || !db || !authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;
    const unsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setCurrentProfile(snap.data() as UserProfile);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );
    return () => unsub();
  }, [authReady, firebaseUser?.uid]);

  // Authenticated real-time Firestore listeners (strictly scoped by role)
  useEffect(() => {
    if (!isFirebaseConfigured || !db || !authReady || !firebaseUser || !currentProfile) {
      return;
    }

    const uid = firebaseUser.uid;
    const unsubs: Array<() => void> = [];

    // Folders: admin sees all; users see published only
    const foldersQuery = isAdmin
      ? query(collection(db, 'folders'), limit(80))
      : query(collection(db, 'folders'), where('published', '==', true), limit(80));
    unsubs.push(
      onSnapshot(
        foldersQuery,
        (snap) => {
          setVault((prev) => ({
            ...prev,
            folders: snap.docs.map((d) => d.data() as DramaFolder),
          }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'folders')
      )
    );

    // Payments & Transactions
    const paymentsQuery = isAdmin
      ? query(collection(db, 'payments'), limit(100))
      : query(collection(db, 'payments'), where('uid', '==', uid), limit(50));
    unsubs.push(
      onSnapshot(
        paymentsQuery,
        (snap) => {
          setVault((prev) => ({
            ...prev,
            payments: snap.docs.map((d) => d.data() as PaymentSubmission),
          }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
      )
    );

    const txQuery = isAdmin
      ? query(collection(db, 'transactions'), limit(100))
      : query(collection(db, 'transactions'), where('uid', '==', uid), limit(50));
    unsubs.push(
      onSnapshot(
        txQuery,
        (snap) => {
          setVault((prev) => ({
            ...prev,
            transactions: snap.docs.map((d) => d.data() as WalletTransaction),
          }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
      )
    );

    // Admin-only collections
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), limit(100)),
          (snap) => {
            setVault((prev) => ({
              ...prev,
              users: snap.docs.map((d) => d.data() as UserProfile),
            }));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'keys'), limit(100)),
          (snap) => {
            setVault((prev) => ({
              ...prev,
              keys: snap.docs.map((d) => d.data() as LicenseKey),
            }));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'keys')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'activityLogs'), limit(50)),
          (snap) => {
            setVault((prev) => ({
              ...prev,
              logs: snap.docs.map((d) => d.data() as ActivityLog),
            }));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'activityLogs')
        )
      );
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, firebaseUser?.uid, isAdmin, Boolean(currentProfile)]);

  // Hard Invite-link RBAC guard (strictly blocks Admin tab on Invite links)
  useEffect(() => {
    if (activeTab === 'admin' && isInvitedSession) {
      setActiveTab('home');
    }
  }, [activeTab, isInvitedSession]);

  useEffect(() => {
    const syncHash = () => {
      if (window.location.hash === '#admin') {
        if (!isInvitedSession) {
          setActiveTab('admin');
        } else {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
          setActiveTab('home');
        }
      }
    };
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, [isInvitedSession]);

  const handleRefreshRole = async () => {
    if (!db || !firebaseUser) return;
    setRefreshingRole(true);
    try {
      const snap = await getDoc(doc(db, 'users', firebaseUser.uid));
      if (snap.exists()) {
        const nextProfile = snap.data() as UserProfile;
        setCurrentProfile(nextProfile);
        if (nextProfile.role === 'ADMIN' && !isInvitedSession) {
          notify('បានបើកសិទ្ធិ Admin Management រួចរាល់!', 'success');
        } else {
          notify(`សិទ្ធិបច្ចុប្បន្ននៅតែ ${nextProfile.role}។ សូមប្រាកដថាអ្នកបាន Save role: "ADMIN" ក្នុង Firestore។`, 'info');
        }
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'មិនអាចពិនិត្យសិទ្ធិបានទេ។', 'error');
    } finally {
      setRefreshingRole(false);
    }
  };

  // --- AUTH HANDLERS ---
  const handleGoogleLogin = async () => {
    if (!auth) {
      setAuthError('Firebase មិនទាន់បានកំណត់រចនាសម្ព័ន្ធទេ។');
      return;
    }
    setAuthBusy(true);
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
      setAuthModalOpen(false);
      notify('បានចូលគណនី Google ដោយជោគជ័យ។', 'success');
    } catch (error) {
      setAuthError(
        error instanceof Error ? error.message : 'មិនអាចចូលគណនី Google បានទេ។'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEmailAuth = async (
    mode: 'signin' | 'signup',
    email: string,
    password: string,
    displayName: string
  ) => {
    if (!auth) {
      setAuthError('Firebase មិនទាន់បានកំណត់រចនាសម្ព័ន្ធទេ។');
      return;
    }
    setAuthBusy(true);
    setAuthError('');
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        if (displayName) {
          await updateProfile(cred.user, { displayName }).catch(() => {});
        }
        const profile = await ensureUserProfile(cred.user, {
          displayName,
          referredBy: inviteParams.refCode || '',
        });
        setCurrentProfile(profile);
        notify('បានបង្កើតគណនីថ្មី (USER) ដោយជោគជ័យ។', 'success');
      } else {
        await signInWithEmailAndPassword(auth, email, password);
        notify('បានចូលគណនីដោយជោគជ័យ។', 'success');
      }
      setAuthModalOpen(false);
    } catch (error) {
      setAuthError(
        error instanceof Error
          ? error.message
          : 'អ៊ីមែល ឬពាក្យសម្ងាត់មិនត្រឹមត្រូវ ឬ Email/Password Auth មិនទាន់បើកនៅ Firebase Console។'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    if (!auth) return;
    await signOut(auth);
    setCurrentProfile(null);
    setActiveTab('home');
    setVault((prev) => ({
      ...prev,
      folders: [],
      payments: [],
      transactions: [],
      users: [],
      keys: [],
      logs: [],
    }));
    notify('បានចាកចេញពីគណនីរួចរាល់។', 'info');
  };

  // --- USER FIRESTORE ACTIONS ---
  const requireSignedIn = () => {
    if (!currentProfile) {
      setAuthModalOpen(true);
      notify('សូមចូលគណនីជាមុនសិន។', 'info');
      return null;
    }
    return currentProfile;
  };

  const handleSubmitTopup = async (payload: {
    amountUsd: number;
    txRef: string;
    receiptDataUrl: string;
  }) => {
    const user = requireSignedIn();
    if (!user) return;
    try {
      await submitPaymentDoc({
        user,
        type: 'TOPUP',
        amountUsd: payload.amountUsd,
        txRef: payload.txRef,
        receiptDataUrl: payload.receiptDataUrl,
      });
      notify('បានផ្ញើសំណើបញ្ចូលលុយ។ សូមរង់ចាំ Admin អនុម័ត។', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'មិនអាចផ្ញើសំណើបានទេ។', 'error');
    }
  };

  const handleSubmitPlanPayment = async (payload: {
    plan: PricingPlan;
    txRef: string;
    receiptDataUrl: string;
  }) => {
    const user = requireSignedIn();
    if (!user) return;
    try {
      await submitPaymentDoc({
        user,
        type: 'PLAN',
        plan: payload.plan,
        amountUsd: payload.plan.priceUsd,
        txRef: payload.txRef,
        receiptDataUrl: payload.receiptDataUrl,
      });
      notify('បានផ្ញើបង្កាន់ដៃ។ ពេល Admin អនុម័ត អ្នកនឹងទទួលបាន Key ភ្លាមៗ។', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'មិនអាចផ្ញើបង្កាន់ដៃបានទេ។', 'error');
    }
  };

  const handleBuyPlanWithWallet = async (plan: PricingPlan) => {
    const user = requireSignedIn();
    if (!user) return;
    try {
      await buyPlanWithWalletTx(user, plan);
      notify(`បានទិញ ${plan.name} ដោយជោគជ័យ! ម៉ោងទស្សនាត្រូវបានបន្តភ្លាមៗ។`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'មិនអាចទិញកញ្ចប់បានទេ។', 'error');
    }
  };

  const handleRedeemKey = async (rawCode: string) => {
    const user = requireSignedIn();
    if (!user) return;
    try {
      const res = await redeemKeyTx(user, rawCode);
      notify(`បើកដំណើរការ ${res.keyCode} ជោគជ័យ (+${res.durationDays} ថ្ងៃ)។`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'មិនអាចប្រើ Key នេះបានទេ។', 'error');
    }
  };

  // --- ADMIN FIRESTORE ACTIONS ---
  const handleSaveFolder = async (
    folder: DramaFolder,
    isNew: boolean,
    opts?: { silent?: boolean }
  ) => {
    if (!isAdmin || !currentProfile) return;
    try {
      await saveFolderDoc(currentProfile.email, folder, isNew, { skipLog: opts?.silent });
      if (!opts?.silent) {
        notify('បានរក្សាទុកថតរឿងទៅ Firestore រួចរាល់។', 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'រក្សាទុកថតរឿងបរាជ័យ។', 'error');
      throw err;
    }
  };

  const handleDeleteFolder = async (folder: DramaFolder) => {
    if (!isAdmin || !currentProfile) return;
    try {
      await deleteFolderDoc(currentProfile.email, folder.id, folder.khmerTitle || folder.title);
      notify('បានលុបថតរឿងរួចរាល់។', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'លុបថតរឿងបរាជ័យ។', 'error');
    }
  };

  const handleReorderFolder = async (folderId: string, dir: 'up' | 'down') => {
    if (!isAdmin || !currentProfile) return;
    const sorted = [...vault.folders].sort((a, b) => a.orderIndex - b.orderIndex);
    const idx = sorted.findIndex((f) => f.id === folderId);
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;
    const a = sorted[idx];
    const b = sorted[swapIdx];
    await Promise.all([
      saveFolderDoc(currentProfile.email, { ...a, orderIndex: b.orderIndex }, false),
      saveFolderDoc(currentProfile.email, { ...b, orderIndex: a.orderIndex }, false),
    ]);
  };

  const handleSavePlan = async (plan: PricingPlan, isNew: boolean) => {
    if (!isAdmin || !currentProfile) return;
    try {
      await savePlanDoc(currentProfile.email, plan, isNew);
      notify('បានរក្សាទុកកញ្ចប់តម្លៃ។', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'រក្សាទុកកញ្ចប់បរាជ័យ។', 'error');
    }
  };

  const handleDeletePlan = async (planId: string) => {
    if (!isAdmin || !currentProfile) return;
    try {
      await deletePlanDoc(currentProfile.email, planId);
      notify('បានលុបកញ្ចប់តម្លៃ។', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'លុបកញ្ចប់បរាជ័យ។', 'error');
    }
  };

  const handleApprovePayment = async (payment: PaymentSubmission) => {
    if (!isAdmin || !currentProfile) return;
    try {
      const res = await approvePaymentTx(currentProfile.email, payment.id);
      if (res.generatedKey) {
        notify(`បានអនុម័ត & បង្កើត Key: ${res.generatedKey}`, 'success');
      } else {
        notify(`បានអនុម័ត & បញ្ចូល ${formatUsd(res.amountUsd)} ទៅកាបូបលុយ។`, 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'អនុម័តបរាជ័យ។', 'error');
    }
  };

  const handleRejectPayment = async (payment: PaymentSubmission) => {
    if (!isAdmin || !currentProfile) return;
    try {
      await rejectPaymentTx(currentProfile.email, payment.id);
      notify('បានបដិសេធសំណើបង់ប្រាក់។', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'បដិសេធបរាជ័យ។', 'error');
    }
  };

  const handleGenerateKey = async (planName: string, durationDays: number) => {
    if (!isAdmin || !currentProfile) {
      throw new Error('Admin only');
    }
    const created = await createManualKeyDoc(currentProfile.email, planName, durationDays);
    notify(`បានបង្កើត Key ថ្មី៖ ${created.keyCode}`, 'success');
    return created;
  };

  const handleRevokeKey = async (keyCode: string) => {
    if (!isAdmin || !currentProfile) return;
    try {
      await revokeKeyDoc(currentProfile.email, keyCode);
      notify(`បានដកហូត Key ${keyCode}`, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ដកហូត Key បរាជ័យ។', 'error');
    }
  };

  const handleUpdateUser = async (
    uid: string,
    patch: { banned?: boolean; addDays?: number; revokeTime?: boolean; walletDelta?: number }
  ) => {
    if (!isAdmin || !currentProfile) return;
    try {
      await updateUserAdminTx(currentProfile.email, uid, patch);
      notify('បានធ្វើបច្ចុប្បន្នភាពគណនីអ្នកប្រើ។', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'កែប្រែគណនីបរាជ័យ។', 'error');
    }
  };

  const handleSaveSettings = async (settings: AppSettings, opts?: { silent?: boolean }) => {
    if (!isAdmin || !currentProfile) return;
    try {
      await saveSettingsDoc(currentProfile.email, settings, { skipLog: opts?.silent });
      if (!opts?.silent) {
        notify('បានរក្សាទុកការកំណត់ទៅ Firestore។', 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'រក្សាទុកការកំណត់បរាជ័យ។', 'error');
      throw err;
    }
  };

  // --- DERIVED CATALOG ---
  const visibleFolders = useMemo(() => {
    const source = vault.folders.filter((f) => f.published);
    return [...source].sort((a, b) => a.orderIndex - b.orderIndex);
  }, [vault.folders]);

  const genres = useMemo(() => {
    const unique = Array.from(new Set(visibleFolders.map((f) => f.genre).filter(Boolean)));
    return ['ទាំងអស់', ...unique];
  }, [visibleFolders]);

  const filteredFolders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleFolders.filter((f) => {
      const matchGenre = genreFilter === 'ទាំងអស់' || f.genre === genreFilter;
      const matchQuery =
        !q ||
        (f.khmerTitle || f.title).toLowerCase().includes(q) ||
        (f.englishTitle || '').toLowerCase().includes(q) ||
        (f.genre || '').toLowerCase().includes(q);
      return matchGenre && matchQuery;
    });
  }, [visibleFolders, genreFilter, searchQuery]);

  const featuredFolder = visibleFolders.find((f) => f.featured) || visibleFolders[0] || null;
  const userTimer = formatCountdownKm(currentProfile?.expiresAt || 0, serverNowMs);
  const invitedCount = vault.users.filter((u) => currentProfile && u.referredBy === currentProfile.inviteCode).length;

  const openFolderPlayer = (folder: DramaFolder) => {
    if (!currentProfile) {
      setAuthModalOpen(true);
      notify('សូមចូលគណនីជាមុនសិនដើម្បីទស្សនា។', 'info');
      return;
    }
    setSelectedFolder(folder);
    setLastFolderId(folder.id);
    setActiveTab('player');
  };

  const navItems: Array<{ id: UserTab; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'ទំព័រដើម', icon: Home },
    { id: 'player', label: 'ចាក់វីដេអូ', icon: Play },
    { id: 'wallet', label: 'កាបូបលុយ', icon: Wallet },
    { id: 'redeem', label: 'ប្រើ Key', icon: KeyRound },
    { id: 'invite', label: 'Invite', icon: Users },
    { id: 'timer', label: 'ម៉ោងខ្ញុំ', icon: Clock },
  ];

  const mobileNavItems = navItems.slice(0, 5);

  return (
    <div className="min-h-screen bg-[#090A0D] text-[#F4F1EA] flex flex-col">
      {/* Missing Firebase Env Graceful Warning Banner */}
      {!isFirebaseConfigured && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2.5 text-xs text-amber-100 flex items-center justify-center gap-2 text-center">
          <AlertTriangle className="w-4 h-4 text-[#D4A24C] shrink-0" />
          <span>
            មិនទាន់បានកំណត់ Firebase Config ទេ។ សូមបំពេញ <span className="font-mono">VITE_FIREBASE_*</span> ក្នុងឯកសារ <span className="font-mono">.env</span>។
          </span>
        </div>
      )}

      {/* Top Bar Contract */}
      <header className="sticky top-0 z-40 h-16 bg-[#090A0D]/90 backdrop-blur-md border-b border-white/10">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#F4F1EA] whitespace-nowrap shrink-0 hover:text-[#D4A24C] transition-colors"
          >
            <span className="w-9 h-9 rounded-lg bg-white p-0.5 border border-white/20 flex items-center justify-center overflow-hidden shrink-0">
              <img
                src={vault.settings.logoUrl || DEFAULT_APP_SETTINGS.logoUrl}
                alt={vault.settings.appName}
                className="w-full h-full object-contain"
              />
            </span>
            <span>{vault.settings.appName}</span>
          </button>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#9A9890]">
            {navItems.slice(0, 5).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#F4F1EA] ${
                  activeTab === item.id ? 'text-[#D4A24C]' : ''
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {!isInvitedSession && (
              <button
                type="button"
                onClick={() => setActiveTab(activeTab === 'admin' ? 'home' : 'admin')}
                className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === 'admin'
                    ? 'bg-[#D4A24C] border-[#D4A24C] text-[#090A0D]'
                    : 'bg-[#111318] border-[#D4A24C]/50 text-[#D4A24C] hover:bg-[#D4A24C]/10'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Admin Management</span>
                <span className="sm:hidden">Admin</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="min-h-[38px] px-4 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              {currentProfile ? currentProfile.displayName.slice(0, 14) : 'ចូល / ចុះឈ្មោះ'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full px-4 sm:px-6 pt-5 pb-24 lg:pb-12">
        {vault.settings.announcement && activeTab === 'home' && (
          <div className="max-w-7xl mx-auto mb-5 bg-[#111318] border border-white/10 rounded-xl px-4 py-2.5 flex items-center justify-between gap-4 text-xs text-[#9A9890]">
            <p className="truncate">{vault.settings.announcement}</p>
            <button
              type="button"
              onClick={() => (currentProfile ? setActiveTab('timer') : setAuthModalOpen(true))}
              className="text-[#D4A24C] font-medium whitespace-nowrap shrink-0 tabular-nums hover:underline"
            >
              {currentProfile
                ? userTimer.active
                  ? `សល់ ${userTimer.compact}`
                  : 'បើកម៉ោងទស្សនា'
                : 'ចូលគណនី'}
            </button>
          </div>
        )}

        {vault.settings.maintenanceMode && !isAdmin && (
          <div className="max-w-7xl mx-auto mb-5 bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-3 flex items-center gap-3 text-sm text-amber-100">
            <Wrench className="w-4 h-4 text-[#D4A24C] shrink-0" />
            <span>{vault.settings.maintenanceMessage}</span>
          </div>
        )}

        {/* Secondary account toolbar */}
        {currentProfile && (
          <div className="max-w-7xl mx-auto mb-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[#9A9890] flex-wrap">
              <span>{currentProfile.displayName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#F4F1EA]">{currentProfile.role}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[#D4A24C]">
                {formatUsd(currentProfile.walletBalance)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{userTimer.compact}</span>
              {currentProfile.banned && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-red-300">គណនីត្រូវបានផ្អាក</span>
                </>
              )}
              {isInvitedSession && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#D4A24C]">Invite Viewer Only</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('timer')}
                className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  activeTab === 'timer'
                    ? 'bg-[#D4A24C] border-[#D4A24C] text-[#090A0D]'
                    : 'bg-[#111318] border-white/10 text-[#F4F1EA] hover:bg-white/5'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>ម៉ោងខ្ញុំ</span>
              </button>

              {!isInvitedSession && (
                <button
                  type="button"
                  onClick={() => setActiveTab(activeTab === 'admin' ? 'home' : 'admin')}
                  className={`min-h-[36px] px-3.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    activeTab === 'admin'
                      ? 'bg-[#D4A24C] border-[#D4A24C] text-[#090A0D]'
                      : 'bg-[#111318] border-[#D4A24C]/40 text-[#D4A24C] hover:bg-[#D4A24C]/10'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>{activeTab === 'admin' ? 'ត្រឡប់ទំព័រដើម' : 'Admin Management'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[36px] px-2.5 rounded-lg bg-[#111318] border border-white/10 text-[#9A9890] hover:text-[#F4F1EA]"
                title="ចាកចេញ"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* HOME */}
        {activeTab === 'home' && (
          <div className="max-w-7xl mx-auto space-y-10">
            {featuredFolder ? (
              <section className="relative rounded-2xl overflow-hidden border border-white/10 min-h-[340px] md:min-h-[420px] flex items-end">
                <PosterImage
                  src={featuredFolder.thumbnailUrl || HERO_BANNER_IMAGE}
                  alt={featuredFolder.khmerTitle}
                  title={featuredFolder.khmerTitle}
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#090A0D] via-[#090A0D]/60 to-transparent" />
                <div className="relative z-10 p-6 sm:p-10 max-w-2xl space-y-4">
                  <div className="flex items-center gap-2 text-xs text-[#D4A24C]">
                    <span>រឿងពិសេស</span>
                    <span aria-hidden="true">·</span>
                    <span>{featuredFolder.genre}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{featuredFolder.episodes.length} ភាគ</span>
                  </div>
                  <h1 className="text-3xl sm:text-5xl font-bold text-[#F4F1EA] leading-tight [text-wrap:balance]">
                    {featuredFolder.khmerTitle || featuredFolder.title}
                  </h1>
                  <p className="text-sm sm:text-base text-[#F4F1EA]/80 leading-relaxed max-w-xl">
                    {featuredFolder.synopsis}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => openFolderPlayer(featuredFolder)}
                      className="min-h-[46px] px-6 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-sm font-semibold flex items-center gap-2 transition-colors"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>{currentProfile ? 'ទស្សនាឥឡូវ' : 'ចូលដើម្បីទស្សនា'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        currentProfile ? setActiveTab('invite') : setAuthModalOpen(true)
                      }
                      className="min-h-[46px] px-5 rounded-lg bg-white/10 hover:bg-white/15 backdrop-blur-sm text-[#F4F1EA] text-sm font-medium transition-colors"
                    >
                      Invite Friends
                    </button>
                  </div>
                </div>
              </section>
            ) : (
              <section className="relative rounded-2xl overflow-hidden border border-white/10 min-h-[300px] md:min-h-[380px] flex items-end">
                <PosterImage
                  src={HERO_BANNER_IMAGE}
                  alt={vault.settings.appName}
                  title={vault.settings.appName}
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#090A0D] via-[#090A0D]/70 to-[#090A0D]/20" />
                <div className="relative z-10 p-6 sm:p-10 max-w-2xl space-y-4">
                  <h1 className="text-3xl sm:text-5xl font-bold text-[#F4F1EA] leading-tight [text-wrap:balance]">
                    {vault.settings.appName}
                  </h1>
                  {!currentProfile && (
                    <p className="text-sm sm:text-base text-[#F4F1EA]/80 leading-relaxed max-w-xl">
                      សូមចូលគណនីដើម្បីទស្សនារឿងភាគខ្មែរ និងគ្រប់គ្រងសិទ្ធិទស្សនារបស់អ្នក។
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    {!currentProfile ? (
                      <button
                        type="button"
                        onClick={() => setAuthModalOpen(true)}
                        className="min-h-[46px] px-6 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-sm font-semibold flex items-center gap-2 transition-colors"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>ចូលគណនីឥឡូវ</span>
                      </button>
                    ) : isAdmin ? (
                      <button
                        type="button"
                        onClick={() => setActiveTab('admin')}
                        className="min-h-[46px] px-6 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-sm font-semibold flex items-center gap-2 transition-colors"
                      >
                        <span>បើកផ្ទាំង Admin</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveTab('redeem')}
                        className="min-h-[46px] px-6 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-sm font-semibold flex items-center gap-2 transition-colors"
                      >
                        <span>បញ្ចូល Key</span>
                      </button>
                    )}
                  </div>
                </div>
              </section>
            )}

            {visibleFolders.length > 0 && (
              <section className="space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                    {genres.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGenreFilter(g)}
                        className={`min-h-[38px] px-4 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                          genreFilter === g
                            ? 'bg-[#D4A24C] text-[#090A0D] font-semibold'
                            : 'bg-[#111318] border border-white/10 text-[#9A9890] hover:text-[#F4F1EA]'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full md:w-72">
                    <Search className="w-4 h-4 text-[#9A9890] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="ស្វែងរករឿងភាគ..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full min-h-[40px] bg-[#111318] border border-white/10 rounded-lg pl-10 pr-3.5 text-sm text-[#F4F1EA]"
                    />
                  </div>
                </div>

                {filteredFolders.length === 0 ? (
                  <div className="bg-[#111318] border border-white/10 rounded-xl p-10 text-center text-sm text-[#9A9890]">
                    រកមិនឃើញថតរឿងដែលត្រូវនឹងការស្វែងរកទេ។
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 sm:gap-5">
                  {filteredFolders.map((folder) => {
                    const unlocked =
                      Boolean(currentProfile) &&
                      (isAdmin || (userTimer.active && !currentProfile?.banned));
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        onClick={() => openFolderPlayer(folder)}
                        className="group text-left bg-[#111318] border border-white/10 rounded-xl overflow-hidden hover:border-[#D4A24C]/50 transition-colors flex flex-col"
                      >
                        <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#090A0D]">
                          <PosterImage
                            src={folder.thumbnailUrl}
                            alt={folder.khmerTitle}
                            title={folder.khmerTitle}
                            className="w-full h-full group-hover:scale-[1.03] transition-transform duration-200"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                          <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] text-[#F4F1EA]/90">
                            <span className="tabular-nums">{folder.episodes.length} ភាគ</span>
                            <span className="flex items-center gap-1">
                              {unlocked ? (
                                <Play className="w-3 h-3 text-[#D4A24C] fill-[#D4A24C]" />
                              ) : (
                                <Lock className="w-3 h-3 text-[#F4F1EA]/80" />
                              )}
                              <span>{unlocked ? 'បើក' : 'ជាប់សោ'}</span>
                            </span>
                          </div>
                        </div>

                        <div className="p-3.5 space-y-1 flex-1 flex flex-col justify-between">
                          <div>
                            <h3 className="text-sm font-semibold text-[#F4F1EA] line-clamp-1">
                              {folder.khmerTitle || folder.title}
                            </h3>
                            <p className="text-xs text-[#9A9890] line-clamp-1 mt-0.5">
                              {folder.englishTitle || folder.genre}
                            </p>
                          </div>
                          <p className="text-[11px] text-[#9A9890] pt-1">
                            {folder.genre} · {folder.views.toLocaleString()} views
                          </p>
                        </div>
                      </button>
                    );
                  })}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* Protected User Views */}
        {activeTab !== 'home' && activeTab !== 'admin' && !currentProfile && (
          <div className="max-w-md mx-auto mt-10 bg-[#111318] border border-white/10 rounded-xl p-8 text-center space-y-4">
            <Lock className="w-9 h-9 text-[#D4A24C] mx-auto" strokeWidth={1.5} />
            <h2 className="text-xl font-bold text-[#F4F1EA]">សូមចូលគណនីជាមុនសិន</h2>
            <p className="text-sm text-[#9A9890]">
              មុខងារចាក់វីដេអូ កាបូបលុយ ប្រើ Key និង Invite ទាមទារគណនី Firebase Auth។
            </p>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="min-h-[44px] px-6 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-sm font-semibold"
            >
              ចូល / ចុះឈ្មោះ
            </button>
          </div>
        )}

        {activeTab === 'player' && currentProfile && (
          <PlayerView
            folder={selectedFolder}
            allFolders={visibleFolders}
            currentUser={currentProfile}
            settings={vault.settings}
            isAdmin={isAdmin}
            serverNowMs={serverNowMs}
            onSelectFolder={openFolderPlayer}
            onGoToPlans={() => setActiveTab('timer')}
            onGoToRedeem={() => setActiveTab('redeem')}
            onNotify={notify}
          />
        )}

        {activeTab === 'wallet' && currentProfile && (
          <WalletView
            currentUser={currentProfile}
            settings={vault.settings}
            plans={vault.plans}
            transactions={vault.transactions}
            onSubmitTopup={handleSubmitTopup}
            onBuyPlanWithWallet={handleBuyPlanWithWallet}
            onNotify={notify}
          />
        )}

        {(activeTab === 'redeem' || activeTab === 'timer') && currentProfile && (
          <RedeemAndTimerView
            mode={activeTab}
            currentUser={currentProfile}
            settings={vault.settings}
            plans={vault.plans}
            payments={vault.payments}
            serverNowMs={serverNowMs}
            onRedeemKey={handleRedeemKey}
            onSubmitPlanPayment={handleSubmitPlanPayment}
            onBuyPlanWithWallet={handleBuyPlanWithWallet}
            onNotify={notify}
          />
        )}

        {activeTab === 'invite' && currentProfile && (
          <InviteFriendsView
            currentUser={currentProfile}
            invitedCount={invitedCount}
            onNotify={notify}
          />
        )}

        {activeTab === 'admin' && !isInvitedSession && !isAdmin && (
          <AdminAccessGate
            currentUser={currentProfile}
            projectId={db?.app.options.projectId || 'khmer-drama-vault'}
            refreshing={refreshingRole}
            onSignIn={() => setAuthModalOpen(true)}
            onRefreshRole={handleRefreshRole}
            onNotify={notify}
          />
        )}

        {activeTab === 'admin' && isAdmin && (
          <AdminPanel
            vault={vault}
            serverNowMs={serverNowMs}
            onSaveFolder={handleSaveFolder}
            onDeleteFolder={handleDeleteFolder}
            onReorderFolder={handleReorderFolder}
            onSavePlan={handleSavePlan}
            onDeletePlan={handleDeletePlan}
            onApprovePayment={handleApprovePayment}
            onRejectPayment={handleRejectPayment}
            onGenerateKey={handleGenerateKey}
            onRevokeKey={handleRevokeKey}
            onUpdateUser={handleUpdateUser}
            onSaveSettings={handleSaveSettings}
            onNotify={notify}
          />
        )}
      </main>

      <footer className="hidden lg:block border-t border-white/10 py-6 px-6 text-xs text-[#9A9890]">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <span>© {new Date().getFullYear()} {vault.settings.appName}</span>
        </div>
      </footer>

      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-[#090A0D]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-5 items-center">
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-1 transition-colors ${
                active ? 'text-[#D4A24C]' : 'text-[#9A9890]'
              }`}
            >
              <Icon className="w-5 h-5" strokeWidth={active ? 2.2 : 1.75} />
              <span className="text-[10px] font-medium whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <AuthGateModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        isInvitedSession={isInvitedSession}
        refCode={inviteParams.refCode}
        authBusy={authBusy}
        authError={authError}
        onGoogleLogin={handleGoogleLogin}
        onEmailAuth={handleEmailAuth}
      />

      {toast && (
        <div className="fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto sm:max-w-sm z-50">
          <div
            className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border backdrop-blur-md shadow-xl text-sm ${
              toast.tone === 'success'
                ? 'bg-[#111318]/95 border-[#D4A24C]/50 text-[#F4F1EA]'
                : toast.tone === 'error'
                ? 'bg-[#1A1112]/95 border-red-500/40 text-red-100'
                : 'bg-[#111318]/95 border-white/15 text-[#F4F1EA]'
            }`}
          >
            {toast.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[#D4A24C] shrink-0 mt-0.5" />
            ) : toast.tone === 'error' ? (
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-[#D4A24C] shrink-0 mt-0.5" />
            )}
            <p className="flex-1 leading-snug">{toast.message}</p>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-[#9A9890] hover:text-[#F4F1EA]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
