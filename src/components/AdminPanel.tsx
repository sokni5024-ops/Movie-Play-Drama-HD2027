import { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  FolderOpen,
  CreditCard,
  Receipt,
  KeyRound,
  Users,
  Settings,
  Plus,
  Pencil,
  Trash2,
  ArrowUp,
  ArrowDown,
  Pin,
  Eye,
  EyeOff,
  Check,
  X,
  Copy,
  Ban,
  ShieldCheck,
  Upload,
  Search,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import type {
  AdminTab,
  AppSettings,
  DramaFolder,
  LicenseKey,
  PaymentSubmission,
  PricingPlan,
  UserProfile,
  VaultState,
} from '../types/vault';
import {
  copyToClipboard,
  createSafeId,
  formatCountdownKm,
  formatDateKm,
  formatUsd,
  readAndCompressImageAsDataUrl,
  readFileAsDataUrl,
} from '../lib/driveUtils';
import { DEFAULT_LOGO_URL } from '../lib/defaults';
import { AdminFolderEditor } from './AdminFolderEditor';
import { PosterImage } from './PosterImage';

interface AdminPanelProps {
  vault: VaultState;
  serverNowMs: number;
  onSaveFolder: (folder: DramaFolder, isNew: boolean, opts?: { silent?: boolean }) => Promise<void>;
  onDeleteFolder: (folder: DramaFolder) => Promise<void>;
  onReorderFolder: (folderId: string, dir: 'up' | 'down') => Promise<void>;
  onSavePlan: (plan: PricingPlan, isNew: boolean) => Promise<void>;
  onDeletePlan: (planId: string) => Promise<void>;
  onApprovePayment: (payment: PaymentSubmission) => Promise<void>;
  onRejectPayment: (payment: PaymentSubmission) => Promise<void>;
  onGenerateKey: (planName: string, durationDays: number) => Promise<LicenseKey>;
  onRevokeKey: (keyCode: string) => Promise<void>;
  onUpdateUser: (
    uid: string,
    patch: {
      banned?: boolean;
      addDays?: number;
      revokeTime?: boolean;
      walletDelta?: number;
    }
  ) => Promise<void>;
  onSaveSettings: (settings: AppSettings, opts?: { silent?: boolean }) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const ADMIN_TABS: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'ផ្ទាំងគ្រប់គ្រង', icon: LayoutDashboard },
  { id: 'folders', label: 'ថតរឿង', icon: FolderOpen },
  { id: 'pricing', label: 'តម្លៃ & KHQR', icon: CreditCard },
  { id: 'payments', label: 'បង់ប្រាក់', icon: Receipt },
  { id: 'keys', label: 'Keys', icon: KeyRound },
  { id: 'users', label: 'អ្នកប្រើ & សុវត្ថិភាព', icon: Users },
  { id: 'settings', label: 'ការកំណត់', icon: Settings },
];

export function AdminPanel({
  vault,
  serverNowMs,
  onSaveFolder,
  onDeleteFolder,
  onReorderFolder,
  onSavePlan,
  onDeletePlan,
  onApprovePayment,
  onRejectPayment,
  onGenerateKey,
  onRevokeKey,
  onUpdateUser,
  onSaveSettings,
  onNotify,
}: AdminPanelProps) {
  const readSavedTab = (): AdminTab => {
    try {
      const saved = localStorage.getItem('kdv_admin_tab_v1') as AdminTab | null;
      if (saved && ADMIN_TABS.some((t) => t.id === saved)) return saved;
    } catch {
      // Ignore storage errors
    }
    return 'dashboard';
  };

  const readPlanDraft = () => {
    try {
      const raw = localStorage.getItem('kdv_plan_draft_v1');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };

  const initialPlanDraft = readPlanDraft();

  const [tab, setTab] = useState<AdminTab>(readSavedTab);
  const [editingFolder, setEditingFolder] = useState<DramaFolder | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);

  const [planName, setPlanName] = useState<string>(initialPlanDraft?.planName || '');
  const [planPrice, setPlanPrice] = useState<string>(initialPlanDraft?.planPrice || '');
  const [planDays, setPlanDays] = useState<string>(initialPlanDraft?.planDays || '');
  const [planDesc, setPlanDesc] = useState<string>(initialPlanDraft?.planDesc || '');
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);

  const [keyPlanName, setKeyPlanName] = useState('កញ្ចប់ 30 ថ្ងៃ');
  const [keyDays, setKeyDays] = useState('30');
  const [copiedKey, setCopiedKey] = useState('');

  const [previewReceipt, setPreviewReceipt] = useState<PaymentSubmission | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [draftSettings, setDraftSettings] = useState<AppSettings>(vault.settings);
  const [settingsSaveState, setSettingsSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [settingsSavedAt, setSettingsSavedAt] = useState('');

  const lastSavedSettingsRef = useRef(JSON.stringify(vault.settings));
  const onSaveSettingsRef = useRef(onSaveSettings);
  onSaveSettingsRef.current = onSaveSettings;

  // Persist active admin sub-tab
  useEffect(() => {
    try {
      localStorage.setItem('kdv_admin_tab_v1', tab);
    } catch {
      // Ignore storage errors
    }
  }, [tab]);

  // Persist in-progress new pricing plan draft
  useEffect(() => {
    if (editingPlanId) return;
    try {
      if (!planName && !planPrice && !planDays && !planDesc) {
        localStorage.removeItem('kdv_plan_draft_v1');
      } else {
        localStorage.setItem(
          'kdv_plan_draft_v1',
          JSON.stringify({ planName, planPrice, planDays, planDesc })
        );
      }
    } catch {
      // Ignore storage errors
    }
  }, [editingPlanId, planName, planPrice, planDays, planDesc]);

  // Sync draftSettings from live Firestore updates when user isn't mid-edit
  useEffect(() => {
    const incomingJson = JSON.stringify(vault.settings);
    const localJson = JSON.stringify(draftSettings);
    if (localJson === lastSavedSettingsRef.current && incomingJson !== lastSavedSettingsRef.current) {
      setDraftSettings(vault.settings);
      lastSavedSettingsRef.current = incomingJson;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vault.settings]);

  // Auto-save App Settings & KHQR directly to Firestore (900ms debounce)
  useEffect(() => {
    const currentJson = JSON.stringify(draftSettings);
    if (currentJson === lastSavedSettingsRef.current) return;

    const timer = setTimeout(async () => {
      setSettingsSaveState('saving');
      try {
        await onSaveSettingsRef.current(draftSettings, { silent: true });
        lastSavedSettingsRef.current = currentJson;
        setSettingsSaveState('saved');
        setSettingsSavedAt(
          new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
        );
      } catch {
        setSettingsSaveState('idle');
      }
    }, 900);

    return () => clearTimeout(timer);
  }, [draftSettings]);

  const totalUsers = vault.users.length;
  const activeSubs = vault.users.filter((u) => u.expiresAt > serverNowMs).length;
  const pendingPayments = vault.payments.filter((p) => p.status === 'PENDING');
  const totalRevenue = vault.payments
    .filter((p) => p.status === 'APPROVED')
    .reduce((sum, p) => sum + Number(p.amountUsd || 0), 0);

  const sortedFolders = [...vault.folders].sort((a, b) => a.orderIndex - b.orderIndex);
  const topFolders = [...vault.folders].sort((a, b) => b.views - a.views).slice(0, 5);

  const filteredUsers = vault.users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.email.toLowerCase().includes(q) ||
      u.displayName.toLowerCase().includes(q) ||
      u.inviteCode.toLowerCase().includes(q) ||
      (u.referredBy || '').toLowerCase().includes(q)
    );
  });

  const handleCopy = async (text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedKey(text);
      onNotify(`បានចម្លង៖ ${text}`, 'success');
      setTimeout(() => setCopiedKey(''), 1800);
    }
  };

  const handleKhqrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 450_000) {
      onNotify('សូមជ្រើសរូបភាព KHQR ទំហំតូចជាង 450KB។', 'error');
      return;
    }
    try {
      const { dataUrl } = await readFileAsDataUrl(file);
      const next = { ...draftSettings, khqrImageUrl: dataUrl };
      setDraftSettings(next);
      await onSaveSettings(next);
      lastSavedSettingsRef.current = JSON.stringify(next);
      setSettingsSaveState('saved');
      setSettingsSavedAt(
        new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
      );
    } catch {
      onNotify('មិនអាចផ្ទុករូបភាព KHQR បានទេ។', 'error');
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { dataUrl } = await readAndCompressImageAsDataUrl(file);
      setDraftSettings((prev) => ({ ...prev, logoUrl: dataUrl }));
      onNotify('បានដាក់រូបភាព Logo រួចរាល់ (បង្ហាប់ទំហំស្វ័យប្រវត្តិ)។', 'success');
    } catch {
      onNotify('មិនអាចផ្ទុក Logo បានទេ។', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handlePlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const priceUsd = Number(planPrice);
    const durationDays = Number(planDays);
    if (!planName.trim() || priceUsd <= 0 || durationDays <= 0) {
      onNotify('សូមបញ្ចូលឈ្មោះ តម្លៃ និងចំនួនថ្ងៃឱ្យបានត្រឹមត្រូវ។', 'error');
      return;
    }
    const plan: PricingPlan = {
      id: editingPlanId || createSafeId('plan'),
      name: planName.trim(),
      priceUsd,
      durationDays,
      description: planDesc.trim(),
      active: true,
      popular: durationDays === 30,
    };
    await onSavePlan(plan, !editingPlanId);
    setEditingPlanId(null);
    setPlanName('');
    setPlanPrice('');
    setPlanDays('');
    setPlanDesc('');
    try {
      localStorage.removeItem('kdv_plan_draft_v1');
    } catch {
      // Ignore storage errors
    }
  };

  const startEditPlan = (plan: PricingPlan) => {
    setEditingPlanId(plan.id);
    setPlanName(plan.name);
    setPlanPrice(String(plan.priceUsd));
    setPlanDays(String(plan.durationDays));
    setPlanDesc(plan.description || '');
  };

  const resolveInviterName = (code?: string) => {
    if (!code) return '—';
    const inviter = vault.users.find((u) => u.inviteCode === code);
    return inviter ? `${inviter.displayName} (${code})` : code;
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <p className="text-xs text-[#D4A24C] font-medium">ការគ្រប់គ្រងប្រព័ន្ធ</p>
          <h2 className="text-2xl md:text-3xl font-bold text-[#F4F1EA] mt-0.5">
            ផ្ទាំងគ្រប់គ្រង {vault.settings.appName}
          </h2>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {ADMIN_TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  if (item.id === 'settings' || item.id === 'pricing') {
                    setDraftSettings(vault.settings);
                  }
                }}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#D4A24C] text-[#090A0D] font-semibold'
                    : 'bg-[#111318] border border-white/10 text-[#9A9890] hover:text-[#F4F1EA]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
                {item.id === 'payments' && pendingPayments.length > 0 && (
                  <span className="font-mono text-[11px] tabular-nums ml-0.5">
                    ({pendingPayments.length})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. DASHBOARD */}
      {tab === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#111318] border border-white/10 rounded-xl p-5">
              <p className="text-xs text-[#9A9890]">អ្នកប្រើសរុប</p>
              <p className="font-mono text-3xl font-bold text-[#F4F1EA] tabular-nums mt-2">
                {totalUsers}
              </p>
            </div>
            <div className="bg-[#111318] border border-white/10 rounded-xl p-5">
              <p className="text-xs text-[#9A9890]">សមាជិកកំពុងសកម្ម</p>
              <p className="font-mono text-3xl font-bold text-[#D4A24C] tabular-nums mt-2">
                {activeSubs}
              </p>
            </div>
            <div className="bg-[#111318] border border-white/10 rounded-xl p-5">
              <p className="text-xs text-[#9A9890]">សំណើបង់ប្រាក់រង់ចាំ</p>
              <p className="font-mono text-3xl font-bold text-[#F4F1EA] tabular-nums mt-2">
                {pendingPayments.length}
              </p>
            </div>
            <div className="bg-[#111318] border border-white/10 rounded-xl p-5">
              <p className="text-xs text-[#9A9890]">ចំណូលសរុប (អនុម័ត)</p>
              <p className="font-mono text-3xl font-bold text-emerald-400 tabular-nums mt-2">
                {formatUsd(totalRevenue)}
              </p>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-[#111318] border border-white/10 rounded-xl p-5 space-y-3">
              <h3 className="text-base font-semibold text-[#F4F1EA] border-b border-white/10 pb-3">
                ថតរឿងពេញនិយម
              </h3>
              <div className="divide-y divide-white/10">
                {topFolders.map((f, idx) => (
                  <div key={f.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-xs text-[#9A9890] w-5 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <div className="w-10 h-12 rounded overflow-hidden bg-[#090A0D] shrink-0">
                        <PosterImage src={f.thumbnailUrl} alt={f.khmerTitle} className="w-full h-full" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#F4F1EA] truncate">{f.khmerTitle || f.title}</p>
                        <p className="text-xs text-[#9A9890]">{f.genre}</p>
                      </div>
                    </div>
                    <span className="font-mono text-xs text-[#D4A24C] tabular-nums shrink-0">
                      {f.views.toLocaleString()} views
                    </span>
                  </div>
                ))}
                {topFolders.length === 0 && (
                  <p className="py-6 text-xs text-[#9A9890] text-center">មិនទាន់មានថតរឿងនៅឡើយទេ។</p>
                )}
              </div>
            </div>

            <div className="bg-[#111318] border border-white/10 rounded-xl p-5 space-y-3">
              <h3 className="text-base font-semibold text-[#F4F1EA] border-b border-white/10 pb-3">
                កំណត់ត្រាសកម្មភាពថ្មីៗ
              </h3>
              <div className="divide-y divide-white/10 max-h-[340px] overflow-y-auto">
                {[...vault.logs]
                  .sort((a, b) => b.createdAt - a.createdAt)
                  .slice(0, 15)
                  .map((log) => (
                    <div key={log.id} className="py-3 space-y-0.5">
                      <p className="text-sm text-[#F4F1EA]">{log.action}</p>
                      <p className="text-xs text-[#9A9890] tabular-nums">
                        {log.actorEmail} · {formatDateKm(log.createdAt)}
                      </p>
                    </div>
                  ))}
                {vault.logs.length === 0 && (
                  <p className="py-6 text-xs text-[#9A9890] text-center">មិនទាន់មានកំណត់ត្រាទេ។</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. FOLDERS */}
      {tab === 'folders' && (
        <div className="space-y-5">
          {creatingFolder || editingFolder ? (
            <AdminFolderEditor
              initial={editingFolder}
              nextOrderIndex={sortedFolders.length + 1}
              onSave={async (folder, isNew, opts) => {
                await onSaveFolder(folder, isNew, opts);
                if (!opts?.silent) {
                  setCreatingFolder(false);
                  setEditingFolder(null);
                }
              }}
              onCancel={() => {
                setCreatingFolder(false);
                setEditingFolder(null);
              }}
              onNotify={onNotify}
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-[#9A9890]">
                  សរុប {sortedFolders.length} ថតរឿង · ភ្ជាប់ Google Drive ដោយគ្មាន API Key
                </p>
                <button
                  type="button"
                  onClick={() => setCreatingFolder(true)}
                  className="min-h-[42px] px-4 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-sm font-semibold flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  <span>បន្ថែមថតរឿងថ្មី</span>
                </button>
              </div>

              <div className="bg-[#111318] border border-white/10 rounded-xl overflow-hidden divide-y divide-white/10">
                {sortedFolders.map((folder, index) => (
                  <div
                    key={folder.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-14 h-20 rounded-lg overflow-hidden bg-[#090A0D] shrink-0 border border-white/10">
                        <PosterImage src={folder.thumbnailUrl} alt={folder.khmerTitle} className="w-full h-full" />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-semibold text-[#F4F1EA] truncate">
                          {folder.khmerTitle || folder.title}
                        </p>
                        <p className="text-xs text-[#9A9890] truncate">
                          {folder.genre} · {folder.episodes.length} ភាគ ·{' '}
                          {folder.published ? 'ផ្សព្វផ្សាយ' : 'លាក់'}
                          {folder.featured ? ' · ពិសេស' : ''}
                        </p>
                        <p className="text-[11px] font-mono text-[#9A9890]/80 truncate">
                          {folder.driveFolderId
                            ? `Drive ID: ${folder.driveFolderId}`
                            : 'មិនទាន់មាន Folder ID'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => onReorderFolder(folder.id, 'up')}
                        className="p-2 rounded-lg bg-[#171A21] border border-white/10 hover:bg-white/10 disabled:opacity-40 text-[#F4F1EA]"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={index === sortedFolders.length - 1}
                        onClick={() => onReorderFolder(folder.id, 'down')}
                        className="p-2 rounded-lg bg-[#171A21] border border-white/10 hover:bg-white/10 disabled:opacity-40 text-[#F4F1EA]"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSaveFolder({ ...folder, featured: !folder.featured }, false)}
                        className={`p-2 rounded-lg border ${
                          folder.featured
                            ? 'bg-[#D4A24C]/20 border-[#D4A24C]/50 text-[#D4A24C]'
                            : 'bg-[#171A21] border-white/10 text-[#9A9890] hover:text-[#F4F1EA]'
                        }`}
                      >
                        <Pin className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSaveFolder({ ...folder, published: !folder.published }, false)}
                        className="p-2 rounded-lg bg-[#171A21] border border-white/10 hover:bg-white/10 text-[#F4F1EA]"
                      >
                        {folder.published ? (
                          <Eye className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <EyeOff className="w-4 h-4 text-[#9A9890]" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingFolder(folder)}
                        className="p-2 rounded-lg bg-[#171A21] border border-white/10 hover:bg-white/10 text-[#F4F1EA]"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteFolder(folder)}
                        className="p-2 rounded-lg bg-[#171A21] border border-white/10 hover:bg-red-500/20 text-[#9A9890] hover:text-red-300"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
                {sortedFolders.length === 0 && (
                  <p className="p-8 text-center text-sm text-[#9A9890]">
                    មិនទាន់មានថតរឿងទេ។ សូមចុច &ldquo;បន្ថែមថតរឿងថ្មី&rdquo;។
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* 3. PRICING & KHQR */}
      {tab === 'pricing' && (
        <div className="grid lg:grid-cols-[1.2fr_1fr] gap-6 items-start">
          <div className="space-y-5">
            <form
              onSubmit={handlePlanSubmit}
              className="bg-[#111318] border border-white/10 rounded-xl p-5 space-y-4"
            >
              <h3 className="text-base font-bold text-[#F4F1EA]">
                {editingPlanId ? 'កែប្រែកញ្ចប់តម្លៃ' : 'បន្ថែមកញ្ចប់តម្លៃថ្មី'}
              </h3>
              <div className="grid sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  placeholder="ឈ្មោះ (ឧ. កញ្ចប់ 30 ថ្ងៃ)"
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  className="min-h-[42px] bg-[#090A0D] border border-white/10 rounded-lg px-3 text-sm text-[#F4F1EA]"
                />
                <input
                  type="number"
                  required
                  min="0.5"
                  step="0.5"
                  placeholder="តម្លៃ USD"
                  value={planPrice}
                  onChange={(e) => setPlanPrice(e.target.value)}
                  className="min-h-[42px] bg-[#090A0D] border border-white/10 rounded-lg px-3 text-sm font-mono text-[#F4F1EA]"
                />
                <input
                  type="number"
                  required
                  min="1"
                  placeholder="ចំនួនថ្ងៃ"
                  value={planDays}
                  onChange={(e) => setPlanDays(e.target.value)}
                  className="min-h-[42px] bg-[#090A0D] border border-white/10 rounded-lg px-3 text-sm font-mono text-[#F4F1EA]"
                />
              </div>
              <input
                type="text"
                placeholder="ការពិពណ៌នាខ្លី..."
                value={planDesc}
                onChange={(e) => setPlanDesc(e.target.value)}
                className="w-full min-h-[42px] bg-[#090A0D] border border-white/10 rounded-lg px-3 text-sm text-[#F4F1EA]"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-sm font-semibold"
                >
                  {editingPlanId ? 'រក្សាទុកការកែប្រែ' : 'បន្ថែមកញ្ចប់'}
                </button>
                {editingPlanId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPlanId(null);
                      setPlanName('');
                      setPlanPrice('');
                      setPlanDays('');
                      setPlanDesc('');
                    }}
                    className="min-h-[42px] px-4 rounded-lg bg-[#171A21] border border-white/10 text-sm text-[#F4F1EA]"
                  >
                    បោះបង់
                  </button>
                )}
              </div>
            </form>

            <div className="bg-[#111318] border border-white/10 rounded-xl divide-y divide-white/10">
              {vault.plans.map((plan) => (
                <div key={plan.id} className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-[#F4F1EA]">
                      {plan.name}{' '}
                      <span className="font-mono text-[#D4A24C] ml-1 tabular-nums">
                        {formatUsd(plan.priceUsd)}
                      </span>{' '}
                      <span className="text-xs text-[#9A9890] font-normal">
                        · {plan.durationDays} ថ្ងៃ
                      </span>
                    </p>
                    <p className="text-xs text-[#9A9890] mt-0.5">{plan.description}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditPlan(plan)}
                      className="p-2 rounded-lg bg-[#171A21] border border-white/10 hover:bg-white/10 text-[#F4F1EA]"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePlan(plan.id)}
                      className="p-2 rounded-lg bg-[#171A21] border border-white/10 hover:bg-red-500/20 text-[#9A9890] hover:text-red-300"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#111318] border border-white/10 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[#F4F1EA]">ការកំណត់ KHQR / គណនីធនាគារ</h3>
              {settingsSaveState === 'saving' && (
                <span className="text-[11px] text-[#9A9890] flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  កំពុងរក្សាទុក...
                </span>
              )}
              {settingsSaveState === 'saved' && (
                <span className="text-[11px] text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  រក្សាទុកស្វ័យប្រវត្តិ {settingsSavedAt}
                </span>
              )}
            </div>
            <div className="space-y-3">
              <input
                type="text"
                placeholder="ឈ្មោះធនាគារ (ឧ. ABA Bank)"
                value={draftSettings.khqrBankName}
                onChange={(e) => setDraftSettings({ ...draftSettings, khqrBankName: e.target.value })}
                className="w-full min-h-[42px] bg-[#090A0D] border border-white/10 rounded-lg px-3 text-sm text-[#F4F1EA]"
              />
              <input
                type="text"
                placeholder="ឈ្មោះគណនី"
                value={draftSettings.khqrAccountName}
                onChange={(e) => setDraftSettings({ ...draftSettings, khqrAccountName: e.target.value })}
                className="w-full min-h-[42px] bg-[#090A0D] border border-white/10 rounded-lg px-3 text-sm text-[#F4F1EA]"
              />
              <input
                type="text"
                placeholder="លេខគណនី"
                value={draftSettings.khqrAccountNumber}
                onChange={(e) => setDraftSettings({ ...draftSettings, khqrAccountNumber: e.target.value })}
                className="w-full min-h-[42px] bg-[#090A0D] border border-white/10 rounded-lg px-3 text-sm font-mono text-[#F4F1EA]"
              />
              <label className="w-full min-h-[44px] rounded-lg border border-dashed border-white/20 hover:border-[#D4A24C]/60 bg-[#090A0D] text-xs text-[#F4F1EA] flex items-center justify-center gap-2 cursor-pointer">
                <Upload className="w-4 h-4 text-[#D4A24C]" />
                <span>ផ្ទុករូបភាព KHQR / Bank QR</span>
                <input type="file" accept="image/*" className="hidden" onChange={handleKhqrUpload} />
              </label>
              {draftSettings.khqrImageUrl && (
                <div className="bg-white rounded-lg p-3 max-w-[200px] mx-auto">
                  <img src={draftSettings.khqrImageUrl} alt="KHQR Preview" className="w-full h-auto object-contain" />
                </div>
              )}
              <button
                type="button"
                onClick={() => onSaveSettings(draftSettings)}
                className="w-full min-h-[42px] rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-sm font-semibold"
              >
                រក្សាទុកព័ត៌មាន KHQR
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. PAYMENTS */}
      {tab === 'payments' && (
        <div className="bg-[#111318] border border-white/10 rounded-xl divide-y divide-white/10">
          {[...vault.payments]
            .sort((a, b) => b.createdAt - a.createdAt)
            .map((pay) => (
              <div
                key={pay.id}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-semibold text-[#F4F1EA]">
                    {pay.type === 'TOPUP' ? 'បញ្ចូលលុយកាបូប' : pay.planName || 'កញ្ចប់ទស្សនា'}{' '}
                    <span className="font-mono text-[#D4A24C] tabular-nums ml-1">
                      {formatUsd(pay.amountUsd)}
                    </span>
                  </p>
                  <p className="text-xs text-[#9A9890] truncate">
                    {pay.userEmail} · Ref: <span className="font-mono text-[#F4F1EA]">{pay.txRef}</span> ·{' '}
                    {pay.status === 'PENDING'
                      ? 'កំពុងរង់ចាំ'
                      : pay.status === 'APPROVED'
                      ? 'បានអនុម័ត'
                      : 'បានបដិសេធ'}
                  </p>
                  {pay.generatedKey && (
                    <div className="flex items-center gap-2 pt-1">
                      <span className="font-mono text-xs text-emerald-400">{pay.generatedKey}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(pay.generatedKey)}
                        className="text-[11px] text-[#D4A24C] hover:underline flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {pay.receiptDataUrl && (
                    <button
                      type="button"
                      onClick={() => setPreviewReceipt(pay)}
                      className="min-h-[38px] px-3 rounded-lg bg-[#171A21] border border-white/10 text-xs text-[#F4F1EA]"
                    >
                      មើលបង្កាន់ដៃ
                    </button>
                  )}
                  {pay.status === 'PENDING' && (
                    <>
                      <button
                        type="button"
                        onClick={() => onApprovePayment(pay)}
                        className="min-h-[38px] px-4 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{pay.type === 'TOPUP' ? 'អនុម័ត & បញ្ចូលលុយ' : 'អនុម័ត → បង្កើត Key'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRejectPayment(pay)}
                        className="min-h-[38px] px-3 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-xs text-red-200 flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>បដិសេធ</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          {vault.payments.length === 0 && (
            <p className="p-8 text-center text-sm text-[#9A9890]">មិនទាន់មានសំណើបង់ប្រាក់ទេ។</p>
          )}
        </div>
      )}

      {/* 5. KEYS */}
      {tab === 'keys' && (
        <div className="space-y-5">
          <div className="bg-[#111318] border border-white/10 rounded-xl p-5 flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1 space-y-1.5">
              <label className="text-xs text-[#9A9890]">ឈ្មោះកញ្ចប់ Key</label>
              <input
                type="text"
                value={keyPlanName}
                onChange={(e) => setKeyPlanName(e.target.value)}
                className="w-full min-h-[42px] bg-[#090A0D] border border-white/10 rounded-lg px-3 text-sm text-[#F4F1EA]"
              />
            </div>
            <div className="w-full sm:w-32 space-y-1.5">
              <label className="text-xs text-[#9A9890]">ចំនួនថ្ងៃ</label>
              <input
                type="number"
                min="1"
                value={keyDays}
                onChange={(e) => setKeyDays(e.target.value)}
                className="w-full min-h-[42px] bg-[#090A0D] border border-white/10 rounded-lg px-3 text-sm font-mono text-[#F4F1EA]"
              />
            </div>
            <button
              type="button"
              onClick={() => onGenerateKey(keyPlanName.trim() || 'Custom', Number(keyDays) || 30)}
              className="min-h-[42px] px-5 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-sm font-semibold whitespace-nowrap"
            >
              បង្កើត Key ថ្មី
            </button>
          </div>

          <div className="bg-[#111318] border border-white/10 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm min-w-[680px]">
              <thead className="border-b border-white/10 text-xs text-[#9A9890]">
                <tr>
                  <th className="py-3 px-4 font-medium">License Key</th>
                  <th className="py-3 px-4 font-medium">កញ្ចប់</th>
                  <th className="py-3 px-4 font-medium">ស្ថានភាព</th>
                  <th className="py-3 px-4 font-medium">អ្នកប្រើ</th>
                  <th className="py-3 px-4 font-medium text-right">សកម្មភាព</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {[...vault.keys]
                  .sort((a, b) => b.createdAt - a.createdAt)
                  .map((k) => {
                    const effectiveStatus =
                      k.status === 'ACTIVE' && k.expiresAt && k.expiresAt < serverNowMs
                        ? 'EXPIRED'
                        : k.status;
                    return (
                      <tr key={k.keyCode} className="hover:bg-white/[0.02]">
                        <td className="py-3 px-4 font-mono text-xs text-[#F4F1EA]">{k.keyCode}</td>
                        <td className="py-3 px-4 text-xs text-[#9A9890] tabular-nums">
                          {k.planName} ({k.durationDays} ថ្ងៃ)
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <span
                            className={
                              effectiveStatus === 'ACTIVE'
                                ? 'text-emerald-400'
                                : effectiveStatus === 'UNUSED'
                                ? 'text-[#D4A24C]'
                                : 'text-red-300'
                            }
                          >
                            {effectiveStatus}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#9A9890]">
                          {k.redeemedByEmail || k.issuedToEmail || '—'}
                        </td>
                        <td className="py-3 px-4 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => handleCopy(k.keyCode)}
                            className="px-2.5 py-1.5 rounded-md bg-[#171A21] border border-white/10 text-xs text-[#F4F1EA]"
                          >
                            {copiedKey === k.keyCode ? 'បានចម្លង' : 'Copy'}
                          </button>
                          {k.status !== 'REVOKED' && (
                            <button
                              type="button"
                              onClick={() => onRevokeKey(k.keyCode)}
                              className="px-2.5 py-1.5 rounded-md bg-red-500/15 border border-red-500/30 text-xs text-red-200"
                            >
                              Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                {vault.keys.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-[#9A9890]">
                      មិនទាន់មាន License Key ទេ។
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. USERS & SECURITY */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-[#9A9890] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="ស្វែងរកតាមឈ្មោះ អ៊ីមែល ឬកូដ Invite..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              className="w-full min-h-[42px] bg-[#111318] border border-white/10 rounded-lg pl-10 pr-3.5 text-sm text-[#F4F1EA]"
            />
          </div>

          <div className="bg-[#111318] border border-white/10 rounded-xl divide-y divide-white/10">
            {filteredUsers.map((u: UserProfile) => {
              const t = formatCountdownKm(u.expiresAt, serverNowMs);
              return (
                <div
                  key={u.uid}
                  className="p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-semibold text-[#F4F1EA]">
                      {u.displayName}{' '}
                      <span className="font-mono text-xs text-[#D4A24C] ml-1">{u.role}</span>
                      {u.banned && <span className="text-xs text-red-300 ml-2">· បានផ្អាក</span>}
                    </p>
                    <p className="text-xs text-[#9A9890] truncate">
                      {u.email} · Wallet:{' '}
                      <span className="font-mono text-[#F4F1EA] tabular-nums">
                        {formatUsd(u.walletBalance)}
                      </span>{' '}
                      · Timer: <span className="tabular-nums text-[#F4F1EA]">{t.compact}</span>
                    </p>
                    <p className="text-[11px] text-[#9A9890]">
                      Invite Code: <span className="font-mono text-[#F4F1EA]">{u.inviteCode}</span> ·
                      អញ្ជើញដោយ៖ {resolveInviterName(u.referredBy)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onUpdateUser(u.uid, { addDays: 15 })}
                      className="min-h-[36px] px-2.5 rounded-lg bg-[#171A21] border border-white/10 text-xs text-[#F4F1EA] hover:border-[#D4A24C]/50"
                    >
                      +15 ថ្ងៃ
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateUser(u.uid, { addDays: 30 })}
                      className="min-h-[36px] px-2.5 rounded-lg bg-[#171A21] border border-white/10 text-xs text-[#F4F1EA] hover:border-[#D4A24C]/50"
                    >
                      +30 ថ្ងៃ
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateUser(u.uid, { walletDelta: 5 })}
                      className="min-h-[36px] px-2.5 rounded-lg bg-[#171A21] border border-white/10 text-xs text-emerald-400"
                    >
                      +$5 Wallet
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateUser(u.uid, { revokeTime: true })}
                      className="min-h-[36px] px-2.5 rounded-lg bg-[#171A21] border border-white/10 text-xs text-[#9A9890] hover:text-[#F4F1EA]"
                    >
                      Reset ម៉ោង
                    </button>
                    {u.role !== 'ADMIN' && (
                      <button
                        type="button"
                        onClick={() => onUpdateUser(u.uid, { banned: !u.banned })}
                        className={`min-h-[36px] px-2.5 rounded-lg border text-xs flex items-center gap-1 ${
                          u.banned
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                            : 'bg-red-500/15 border-red-500/30 text-red-200'
                        }`}
                      >
                        {u.banned ? (
                          <>
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>បើកវិញ</span>
                          </>
                        ) : (
                          <>
                            <Ban className="w-3.5 h-3.5" />
                            <span>ផ្អាក</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 7. SETTINGS */}
      {tab === 'settings' && (
        <div className="max-w-3xl bg-[#111318] border border-white/10 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-bold text-[#F4F1EA]">ការកំណត់កម្មវិធី និងការថែទាំ</h3>
            {settingsSaveState === 'saving' && (
              <span className="text-[11px] text-[#9A9890] flex items-center gap-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                កំពុងរក្សាទុក...
              </span>
            )}
            {settingsSaveState === 'saved' && (
              <span className="text-[11px] text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />
                បានរក្សាទុកស្វ័យប្រវត្តិ {settingsSavedAt}
              </span>
            )}
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs text-[#9A9890]">ឈ្មោះកម្មវិធី (App Name)</label>
              <input
                type="text"
                value={draftSettings.appName}
                onChange={(e) => setDraftSettings({ ...draftSettings, appName: e.target.value })}
                className="w-full min-h-[42px] bg-[#090A0D] border border-white/10 rounded-lg px-3.5 text-sm text-[#F4F1EA]"
              />
            </div>

            <div className="space-y-2.5">
              <label className="text-xs text-[#9A9890]">រូបភាព Logo (URL ឬ Upload — មិនកំណត់ MB)</label>
              <div className="flex flex-col sm:flex-row items-start gap-4 bg-[#090A0D] border border-white/10 rounded-xl p-4">
                <div className="w-20 h-20 rounded-xl bg-white p-1.5 border border-white/15 shrink-0 flex items-center justify-center overflow-hidden">
                  <img
                    src={draftSettings.logoUrl || DEFAULT_LOGO_URL}
                    alt={draftSettings.appName}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="flex-1 w-full space-y-2.5">
                  <input
                    type="text"
                    placeholder="បិទភ្ជាប់ Logo URL (https://... ឬ /assets/...)"
                    value={draftSettings.logoUrl.startsWith('data:') ? '' : draftSettings.logoUrl}
                    onChange={(e) => setDraftSettings({ ...draftSettings, logoUrl: e.target.value })}
                    className="w-full min-h-[40px] bg-[#111318] border border-white/10 rounded-lg px-3 text-xs text-[#F4F1EA] focus:outline-none focus:border-[#D4A24C]"
                  />
                  <div className="flex flex-wrap gap-2">
                    <label className="min-h-[40px] px-4 rounded-lg border border-dashed border-[#D4A24C]/50 hover:border-[#D4A24C] bg-[#111318] text-xs font-medium text-[#F4F1EA] flex items-center justify-center gap-2 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-[#D4A24C]" />
                      <span>Upload រូបភាព Logo (ទំហំប៉ុន្មានក៏បាន)</span>
                      <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
                    </label>
                    <button
                      type="button"
                      onClick={() => setDraftSettings({ ...draftSettings, logoUrl: DEFAULT_LOGO_URL })}
                      className="min-h-[40px] px-3.5 rounded-lg bg-[#171A21] hover:bg-white/10 border border-white/10 text-xs text-[#9A9890] hover:text-[#F4F1EA]"
                    >
                      ប្រើ Logo ដើម
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-[#9A9890]">សារជូនដំណឹងលើទំព័រដើម</label>
            <textarea
              rows={2}
              value={draftSettings.announcement}
              onChange={(e) => setDraftSettings({ ...draftSettings, announcement: e.target.value })}
              className="w-full bg-[#090A0D] border border-white/10 rounded-lg p-3 text-sm text-[#F4F1EA]"
            />
          </div>

          <div className="border-t border-white/10 pt-5 space-y-3">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-[#F4F1EA]">
                  បើករបៀបថែទាំ (Maintenance Mode)
                </p>
                <p className="text-xs text-[#9A9890]">
                  ចាក់សោការចាក់វីដេអូសម្រាប់អ្នកទស្សនាទាំងអស់បណ្ដោះអាសន្ន។
                </p>
              </div>
              <input
                type="checkbox"
                checked={draftSettings.maintenanceMode}
                onChange={(e) =>
                  setDraftSettings({ ...draftSettings, maintenanceMode: e.target.checked })
                }
                className="w-5 h-5 accent-[#D4A24C]"
              />
            </label>
            <textarea
              rows={2}
              value={draftSettings.maintenanceMessage}
              onChange={(e) =>
                setDraftSettings({ ...draftSettings, maintenanceMessage: e.target.value })
              }
              className="w-full bg-[#090A0D] border border-white/10 rounded-lg p-3 text-sm text-[#F4F1EA]"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-[#9A9890]">ភាសាលំនាំដើម</label>
              <select
                value={draftSettings.defaultLanguage}
                onChange={(e) =>
                  setDraftSettings({
                    ...draftSettings,
                    defaultLanguage: e.target.value as 'km' | 'en',
                  })
                }
                className="w-full min-h-[42px] bg-[#090A0D] border border-white/10 rounded-lg px-3 text-sm text-[#F4F1EA]"
              >
                <option value="km">ភាសាខ្មែរ (Khmer)</option>
                <option value="en">English</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-[#9A9890]">ផ្ទៃពណ៌លំនាំដើម (Theme)</label>
              <select
                value={draftSettings.defaultTheme}
                onChange={(e) =>
                  setDraftSettings({
                    ...draftSettings,
                    defaultTheme: e.target.value as 'dark' | 'light',
                  })
                }
                className="w-full min-h-[42px] bg-[#090A0D] border border-white/10 rounded-lg px-3 text-sm text-[#F4F1EA]"
              >
                <option value="dark">Dark Cinema</option>
                <option value="light">Light Cinema</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSaveSettings(draftSettings)}
            className="min-h-[46px] px-6 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-sm font-semibold"
          >
            រក្សាទុកការកំណត់
          </button>
        </div>
      )}

      {previewReceipt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPreviewReceipt(null)}
        >
          <div
            className="bg-[#111318] border border-white/10 rounded-xl p-5 max-w-md w-full space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-[#F4F1EA]">
                បង្កាន់ដៃ · {previewReceipt.txRef}
              </p>
              <button
                type="button"
                onClick={() => setPreviewReceipt(null)}
                className="text-xs text-[#9A9890] hover:text-[#F4F1EA]"
              >
                បិទ
              </button>
            </div>
            {previewReceipt.receiptDataUrl && (
              <img
                src={previewReceipt.receiptDataUrl}
                alt="Payment Receipt"
                className="w-full max-h-[65vh] object-contain rounded-lg bg-black"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
