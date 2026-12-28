const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;

/**
 * Extract Google Drive Folder ID from any common Drive folder URL or raw ID.
 * Zero Drive API v3 calls required.
 */
export function extractDriveFolderId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';

  const patterns = [
    /drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]+)/i,
    /drive\.google\.com\/embeddedfolderview\?id=([a-zA-Z0-9_-]+)/i,
    /drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/i,
    /[?&]id=([a-zA-Z0-9_-]+)/i,
  ];

  for (const regex of patterns) {
    const match = trimmed.match(regex);
    if (match?.[1]) return match[1];
  }

  return SAFE_ID_REGEX.test(trimmed) ? trimmed : '';
}

/**
 * Extract Google Drive File ID from any common Drive file share URL or raw ID.
 */
export function extractDriveFileId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';

  const patterns = [
    /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i,
    /drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/i,
    /drive\.google\.com\/uc\?.*id=([a-zA-Z0-9_-]+)/i,
    /[?&]id=([a-zA-Z0-9_-]+)/i,
  ];

  for (const regex of patterns) {
    const match = trimmed.match(regex);
    if (match?.[1]) return match[1];
  }

  return SAFE_ID_REGEX.test(trimmed) ? trimmed : '';
}

export function getDriveFolderEmbedUrl(folderId: string, mode: 'grid' | 'list' = 'grid'): string {
  if (!folderId || !/^[a-zA-Z0-9_-]+$/.test(folderId)) return '';
  return `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}#${mode}`;
}

export function getDriveFilePreviewUrl(fileId: string): string {
  if (!fileId || !/^[a-zA-Z0-9_-]+$/.test(fileId)) return '';
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
}

export function generateLicenseKey(durationDays: number): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const block = () => {
    let out = '';
    const randomValues = new Uint32Array(4);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(randomValues);
      for (let i = 0; i < 4; i++) {
        out += chars[randomValues[i] % chars.length];
      }
    } else {
      for (let i = 0; i < 4; i++) {
        out += chars[Math.floor(Math.random() * chars.length)];
      }
    }
    return out;
  };
  return `KMV-${Math.max(1, Math.round(durationDays))}D-${block()}-${block()}`;
}

export function generateInviteCode(seed: string): string {
  const clean = seed.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4) || 'KDV';
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${clean}${suffix}`;
}

export function createSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}-${Date.now()}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function formatCountdownKm(expiresAt: number, now = Date.now()): {
  active: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  label: string;
  compact: string;
} {
  const diff = Math.max(0, expiresAt - now);
  if (diff <= 0) {
    return {
      active: false,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      label: 'ផុតកំណត់ហើយ',
      compact: 'ផុតកំណត់',
    };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    active: true,
    days,
    hours,
    minutes,
    seconds,
    label: `${days} ថ្ងៃ ${String(hours).padStart(2, '0')} ម៉ោង ${String(minutes).padStart(2, '0')} នាទី`,
    compact: `${days} ថ្ងៃ ${hours} ម៉ោង`,
  };
}

export function formatUsd(value: number): string {
  return `$${Number(value || 0).toFixed(2)}`;
}

export function formatDateKm(timestamp: number): string {
  if (!timestamp) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleDateString();
  }
}

export function isValidImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/src/assets/')) return true;
  if (trimmed.startsWith('data:image/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildInviteUrl(inviteCode: string): string {
  if (typeof window === 'undefined') return `?ref=${encodeURIComponent(inviteCode)}&role=viewer`;
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('ref', inviteCode);
  url.searchParams.set('role', 'viewer');
  return url.toString();
}

export function parseInviteParams(): { isInvited: boolean; refCode: string } {
  if (typeof window === 'undefined') return { isInvited: false, refCode: '' };
  const params = new URLSearchParams(window.location.search);
  const ref = (params.get('ref') || '').trim().slice(0, 32).replace(/[^a-zA-Z0-9_-]/g, '');
  const roleParam = (params.get('role') || '').trim().toLowerCase();
  const hasInviteQuery = Boolean(ref) || roleParam === 'viewer';
  let lockedInSession = false;
  try {
    if (hasInviteQuery) {
      sessionStorage.setItem('kdv_invited_viewer_lock', '1');
      if (ref) sessionStorage.setItem('kdv_invited_ref_code', ref);
    }
    lockedInSession = sessionStorage.getItem('kdv_invited_viewer_lock') === '1';
    const savedRef = ref || sessionStorage.getItem('kdv_invited_ref_code') || '';
    return { isInvited: hasInviteQuery || lockedInSession, refCode: savedRef };
  } catch {
    return { isInvited: hasInviteQuery, refCode: ref };
  }
}

export function readFileAsDataUrl(file: File): Promise<{ dataUrl: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        dataUrl: String(reader.result || ''),
        mimeType: file.type || 'image/jpeg',
      });
    };
    reader.onerror = () => reject(new Error('មិនអាចអានឯកសាររូបភាពបានទេ។'));
    reader.readAsDataURL(file);
  });
}

/**
 * Accepts an image file of any size (no MB rejection) and automatically resizes/compresses
 * it so it stores reliably inside Firestore string limits (< 450KB data URL).
 */
export async function readAndCompressImageAsDataUrl(
  file: File,
  maxChars = 420_000,
  initialMaxDim = 512
): Promise<{ dataUrl: string; mimeType: string }> {
  const { dataUrl: rawUrl, mimeType } = await readFileAsDataUrl(file);
  // If already small enough and SVG/normal image, return directly
  if (rawUrl.length <= maxChars || mimeType === 'image/svg+xml') {
    return { dataUrl: rawUrl, mimeType };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      let maxDim = initialMaxDim;
      let quality = 0.88;
      let best = rawUrl;

      for (let attempt = 0; attempt < 8; attempt++) {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const targetW = Math.max(64, Math.round((img.width || maxDim) * scale));
        const targetH = Math.max(64, Math.round((img.height || maxDim) * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) break;

        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        // Try WebP first (keeps transparency & sharp quality), then fallback to JPEG
        const webpUrl = canvas.toDataURL('image/webp', quality);
        best = webpUrl;
        if (webpUrl.length <= maxChars) {
          resolve({ dataUrl: webpUrl, mimeType: 'image/webp' });
          return;
        }

        const jpegCanvas = document.createElement('canvas');
        jpegCanvas.width = targetW;
        jpegCanvas.height = targetH;
        const jCtx = jpegCanvas.getContext('2d');
        if (jCtx) {
          jCtx.fillStyle = '#FFFFFF';
          jCtx.fillRect(0, 0, targetW, targetH);
          jCtx.drawImage(img, 0, 0, targetW, targetH);
          const jpegUrl = jpegCanvas.toDataURL('image/jpeg', quality);
          if (jpegUrl.length < best.length) best = jpegUrl;
          if (jpegUrl.length <= maxChars) {
            resolve({ dataUrl: jpegUrl, mimeType: 'image/jpeg' });
            return;
          }
        }

        quality = Math.max(0.45, quality - 0.12);
        maxDim = Math.max(128, Math.round(maxDim * 0.78));
      }

      resolve({ dataUrl: best, mimeType: best.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg' });
    };
    img.onerror = () => resolve({ dataUrl: rawUrl, mimeType });
    img.src = rawUrl;
  });
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.focus();
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export async function pasteFromClipboard(): Promise<string> {
  try {
    if (navigator.clipboard?.readText) {
      return (await navigator.clipboard.readText()).trim();
    }
  } catch {
    // Browser may block clipboard read in iframes
  }
  return '';
}
