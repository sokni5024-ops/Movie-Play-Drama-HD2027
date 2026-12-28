import { useState } from 'react';
import {
  Shield,
  Copy,
  Check,
  RefreshCw,
  Lock,
  ExternalLink,
  LogIn,
} from 'lucide-react';
import type { UserProfile } from '../types/vault';
import { copyToClipboard } from '../lib/driveUtils';

interface AdminAccessGateProps {
  currentUser: UserProfile | null;
  projectId: string;
  refreshing: boolean;
  onSignIn: () => void;
  onRefreshRole: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function AdminAccessGate({
  currentUser,
  projectId,
  refreshing,
  onSignIn,
  onRefreshRole,
  onNotify,
}: AdminAccessGateProps) {
  const [copiedField, setCopiedField] = useState<'uid' | 'role' | 'email' | null>(null);

  const handleCopy = async (value: string, field: 'uid' | 'role' | 'email', label: string) => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedField(field);
      onNotify(`បានចម្លង ${label} រួចរាល់។`, 'success');
      setTimeout(() => setCopiedField(null), 1800);
    } else {
      onNotify('មិនអាចចម្លងបានទេ សូមចម្លងដោយដៃ។', 'error');
    }
  };

  const firestoreConsoleUrl = projectId
    ? `https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/firestore/databases/-default-/data/~2Fusers${currentUser ? `~2F${encodeURIComponent(currentUser.uid)}` : ''}`
    : 'https://console.firebase.google.com/';

  if (!currentUser) {
    return (
      <div className="max-w-lg mx-auto mt-8 bg-[#111318] border border-white/10 rounded-2xl p-8 text-center space-y-5">
        <div className="w-12 h-12 rounded-xl bg-[#D4A24C]/15 border border-[#D4A24C]/30 flex items-center justify-center mx-auto">
          <Shield className="w-6 h-6 text-[#D4A24C]" strokeWidth={1.75} />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-[#F4F1EA]">Admin Management</h2>
          <p className="text-sm text-[#9A9890] leading-relaxed">
            សូមចូលគណនី Admin ជាមុនសិន ដើម្បីគ្រប់គ្រងថតរឿង កញ្ចប់តម្លៃ ការបង់ប្រាក់ Keys និងអ្នកប្រើប្រាស់។
          </p>
        </div>
        <button
          type="button"
          onClick={onSignIn}
          className="min-h-[46px] px-6 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-sm font-semibold inline-flex items-center gap-2 transition-colors"
        >
          <LogIn className="w-4 h-4" />
          <span>ចូលគណនី Admin</span>
        </button>
        <p className="text-xs text-[#9A9890] pt-2 border-t border-white/10">
          ផ្ទាំងនេះត្រូវបានលាក់ដោយស្វ័យប្រវត្តិសម្រាប់អ្នកដែលចូលតាមតំណ <span className="font-mono text-[#F4F1EA]">Invite Link</span>។
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto mt-4 space-y-5">
      <div className="bg-[#111318] border border-white/10 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl bg-[#D4A24C]/15 border border-[#D4A24C]/30 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-[#D4A24C]" strokeWidth={1.75} />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl sm:text-2xl font-bold text-[#F4F1EA]">
              Admin Management (រង់ចាំសិទ្ធិ ADMIN)
            </h2>
            <p className="text-sm text-[#9A9890] leading-relaxed">
              ដើម្បីការពារសុវត្ថិភាព Firestore ទិន្នន័យគ្រប់គ្រងអាចបើកបានតែពេលគណនីរបស់អ្នកមាន <span className="font-mono text-[#F4F1EA]">role: &quot;ADMIN&quot;</span> ក្នុង Firebase ប៉ុណ្ណោះ។
            </p>
          </div>
        </div>

        <div className="bg-[#090A0D] border border-white/10 rounded-xl divide-y divide-white/10">
          <div className="p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-[#9A9890]">Email</p>
              <p className="text-sm font-mono text-[#F4F1EA] truncate">{currentUser.email || '—'}</p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(currentUser.email, 'email', 'Email')}
              className="min-h-[34px] px-3 rounded-lg bg-[#111318] hover:bg-white/10 border border-white/10 text-xs text-[#F4F1EA] flex items-center gap-1.5 shrink-0"
            >
              {copiedField === 'email' ? <Check className="w-3.5 h-3.5 text-[#D4A24C]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>Copy</span>
            </button>
          </div>

          <div className="p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-[#9A9890]">User ID (Document ក្នុង collection users)</p>
              <p className="text-sm font-mono text-[#D4A24C] truncate">{currentUser.uid}</p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(currentUser.uid, 'uid', 'UID')}
              className="min-h-[34px] px-3 rounded-lg bg-[#111318] hover:bg-white/10 border border-[#D4A24C]/40 text-xs text-[#D4A24C] flex items-center gap-1.5 shrink-0"
            >
              {copiedField === 'uid' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>Copy UID</span>
            </button>
          </div>

          <div className="p-3.5 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] text-[#9A9890]">សិទ្ធិបច្ចុប្បន្ន → ត្រូវប្តូរទៅ</p>
              <p className="text-sm font-mono text-[#F4F1EA]">
                <span>{currentUser.role}</span>
                <span className="text-[#9A9890] mx-2">→</span>
                <span className="text-emerald-400">ADMIN</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy('ADMIN', 'role', 'ADMIN')}
              className="min-h-[34px] px-3 rounded-lg bg-[#111318] hover:bg-white/10 border border-white/10 text-xs text-[#F4F1EA] flex items-center gap-1.5 shrink-0"
            >
              {copiedField === 'role' ? <Check className="w-3.5 h-3.5 text-[#D4A24C]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>Copy ADMIN</span>
            </button>
          </div>
        </div>

        <ol className="space-y-2 text-xs sm:text-sm text-[#9A9890] list-decimal list-inside leading-relaxed">
          <li>
            បើក <span className="text-[#F4F1EA] font-medium">Firebase Console ({projectId || 'Firestore'})</span> តាមប៊ូតុងខាងក្រោម។
          </li>
          <li>
            ក្នុង collection <span className="font-mono text-[#F4F1EA]">users</span> ជ្រើស document <span className="font-mono text-[#D4A24C]">{currentUser.uid.slice(0, 12)}...</span> រួចកែ field <span className="font-mono text-[#F4F1EA]">role</span> ទៅ <span className="font-mono text-emerald-400">&quot;ADMIN&quot;</span> ហើយចុច Save។
          </li>
          <li>
            ត្រឡប់មកវិញ ផ្ទាំង <span className="text-[#F4F1EA] font-medium">Admin Management</span> នឹងបើកឡើងដោយស្វ័យប្រវត្តិ (ឬចុច <span className="text-[#F4F1EA] font-medium">ពិនិត្យសិទ្ធិម្តងទៀត</span>)។
          </li>
        </ol>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <a
            href={firestoreConsoleUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-5 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-sm font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            <span>បើក Firebase Console</span>
          </a>

          <button
            type="button"
            disabled={refreshing}
            onClick={onRefreshRole}
            className="min-h-[44px] px-5 rounded-lg bg-[#171A21] hover:bg-white/10 border border-white/10 text-sm font-medium text-[#F4F1EA] inline-flex items-center gap-2 disabled:opacity-60 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'កំពុងពិនិត្យ...' : 'ពិនិត្យសិទ្ធិម្តងទៀត'}</span>
          </button>
        </div>
      </div>

      <div className="bg-[#111318] border border-white/10 rounded-xl px-5 py-4 text-xs text-[#9A9890] leading-relaxed">
        <span className="text-[#F4F1EA] font-medium">ចំណាំ Invite Link៖</span> ពេលអ្នកចែករំលែកតំណ <span className="font-mono text-[#F4F1EA]">?ref=...&amp;role=viewer</span> ទៅមិត្តភក្តិ ប៊ូតុង <span className="text-[#F4F1EA]">Admin Management</span> នឹងត្រូវលាក់ទាំងស្រុងសម្រាប់តំណនោះ។
      </div>
    </div>
  );
}
