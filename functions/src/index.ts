import * as crypto from 'crypto';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';

initializeApp();
const db = getFirestore();

const rateLimitCache = new Map<string, number[]>();

function assertRateLimit(uid: string, action: string, maxPerMinute: number): void {
  const key = `${uid}:${action}`;
  const now = Date.now();
  const windowStart = now - 60_000;
  const recent = (rateLimitCache.get(key) || []).filter((ts) => ts > windowStart);
  if (recent.length >= maxPerMinute) {
    throw new HttpsError('resource-exhausted', 'Rate limit exceeded. Please wait a minute.');
  }
  recent.push(now);
  rateLimitCache.set(key, recent);
}

async function assertAdmin(uid: string, email?: string, emailVerified?: boolean): Promise<void> {
  const adminSnap = await db.collection('admins').doc(uid).get();
  if (adminSnap.exists) return;
  const userSnap = await db.collection('users').doc(uid).get();
  if (userSnap.exists && userSnap.data()?.role === 'admin') return;
  if (email && emailVerified && email === process.env.BOOTSTRAP_ADMIN_EMAIL) return;
  throw new HttpsError('permission-denied', 'Admin privileges required.');
}

function timingSafeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Atomic tournament join via Cloud Function
 */
export const joinTournament = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required.');
  const uid = request.auth.uid;
  assertRateLimit(uid, 'joinTournament', 10);

  const matchId = String(request.data?.matchId || '').trim();
  const ludoUsername = String(request.data?.ludoUsername || '').trim().slice(0, 40);
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(matchId) || !ludoUsername) {
    throw new HttpsError('invalid-argument', 'Valid matchId and ludoUsername are required.');
  }

  return await db.runTransaction(async (tx) => {
    const userRef = db.collection('users').doc(uid);
    const matchRef = db.collection('matches').doc(matchId);
    const playerRef = matchRef.collection('players').doc(uid);

    const [userSnap, matchSnap, playerSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(matchRef),
      tx.get(playerRef),
    ]);

    if (!userSnap.exists) throw new HttpsError('not-found', 'User profile not found.');
    if (!matchSnap.exists) throw new HttpsError('not-found', 'Match not found.');
    if (playerSnap.exists) throw new HttpsError('already-exists', 'Already joined this match.');

    const user = userSnap.data()!;
    const match = matchSnap.data()!;

    if (user.isBanned) throw new HttpsError('permission-denied', 'Account is suspended.');
    if (match.status !== 'upcoming') throw new HttpsError('failed-precondition', 'Match is not open.');
    if (match.joinedCount >= match.maxSlots) throw new HttpsError('failed-precondition', 'Match is full.');

    const entryFee = Number(match.entryFee || 0);
    let depositBal = Number(user.depositBalance || 0);
    let winningBal = Number(user.winningBalance || 0);

    if (depositBal + winningBal < entryFee) {
      throw new HttpsError('failed-precondition', 'Insufficient wallet balance.');
    }

    const fromDeposit = Math.min(depositBal, entryFee);
    const fromWinning = entryFee - fromDeposit;
    depositBal -= fromDeposit;
    winningBal -= fromWinning;

    const txId = `tx_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const notifId = `notif_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    tx.update(userRef, {
      depositBalance: depositBal,
      winningBalance: winningBal,
      matchesPlayed: FieldValue.increment(1),
      lastTxId: txId,
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.update(matchRef, {
      joinedCount: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(playerRef, {
      uid,
      displayName: user.displayName,
      ludoUsername,
      slotNumber: Number(match.joinedCount) + 1,
      resultStatus: 'none',
      isWinner: false,
      prizeAwarded: 0,
      joinedAt: FieldValue.serverTimestamp(),
    });

    tx.set(userRef.collection('joinedMatches').doc(matchId), {
      matchId,
      title: match.title,
      gameMode: match.gameMode,
      entryFee,
      prizePool: match.prizePool,
      scheduledAt: match.scheduledAt,
      joinedAt: FieldValue.serverTimestamp(),
    });

    if (entryFee > 0) {
      tx.set(db.collection('transactions').doc(txId), {
        id: txId,
        userId: uid,
        type: 'match_entry',
        walletBucket: fromWinning > 0 && fromDeposit > 0 ? 'mixed' : fromDeposit > 0 ? 'deposit' : 'winning',
        amount: entryFee,
        balanceAfter: depositBal + winningBal,
        description: `Joined tournament: ${match.title}`,
        referenceId: matchId,
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    tx.set(db.collection('notifications').doc(notifId), {
      id: notifId,
      userId: uid,
      title: 'Match Joined',
      message: `You joined ${match.title}. Check My Matches before start time for the room code.`,
      type: 'match',
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });

    return { ok: true, slotNumber: Number(match.joinedCount) + 1 };
  });
});

/**
 * Automatic Payment Gateway Initiation (Custom Self-Hosted Gateway App)
 * API keys and URLs are read ONLY from process.env inside Cloud Functions.
 */
export const initiateGatewayPayment = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required.');
  const uid = request.auth.uid;
  assertRateLimit(uid, 'initiateGatewayPayment', 6);

  const amount = Number(request.data?.amount);
  const settingsSnap = await db.collection('settings').doc('platform').get();
  const settings = settingsSnap.data() || {};
  const minDep = Number(settings.minDeposit || 20);
  const maxDep = Number(settings.maxDeposit || 25000);

  if (!Number.isFinite(amount) || amount < minDep || amount > maxDep) {
    throw new HttpsError('invalid-argument', `Amount must be between ${minDep} and ${maxDep}.`);
  }

  const provider = 'custom_gateway';
  const invoiceId = `INV_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  await db.collection('gatewayInvoices').doc(invoiceId).set({
    invoiceId,
    userId: uid,
    provider,
    amount,
    status: 'pending',
    createdAt: FieldValue.serverTimestamp(),
  });

  const gatewayUrl = process.env.PAYPULSE_BASE_URL || process.env.CUSTOM_GATEWAY_URL;
  const gatewayKey = process.env.PAYPULSE_API_KEY || process.env.CUSTOM_GATEWAY_API_KEY;
  const paymentMethod = String(request.data?.paymentMethod || 'BKASH').toUpperCase();

  if (gatewayUrl && gatewayKey) {
    let parsedBase: URL;
    try {
      parsedBase = new URL(gatewayUrl.trim());
      const host = parsedBase.hostname.toLowerCase().replace(/^\[|\]$/g, '');
      const isPrivate =
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '0.0.0.0' ||
        host === '::1' ||
        host === '169.254.169.254' ||
        host.endsWith('.local') ||
        host.endsWith('.internal') ||
        /^10\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host);
      if (parsedBase.protocol !== 'https:' || isPrivate || parsedBase.username || parsedBase.password) {
        throw new Error('PAYPULSE_BASE_URL must be a public HTTPS endpoint.');
      }
    } catch (err) {
      throw new HttpsError(
        'failed-precondition',
        err instanceof Error ? err.message : 'Invalid PAYPULSE_BASE_URL configuration.'
      );
    }

    const cleanPath = parsedBase.pathname.replace(/\/+$/, '');
    const suffixes = cleanPath.endsWith('/api')
      ? ['/checkout', '/v1/invoices', '/invoices', '/v1/checkout', '/payments/checkout']
      : ['/checkout', '/api/checkout', '/v1/invoices', '/api/v1/invoices', '/invoices', '/api/invoices'];

    const candidates = Array.from(
      new Set([
        ...(process.env.CUSTOM_GATEWAY_CHECKOUT_PATH
          ? [`${parsedBase.origin}${cleanPath}${process.env.CUSTOM_GATEWAY_CHECKOUT_PATH.startsWith('/') ? '' : '/'}${process.env.CUSTOM_GATEWAY_CHECKOUT_PATH}`]
          : []),
        ...suffixes.map((s) => `${parsedBase.origin}${cleanPath}${s}`),
        ...(cleanPath ? [`${parsedBase.origin}${cleanPath}`] : []),
      ])
    );

    const customerName = request.auth.token.name || 'LudoArena Player';
    const customerEmail = request.auth.token.email || 'player@ludoarena.app';
    const bodyStr = JSON.stringify({
      invoice_id: invoiceId,
      amount,
      currency: 'BDT',
      payment_method: paymentMethod,
      customer: {
        id: uid,
        name: customerName,
        email: customerEmail,
      },
      redirect_url: `${process.env.APP_URL}/wallet?invoice=${invoiceId}`,
      cancel_url: `${process.env.APP_URL}/wallet?cancelled=1`,
      webhook_url: `${process.env.FUNCTIONS_BASE_URL}/paymentWebhook`,
      metadata: { invoice_id: invoiceId, userId: uid, user_id: uid, paymentMethod },
    });

    for (const targetUrl of candidates) {
      const resp = await fetch(targetUrl, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gatewayKey}`,
          'x-api-key': gatewayKey,
        },
        body: bodyStr,
      });

      const rawText = await resp.text();
      if (rawText.trimStart().startsWith('<')) continue;
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        continue;
      }

      const nested =
        payload.data && typeof payload.data === 'object'
          ? (payload.data as Record<string, unknown>)
          : undefined;
      const urlCandidate =
        payload.payment_url ||
        payload.checkout_url ||
        payload.url ||
        nested?.payment_url ||
        nested?.checkout_url;

      if (resp.ok && typeof urlCandidate === 'string' && urlCandidate.startsWith('https://')) {
        return { invoiceId, provider, paymentUrl: urlCandidate };
      }
      if (resp.status === 401 || resp.status === 403) {
        throw new HttpsError('permission-denied', 'Custom gateway rejected API credentials.');
      }
    }

    throw new HttpsError(
      'failed-precondition',
      'Custom gateway returned HTML or no valid JSON payment URL. Check CUSTOM_GATEWAY_URL.'
    );
  }

  return { invoiceId, provider, paymentUrl: null, mode: 'sandbox' };
});

/**
 * Custom Payment Gateway Webhook (Auto-approves deposit and credits user Deposit Balance atomically)
 */
export const paymentWebhook = onRequest(async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).send('Method Not Allowed');
    return;
  }

  const hmacHeader = String(req.headers['x-webhook-signature'] || '');
  const hmacSecret = process.env.PAYMENT_WEBHOOK_SECRET || '';
  const expectedHmac = hmacSecret
    ? crypto.createHmac('sha256', hmacSecret).update(JSON.stringify(req.body)).digest('hex')
    : '';
  const isHmacValid = hmacSecret && hmacHeader && timingSafeEqual(hmacHeader, expectedHmac);

  if (!isHmacValid) {
    res.status(401).json({ error: 'Invalid webhook HMAC signature.' });
    return;
  }

  const invoiceId = String(req.body?.invoice_id || req.body?.metadata?.invoice_id || '');
  const rawTrxId = String(req.body?.transaction_id || invoiceId)
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 64);

  if (!invoiceId || req.body?.status !== 'COMPLETED') {
    res.status(200).json({ ignored: true });
    return;
  }

  await db.runTransaction(async (tx) => {
    const invRef = db.collection('gatewayInvoices').doc(invoiceId);
    const invSnap = await tx.get(invRef);
    if (!invSnap.exists || invSnap.data()?.status === 'completed') return;

    const trxRef = db.collection('trxIds').doc(rawTrxId);
    const trxSnap = await tx.get(trxRef);
    if (trxSnap.exists) return;

    const inv = invSnap.data()!;
    const uid = String(inv.userId);
    const amount = Number(inv.amount);
    const userRef = db.collection('users').doc(uid);
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) return;

    const newDeposit = Number(userSnap.data()?.depositBalance || 0) + amount;
    const totalAfter = newDeposit + Number(userSnap.data()?.winningBalance || 0);
    const depId = `dep_${Date.now()}`;
    const txId = `tx_${Date.now()}`;

    tx.update(invRef, { status: 'completed', trxId: rawTrxId, updatedAt: FieldValue.serverTimestamp() });
    tx.set(trxRef, { trxId: rawTrxId, userId: uid, depositId: depId, createdAt: FieldValue.serverTimestamp() });
    tx.set(db.collection('deposits').doc(depId), {
      id: depId,
      userId: uid,
      userName: userSnap.data()?.displayName || 'Player',
      method: inv.provider,
      mode: 'automatic',
      amount,
      trxId: rawTrxId,
      gatewayInvoiceId: invoiceId,
      status: 'approved',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.update(userRef, {
      depositBalance: newDeposit,
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.set(db.collection('transactions').doc(txId), {
      id: txId,
      userId: uid,
      type: 'deposit',
      walletBucket: 'deposit',
      amount,
      balanceAfter: totalAfter,
      description: `Automatic ${inv.provider} deposit (${rawTrxId})`,
      referenceId: depId,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  res.status(200).json({ ok: true });
});

/**
 * Admin Action: Declare Match Winners and Credit Winning Balance Atomically
 */
export const adminDeclareWinners = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required.');
  await assertAdmin(request.auth.uid, request.auth.token.email, request.auth.token.email_verified);

  const matchId = String(request.data?.matchId || '');
  const payouts = (request.data?.payouts || []) as Array<{ uid: string; prize: number }>;
  if (!matchId || !Array.isArray(payouts) || payouts.length === 0) {
    throw new HttpsError('invalid-argument', 'matchId and winner payouts are required.');
  }

  await db.runTransaction(async (tx) => {
    const matchRef = db.collection('matches').doc(matchId);
    const matchSnap = await tx.get(matchRef);
    if (!matchSnap.exists) throw new HttpsError('not-found', 'Match not found.');

    const winnerIds: string[] = [];
    const winnerNames: string[] = [];

    for (const p of payouts) {
      const userRef = db.collection('users').doc(p.uid);
      const playerRef = matchRef.collection('players').doc(p.uid);
      const [userSnap, playerSnap] = await Promise.all([tx.get(userRef), tx.get(playerRef)]);
      if (!userSnap.exists || !playerSnap.exists) continue;

      const prize = Number(p.prize);
      const newWinBal = Number(userSnap.data()?.winningBalance || 0) + prize;
      const totalAfter = Number(userSnap.data()?.depositBalance || 0) + newWinBal;

      tx.update(userRef, {
        winningBalance: newWinBal,
        matchesWon: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(playerRef, {
        isWinner: true,
        prizeAwarded: prize,
        resultStatus: 'verified',
      });

      const txId = `tx_${Date.now()}_${p.uid.slice(0, 6)}`;
      tx.set(db.collection('transactions').doc(txId), {
        id: txId,
        userId: p.uid,
        type: 'match_win',
        walletBucket: 'winning',
        amount: prize,
        balanceAfter: totalAfter,
        description: `Tournament prize won: ${matchSnap.data()?.title}`,
        referenceId: matchId,
        createdAt: FieldValue.serverTimestamp(),
      });

      winnerIds.push(p.uid);
      winnerNames.push(String(userSnap.data()?.displayName || 'Winner'));
    }

    tx.update(matchRef, {
      status: 'completed',
      winnerIds,
      winnerNames,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return { ok: true };
});
