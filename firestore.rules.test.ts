/**
 * Payload-First Security Rule Verification Spec (Dirty Dozen Test Matrix)
 * Intended for execution with @firebase/rules-unit-testing against the Firebase Emulator Suite.
 */

export interface SecurityTestCase {
  id: string;
  title: string;
  actor: 'userA' | 'userB' | 'unverifiedAdminSpoof' | 'unauthenticated';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  {
    id: 'DD-01',
    title: 'Reject self-assigned admin role and starting balance on signup',
    actor: 'userA',
    operation: 'create',
    path: 'users/userA',
    payload: {
      uid: 'userA',
      displayName: 'Attacker',
      role: 'admin',
      depositBalance: 5000,
      winningBalance: 0,
      matchesPlayed: 0,
      matchesWon: 0,
      isBanned: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    title: 'Reject client-side wallet balance increase on profile update',
    actor: 'userA',
    operation: 'update',
    path: 'users/userA',
    payload: {
      depositBalance: 99999,
      winningBalance: 50000,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    title: 'Reject shadow ghost field injection on deposit creation',
    actor: 'userA',
    operation: 'create',
    path: 'deposits/dep1',
    payload: {
      id: 'dep1',
      userId: 'userA',
      userName: 'Player A',
      method: 'bKash',
      mode: 'manual',
      amount: 500,
      trxId: 'TRX12345',
      status: 'pending',
      ghostAdminOverride: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    title: 'Reject email-spoofed admin with email_verified=false',
    actor: 'unverifiedAdminSpoof',
    operation: 'list',
    path: 'auditLogs',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    title: 'Reject overwriting or deleting an existing TrxID lock',
    actor: 'userA',
    operation: 'delete',
    path: 'trxIds/TRX12345',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    title: 'Reject client creating an already-approved deposit',
    actor: 'userA',
    operation: 'create',
    path: 'deposits/dep2',
    payload: {
      id: 'dep2',
      userId: 'userA',
      userName: 'Player A',
      method: 'bKash',
      mode: 'manual',
      amount: 500,
      trxId: 'TRX54321',
      status: 'approved',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    title: 'Reject withdrawal creation with paid status from client',
    actor: 'userA',
    operation: 'create',
    path: 'withdrawals/wd1',
    payload: {
      id: 'wd1',
      userId: 'userA',
      userName: 'Player A',
      method: 'Nagad',
      accountNumber: '01700000000',
      amount: 300,
      status: 'paid',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    title: 'Reject non-joined user reading private match room code',
    actor: 'userB',
    operation: 'get',
    path: 'matches/match1/secret/room',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    title: 'Reject player joining paid match without atomic transaction debit',
    actor: 'userA',
    operation: 'create',
    path: 'matches/paidMatch1/players/userA',
    payload: {
      uid: 'userA',
      displayName: 'Player A',
      ludoUsername: 'KingA',
      slotNumber: 1,
      resultStatus: 'none',
      isWinner: false,
      prizeAwarded: 0,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    title: 'Reject non-admin listing all user profiles (PII isolation)',
    actor: 'userA',
    operation: 'list',
    path: 'users',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    title: 'Reject updating or deleting immutable wallet transaction ledger',
    actor: 'userA',
    operation: 'update',
    path: 'transactions/tx1',
    payload: { amount: 99999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    title: 'Reject oversized document ID (resource poisoning)',
    actor: 'userA',
    operation: 'get',
    path: `users/${'a'.repeat(300)}`,
    expected: 'PERMISSION_DENIED',
  },
];
