import { useState } from 'react';
import { LogIn, UserPlus, Lock, Mail, Eye, EyeOff } from 'lucide-react';

interface AuthGateModalProps {
  open: boolean;
  onClose?: () => void;
  allowClose?: boolean;
  isInvitedSession: boolean;
  refCode: string;
  authBusy: boolean;
  authError: string;
  onGoogleLogin: () => void;
  onEmailAuth: (mode: 'signin' | 'signup', email: string, password: string, displayName: string) => void;
}

export function AuthGateModal({
  open,
  onClose,
  allowClose = true,
  isInvitedSession,
  refCode,
  authBusy,
  authError,
  onGoogleLogin,
  onEmailAuth,
}: AuthGateModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onEmailAuth(mode, email.trim(), password, displayName.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
      <div className="bg-[#111318] border border-white/10 rounded-xl w-full max-w-md p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-xl font-bold text-[#F4F1EA]">
              {mode === 'signin' ? 'ចូលគណនី Khmer Drama Vault' : 'បង្កើតគណនីថ្មី'}
            </h3>
            <p className="text-sm text-[#9A9890] mt-1">
              ប្រើ Firebase Authentication (អ៊ីមែល ឬ Google) ដើម្បីរក្សាទុកទិន្នន័យលើគ្រប់ឧបករណ៍។
            </p>
          </div>
          {allowClose && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] px-2.5 text-sm text-[#9A9890] hover:text-[#F4F1EA] rounded-md transition-colors"
            >
              បិទ
            </button>
          )}
        </div>

        {isInvitedSession && (
          <div className="bg-[#171A21] border border-[#D4A24C]/35 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-[#F4F1EA]">
            <Lock className="w-4 h-4 text-[#D4A24C] shrink-0 mt-0.5" />
            <span>
              អ្នកបានចូលតាមតំណ Invite {refCode ? `(${refCode})` : ''}។ គណនីថ្មីនឹងត្រូវបានបង្កើតជា <strong className="text-[#D4A24C]">USER</strong> ដោយស្វ័យប្រវត្តិ (សមតុល្យ $0)។
            </span>
          </div>
        )}

        {authError && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-xs text-red-200 leading-relaxed">
            {authError}
          </div>
        )}

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#090A0D] border border-white/10 rounded-lg">
          <button
            type="button"
            onClick={() => setMode('signin')}
            className={`min-h-[38px] rounded-md text-xs font-semibold transition-colors ${
              mode === 'signin'
                ? 'bg-[#D4A24C] text-[#090A0D]'
                : 'text-[#9A9890] hover:text-[#F4F1EA]'
            }`}
          >
            ចូលគណនី
          </button>
          <button
            type="button"
            onClick={() => setMode('signup')}
            className={`min-h-[38px] rounded-md text-xs font-semibold transition-colors ${
              mode === 'signup'
                ? 'bg-[#D4A24C] text-[#090A0D]'
                : 'text-[#9A9890] hover:text-[#F4F1EA]'
            }`}
          >
            ចុះឈ្មោះថ្មី
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'signup' && (
            <div className="space-y-1">
              <label className="text-xs text-[#9A9890]">ឈ្មោះបង្ហាញ</label>
              <input
                type="text"
                required
                placeholder="ឧ. សុភ័ក្រ្ត"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[44px] bg-[#090A0D] border border-white/10 rounded-lg px-3.5 text-sm text-[#F4F1EA] focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs text-[#9A9890]">អ៊ីមែល</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#9A9890] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[44px] bg-[#090A0D] border border-white/10 rounded-lg pl-10 pr-3.5 text-sm text-[#F4F1EA] focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-[#9A9890]">ពាក្យសម្ងាត់</label>
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                required
                minLength={6}
                placeholder="យ៉ាងតិច 6 តួអក្សរ"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[44px] bg-[#090A0D] border border-white/10 rounded-lg pl-3.5 pr-10 text-sm text-[#F4F1EA] focus:outline-none focus:border-[#D4A24C]"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9A9890] hover:text-[#F4F1EA] p-1"
                aria-label="Toggle password"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={authBusy}
            className="w-full min-h-[46px] px-4 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] disabled:opacity-60 text-[#090A0D] font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            {mode === 'signin' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
            <span>
              {authBusy
                ? 'កំពុងដំណើរការ...'
                : mode === 'signin'
                ? 'ចូលដោយអ៊ីមែល'
                : 'បង្កើតគណនី (USER)'}
            </span>
          </button>
        </form>

        <div className="relative flex items-center py-1">
          <div className="flex-1 border-t border-white/10" />
          <span className="px-3 text-xs text-[#9A9890]">ឬ</span>
          <div className="flex-1 border-t border-white/10" />
        </div>

        <button
          type="button"
          disabled={authBusy}
          onClick={onGoogleLogin}
          className="w-full min-h-[46px] px-4 rounded-lg bg-[#171A21] hover:bg-white/10 border border-white/10 disabled:opacity-60 text-[#F4F1EA] font-medium text-sm flex items-center justify-center gap-2 transition-colors"
        >
          <LogIn className="w-4 h-4 text-[#D4A24C]" />
          <span>បន្តជាមួយ Google</span>
        </button>
      </div>
    </div>
  );
}
