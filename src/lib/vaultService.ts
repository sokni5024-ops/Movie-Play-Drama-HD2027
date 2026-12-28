import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  runTransaction,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type {
  ActivityLog,
  AppSettings,
  DramaFolder,
  LicenseKey,
  PaymentSubmission,
  PricingPlan,
  UserProfile,
  WalletTransaction,
} from '../types/vault';
import {
  OperationType,
  db,
  fetchServerNowMs,
  handleFirestoreError,
} from './firebase';
import { createSafeId, generateInviteCode, generateLicenseKey } from './driveUtils';

const DAY_MS = 24 * 60 * 60 * 1000;

function requireDb() {
  if (!db) {
    throw new Error('Firebase មិនទាន់បានកំណត់រចនាសម្ព័ន្ធទេ។ សូមពិនិត្យ .env ឬ firebase-applet-config.json។');
  }
  return db;
}

export async function ensureUserProfile(
  user: User,
  opts?: { displayName?: string; referredBy?: string }
): Promise<UserProfile> {
  const firestore = requireDb();
  const ref = doc(firestore, 'users', user.uid);
  const serverNow = Math.max(await fetchServerNowMs(), Timestamp.now().toMillis());

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      // Only update harmless heartbeat field (never touch role, walletBalance, expiresAt, banned)
      await updateDoc(ref, {
        lastSeenAt: serverNow,
        ...(existing.referredBy || !opts?.referredBy ? {} : { referredBy: opts.referredBy }),
      }).catch(() => {});
      return existing;
    }

    // Anti-escalation guarantee: every new account ALWAYS starts as USER with balance 0 and expiresAt 0
    const profile: UserProfile = {
      uid: user.uid,
      email: user.email || '',
      displayName: (opts?.displayName || user.displayName || user.email?.split('@')[0] || 'សមាជិក').slice(0, 80),
      role: 'USER',
      walletBalance: 0,
      expiresAt: 0,
      banned: false,
      inviteCode: generateInviteCode(user.uid),
      referredBy: (opts?.referredBy || '').slice(0, 64),
      createdAt: serverNow,
      lastSeenAt: serverNow,
    };

    await setDoc(ref, profile);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function writeActivityLog(
  actorEmail: string,
  action: string,
  category: ActivityLog['category']
): Promise<void> {
  if (!db) return;
  const log: ActivityLog = {
    id: createSafeId('log'),
    actorEmail: actorEmail.slice(0, 160),
    action: action.slice(0, 240),
    category,
    createdAt: Timestamp.now().toMillis(),
  };
  await setDoc(doc(db, 'activityLogs', log.id), log).catch(() => {});
}

export async function submitPaymentDoc(payload: {
  user: UserProfile;
  type: 'PLAN' | 'TOPUP';
  plan?: PricingPlan;
  amountUsd: number;
  txRef: string;
  receiptDataUrl: string;
}): Promise<PaymentSubmission> {
  const firestore = requireDb();
  const serverNow = await fetchServerNowMs();
  const id = createSafeId('pay');

  const docData: PaymentSubmission = {
    id,
    uid: payload.user.uid,
    userEmail: payload.user.email,
    type: payload.type,
    planId: payload.plan?.id || '',
    planName: payload.plan?.name || '',
    durationDays: payload.plan?.durationDays || 0,
    amountUsd: Number(payload.amountUsd),
    txRef: payload.txRef.trim().slice(0, 120),
    receiptDataUrl: payload.receiptDataUrl || '',
    status: 'PENDING',
    generatedKey: '',
    createdAt: serverNow,
    processedAt: 0,
  };

  try {
    await setDoc(doc(firestore, 'payments', id), docData);
    return docData;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `payments/${id}`);
  }
}

/**
 * Atomic Approve Payment -> Auto Key Generator OR Atomic Wallet Top-Up
 */
export async function approvePaymentTx(
  adminEmail: string,
  paymentId: string
): Promise<{ generatedKey?: string; type: 'PLAN' | 'TOPUP'; amountUsd: number; userEmail: string }> {
  const firestore = requireDb();
  const serverNow = Math.max(await fetchServerNowMs(), Timestamp.now().toMillis());
  const payRef = doc(firestore, 'payments', paymentId);

  try {
    const result = await runTransaction(firestore, async (tx) => {
      const paySnap = await tx.get(payRef);
      if (!paySnap.exists()) {
        throw new Error('រកមិនឃើញសំណើបង់ប្រាក់នេះទេ។');
      }
      const pay = paySnap.data() as PaymentSubmission;
      if (pay.status !== 'PENDING') {
        throw new Error('សំណើបង់ប្រាក់នេះត្រូវបានដំណើរការរួចហើយ។');
      }

      if (pay.type === 'TOPUP') {
        const userRef = doc(firestore, 'users', pay.uid);
        const userSnap = await tx.get(userRef);
        if (!userSnap.exists()) {
          throw new Error('រកមិនឃើញគណនីអ្នកប្រើនេះទេ។');
        }
        const userData = userSnap.data() as UserProfile;
        const nextBalance = Number((Number(userData.walletBalance || 0) + Number(pay.amountUsd)).toFixed(2));

        tx.update(userRef, { walletBalance: nextBalance });
        tx.update(payRef, { status: 'APPROVED', processedAt: serverNow });

        const txId = createSafeId('tx');
        const walletTx: WalletTransaction = {
          id: txId,
          uid: pay.uid,
          userEmail: pay.userEmail,
          kind: 'TOPUP',
          amountUsd: Number(pay.amountUsd),
          note: `បញ្ចូលលុយតាម KHQR (${pay.txRef})`,
          createdAt: serverNow,
        };
        tx.set(doc(firestore, 'transactions', txId), walletTx);

        return { type: 'TOPUP' as const, amountUsd: pay.amountUsd, userEmail: pay.userEmail };
      }

      // PLAN purchase -> generate unique key matched to plan duration
      const days = Math.max(1, Number(pay.durationDays || 30));
      const keyCode = generateLicenseKey(days);
      const keyRef = doc(firestore, 'keys', keyCode);

      const newKey: LicenseKey = {
        keyCode,
        durationDays: days,
        planId: pay.planId || '',
        planName: pay.planName || `កញ្ចប់ ${days} ថ្ងៃ`,
        status: 'UNUSED',
        issuedToUid: pay.uid,
        issuedToEmail: pay.userEmail,
        redeemedByUid: '',
        redeemedByEmail: '',
        createdAt: serverNow,
        redeemedAt: 0,
        expiresAt: 0,
      };

      tx.set(keyRef, newKey);
      tx.update(payRef, {
        status: 'APPROVED',
        generatedKey: keyCode,
        processedAt: serverNow,
      });

      return {
        type: 'PLAN' as const,
        generatedKey: keyCode,
        amountUsd: pay.amountUsd,
        userEmail: pay.userEmail,
      };
    });

    await writeActivityLog(
      adminEmail,
      result.generatedKey
        ? `បានអនុម័ត ${result.userEmail} → បង្កើត Key ${result.generatedKey}`
        : `បានអនុម័តបញ្ចូលលុយ $${result.amountUsd.toFixed(2)} របស់ ${result.userEmail}`,
      'payment'
    );

    return result;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('រកមិនឃើញ')) throw err;
    if (err instanceof Error && err.message.startsWith('សំណើ')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `payments/${paymentId}`);
  }
}

export async function rejectPaymentTx(adminEmail: string, paymentId: string): Promise<void> {
  const firestore = requireDb();
  const serverNow = await fetchServerNowMs();
  try {
    await updateDoc(doc(firestore, 'payments', paymentId), {
      status: 'REJECTED',
      processedAt: serverNow,
    });
    await writeActivityLog(adminEmail, `បានបដិសេធសំណើបង់ប្រាក់ ${paymentId}`, 'payment');
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payments/${paymentId}`);
  }
}

/**
 * Atomic Key Redemption (Paste & Activate)
 * Note: For maximum production hardening against crafted client timestamps,
 * moving this flow into a callable Cloud Function is recommended.
 */
export async function redeemKeyTx(
  user: UserProfile,
  rawCode: string
): Promise<{ durationDays: number; expiresAt: number; keyCode: string }> {
  const firestore = requireDb();
  const keyCode = rawCode.trim().toUpperCase();
  if (!keyCode || keyCode.length < 4) {
    throw new Error('សូមបញ្ចូល License Key ឱ្យបានត្រឹមត្រូវ។');
  }
  const serverNow = Math.max(await fetchServerNowMs(), Timestamp.now().toMillis());
  const keyRef = doc(firestore, 'keys', keyCode);
  const userRef = doc(firestore, 'users', user.uid);

  try {
    return await runTransaction(firestore, async (tx) => {
      const [keySnap, userSnap] = await Promise.all([tx.get(keyRef), tx.get(userRef)]);
      if (!keySnap.exists()) {
        throw new Error('រកមិនឃើញ License Key នេះទេ។ សូមពិនិត្យម្តងទៀត។');
      }
      if (!userSnap.exists()) {
        throw new Error('រកមិនឃើញគណនីអ្នកប្រើទេ។');
      }

      const keyData = keySnap.data() as LicenseKey;
      const userData = userSnap.data() as UserProfile;

      if (userData.banned) {
        throw new Error('គណនីរបស់អ្នកត្រូវបានផ្អាកបណ្ដោះអាសន្ន។');
      }
      if (keyData.status === 'REVOKED') {
        throw new Error('Key នេះត្រូវបានដកហូត (REVOKED)។');
      }
      if (keyData.status !== 'UNUSED') {
        throw new Error('Key នេះត្រូវបានប្រើរួចហើយ។');
      }

      const baseMs = Math.max(serverNow, Number(userData.expiresAt || 0));
      const nextExpiresAt = baseMs + Math.max(1, Number(keyData.durationDays)) * DAY_MS;

      tx.update(keyRef, {
        status: 'ACTIVE',
        redeemedByUid: user.uid,
        redeemedByEmail: user.email,
        redeemedAt: serverNow,
        expiresAt: nextExpiresAt,
      });

      tx.update(userRef, {
        expiresAt: nextExpiresAt,
        lastSeenAt: serverNow,
      });

      const txId = createSafeId('tx');
      const ledger: WalletTransaction = {
        id: txId,
        uid: user.uid,
        userEmail: user.email,
        kind: 'KEY_REDEEM',
        amountUsd: 0,
        note: `ប្រើ Key ${keyCode} (+${keyData.durationDays} ថ្ងៃ)`,
        createdAt: serverNow,
      };
      tx.set(doc(firestore, 'transactions', txId), ledger);

      return { durationDays: keyData.durationDays, expiresAt: nextExpiresAt, keyCode };
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.startsWith('រកមិនឃើញ') ||
        err.message.startsWith('Key') ||
        err.message.startsWith('គណនី'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `keys/${keyCode}`);
  }
}

/**
 * Atomic Wallet Self-Purchase
 */
export async function buyPlanWithWalletTx(
  user: UserProfile,
  plan: PricingPlan
): Promise<{ nextBalance: number; nextExpiresAt: number }> {
  const firestore = requireDb();
  const serverNow = Math.max(await fetchServerNowMs(), Timestamp.now().toMillis());
  const userRef = doc(firestore, 'users', user.uid);

  try {
    return await runTransaction(firestore, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('រកមិនឃើញគណនីអ្នកប្រើទេ។');
      const userData = userSnap.data() as UserProfile;

      if (userData.banned) {
        throw new Error('គណនីរបស់អ្នកត្រូវបានផ្អាកបណ្ដោះអាសន្ន។');
      }

      const currentBal = Number(userData.walletBalance || 0);
      if (currentBal < plan.priceUsd) {
        throw new Error('សមតុល្យកាបូបលុយមិនគ្រប់គ្រាន់ទេ។ សូមបញ្ចូលលុយបន្ថែម។');
      }

      const nextBalance = Number((currentBal - plan.priceUsd).toFixed(2));
      const baseMs = Math.max(serverNow, Number(userData.expiresAt || 0));
      const nextExpiresAt = baseMs + Math.max(1, Number(plan.durationDays)) * DAY_MS;

      tx.update(userRef, {
        walletBalance: nextBalance,
        expiresAt: nextExpiresAt,
        lastSeenAt: serverNow,
      });

      const txId = createSafeId('tx');
      const ledger: WalletTransaction = {
        id: txId,
        uid: user.uid,
        userEmail: user.email,
        kind: 'PLAN_BUY',
        amountUsd: -Number(plan.priceUsd),
        note: `ទិញ ${plan.name} (+${plan.durationDays} ថ្ងៃ) ពីកាបូបលុយ`,
        createdAt: serverNow,
      };
      tx.set(doc(firestore, 'transactions', txId), ledger);

      return { nextBalance, nextExpiresAt };
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.startsWith('សមតុល្យ') ||
        err.message.startsWith('រកមិនឃើញ') ||
        err.message.startsWith('គណនី'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function saveFolderDoc(
  adminEmail: string,
  folder: DramaFolder,
  isNew: boolean,
  opts?: { skipLog?: boolean }
): Promise<void> {
  const firestore = requireDb();
  const payload: DramaFolder = {
    ...folder,
    title: folder.title || folder.khmerTitle,
    updatedAt: await fetchServerNowMs(),
  };
  try {
    await setDoc(doc(firestore, 'folders', folder.id), payload);
    if (!opts?.skipLog) {
      await writeActivityLog(
        adminEmail,
        `${isNew ? 'បានបន្ថែម' : 'បានកែប្រែ'}ថតរឿង "${payload.khmerTitle}"`,
        'folder'
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `folders/${folder.id}`);
  }
}

export async function deleteFolderDoc(adminEmail: string, folderId: string, title: string): Promise<void> {
  const firestore = requireDb();
  try {
    await deleteDoc(doc(firestore, 'folders', folderId));
    await writeActivityLog(adminEmail, `បានលុបថតរឿង "${title}"`, 'folder');
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `folders/${folderId}`);
  }
}

export async function savePlanDoc(adminEmail: string, plan: PricingPlan, isNew: boolean): Promise<void> {
  const firestore = requireDb();
  try {
    await setDoc(doc(firestore, 'plans', plan.id), plan);
    await writeActivityLog(adminEmail, `${isNew ? 'បានបន្ថែម' : 'បានកែប្រែ'}កញ្ចប់ "${plan.name}"`, 'settings');
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `plans/${plan.id}`);
  }
}

export async function deletePlanDoc(adminEmail: string, planId: string): Promise<void> {
  const firestore = requireDb();
  try {
    await deleteDoc(doc(firestore, 'plans', planId));
    await writeActivityLog(adminEmail, `បានលុបកញ្ចប់ ${planId}`, 'settings');
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `plans/${planId}`);
  }
}

export async function createManualKeyDoc(
  adminEmail: string,
  planName: string,
  durationDays: number
): Promise<LicenseKey> {
  const firestore = requireDb();
  const serverNow = await fetchServerNowMs();
  const days = Math.max(1, Math.round(durationDays));
  const keyCode = generateLicenseKey(days);
  const newKey: LicenseKey = {
    keyCode,
    durationDays: days,
    planId: '',
    planName: planName || `កញ្ចប់ ${days} ថ្ងៃ`,
    status: 'UNUSED',
    issuedToUid: '',
    issuedToEmail: '',
    redeemedByUid: '',
    redeemedByEmail: '',
    createdAt: serverNow,
    redeemedAt: 0,
    expiresAt: 0,
  };
  try {
    await setDoc(doc(firestore, 'keys', keyCode), newKey);
    await writeActivityLog(adminEmail, `បានបង្កើត Key ${keyCode} (${days} ថ្ងៃ)`, 'key');
    return newKey;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `keys/${keyCode}`);
  }
}

export async function revokeKeyDoc(adminEmail: string, keyCode: string): Promise<void> {
  const firestore = requireDb();
  try {
    await updateDoc(doc(firestore, 'keys', keyCode), { status: 'REVOKED' });
    await writeActivityLog(adminEmail, `បានដកហូត Key ${keyCode}`, 'key');
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `keys/${keyCode}`);
  }
}

export async function updateUserAdminTx(
  adminEmail: string,
  targetUid: string,
  patch: {
    banned?: boolean;
    addDays?: number;
    revokeTime?: boolean;
    walletDelta?: number;
  }
): Promise<void> {
  const firestore = requireDb();
  const serverNow = Math.max(await fetchServerNowMs(), Timestamp.now().toMillis());
  const userRef = doc(firestore, 'users', targetUid);

  try {
    await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) throw new Error('រកមិនឃើញគណនីអ្នកប្រើទេ។');
      const u = snap.data() as UserProfile;

      const nextExpiresAt = patch.revokeTime
        ? 0
        : patch.addDays
        ? Math.max(serverNow, Number(u.expiresAt || 0)) + patch.addDays * DAY_MS
        : Number(u.expiresAt || 0);

      const nextBalance = patch.walletDelta
        ? Math.max(0, Number((Number(u.walletBalance || 0) + patch.walletDelta).toFixed(2)))
        : Number(u.walletBalance || 0);

      const nextBanned = typeof patch.banned === 'boolean' ? patch.banned : Boolean(u.banned);

      tx.update(userRef, {
        banned: nextBanned,
        expiresAt: nextExpiresAt,
        walletBalance: nextBalance,
      });

      if (patch.walletDelta) {
        const txId = createSafeId('tx');
        const ledger: WalletTransaction = {
          id: txId,
          uid: targetUid,
          userEmail: u.email,
          kind: 'ADMIN_ADJUST',
          amountUsd: patch.walletDelta,
          note: `Admin កែសម្រួលសមតុល្យ ${patch.walletDelta > 0 ? '+' : ''}$${patch.walletDelta.toFixed(2)}`,
          createdAt: serverNow,
        };
        tx.set(doc(firestore, 'transactions', txId), ledger);
      }
    });

    await writeActivityLog(adminEmail, `បានកែប្រែសិទ្ធិអ្នកប្រើ ${targetUid}`, 'user');
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${targetUid}`);
  }
}

export async function saveSettingsDoc(
  adminEmail: string,
  settings: AppSettings,
  opts?: { skipLog?: boolean }
): Promise<void> {
  const firestore = requireDb();
  const payload: AppSettings = {
    ...settings,
    updatedAt: await fetchServerNowMs(),
  };
  try {
    await setDoc(doc(firestore, 'settings', 'app'), payload);
    if (!opts?.skipLog) {
      await writeActivityLog(adminEmail, 'បានរក្សាទុកការកំណត់កម្មវិធី និង KHQR', 'settings');
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/app');
  }
}
