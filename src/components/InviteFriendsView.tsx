import { useState } from 'react';
import { Copy, Check, Share2, ShieldCheck, Users } from 'lucide-react';
import type { UserProfile } from '../types/vault';
import { buildInviteUrl, copyToClipboard } from '../lib/driveUtils';

interface InviteFriendsViewProps {
  currentUser: UserProfile;
  invitedCount: number;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function InviteFriendsView({ currentUser, invitedCount, onNotify }: InviteFriendsViewProps) {
  const [copied, setCopied] = useState(false);
  const inviteUrl = buildInviteUrl(currentUser.inviteCode);
  const shareText = `សូមចូលទស្សនារឿងភាគខ្មែរនៅ Khmer Drama Vault តាមតំណនេះ៖ ${inviteUrl}`;

  const handleCopy = async () => {
    const ok = await copyToClipboard(inviteUrl);
    if (ok) {
      setCopied(true);
      onNotify('បានចម្លងតំណ Invite Friends រួចរាល់។', 'success');
      setTimeout(() => setCopied(false), 2000);
    } else {
      onNotify('មិនអាចចម្លងបានទេ សូមចម្លងដោយដៃ។', 'error');
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Khmer Drama Vault',
          text: 'ចូលទស្សនារឿងភាគខ្មែរកម្រិតច្បាស់ HD',
          url: inviteUrl,
        });
        return;
      } catch {
        // User cancelled or share unsupported in iframe
      }
    }
    await handleCopy();
  };

  const openExternalShare = (target: 'telegram' | 'facebook') => {
    const encodedUrl = encodeURIComponent(inviteUrl);
    const encodedText = encodeURIComponent(shareText);
    const href =
      target === 'telegram'
        ? `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`
        : `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`;
    const link = document.createElement('a');
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-[#F4F1EA]">អញ្ជើញមិត្តភក្តិ (Invite Friends)</h2>
        <p className="text-sm text-[#9A9890] mt-1">
          ចែករំលែកតំណទស្សនាទៅកាន់មិត្តភក្តិ។ អ្នកចូលតាមតំណនេះនឹងទទួលបានសិទ្ធិ <strong className="text-[#F4F1EA]">USER</strong> សម្រាប់ទស្សនាតែប៉ុណ្ណោះ។
        </p>
      </div>

      <div className="bg-[#111318] border border-white/10 rounded-xl p-6 space-y-5">
        <div className="grid sm:grid-cols-2 gap-4 pb-5 border-b border-white/10">
          <div>
            <p className="text-xs text-[#9A9890]">កូដអញ្ជើញរបស់អ្នក</p>
            <p className="font-mono text-2xl font-bold text-[#D4A24C] tracking-wider mt-1 tabular-nums">
              {currentUser.inviteCode}
            </p>
          </div>
          <div className="flex items-center gap-3 sm:justify-end">
            <Users className="w-5 h-5 text-[#9A9890]" strokeWidth={1.5} />
            <div>
              <p className="text-xs text-[#9A9890]">មិត្តភក្តិដែលបានអញ្ជើញ</p>
              <p className="font-mono text-xl font-bold text-[#F4F1EA] tabular-nums">{invitedCount} នាក់</p>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-[#9A9890]">តំណ Invite Link (Viewer Only)</label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={inviteUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 min-h-[44px] bg-[#090A0D] border border-white/10 rounded-lg px-3.5 text-sm font-mono text-[#F4F1EA] focus:outline-none focus:border-[#D4A24C]"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[44px] px-5 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'បានចម្លង' : 'Copy Link'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            onClick={() => openExternalShare('telegram')}
            className="min-h-[44px] px-4 rounded-lg bg-[#171A21] hover:bg-white/10 border border-white/10 text-sm font-medium text-[#F4F1EA] flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            <Share2 className="w-4 h-4 text-[#D4A24C]" />
            <span>ចែករំលែក Telegram</span>
          </button>
          <button
            type="button"
            onClick={() => openExternalShare('facebook')}
            className="min-h-[44px] px-4 rounded-lg bg-[#171A21] hover:bg-white/10 border border-white/10 text-sm font-medium text-[#F4F1EA] flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            <Share2 className="w-4 h-4 text-[#D4A24C]" />
            <span>ចែករំលែក Facebook</span>
          </button>
          <button
            type="button"
            onClick={handleNativeShare}
            className="min-h-[44px] px-4 rounded-lg bg-[#171A21] hover:bg-white/10 border border-white/10 text-sm font-medium text-[#F4F1EA] flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            <Share2 className="w-4 h-4" />
            <span>ចែករំលែកផ្សេងៗ</span>
          </button>
        </div>
      </div>

      <div className="bg-[#111318] border border-white/10 rounded-xl p-5 flex items-start gap-3.5">
        <ShieldCheck className="w-5 h-5 text-[#D4A24C] shrink-0 mt-0.5" strokeWidth={1.75} />
        <div className="space-y-1 text-sm">
          <p className="font-semibold text-[#F4F1EA]">ការធានាសុវត្ថិភាពសម្រាប់តំណ Invite</p>
          <p className="text-[#9A9890] leading-relaxed">
            រាល់អ្នកប្រើប្រាស់ដែលបើកតំណ <span className="font-mono text-[#F4F1EA]">?ref=...&amp;role=viewer</span> ត្រូវបានចាក់សោក្នុងសិទ្ធិ <span className="text-[#F4F1EA]">USER (អ្នកទស្សនា)</span> ដោយស្វ័យប្រវត្តិ។ ពួកគេអាចមើលបញ្ជីរឿង បញ្ចូលលុយ កក់កញ្ចប់ ប្រើ Key និងទស្សនាវីដេអូបាន ប៉ុន្តែមិនអាចចូលប្រើផ្ទាំង Admin Management បានជាដាច់ខាត។
          </p>
        </div>
      </div>
    </div>
  );
}
