import type { Timestamp } from 'firebase/firestore';

export type Language = 'en' | 'bn';

export type UserRole = 'user' | 'admin';

export type PaymentMode = 'manual' | 'automatic';

export type AutoGatewayProvider = 'custom_gateway';

export interface PaymentMethodConfig {
  id: string;
  name: string;
  accountNumber: string;
  accountType: string;
  instructions: string;
  instructionsBn: string;
  enabled: boolean;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  phone?: string;
  ludoUsername?: string;
  role: UserRole;
  depositBalance: number;
  winningBalance: number;
  matchesPlayed: number;
  matchesWon: number;
  isBanned: boolean;
  banReason?: string;
  lastTxId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ModeImageMap {
  '1v1'?: string;
  '4-Player'?: string;
  'Team 2v2'?: string;
  'Free Match'?: string;
  'Match List'?: string;
  'Special Match'?: string;
}

export interface HeroSlide {
  id?: string;
  imageUrl: string;
  videoUrl?: string;
  title?: string;
}

export interface PlatformSettings {
  paymentMode: PaymentMode;
  autoGatewayProvider: AutoGatewayProvider;
  paymentMethods: PaymentMethodConfig[];
  minDeposit: number;
  maxDeposit: number;
  minWithdraw: number;
  maxWithdraw: number;
  commissionPercent: number;
  announcement?: string;
  announcementBn?: string;
  heroImageUrl?: string;
  heroSlides?: HeroSlide[];
  modeImages?: ModeImageMap;
  maintenanceMode: boolean;
  supportWhatsapp?: string;
  supportTelegram?: string;
  updatedAt?: Timestamp;
}

export type GameMode =
  | '1v1'
  | '4-Player'
  | 'Team 2v2'
  | 'Free Match'
  | 'Match List'
  | 'Special Match';
export type MatchStatus = 'upcoming' | 'live' | 'completed' | 'cancelled';

export interface TournamentMatch {
  id: string;
  matchCode?: string;
  title: string;
  titleBn?: string;
  gameMode: GameMode;
  entryFee: number;
  prizePool: number;
  runnerUpPrize?: number;
  maxSlots: number;
  joinedCount: number;
  status: MatchStatus;
  scheduledAt: string;
  rules?: string;
  rulesBn?: string;
  winnerIds?: string[];
  winnerNames?: string[];
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MatchRoomSecret {
  roomCode: string;
  roomPassword?: string;
  updatedAt?: Timestamp;
}

export interface MatchPlayer {
  uid: string;
  displayName: string;
  ludoUsername: string;
  slotNumber: number;
  resultScreenshotUrl?: string;
  resultStatus: 'none' | 'submitted' | 'verified' | 'disputed';
  isWinner: boolean;
  prizeAwarded: number;
  joinedAt?: Timestamp;
}

export interface UserJoinedMatch {
  matchId: string;
  matchCode?: string;
  title: string;
  gameMode: GameMode;
  entryFee: number;
  prizePool: number;
  scheduledAt: string;
  joinedAt?: Timestamp;
}

export interface DepositRequest {
  id: string;
  userId: string;
  userName: string;
  method: string;
  mode: PaymentMode;
  amount: number;
  trxId: string;
  senderNumber?: string;
  screenshotUrl?: string;
  gatewayInvoiceId?: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote?: string;
  reviewedBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WithdrawalRequest {
  id: string;
  userId: string;
  userName: string;
  method: string;
  accountNumber: string;
  amount: number;
  status: 'pending' | 'paid' | 'rejected';
  adminNote?: string;
  reviewedBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type TransactionType =
  | 'deposit'
  | 'withdraw'
  | 'withdraw_refund'
  | 'match_entry'
  | 'match_win'
  | 'admin_credit'
  | 'admin_debit';

export interface WalletTransaction {
  id: string;
  userId: string;
  type: TransactionType;
  walletBucket: 'deposit' | 'winning' | 'mixed';
  amount: number;
  balanceAfter: number;
  description: string;
  referenceId?: string;
  createdAt?: Timestamp;
}

export interface UserNotification {
  id: string;
  userId: string;
  title: string;
  titleBn?: string;
  message: string;
  messageBn?: string;
  type: 'info' | 'wallet' | 'match' | 'win';
  read: boolean;
  createdAt?: Timestamp;
}

export interface AuditLog {
  id: string;
  adminId: string;
  adminEmail: string;
  action: string;
  targetType: 'user' | 'match' | 'deposit' | 'withdrawal' | 'settings';
  targetId: string;
  details: string;
  createdAt?: Timestamp;
}

export const FIELD_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]{1,128}$/,
  TRX_PATTERN: /^[a-zA-Z0-9_-]{4,64}$/,
  DISPLAY_NAME_MAX: 60,
  LUDO_USERNAME_MAX: 40,
  TITLE_MAX: 100,
  RULES_MAX: 1000,
  NOTE_MAX: 200,
  ANNOUNCEMENT_MAX: 300,
  SCREENSHOT_DATA_URL_MAX: 195000,
  SITE_IMAGE_MAX: 150000,
  SITE_IMAGE_DATA_URL_MAX: 120000,
} as const;
