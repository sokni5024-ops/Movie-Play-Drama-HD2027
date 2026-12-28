import { QRCodeSVG } from 'qrcode.react';
import { Copy, Check } from 'lucide-react';
import { useState } from 'react';
import type { AppSettings } from '../types/vault';
import { copyToClipboard, formatUsd, isValidImageUrl } from '../lib/driveUtils';

interface KhqrPanelProps {
  settings: AppSettings;
  amountUsd: number;
  label: string;
}

export function KhqrPanel({ settings, amountUsd, label }: KhqrPanelProps) {
  const [copiedAcc, setCopiedAcc] = useState(false);
  const hasUploadedQr = Boolean(settings.khqrImageUrl && isValidImageUrl(settings.khqrImageUrl));

  const qrPayload = `KHQR|${settings.khqrBankName}|${settings.khqrAccountNumber}|${settings.khqrAccountName}|USD|${Number(amountUsd || 0).toFixed(2)}|${label}`;

  const handleCopyAccount = async () => {
    const ok = await copyToClipboard(settings.khqrAccountNumber || '');
    if (ok) {
      setCopiedAcc(true);
      setTimeout(() => setCopiedAcc(false), 1800);
    }
  };

  return (
    <div className="bg-[#111318] border border-white/10 rounded-xl overflow-hidden max-w-sm w-full mx-auto">
      <div className="bg-[#B81D24] px-4 py-2.5 flex items-center justify-between text-white">
        <span className="text-sm font-bold tracking-wider">KHQR</span>
        <span className="text-xs opacity-90">{settings.khqrBankName || 'ABA Bank'}</span>
      </div>
      <div className="p-5 space-y-4">
        <div className="flex items-baseline justify-between border-b border-white/10 pb-3">
          <div>
            <p className="text-xs text-[#9A9890]">{settings.khqrAccountName || 'KHMER DRAMA VAULT'}</p>
            <p className="text-xs text-[#9A9890]/80 mt-0.5 truncate max-w-[180px]">{label}</p>
          </div>
          <div className="text-right">
            <span className="font-mono text-2xl font-bold text-[#F4F1EA] tabular-nums">
              {formatUsd(amountUsd)}
            </span>
            <p className="text-[11px] text-[#9A9890]">USD</p>
          </div>
        </div>

        <div className="bg-white rounded-lg p-3 flex items-center justify-center aspect-square max-w-[220px] mx-auto">
          {hasUploadedQr ? (
            <img
              src={settings.khqrImageUrl}
              alt="KHQR Payment Code"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          ) : (
            <QRCodeSVG
              value={qrPayload}
              size={190}
              level="M"
              includeMargin={false}
              bgColor="#FFFFFF"
              fgColor="#111318"
            />
          )}
        </div>

        <div className="flex items-center justify-between gap-2 bg-[#171A21] border border-white/10 rounded-lg px-3 py-2">
          <div className="min-w-0">
            <p className="text-[11px] text-[#9A9890]">លេខគណនី</p>
            <p className="font-mono text-sm text-[#F4F1EA] tabular-nums truncate">
              {settings.khqrAccountNumber || '000 128 456'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyAccount}
            className="min-h-[38px] px-3 rounded-md bg-white/5 hover:bg-white/10 text-xs font-medium text-[#F4F1EA] flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            {copiedAcc ? <Check className="w-3.5 h-3.5 text-[#D4A24C]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedAcc ? 'បានចម្លង' : 'Copy'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
