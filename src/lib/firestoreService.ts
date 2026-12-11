import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  auth,
  db,
  handleFirestoreError,
  isOfflineFirestoreError,
  OperationType,
  storage,
} from './firebase';
import {
  FIELD_LIMITS,
  type AuditLog,
  type DepositRequest,
  type MatchPlayer,
  type MatchRoomSecret,
  type PlatformSettings,
  type TournamentMatch,
  type UserJoinedMatch,
  type UserNotification,
  type UserProfile,
  type WalletTransaction,
  type WithdrawalRequest,
} from '../types';

export const DEFAULT_HERO_IMAGE = '/src/assets/images/hero_ludo_light_arena_1796573330077.jpg';

export const ALL_GAME_MODES: readonly TournamentMatch['gameMode'][] = [
  '1v1',
  '4-Player',
  'Team 2v2',
  'Free Match',
  'Match List',
  'Special Match',
] as const;

export const DEFAULT_HERO_SLIDES = [
  {
    id: 'slide_1',
    imageUrl: '/src/assets/images/hero_ludo_light_arena_1796573330077.jpg',
    videoUrl: '',
    title: 'LudoArena Pro',
  },
  {
    id: 'slide_2',
    imageUrl: '/src/assets/images/hero_ludo_arena_1795584057041.jpg',
    videoUrl: '',
    title: 'Daily Tournaments',
  },
  {
    id: 'slide_3',
    imageUrl: '/src/assets/images/trophy_champion_crown_1795584056484.jpg',
    videoUrl: '',
    title: 'Special Championship',
  },
];

export const DEFAULT_MODE_IMAGES: Record<TournamentMatch['gameMode'], string> = {
  '1v1': '/src/assets/images/mode_ludo_1v1_1796573330197.jpg',
  '4-Player': '/src/assets/images/mode_ludo_four_player_1796573330771.jpg',
  'Team 2v2': '/src/assets/images/mode_ludo_team_2v2_1796573332056.jpg',
  'Free Match': '/src/assets/images/mode_ludo_free_1796574482168.jpg',
  'Match List': '/src/assets/images/mode_ludo_match_list_1796574483795.jpg',
  'Special Match': '/src/assets/images/mode_ludo_special_1796574482543.jpg',
};

export function sanitizeSiteImageUrl(url: string | undefined, fallback = ''): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return fallback;
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/src/assets/images/') ||
    /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed)
  ) {
    return trimmed.slice(0, FIELD_LIMITS.SITE_IMAGE_MAX);
  }
  return fallback;
}

export function sanitizeExternalUrl(url: string | undefined): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 300);
    }
  } catch {
    return '';
  }
  return '';
}

export function generateMatchCode(): string {
  const num = 1000 + Math.floor(Math.random() * 9000);
  const letter = String.fromCharCode(65 + Math.floor(Math.random() * 26));
  return `LM-${num}${letter}`;
}

export function getMatchDisplayId(match: Pick<TournamentMatch, 'id' | 'matchCode'>): string {
  if (match.matchCode && match.matchCode.trim()) return match.matchCode.trim();
  const tail = match.id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase();
  return `LM-${tail || '1001'}`;
}

export const DEFAULT_PLATFORM_SETTINGS: Omit<PlatformSettings, 'updatedAt'> = {
  paymentMode: 'manual',
  autoGatewayProvider: 'custom_gateway',
  paymentMethods: [
    {
      id: 'bkash',
      name: 'bKash',
      accountNumber: '01700-000000',
      accountType: 'Personal (Send Money)',
      instructions: 'Open bKash app -> Send Money -> Enter number & amount -> Copy TrxID.',
      instructionsBn: 'বিকাশ অ্যাপ থেকে Send Money করুন এবং প্রাপ্ত TrxID নিচে লিখুন।',
      enabled: true,
    },
    {
      id: 'nagad',
      name: 'Nagad',
      accountNumber: '01800-000000',
      accountType: 'Personal (Send Money)',
      instructions: 'Open Nagad app -> Send Money -> Enter number & amount -> Copy TrxID.',
      instructionsBn: 'নগদ অ্যাপ থেকে Send Money করুন এবং প্রাপ্ত TrxID নিচে লিখুন।',
      enabled: true,
    },
    {
      id: 'rocket',
      name: 'Rocket',
      accountNumber: '01900-000000-0',
      accountType: 'Personal (Send Money)',
      instructions: 'Send Money via Rocket app or *322# and paste TrxID below.',
      instructionsBn: 'রকেট অ্যাপ বা *322# দিয়ে Send Money করে TrxID দিন।',
      enabled: true,
    },
    {
      id: 'binance',
      name: 'Binance Pay',
      accountNumber: '482910384',
      accountType: 'Binance Pay ID (USDT)',
      instructions: 'Send USDT via Binance Pay ID (1 USDT = 120 BDT) and submit Order ID.',
      instructionsBn: 'Binance Pay ID-তে USDT পাঠিয়ে Order ID জমা দিন (১ USDT = ১২০ টাকা)।',
      enabled: true,
    },
  ],
  minDeposit: 20,
  maxDeposit: 25000,
  minWithdraw: 100,
  maxWithdraw: 25000,
  commissionPercent: 10,
  announcement: 'Welcome to LudoArena Pro! Room codes are released 10 minutes before match start.',
  announcementBn: 'লুডোঅ্যারেনা প্রো-তে স্বাগতম! ম্যাচ শুরুর ১০ মিনিট আগে রুম কোড প্রকাশ করা হয়।',
  heroImageUrl: DEFAULT_HERO_IMAGE,
  heroSlides: DEFAULT_HERO_SLIDES,
  modeImages: { ...DEFAULT_MODE_IMAGES },
  maintenanceMode: false,
  supportWhatsapp: '+8801700000000',
  supportTelegram: '@LudoArenaSupport',
};

function genId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

const actionTimestamps = new Map<string, number>();
export function enforceClientCooldown(actionKey: string, cooldownMs = 2000): void {
  const now = Date.now();
  const prev = actionTimestamps.get(actionKey) || 0;
  if (now - prev < cooldownMs) {
    throw new Error('Please wait a moment before repeating this action.');
  }
  actionTimestamps.set(actionKey, now);
}

/**
 * Compresses an image file on canvas and uploads to Firebase Storage,
 * falling back to a bounded compressed data URL if Storage bucket CORS/rules block upload.
 */
export async function uploadScreenshotFile(
  file: File,
  storagePath: string
): Promise<string> {
  const compressedBlob = await compressImageToBlob(file, 960, 0.72);
  try {
    const storageRef = ref(storage, storagePath);
    await uploadBytes(storageRef, compressedBlob, { contentType: 'image/jpeg' });
    return await getDownloadURL(storageRef);
  } catch {
    const dataUrl = await blobToDataUrl(compressedBlob);
    if (dataUrl.length > FIELD_LIMITS.SCREENSHOT_DATA_URL_MAX) {
      const smallerBlob = await compressImageToBlob(file, 640, 0.55);
      const smallerUrl = await blobToDataUrl(smallerBlob);
      if (smallerUrl.length > FIELD_LIMITS.SCREENSHOT_DATA_URL_MAX) {
        throw new Error('Image is too large even after compression. Please use a smaller screenshot.');
      }
      return smallerUrl;
    }
    return dataUrl;
  }
}

export async function uploadSiteMediaFile(
  file: File,
  storagePath: string
): Promise<string> {
  const compressedBlob = await compressImageToBlob(file, 960, 0.72);
  try {
    const storageRef = ref(storage, storagePath);
    await uploadBytes(storageRef, compressedBlob, { contentType: 'image/jpeg' });
    return await getDownloadURL(storageRef);
  } catch {
    const maxInline = 70000;
    const mediumBlob = await compressImageToBlob(file, 640, 0.56);
    const dataUrl = await blobToDataUrl(mediumBlob);
    if (dataUrl.length <= maxInline) {
      return dataUrl;
    }
    const smallerBlob = await compressImageToBlob(file, 480, 0.45);
    const smallerUrl = await blobToDataUrl(smallerBlob);
    if (smallerUrl.length > FIELD_LIMITS.SITE_IMAGE_DATA_URL_MAX) {
      throw new Error('Image is too large to save inline. Please use a smaller file or an HTTPS image URL.');
    }
    return smallerUrl;
  }
}

function compressImageToBlob(file: File, maxDim: number, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Failed to compress image'));
        },
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load image file'));
    };
    img.src = objectUrl;
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read compressed image'));
    reader.readAsDataURL(blob);
  });
}

// =============================================================================
// Realtime Subscriptions
// =============================================================================

function handleSnapshotError(err: unknown, op: OperationType, path: string): void {
  if (isOfflineFirestoreError(err)) {
    console.warn(`Firestore offline on ${path}, waiting to reconnect...`);
    return;
  }
  handleFirestoreError(err, op, path);
}

export function subscribeSettings(
  onData: (settings: PlatformSettings) => void
): Unsubscribe {
  const path = 'settings/platform';
  return onSnapshot(
    doc(db, 'settings', 'platform'),
    (snap) => {
      if (snap.exists()) {
        const raw = snap.data() as PlatformSettings;
        const cleanHero = sanitizeSiteImageUrl(raw.heroImageUrl, DEFAULT_HERO_IMAGE);
        const rawSlides = Array.isArray(raw.heroSlides) && raw.heroSlides.length > 0
          ? raw.heroSlides.slice(0, 3).map((slide, idx) => ({
              id: (slide.id || `slide_${idx + 1}`).slice(0, 64),
              imageUrl: sanitizeSiteImageUrl(
                slide.imageUrl,
                DEFAULT_HERO_SLIDES[idx]?.imageUrl || cleanHero
              ),
              videoUrl: sanitizeExternalUrl(slide.videoUrl),
              title: (slide.title || '').slice(0, 100),
            }))
          : [
              {
                id: 'slide_1',
                imageUrl: cleanHero,
                videoUrl: '',
                title: DEFAULT_HERO_SLIDES[0].title,
              },
              ...DEFAULT_HERO_SLIDES.slice(1),
            ];

        onData({
          ...raw,
          autoGatewayProvider: 'custom_gateway',
          heroImageUrl: rawSlides[0]?.imageUrl || cleanHero,
          heroSlides: rawSlides,
          modeImages: {
            '1v1': sanitizeSiteImageUrl(raw.modeImages?.['1v1'], DEFAULT_MODE_IMAGES['1v1']),
            '4-Player': sanitizeSiteImageUrl(raw.modeImages?.['4-Player'], DEFAULT_MODE_IMAGES['4-Player']),
            'Team 2v2': sanitizeSiteImageUrl(raw.modeImages?.['Team 2v2'], DEFAULT_MODE_IMAGES['Team 2v2']),
            'Free Match': sanitizeSiteImageUrl(raw.modeImages?.['Free Match'], DEFAULT_MODE_IMAGES['Free Match']),
            'Match List': sanitizeSiteImageUrl(raw.modeImages?.['Match List'], DEFAULT_MODE_IMAGES['Match List']),
            'Special Match': sanitizeSiteImageUrl(raw.modeImages?.['Special Match'], DEFAULT_MODE_IMAGES['Special Match']),
          },
        });
      } else {
        onData(DEFAULT_PLATFORM_SETTINGS as PlatformSettings);
      }
    },
    (err) => handleSnapshotError(err, OperationType.GET, path)
  );
}

export function subscribeMatches(
  onData: (matches: TournamentMatch[]) => void
): Unsubscribe {
  const path = 'matches';
  const q = query(collection(db, 'matches'), orderBy('scheduledAt', 'asc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as TournamentMatch));
    },
    (err) => handleSnapshotError(err, OperationType.LIST, path)
  );
}

export function subscribeMatchPlayers(
  matchId: string,
  onData: (players: MatchPlayer[]) => void
): Unsubscribe {
  const path = `matches/${matchId}/players`;
  return onSnapshot(
    collection(db, 'matches', matchId, 'players'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as MatchPlayer);
      list.sort((a, b) => a.slotNumber - b.slotNumber);
      onData(list);
    },
    (err) => handleSnapshotError(err, OperationType.LIST, path)
  );
}

export function subscribeUserJoinedMatches(
  uid: string,
  onData: (joined: UserJoinedMatch[]) => void
): Unsubscribe {
  const path = `users/${uid}/joinedMatches`;
  return onSnapshot(
    collection(db, 'users', uid, 'joinedMatches'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as UserJoinedMatch);
      list.sort((a, b) => toMillis(b.joinedAt) - toMillis(a.joinedAt));
      onData(list);
    },
    (err) => handleSnapshotError(err, OperationType.LIST, path)
  );
}

export function subscribeUserDeposits(
  uid: string,
  onData: (items: DepositRequest[]) => void
): Unsubscribe {
  const path = 'deposits';
  const q = query(collection(db, 'deposits'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as DepositRequest);
      list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(list);
    },
    (err) => handleSnapshotError(err, OperationType.LIST, path)
  );
}

export function subscribeUserWithdrawals(
  uid: string,
  onData: (items: WithdrawalRequest[]) => void
): Unsubscribe {
  const path = 'withdrawals';
  const q = query(collection(db, 'withdrawals'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as WithdrawalRequest);
      list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(list);
    },
    (err) => handleSnapshotError(err, OperationType.LIST, path)
  );
}

export function subscribeUserTransactions(
  uid: string,
  onData: (items: WalletTransaction[]) => void
): Unsubscribe {
  const path = 'transactions';
  const q = query(collection(db, 'transactions'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as WalletTransaction);
      list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(list);
    },
    (err) => handleSnapshotError(err, OperationType.LIST, path)
  );
}

export function subscribeUserNotifications(
  uid: string,
  onData: (items: UserNotification[]) => void
): Unsubscribe {
  const path = 'notifications';
  const q = query(collection(db, 'notifications'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as UserNotification);
      list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(list);
    },
    (err) => handleSnapshotError(err, OperationType.LIST, path)
  );
}

export async function getMatchRoomSecret(matchId: string): Promise<MatchRoomSecret | null> {
  const path = `matches/${matchId}/secret/room`;
  try {
    const snap = await getDoc(doc(db, 'matches', matchId, 'secret', 'room'));
    return snap.exists() ? (snap.data() as MatchRoomSecret) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

// =============================================================================
// User Actions (Atomic Transactions & Validated Writes)
// =============================================================================

export async function updateUserProfileDetails(
  uid: string,
  updates: { displayName: string; phone: string; ludoUsername: string }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: updates.displayName.trim().slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX),
      phone: updates.phone.trim().slice(0, 25),
      ludoUsername: updates.ludoUsername.trim().slice(0, FIELD_LIMITS.LUDO_USERNAME_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function joinMatchAtomic(
  uid: string,
  matchId: string,
  ludoUsername: string
): Promise<void> {
  enforceClientCooldown(`join_${matchId}`, 2500);
  const cleanLudo = ludoUsername.trim().slice(0, FIELD_LIMITS.LUDO_USERNAME_MAX);
  if (!cleanLudo) {
    throw new Error('Please enter your Ludo King username.');
  }

  const userRef = doc(db, 'users', uid);
  const matchRef = doc(db, 'matches', matchId);
  const playerRef = doc(db, 'matches', matchId, 'players', uid);
  const joinedRef = doc(db, 'users', uid, 'joinedMatches', matchId);
  const txId = genId('tx');
  const notifId = genId('notif');

  try {
    await runTransaction(db, async (tx) => {
      const [userSnap, matchSnap, playerSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(matchRef),
        tx.get(playerRef),
      ]);

      if (!userSnap.exists()) throw new Error('Profile not found.');
      if (!matchSnap.exists()) throw new Error('Tournament not found.');
      if (playerSnap.exists()) throw new Error('You have already joined this tournament.');

      const user = userSnap.data() as UserProfile;
      const match = matchSnap.data() as TournamentMatch;

      if (user.isBanned) throw new Error('Your account is suspended.');
      if (match.status !== 'upcoming') throw new Error('This match is no longer open for registration.');
      if (match.joinedCount >= match.maxSlots) throw new Error('All slots are full.');

      const entryFee = Number(match.entryFee || 0);
      let depositBal = Number(user.depositBalance || 0);
      let winningBal = Number(user.winningBalance || 0);

      if (depositBal + winningBal < entryFee) {
        throw new Error(`Insufficient wallet balance. Need ৳${entryFee}.`);
      }

      const fromDeposit = Math.min(depositBal, entryFee);
      const fromWinning = entryFee - fromDeposit;
      depositBal -= fromDeposit;
      winningBal -= fromWinning;

      const slotNumber = match.joinedCount + 1;

      if (entryFee > 0) {
        tx.update(userRef, {
          depositBalance: depositBal,
          winningBalance: winningBal,
          matchesPlayed: user.matchesPlayed + 1,
          lastTxId: txId,
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'transactions', txId), {
          id: txId,
          userId: uid,
          type: 'match_entry',
          walletBucket: fromDeposit > 0 && fromWinning > 0 ? 'mixed' : fromDeposit > 0 ? 'deposit' : 'winning',
          amount: entryFee,
          balanceAfter: depositBal + winningBal,
          description: `Entry fee: ${match.title}`.slice(0, 200),
          referenceId: matchId,
          createdAt: serverTimestamp(),
        });
      } else {
        tx.update(userRef, {
          matchesPlayed: user.matchesPlayed + 1,
          lastTxId: matchId,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(matchRef, {
        joinedCount: slotNumber,
        updatedAt: serverTimestamp(),
      });

      tx.set(playerRef, {
        uid,
        displayName: user.displayName,
        ludoUsername: cleanLudo,
        slotNumber,
        resultStatus: 'none',
        isWinner: false,
        prizeAwarded: 0,
        joinedAt: serverTimestamp(),
      });

      tx.set(joinedRef, {
        matchId,
        matchCode: getMatchDisplayId(match).slice(0, 24),
        title: match.title,
        gameMode: match.gameMode,
        entryFee: match.entryFee,
        prizePool: match.prizePool,
        scheduledAt: match.scheduledAt,
        joinedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: uid,
        title: 'Match Joined',
        titleBn: 'ম্যাচে জয়েন সফল',
        message: `Slot #${slotNumber} confirmed for ${match.title}. Check room code before start.`,
        messageBn: `${match.title}-এ আপনার স্লট #${slotNumber} নিশ্চিত হয়েছে। ম্যাচের আগে রুম কোড দেখুন।`,
        type: 'match',
        read: false,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `matches/${matchId}/players/${uid}`);
  }
}

export async function submitMatchResultScreenshot(
  matchId: string,
  uid: string,
  file: File
): Promise<string> {
  enforceClientCooldown(`result_${matchId}`, 3000);
  const url = await uploadScreenshotFile(file, `results/${matchId}/${uid}_${Date.now()}.jpg`);
  const path = `matches/${matchId}/players/${uid}`;
  try {
    await updateDoc(doc(db, 'matches', matchId, 'players', uid), {
      resultScreenshotUrl: url,
      resultStatus: 'submitted',
    });
    return url;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function submitDepositAtomic(params: {
  uid: string;
  userName: string;
  method: string;
  mode: 'manual' | 'automatic';
  amount: number;
  trxId: string;
  senderNumber?: string;
  screenshotUrl?: string;
  gatewayInvoiceId?: string;
}): Promise<void> {
  enforceClientCooldown('submit_deposit', 3000);
  const normalizedTrx = params.trxId.trim().toUpperCase();
  if (!FIELD_LIMITS.TRX_PATTERN.test(normalizedTrx)) {
    throw new Error('Transaction ID must be 4-64 alphanumeric characters (hyphens/underscores allowed).');
  }
  if (!Number.isFinite(params.amount) || params.amount <= 0) {
    throw new Error('Please enter a valid deposit amount.');
  }

  const depId = genId('dep');
  const notifId = genId('notif');
  const trxRef = doc(db, 'trxIds', normalizedTrx);
  const depRef = doc(db, 'deposits', depId);

  try {
    await runTransaction(db, async (tx) => {
      const trxSnap = await tx.get(trxRef);
      if (trxSnap.exists()) {
        throw new Error('DUPLICATE_TRX_ID');
      }

      tx.set(trxRef, {
        trxId: normalizedTrx,
        userId: params.uid,
        depositId: depId,
        createdAt: serverTimestamp(),
      });

      const depPayload: Record<string, unknown> = {
        id: depId,
        userId: params.uid,
        userName: params.userName.slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX),
        method: params.method.slice(0, 40),
        mode: params.mode,
        amount: Number(params.amount),
        trxId: normalizedTrx,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (params.senderNumber?.trim()) {
        depPayload.senderNumber = params.senderNumber.trim().slice(0, 30);
      }
      if (params.screenshotUrl) {
        depPayload.screenshotUrl = params.screenshotUrl.slice(0, FIELD_LIMITS.SCREENSHOT_DATA_URL_MAX);
      }
      if (params.gatewayInvoiceId) {
        depPayload.gatewayInvoiceId = params.gatewayInvoiceId.slice(0, 128);
      }

      tx.set(depRef, depPayload);

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: params.uid,
        title: 'Deposit Request Submitted',
        titleBn: 'ডিপোজিট অনুরোধ জমা হয়েছে',
        message: `৳${params.amount} via ${params.method} (${normalizedTrx}) is pending verification.`,
        messageBn: `${params.method}-এর মাধ্যমে ৳${params.amount} (${normalizedTrx}) যাচাইয়ের জন্য অপেক্ষমাণ।`,
        type: 'wallet',
        read: false,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'DUPLICATE_TRX_ID') {
      throw new Error('This Transaction ID has already been submitted.');
    }
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `deposits/${depId}`);
  }
}

export async function requestWithdrawalAtomic(params: {
  uid: string;
  userName: string;
  method: string;
  accountNumber: string;
  amount: number;
}): Promise<void> {
  enforceClientCooldown('request_withdrawal', 3000);
  const amount = Number(params.amount);
  const accountNumber = params.accountNumber.trim();
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Invalid withdrawal amount.');
  }
  if (accountNumber.length < 4 || accountNumber.length > 40) {
    throw new Error('Please enter a valid receiving account number.');
  }

  const wdId = genId('wd');
  const txId = genId('tx');
  const notifId = genId('notif');
  const userRef = doc(db, 'users', params.uid);

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('User profile not found.');
      const user = userSnap.data() as UserProfile;

      if (user.isBanned) throw new Error('Account is suspended.');
      if (user.winningBalance < amount) {
        throw new Error('Insufficient Winning Balance. Deposit balance cannot be withdrawn.');
      }

      const newWinning = user.winningBalance - amount;

      tx.update(userRef, {
        depositBalance: user.depositBalance,
        winningBalance: newWinning,
        matchesPlayed: user.matchesPlayed,
        lastTxId: txId,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'withdrawals', wdId), {
        id: wdId,
        userId: params.uid,
        userName: params.userName.slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX),
        method: params.method.slice(0, 40),
        accountNumber,
        amount,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'transactions', txId), {
        id: txId,
        userId: params.uid,
        type: 'withdraw',
        walletBucket: 'winning',
        amount,
        balanceAfter: user.depositBalance + newWinning,
        description: `Withdrawal request via ${params.method} (${accountNumber})`.slice(0, 200),
        referenceId: wdId,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: params.uid,
        title: 'Withdrawal Requested',
        titleBn: 'উইথড্র অনুরোধ পাঠানো হয়েছে',
        message: `৳${amount} withdrawal to ${params.method} (${accountNumber}) is pending.`,
        messageBn: `${params.method} (${accountNumber})-এ ৳${amount} উইথড্র অনুরোধ প্রক্রিয়াধীন।`,
        type: 'wallet',
        read: false,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `withdrawals/${wdId}`);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

export async function markAllNotificationsRead(items: UserNotification[]): Promise<void> {
  const unread = items.filter((n) => !n.read);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    unread.forEach((n) => {
      batch.update(doc(db, 'notifications', n.id), { read: true });
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications');
  }
}

// =============================================================================
// Admin Subscriptions & Actions (All Mutations Logged to AuditLog)
// =============================================================================

export function subscribeAllUsers(onData: (users: UserProfile[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'users'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as UserProfile);
      list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(list);
    },
    (err) => handleSnapshotError(err, OperationType.LIST, 'users')
  );
}

export function subscribeAllDeposits(onData: (items: DepositRequest[]) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'deposits'), orderBy('createdAt', 'desc')),
    (snap) => onData(snap.docs.map((d) => d.data() as DepositRequest)),
    (err) => handleSnapshotError(err, OperationType.LIST, 'deposits')
  );
}

export function subscribeAllWithdrawals(onData: (items: WithdrawalRequest[]) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'withdrawals'), orderBy('createdAt', 'desc')),
    (snap) => onData(snap.docs.map((d) => d.data() as WithdrawalRequest)),
    (err) => handleSnapshotError(err, OperationType.LIST, 'withdrawals')
  );
}

export function subscribeAuditLogs(onData: (items: AuditLog[]) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc')),
    (snap) => onData(snap.docs.map((d) => d.data() as AuditLog)),
    (err) => handleSnapshotError(err, OperationType.LIST, 'auditLogs')
  );
}

function createAuditLogPayload(
  action: string,
  targetType: AuditLog['targetType'],
  targetId: string,
  details: string
) {
  const logId = genId('audit');
  return {
    id: logId,
    ref: doc(db, 'auditLogs', logId),
    data: {
      id: logId,
      adminId: auth.currentUser?.uid || 'unknown',
      adminEmail: auth.currentUser?.email || 'admin',
      action: action.slice(0, 80),
      targetType,
      targetId: targetId.slice(0, 128),
      details: details.slice(0, 400),
      createdAt: serverTimestamp(),
    },
  };
}

export async function adminSaveSettings(settings: Omit<PlatformSettings, 'updatedAt'>): Promise<void> {
  const path = 'settings/platform';
  const rawSlides = (settings.heroSlides && settings.heroSlides.length > 0
    ? settings.heroSlides
    : [{ id: 'slide_1', imageUrl: settings.heroImageUrl || DEFAULT_HERO_IMAGE, videoUrl: '', title: '' }]
  ).slice(0, 3);

  const cleanSlides = rawSlides.map((slide, idx) => ({
    id: (slide.id || `slide_${idx + 1}`).slice(0, 64),
    imageUrl: sanitizeSiteImageUrl(
      slide.imageUrl,
      DEFAULT_HERO_SLIDES[idx]?.imageUrl || DEFAULT_HERO_IMAGE
    ),
    videoUrl: sanitizeExternalUrl(slide.videoUrl),
    title: (slide.title || '').trim().slice(0, 100),
  }));

  const cleanHero = cleanSlides[0]?.imageUrl || sanitizeSiteImageUrl(settings.heroImageUrl, DEFAULT_HERO_IMAGE);
  const cleanModes = {
    '1v1': sanitizeSiteImageUrl(settings.modeImages?.['1v1'], DEFAULT_MODE_IMAGES['1v1']),
    '4-Player': sanitizeSiteImageUrl(settings.modeImages?.['4-Player'], DEFAULT_MODE_IMAGES['4-Player']),
    'Team 2v2': sanitizeSiteImageUrl(settings.modeImages?.['Team 2v2'], DEFAULT_MODE_IMAGES['Team 2v2']),
    'Free Match': sanitizeSiteImageUrl(settings.modeImages?.['Free Match'], DEFAULT_MODE_IMAGES['Free Match']),
    'Match List': sanitizeSiteImageUrl(settings.modeImages?.['Match List'], DEFAULT_MODE_IMAGES['Match List']),
    'Special Match': sanitizeSiteImageUrl(settings.modeImages?.['Special Match'], DEFAULT_MODE_IMAGES['Special Match']),
  };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'settings', 'platform'), {
      ...settings,
      heroImageUrl: cleanHero,
      heroSlides: cleanSlides,
      modeImages: cleanModes,
      updatedAt: serverTimestamp(),
    });
    const audit = createAuditLogPayload(
      'UPDATE_SETTINGS',
      'settings',
      'platform',
      `Mode: ${settings.paymentMode} (${settings.autoGatewayProvider}), Maintenance: ${settings.maintenanceMode}, Commission: ${settings.commissionPercent}%`
    );
    batch.set(audit.ref, audit.data);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function adminApproveDeposit(depositId: string, adminNote = ''): Promise<void> {
  const depRef = doc(db, 'deposits', depositId);
  try {
    await runTransaction(db, async (tx) => {
      const depSnap = await tx.get(depRef);
      if (!depSnap.exists()) throw new Error('Deposit not found.');
      const dep = depSnap.data() as DepositRequest;
      if (dep.status !== 'pending') throw new Error('Deposit already reviewed.');

      const userRef = doc(db, 'users', dep.userId);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('User not found.');
      const user = userSnap.data() as UserProfile;

      const newDepositBal = user.depositBalance + dep.amount;
      const totalAfter = newDepositBal + user.winningBalance;
      const txId = genId('tx');
      const notifId = genId('notif');

      tx.update(depRef, {
        status: 'approved',
        adminNote: adminNote.slice(0, 200),
        reviewedBy: auth.currentUser?.email || auth.currentUser?.uid || 'admin',
        updatedAt: serverTimestamp(),
      });

      tx.update(userRef, {
        depositBalance: newDepositBal,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'transactions', txId), {
        id: txId,
        userId: dep.userId,
        type: 'deposit',
        walletBucket: 'deposit',
        amount: dep.amount,
        balanceAfter: totalAfter,
        description: `Approved deposit via ${dep.method} (${dep.trxId})`.slice(0, 200),
        referenceId: dep.id,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: dep.userId,
        title: 'Deposit Approved',
        titleBn: 'ডিপোজিট অনুমোদিত হয়েছে',
        message: `৳${dep.amount} has been added to your Deposit Balance (${dep.trxId}).`,
        messageBn: `আপনার ডিপোজিট ব্যালেন্সে ৳${dep.amount} যোগ হয়েছে (${dep.trxId})।`,
        type: 'wallet',
        read: false,
        createdAt: serverTimestamp(),
      });

      const audit = createAuditLogPayload(
        'APPROVE_DEPOSIT',
        'deposit',
        dep.id,
        `Approved ৳${dep.amount} (${dep.trxId}) for ${dep.userName}`
      );
      tx.set(audit.ref, audit.data);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `deposits/${depositId}`);
  }
}

export async function adminRejectDeposit(depositId: string, adminNote: string): Promise<void> {
  const depRef = doc(db, 'deposits', depositId);
  try {
    await runTransaction(db, async (tx) => {
      const depSnap = await tx.get(depRef);
      if (!depSnap.exists()) throw new Error('Deposit not found.');
      const dep = depSnap.data() as DepositRequest;
      if (dep.status !== 'pending') throw new Error('Deposit already reviewed.');

      const notifId = genId('notif');
      tx.update(depRef, {
        status: 'rejected',
        adminNote: (adminNote || 'Verification failed').slice(0, 200),
        reviewedBy: auth.currentUser?.email || auth.currentUser?.uid || 'admin',
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: dep.userId,
        title: 'Deposit Rejected',
        titleBn: 'ডিপোজিট বাতিল হয়েছে',
        message: `Deposit ৳${dep.amount} (${dep.trxId}) was rejected: ${adminNote || 'Invalid details'}.`,
        messageBn: `আপনার ৳${dep.amount} ডিপোজিট (${dep.trxId}) বাতিল হয়েছে: ${adminNote || 'তথ্য সঠিক নয়'}।`,
        type: 'wallet',
        read: false,
        createdAt: serverTimestamp(),
      });

      const audit = createAuditLogPayload(
        'REJECT_DEPOSIT',
        'deposit',
        dep.id,
        `Rejected ৳${dep.amount} (${dep.trxId}): ${adminNote || 'No note'}`
      );
      tx.set(audit.ref, audit.data);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `deposits/${depositId}`);
  }
}

export async function adminApprovePayPulseInvoice(params: {
  invoiceId: string;
  userId: string;
  userName: string;
  amount: number;
  method: string;
  trxId: string;
  adminNote?: string;
}): Promise<{ alreadyCredited: boolean }> {
  const safeInvoice = params.invoiceId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  const depId = `pp_${safeInvoice}`.slice(0, 128);
  const cleanTrx = (params.trxId || params.invoiceId)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 64);
  const normalizedTrx =
    cleanTrx.length >= 4
      ? cleanTrx
      : `PP_${safeInvoice.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 56)}`;

  const amount = Number(params.amount);
  if (!params.userId || !Number.isFinite(amount) || amount <= 0) {
    throw new Error('Missing valid player UID or amount for this PayPulse invoice.');
  }

  const depRef = doc(db, 'deposits', depId);
  const trxRef = doc(db, 'trxIds', normalizedTrx);
  const userRef = doc(db, 'users', params.userId);
  const cleanNote = (params.adminNote || 'Approved via PayPulse Admin Review').slice(0, 200);
  const reviewer = (auth.currentUser?.email || auth.currentUser?.uid || 'admin').slice(0, 128);
  const methodLabel = (params.method || 'PayPulse').slice(0, 40);

  try {
    return await runTransaction(db, async (tx) => {
      const [depSnap, trxSnap, userSnap] = await Promise.all([
        tx.get(depRef),
        tx.get(trxRef),
        tx.get(userRef),
      ]);

      if (depSnap.exists() && (depSnap.data() as DepositRequest).status === 'approved') {
        return { alreadyCredited: true };
      }

      if (!userSnap.exists()) {
        throw new Error('Player profile not found in Firestore.');
      }

      const user = userSnap.data() as UserProfile;
      const newDepositBal = user.depositBalance + amount;
      const totalAfter = newDepositBal + user.winningBalance;
      const txId = genId('tx');
      const notifId = genId('notif');

      let targetDepRef = depRef;
      let targetDepId = depId;
      let shouldCreateTrx = !trxSnap.exists();

      if (trxSnap.exists()) {
        const linkedDepId = String((trxSnap.data() as { depositId?: string }).depositId || '');
        if (linkedDepId && linkedDepId !== depId) {
          const linkedRef = doc(db, 'deposits', linkedDepId);
          const linkedSnap = await tx.get(linkedRef);
          if (linkedSnap.exists()) {
            const linkedDep = linkedSnap.data() as DepositRequest;
            if (linkedDep.status === 'approved') {
              return { alreadyCredited: true };
            }
            if (linkedDep.status === 'pending' && linkedDep.userId === params.userId) {
              targetDepRef = linkedRef;
              targetDepId = linkedDepId;
              shouldCreateTrx = false;
            } else {
              throw new Error('This Transaction ID was already claimed on another deposit.');
            }
          }
        }
      }

      if (targetDepId === depId && !depSnap.exists()) {
        if (shouldCreateTrx) {
          tx.set(trxRef, {
            trxId: normalizedTrx,
            userId: params.userId,
            depositId: depId,
            createdAt: serverTimestamp(),
          });
        }
        tx.set(targetDepRef, {
          id: depId,
          userId: params.userId,
          userName: (params.userName || user.displayName || 'Player').slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX),
          method: methodLabel,
          mode: 'automatic',
          amount,
          trxId: normalizedTrx,
          gatewayInvoiceId: params.invoiceId.slice(0, 128),
          status: 'approved',
          adminNote: cleanNote,
          reviewedBy: reviewer,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(targetDepRef, {
          status: 'approved',
          adminNote: cleanNote,
          reviewedBy: reviewer,
          gatewayInvoiceId: params.invoiceId.slice(0, 128),
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(userRef, {
        depositBalance: newDepositBal,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'transactions', txId), {
        id: txId,
        userId: params.userId,
        type: 'deposit',
        walletBucket: 'deposit',
        amount,
        balanceAfter: totalAfter,
        description: `Approved PayPulse deposit via ${methodLabel} (${normalizedTrx})`.slice(0, 200),
        referenceId: targetDepId,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: params.userId,
        title: 'Deposit Approved',
        titleBn: 'ডিপোজিট অনুমোদিত হয়েছে',
        message: `৳${amount} has been added to your Deposit Balance (${normalizedTrx}).`,
        messageBn: `আপনার ডিপোজিট ব্যালেন্সে ৳${amount} যোগ হয়েছে (${normalizedTrx})।`,
        type: 'wallet',
        read: false,
        createdAt: serverTimestamp(),
      });

      const audit = createAuditLogPayload(
        'APPROVE_PAYPULSE_DEPOSIT',
        'deposit',
        targetDepId,
        `Approved PayPulse invoice ${params.invoiceId} ৳${amount} (${normalizedTrx}) for ${user.displayName}`
      );
      tx.set(audit.ref, audit.data);

      return { alreadyCredited: false };
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `deposits/${depId}`);
  }
}

export async function adminMarkWithdrawalPaid(withdrawalId: string, adminNote = ''): Promise<void> {
  const wdRef = doc(db, 'withdrawals', withdrawalId);
  try {
    await runTransaction(db, async (tx) => {
      const wdSnap = await tx.get(wdRef);
      if (!wdSnap.exists()) throw new Error('Withdrawal not found.');
      const wd = wdSnap.data() as WithdrawalRequest;
      if (wd.status !== 'pending') throw new Error('Withdrawal already processed.');

      const notifId = genId('notif');
      tx.update(wdRef, {
        status: 'paid',
        adminNote: (adminNote || 'Paid').slice(0, 200),
        reviewedBy: auth.currentUser?.email || auth.currentUser?.uid || 'admin',
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: wd.userId,
        title: 'Withdrawal Paid',
        titleBn: 'উইথড্র সম্পন্ন হয়েছে',
        message: `৳${wd.amount} has been sent to ${wd.method} (${wd.accountNumber}).`,
        messageBn: `আপনার ${wd.method} (${wd.accountNumber}) নম্বরে ৳${wd.amount} পাঠানো হয়েছে।`,
        type: 'wallet',
        read: false,
        createdAt: serverTimestamp(),
      });

      const audit = createAuditLogPayload(
        'PAY_WITHDRAWAL',
        'withdrawal',
        wd.id,
        `Marked ৳${wd.amount} paid to ${wd.method} (${wd.accountNumber})`
      );
      tx.set(audit.ref, audit.data);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `withdrawals/${withdrawalId}`);
  }
}

export async function adminRejectWithdrawal(withdrawalId: string, adminNote: string): Promise<void> {
  const wdRef = doc(db, 'withdrawals', withdrawalId);
  try {
    await runTransaction(db, async (tx) => {
      const wdSnap = await tx.get(wdRef);
      if (!wdSnap.exists()) throw new Error('Withdrawal not found.');
      const wd = wdSnap.data() as WithdrawalRequest;
      if (wd.status !== 'pending') throw new Error('Withdrawal already processed.');

      const userRef = doc(db, 'users', wd.userId);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('User not found.');
      const user = userSnap.data() as UserProfile;

      const refundedWinning = user.winningBalance + wd.amount;
      const totalAfter = user.depositBalance + refundedWinning;
      const txId = genId('tx');
      const notifId = genId('notif');

      tx.update(wdRef, {
        status: 'rejected',
        adminNote: (adminNote || 'Rejected and refunded').slice(0, 200),
        reviewedBy: auth.currentUser?.email || auth.currentUser?.uid || 'admin',
        updatedAt: serverTimestamp(),
      });

      tx.update(userRef, {
        winningBalance: refundedWinning,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'transactions', txId), {
        id: txId,
        userId: wd.userId,
        type: 'withdraw_refund',
        walletBucket: 'winning',
        amount: wd.amount,
        balanceAfter: totalAfter,
        description: `Refunded rejected withdrawal (${wd.method})`.slice(0, 200),
        referenceId: wd.id,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: wd.userId,
        title: 'Withdrawal Refunded',
        titleBn: 'উইথড্র বাতিল ও রিফান্ড',
        message: `Withdrawal ৳${wd.amount} was rejected and refunded to Winning Balance. Reason: ${adminNote || 'Invalid account'}.`,
        messageBn: `৳${wd.amount} উইথড্র বাতিল হয়ে আপনার উইনিং ব্যালেন্সে ফেরত এসেছে।`,
        type: 'wallet',
        read: false,
        createdAt: serverTimestamp(),
      });

      const audit = createAuditLogPayload(
        'REJECT_WITHDRAWAL',
        'withdrawal',
        wd.id,
        `Rejected & refunded ৳${wd.amount} for ${wd.userName}: ${adminNote}`
      );
      tx.set(audit.ref, audit.data);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `withdrawals/${withdrawalId}`);
  }
}

export async function adminToggleBanUser(user: UserProfile, ban: boolean, reason: string): Promise<void> {
  const userRef = doc(db, 'users', user.uid);
  try {
    const batch = writeBatch(db);
    batch.update(userRef, {
      isBanned: ban,
      banReason: ban ? (reason || 'Rule violation').slice(0, 200) : '',
      updatedAt: serverTimestamp(),
    });
    const audit = createAuditLogPayload(
      ban ? 'BAN_USER' : 'UNBAN_USER',
      'user',
      user.uid,
      `${ban ? 'Banned' : 'Unbanned'} ${user.displayName}: ${reason || 'N/A'}`
    );
    batch.set(audit.ref, audit.data);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
  }
}

export async function adminAdjustUserBalance(params: {
  uid: string;
  bucket: 'deposit' | 'winning';
  direction: 'add' | 'deduct';
  amount: number;
  reason: string;
}): Promise<void> {
  const amount = Number(params.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Amount must be greater than 0.');
  if (!params.reason.trim()) throw new Error('Reason is required for manual balance adjustment.');

  const userRef = doc(db, 'users', params.uid);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) throw new Error('User not found.');
      const user = snap.data() as UserProfile;

      let dep = user.depositBalance;
      let win = user.winningBalance;

      if (params.bucket === 'deposit') {
        dep = params.direction === 'add' ? dep + amount : dep - amount;
        if (dep < 0) throw new Error('Deposit balance cannot go below zero.');
      } else {
        win = params.direction === 'add' ? win + amount : win - amount;
        if (win < 0) throw new Error('Winning balance cannot go below zero.');
      }

      const txId = genId('tx');
      const notifId = genId('notif');

      tx.update(userRef, {
        depositBalance: dep,
        winningBalance: win,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'transactions', txId), {
        id: txId,
        userId: params.uid,
        type: params.direction === 'add' ? 'admin_credit' : 'admin_debit',
        walletBucket: params.bucket,
        amount,
        balanceAfter: dep + win,
        description: `Admin ${params.direction}: ${params.reason}`.slice(0, 200),
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: params.uid,
        title: 'Wallet Adjusted by Admin',
        titleBn: 'অ্যাডমিন দ্বারা ব্যালেন্স সমন্বয়',
        message: `${params.direction === 'add' ? '+' : '-'}৳${amount} (${params.bucket}): ${params.reason}`,
        messageBn: `${params.direction === 'add' ? '+' : '-'}৳${amount} (${params.bucket}): ${params.reason}`,
        type: 'wallet',
        read: false,
        createdAt: serverTimestamp(),
      });

      const audit = createAuditLogPayload(
        params.direction === 'add' ? 'ADMIN_CREDIT_BALANCE' : 'ADMIN_DEBIT_BALANCE',
        'user',
        params.uid,
        `${params.direction.toUpperCase()} ৳${amount} (${params.bucket}) for ${user.displayName}. Reason: ${params.reason}`
      );
      tx.set(audit.ref, audit.data);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function adminCreateMatch(input: {
  matchCode?: string;
  title: string;
  titleBn?: string;
  gameMode: TournamentMatch['gameMode'];
  entryFee: number;
  prizePool: number;
  runnerUpPrize?: number;
  maxSlots: number;
  scheduledAt: string;
  rules: string;
  rulesBn?: string;
  roomCode?: string;
  roomPassword?: string;
}): Promise<string> {
  const matchId = genId('match');
  const matchCode = (input.matchCode || '').trim().slice(0, 24) || generateMatchCode();
  const adminUid = auth.currentUser?.uid || 'admin';
  try {
    const batch = writeBatch(db);
    const matchPayload: Record<string, unknown> = {
      id: matchId,
      matchCode,
      title: input.title.trim().slice(0, 100),
      gameMode: input.gameMode,
      entryFee: Number(input.entryFee),
      prizePool: Number(input.prizePool),
      runnerUpPrize: Number(input.runnerUpPrize || 0),
      maxSlots: Number(input.maxSlots),
      joinedCount: 0,
      status: 'upcoming',
      scheduledAt: input.scheduledAt,
      rules: input.rules.trim().slice(0, 1000),
      winnerIds: [],
      winnerNames: [],
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.titleBn?.trim()) matchPayload.titleBn = input.titleBn.trim().slice(0, 100);
    if (input.rulesBn?.trim()) matchPayload.rulesBn = input.rulesBn.trim().slice(0, 1000);

    batch.set(doc(db, 'matches', matchId), matchPayload);
    batch.set(doc(db, 'matches', matchId, 'secret', 'room'), {
      roomCode: (input.roomCode || '').trim().slice(0, 40),
      roomPassword: (input.roomPassword || '').trim().slice(0, 40),
      updatedAt: serverTimestamp(),
    });

    const audit = createAuditLogPayload(
      'CREATE_MATCH',
      'match',
      matchId,
      `Created "${input.title}" [${matchCode}] (Fee ৳${input.entryFee}, Prize ৳${input.prizePool}, Slots ${input.maxSlots})`
    );
    batch.set(audit.ref, audit.data);
    await batch.commit();
    return matchId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `matches/${matchId}`);
  }
}

export async function adminUpdateMatch(
  matchId: string,
  updates: Partial<Pick<TournamentMatch, 'matchCode' | 'title' | 'titleBn' | 'gameMode' | 'entryFee' | 'prizePool' | 'maxSlots' | 'status' | 'scheduledAt' | 'rules' | 'rulesBn'>>
): Promise<void> {
  try {
    const cleanUpdates: Record<string, unknown> = { ...updates };
    if (typeof updates.matchCode === 'string') {
      const trimmed = updates.matchCode.trim().slice(0, 24);
      if (trimmed) cleanUpdates.matchCode = trimmed;
      else delete cleanUpdates.matchCode;
    }
    if (typeof updates.title === 'string') cleanUpdates.title = updates.title.trim().slice(0, 100);
    if (typeof updates.titleBn === 'string') cleanUpdates.titleBn = updates.titleBn.trim().slice(0, 100);
    if (typeof updates.rules === 'string') cleanUpdates.rules = updates.rules.trim().slice(0, 1000);
    if (typeof updates.rulesBn === 'string') cleanUpdates.rulesBn = updates.rulesBn.trim().slice(0, 1000);

    const batch = writeBatch(db);
    batch.update(doc(db, 'matches', matchId), {
      ...cleanUpdates,
      updatedAt: serverTimestamp(),
    });
    const audit = createAuditLogPayload(
      'UPDATE_MATCH',
      'match',
      matchId,
      `Updated match fields: ${Object.keys(cleanUpdates).join(', ')}`
    );
    batch.set(audit.ref, audit.data);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `matches/${matchId}`);
  }
}

export async function adminCancelMatchWithRefunds(match: TournamentMatch): Promise<void> {
  try {
    const playersSnap = await getDocs(collection(db, 'matches', match.id, 'players'));
    const players = playersSnap.docs.map((d) => d.data() as MatchPlayer);

    await runTransaction(db, async (tx) => {
      const matchRef = doc(db, 'matches', match.id);
      const freshMatch = await tx.get(matchRef);
      if (!freshMatch.exists()) throw new Error('Match not found.');

      const userDocs = await Promise.all(
        players.map((p) => tx.get(doc(db, 'users', p.uid)))
      );

      tx.update(matchRef, {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });

      if (match.entryFee > 0) {
        userDocs.forEach((uSnap, idx) => {
          if (!uSnap.exists()) return;
          const u = uSnap.data() as UserProfile;
          const p = players[idx];
          const newDeposit = u.depositBalance + match.entryFee;
          const txId = genId('tx');
          const notifId = genId('notif');

          tx.update(doc(db, 'users', p.uid), {
            depositBalance: newDeposit,
            updatedAt: serverTimestamp(),
          });

          tx.set(doc(db, 'transactions', txId), {
            id: txId,
            userId: p.uid,
            type: 'admin_credit',
            walletBucket: 'deposit',
            amount: match.entryFee,
            balanceAfter: newDeposit + u.winningBalance,
            description: `Refund for cancelled match: ${match.title}`.slice(0, 200),
            referenceId: match.id,
            createdAt: serverTimestamp(),
          });

          tx.set(doc(db, 'notifications', notifId), {
            id: notifId,
            userId: p.uid,
            title: 'Match Cancelled & Refunded',
            titleBn: 'ম্যাচ বাতিল ও এন্ট্রি ফি ফেরত',
            message: `${match.title} was cancelled. ৳${match.entryFee} has been refunded to your Deposit Balance.`,
            messageBn: `${match.title} বাতিল হয়েছে। ৳${match.entryFee} আপনার ডিপোজিট ব্যালেন্সে ফেরত দেওয়া হয়েছে।`,
            type: 'match',
            read: false,
            createdAt: serverTimestamp(),
          });
        });
      }

      const audit = createAuditLogPayload(
        'CANCEL_MATCH',
        'match',
        match.id,
        `Cancelled "${match.title}" and refunded ${players.length} joined players`
      );
      tx.set(audit.ref, audit.data);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `matches/${match.id}`);
  }
}

export async function adminPublishRoomCode(
  match: TournamentMatch,
  roomCode: string,
  roomPassword: string,
  players: MatchPlayer[]
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'matches', match.id, 'secret', 'room'), {
      roomCode: roomCode.trim().slice(0, 40),
      roomPassword: roomPassword.trim().slice(0, 40),
      updatedAt: serverTimestamp(),
    });
    if (match.status === 'upcoming') {
      batch.update(doc(db, 'matches', match.id), {
        status: 'live',
        updatedAt: serverTimestamp(),
      });
    }
    players.forEach((p) => {
      const notifId = genId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: p.uid,
        title: 'Room Code Published',
        titleBn: 'রুম কোড প্রকাশিত হয়েছে',
        message: `Room code for ${match.title} is now live: ${roomCode.trim()}`,
        messageBn: `${match.title}-এর রুম কোড প্রকাশ করা হয়েছে: ${roomCode.trim()}`,
        type: 'match',
        read: false,
        createdAt: serverTimestamp(),
      });
    });

    const audit = createAuditLogPayload(
      'PUBLISH_ROOM_CODE',
      'match',
      match.id,
      `Published room code (${roomCode.trim()}) for ${match.title}`
    );
    batch.set(audit.ref, audit.data);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `matches/${match.id}/secret/room`);
  }
}

export async function adminDeclareWinnersAtomic(
  match: TournamentMatch,
  payouts: Array<{ uid: string; displayName: string; prize: number }>
): Promise<void> {
  const validPayouts = payouts.filter((p) => p.prize > 0);
  if (validPayouts.length === 0) {
    throw new Error('Select at least one winner with a positive prize amount.');
  }

  try {
    await runTransaction(db, async (tx) => {
      const matchRef = doc(db, 'matches', match.id);
      const matchSnap = await tx.get(matchRef);
      if (!matchSnap.exists()) throw new Error('Match not found.');

      const userSnaps = await Promise.all(
        validPayouts.map((p) => tx.get(doc(db, 'users', p.uid)))
      );

      const winnerIds: string[] = [];
      const winnerNames: string[] = [];

      validPayouts.forEach((p, idx) => {
        const uSnap = userSnaps[idx];
        if (!uSnap.exists()) return;
        const user = uSnap.data() as UserProfile;
        const newWin = user.winningBalance + p.prize;
        const totalAfter = user.depositBalance + newWin;
        const txId = genId('tx');
        const notifId = genId('notif');

        tx.update(doc(db, 'users', p.uid), {
          winningBalance: newWin,
          matchesWon: user.matchesWon + 1,
          updatedAt: serverTimestamp(),
        });

        tx.update(doc(db, 'matches', match.id, 'players', p.uid), {
          isWinner: true,
          prizeAwarded: p.prize,
          resultStatus: 'verified',
        });

        tx.set(doc(db, 'transactions', txId), {
          id: txId,
          userId: p.uid,
          type: 'match_win',
          walletBucket: 'winning',
          amount: p.prize,
          balanceAfter: totalAfter,
          description: `Winner prize: ${match.title}`.slice(0, 200),
          referenceId: match.id,
          createdAt: serverTimestamp(),
        });

        tx.set(doc(db, 'notifications', notifId), {
          id: notifId,
          userId: p.uid,
          title: 'Congratulations! You Won',
          titleBn: 'অভিনন্দন! আপনি জয়ী হয়েছেন',
          message: `৳${p.prize} prize from ${match.title} has been added to your Winning Balance.`,
          messageBn: `${match.title} জিতে ৳${p.prize} আপনার উইনিং ব্যালেন্সে যোগ হয়েছে।`,
          type: 'win',
          read: false,
          createdAt: serverTimestamp(),
        });

        winnerIds.push(p.uid);
        winnerNames.push(p.displayName);
      });

      tx.update(matchRef, {
        status: 'completed',
        winnerIds,
        winnerNames,
        updatedAt: serverTimestamp(),
      });

      const audit = createAuditLogPayload(
        'DECLARE_WINNERS',
        'match',
        match.id,
        `Declared winners (${winnerNames.join(', ')}) for "${match.title}"`
      );
      tx.set(audit.ref, audit.data);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `matches/${match.id}`);
  }
}

/**
 * Seeds default platform settings and initial showcase tournaments if admin initializes an empty DB.
 */
export async function adminSeedInitialDataIfEmpty(): Promise<void> {
  try {
    const settingsRef = doc(db, 'settings', 'platform');
    const settingsSnap = await getDoc(settingsRef);
    if (!settingsSnap.exists()) {
      await setDoc(settingsRef, {
        ...DEFAULT_PLATFORM_SETTINGS,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isOfflineFirestoreError(err)) return;
    handleFirestoreError(err, OperationType.WRITE, 'settings/platform');
  }
}
