import { useEffect, useState } from 'react';
import {
  KeyRound,
  ClipboardPaste,
  Clock,
  Copy,
  Check,
  Upload,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import type {
  AppSettings,
  PaymentSubmission,
  PricingPlan,
  UserProfile,
} from '../types/vault';
import {
  copyToClipboard,
  formatCountdownKm,
  formatDateKm,
  formatUsd,
  pasteFromClipboard,
  readFileAsDataUrl,
} from '../lib/driveUtils';
import { KhqrPanel } from './KhqrPanel';

interface RedeemAndTimerViewProps {
  mode: 'redeem' | 'timer';
  currentUser: UserProfile;
  settings: AppSettings;
  plans: PricingPlan[];
  payments: PaymentSubmission[];
  serverNowMs: number;
  onRedeemKey: (code: string) => Promise<void>;
  onSubmitPlanPayment: (payload: {
    plan: PricingPlan;
    txRef: string;
    receiptDataUrl: string;
  }) => Promise<void>;
  onBuyPlanWithWallet: (plan: PricingPlan) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function RedeemAndTimerView({
  mode,
  currentUser,
  settings,
  plans,
  payments,
  serverNowMs,
  onRedeemKey,
  onSubmitPlanPayment,
  onBuyPlanWithWallet,
  onNotify,
}: RedeemAndTimerViewProps) {
  const activePlans = plans.filter((p) => p.active !== false);
  const [keyInput, setKeyInput] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<PricingPlan | null>(
    activePlans.find((p) => p.popular) || activePlans[0] || null
  );
  const [txRef, setTxRef] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [copiedCode, setCopiedCode] = useState('');

  useEffect(() => {
    if (!selectedPlan && activePlans.length > 0) {
      setSelectedPlan(activePlans.find((p) => p.popular) || activePlans[0]);
    }
  }, [activePlans, selectedPlan]);

  const timer = formatCountdownKm(currentUser.expiresAt, serverNowMs);
  const myPayments = payments
    .filter((p) => p.uid === currentUser.uid)
    .sort((a, b) => b.createdAt - a.createdAt);

  const handlePasteKey = async () => {
    const text = await pasteFromClipboard();
    if (text) {
      setKeyInput(text.toUpperCase());
      onNotify('បាន Paste Key រួចរាល់។', 'info');
    } else {
      onNotify('សូមចុច Ctrl+V / Paste ក្នុងប្រអប់ដោយផ្ទាល់។', 'info');
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = keyInput.trim().toUpperCase();
    if (!cleaned) {
      onNotify('សូមបញ្ចូល License Key ជាមុនសិន។', 'error');
      return;
    }
    setRedeeming(true);
    try {
      await onRedeemKey(cleaned);
      setKeyInput('');
    } finally {
      setRedeeming(false);
    }
  };

  const handleReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 400_000) {
      onNotify('សូមជ្រើសរូបភាពបង្កាន់ដៃទំហំតូចជាង 400KB។', 'error');
      return;
    }
    try {
      const { dataUrl } = await readFileAsDataUrl(file);
      setReceiptDataUrl(dataUrl);
    } catch {
      onNotify('មិនអាចអានឯកសាររូបភាពបានទេ។', 'error');
    }
  };

  const handlePlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan) return;
    if (!txRef.trim()) {
      onNotify('សូមបញ្ចូលលេខយោងប្រតិបត្តិការ។', 'error');
      return;
    }
    setSubmittingPayment(true);
    try {
      await onSubmitPlanPayment({
        plan: selectedPlan,
        txRef: txRef.trim(),
        receiptDataUrl,
      });
      setTxRef('');
      setReceiptDataUrl('');
    } finally {
      setSubmittingPayment(false);
    }
  };

  const handleCopyGenerated = async (code: string) => {
    const ok = await copyToClipboard(code);
    if (ok) {
      setCopiedCode(code);
      onNotify(`បានចម្លង Key ${code}`, 'success');
      setTimeout(() => setCopiedCode(''), 1800);
    }
  };

  const statusText = (s: PaymentSubmission['status']) =>
    s === 'APPROVED' ? 'បានអនុម័ត' : s === 'REJECTED' ? 'បានបដិសេធ' : 'កំពុងរង់ចាំ';

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <div className="bg-[#111318] border border-white/10 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs text-[#9A9890]">
            <Clock className="w-4 h-4 text-[#D4A24C]" />
            <span>ម៉ោងទស្សនារបស់ខ្ញុំ (Anti-Tamper Server Clock)</span>
          </div>
          <p className="font-mono text-3xl md:text-4xl font-bold text-[#F4F1EA] tabular-nums">
            {timer.active
              ? `${timer.days} ថ្ងៃ ${String(timer.hours).padStart(2, '0')} ម៉ោង ${String(timer.minutes).padStart(2, '0')}:${String(timer.seconds).padStart(2, '0')}`
              : 'ផុតកំណត់ / មិនទាន់បើក'}
          </p>
          <p className="text-xs text-[#9A9890]">
            {timer.active
              ? `ផុតកំណត់នៅ៖ ${formatDateKm(currentUser.expiresAt)}`
              : 'សូមបញ្ចូល License Key ឬជ្រើសរើសកញ្ចប់ទស្សនាខាងក្រោម។'}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#D4A24C] bg-[#D4A24C]/10 border border-[#D4A24C]/30 rounded-lg px-4 py-2.5 shrink-0">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>{timer.active ? 'សិទ្ធិទស្សនាកំពុងសកម្ម' : 'វីដេអូត្រូវបានចាក់សោ'}</span>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1fr_1.15fr] gap-6 items-start">
        <div className="space-y-6">
          <form
            onSubmit={handleActivate}
            className="bg-[#111318] border border-white/10 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-[#D4A24C]" />
              <h3 className="text-lg font-bold text-[#F4F1EA]">បញ្ចូល Key (Paste &amp; Activate)</h3>
            </div>
            <p className="text-xs text-[#9A9890]">
              បិទភ្ជាប់ License Key ដែលអ្នកទទួលបានបន្ទាប់ពី Admin អនុម័ត (ឧ. <span className="font-mono text-[#F4F1EA]">KMV-30D-XXXX-XXXX</span>)។
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="KMV-30D-XXXX-XXXX"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value.toUpperCase())}
                className="flex-1 min-h-[46px] bg-[#090A0D] border border-white/10 rounded-lg px-3.5 text-sm font-mono uppercase text-[#F4F1EA] focus:outline-none focus:border-[#D4A24C]"
              />
              <button
                type="button"
                onClick={handlePasteKey}
                className="min-h-[46px] px-4 rounded-lg bg-[#171A21] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#F4F1EA] flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <ClipboardPaste className="w-4 h-4 text-[#D4A24C]" />
                <span>Paste</span>
              </button>
            </div>
            <button
              type="submit"
              disabled={redeeming}
              className="w-full min-h-[46px] rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] disabled:opacity-60 text-[#090A0D] text-sm font-semibold transition-colors"
            >
              {redeeming ? 'កំពុងបើកដំណើរការ...' : 'បើកដំណើរការ Key'}
            </button>
          </form>

          <div className="bg-[#111318] border border-white/10 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-bold text-[#F4F1EA]">សំណើបង់ប្រាក់ និង Key របស់ខ្ញុំ</h3>
            {myPayments.length === 0 ? (
              <p className="text-xs text-[#9A9890] py-4">មិនទាន់មានប្រវត្តិបង់ប្រាក់ទេ។</p>
            ) : (
              <div className="divide-y divide-white/10">
                {myPayments.map((pay) => (
                  <div key={pay.id} className="py-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-[#F4F1EA]">
                          {pay.type === 'TOPUP' ? 'បញ្ចូលលុយកាបូប' : pay.planName || 'កញ្ចប់ទស្សនា'}
                        </p>
                        <p className="text-xs text-[#9A9890] font-mono tabular-nums mt-0.5">
                          {pay.txRef} · {formatUsd(pay.amountUsd)} · {statusText(pay.status)}
                        </p>
                      </div>
                      <span className="text-[11px] text-[#9A9890] tabular-nums shrink-0">
                        {formatDateKm(pay.createdAt)}
                      </span>
                    </div>
                    {pay.generatedKey && (
                      <div className="flex items-center justify-between gap-2 bg-[#090A0D] border border-[#D4A24C]/30 rounded-lg px-3 py-2">
                        <span className="font-mono text-xs text-[#D4A24C] truncate">
                          {pay.generatedKey}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyGenerated(pay.generatedKey)}
                            className="px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 text-[11px] text-[#F4F1EA] flex items-center gap-1"
                          >
                            {copiedCode === pay.generatedKey ? (
                              <Check className="w-3 h-3 text-[#D4A24C]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>Copy</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setKeyInput(pay.generatedKey)}
                            className="px-2.5 py-1 rounded bg-[#D4A24C] text-[#090A0D] text-[11px] font-semibold"
                          >
                            ប្រើ Key
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div
          className={`bg-[#111318] border border-white/10 rounded-xl p-6 space-y-5 ${
            mode === 'timer' ? 'ring-1 ring-[#D4A24C]/30' : ''
          }`}
        >
          <div>
            <h3 className="text-lg font-bold text-[#F4F1EA]">ទិញកញ្ចប់ទស្សនាតាម KHQR</h3>
            <p className="text-xs text-[#9A9890] mt-1">
              ជ្រើសកញ្ចប់ → ស្កេន QR → ផ្ញើបង្កាន់ដៃ។ ពេល Admin អនុម័ត ប្រព័ន្ធនឹងបង្កើត Key ជូនស្វ័យប្រវត្តិ។
            </p>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            {activePlans.map((plan) => {
              const active = selectedPlan?.id === plan.id;
              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setSelectedPlan(plan)}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    active
                      ? 'bg-[#D4A24C]/12 border-[#D4A24C]'
                      : 'bg-[#171A21] border-white/10 hover:border-white/25'
                  }`}
                >
                  <p className="text-xs text-[#9A9890]">{plan.durationDays} ថ្ងៃ</p>
                  <p className="font-mono text-2xl font-bold text-[#F4F1EA] tabular-nums mt-0.5">
                    {formatUsd(plan.priceUsd)}
                  </p>
                  <p className="text-xs font-medium text-[#F4F1EA] mt-1 truncate">{plan.name}</p>
                </button>
              );
            })}
          </div>

          {selectedPlan && (
            <form onSubmit={handlePlanSubmit} className="space-y-4 pt-2">
              <div className="flex items-center justify-between bg-[#171A21] border border-white/10 rounded-lg px-4 py-3 text-sm">
                <div>
                  <p className="font-semibold text-[#F4F1EA]">{selectedPlan.name}</p>
                  <p className="text-xs text-[#9A9890]">{selectedPlan.description}</p>
                </div>
                {currentUser.walletBalance >= selectedPlan.priceUsd && !currentUser.banned && (
                  <button
                    type="button"
                    onClick={() => onBuyPlanWithWallet(selectedPlan)}
                    className="min-h-[38px] px-3 rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] text-[#090A0D] text-xs font-semibold whitespace-nowrap shrink-0 ml-2"
                  >
                    ទិញពីកាបូប
                  </button>
                )}
              </div>

              <KhqrPanel
                settings={settings}
                amountUsd={selectedPlan.priceUsd}
                label={`${selectedPlan.name} (${selectedPlan.durationDays} ថ្ងៃ)`}
              />

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[#9A9890] block mb-1.5">
                    លេខយោងប្រតិបត្តិការ (txRef)
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="ឧ. ABA-889911"
                    value={txRef}
                    onChange={(e) => setTxRef(e.target.value)}
                    className="w-full min-h-[44px] bg-[#090A0D] border border-white/10 rounded-lg px-3.5 text-sm text-[#F4F1EA] focus:outline-none focus:border-[#D4A24C]"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#9A9890] block mb-1.5">
                    បង្កាន់ដៃ (Screenshot)
                  </label>
                  <label className="flex items-center justify-center gap-2 min-h-[44px] px-3 rounded-lg border border-dashed border-white/20 hover:border-[#D4A24C]/60 bg-[#090A0D] text-xs text-[#9A9890] hover:text-[#F4F1EA] cursor-pointer">
                    {receiptDataUrl ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-[#D4A24C]" />
                        <span className="text-[#F4F1EA] truncate">បានភ្ជាប់រូបភាព</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4" />
                        <span>ផ្ទុករូបភាព</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleReceiptChange}
                    />
                  </label>
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingPayment}
                className="w-full min-h-[46px] rounded-lg bg-[#D4A24C] hover:bg-[#E5B869] disabled:opacity-60 text-[#090A0D] text-sm font-semibold transition-colors"
              >
                {submittingPayment
                  ? 'កំពុងផ្ញើ...'
                  : `ផ្ញើសំណើទិញ ${selectedPlan.name} (${formatUsd(selectedPlan.priceUsd)})`}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
