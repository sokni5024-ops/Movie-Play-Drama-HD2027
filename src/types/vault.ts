export type UserRole = 'ADMIN' | 'USER';
export type KeyStatus = 'UNUSED' | 'ACTIVE' | 'EXPIRED' | 'REVOKED';
export type PaymentStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type PaymentType = 'PLAN' | 'TOPUP';
export type WalletTxKind = 'TOPUP' | 'PLAN_BUY' | 'KEY_REDEEM' | 'ADMIN_ADJUST';

export type UserTab = 'home' | 'player' | 'wallet' | 'redeem' | 'invite' | 'timer';
export type AdminTab =
  | 'dashboard'
  | 'folders'
  | 'pricing'
  | 'payments'
  | 'keys'
  | 'users'
  | 'settings';

export interface DramaEpisode {
  id: string;
  title: string;
  episodeNumber: number;
  driveFileUrl: string;
  driveFileId: string;
  durationLabel?: string;
}

export interface DramaFolder {
  id: string;
  title: string;
  khmerTitle: string;
  englishTitle: string;
  genre: string;
  synopsis: string;
  thumbnailUrl: string;
  driveUrl: string;
  driveFolderId: string;
  driveViewMode: 'grid' | 'list';
  featured: boolean;
  published: boolean;
  orderIndex: number;
  views: number;
  episodes: DramaEpisode[];
  createdAt: number;
  updatedAt: number;
}

export interface PricingPlan {
  id: string;
  name: string;
  priceUsd: number;
  durationDays: number;
  description: string;
  active: boolean;
  popular?: boolean;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  walletBalance: number;
  expiresAt: number;
  banned: boolean;
  inviteCode: string;
  referredBy: string;
  createdAt: number;
  lastSeenAt: number;
}

export interface PaymentSubmission {
  id: string;
  uid: string;
  userEmail: string;
  type: PaymentType;
  planId: string;
  planName: string;
  durationDays: number;
  amountUsd: number;
  txRef: string;
  receiptDataUrl: string;
  status: PaymentStatus;
  generatedKey: string;
  createdAt: number;
  processedAt: number;
}

export interface LicenseKey {
  keyCode: string;
  durationDays: number;
  planId: string;
  planName: string;
  status: KeyStatus;
  issuedToUid: string;
  issuedToEmail: string;
  redeemedByUid: string;
  redeemedByEmail: string;
  createdAt: number;
  redeemedAt: number;
  expiresAt: number;
}

export interface WalletTransaction {
  id: string;
  uid: string;
  userEmail: string;
  kind: WalletTxKind;
  amountUsd: number;
  note: string;
  createdAt: number;
}

export interface ActivityLog {
  id: string;
  actorEmail: string;
  action: string;
  category: 'folder' | 'payment' | 'key' | 'user' | 'settings';
  createdAt: number;
}

export interface AppSettings {
  appName: string;
  logoUrl: string;
  logoText: string;
  announcement: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  khqrImageUrl: string;
  khqrAccountName: string;
  khqrBankName: string;
  khqrAccountNumber: string;
  defaultLanguage: 'km' | 'en';
  defaultTheme: 'dark' | 'light';
  updatedAt: number;
}

export interface VaultState {
  settings: AppSettings;
  folders: DramaFolder[];
  plans: PricingPlan[];
  users: UserProfile[];
  payments: PaymentSubmission[];
  keys: LicenseKey[];
  transactions: WalletTransaction[];
  logs: ActivityLog[];
}
