import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const PRIMARY_ADMIN_EMAIL = (process.env.BOOTSTRAP_ADMIN_EMAIL || 'tttsg4498@gmail.com').toLowerCase();

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

let firebaseConfig: FirebaseAppletConfig = {};
try {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseAppletConfig;
  }
} catch {
  firebaseConfig = {};
}

const isFirebaseConfigured =
  Boolean(firebaseConfig.projectId) && firebaseConfig.projectId !== 'remixed-project-id';

let firebaseAdminDb: Firestore | null = null;

if (isFirebaseConfigured) {
  if (!getApps().length) {
    initializeApp({ projectId: firebaseConfig.projectId });
  }
  try {
    firebaseAdminDb = firebaseConfig.firestoreDatabaseId
      ? getFirestore(getApp(), firebaseConfig.firestoreDatabaseId)
      : getFirestore(getApp());
  } catch {
    firebaseAdminDb = null;
  }
}

const SANDBOX_RECEIPT_KEY =
  process.env.PAYMENT_WEBHOOK_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

type PayPulseMethod = 'BKASH' | 'NAGAD' | 'ROCKET';

interface GatewaySession {
  invoiceId: string;
  userId: string;
  userName?: string;
  provider: 'custom_gateway';
  paymentMethod: PayPulseMethod;
  amount: number;
  status: 'pending' | 'paid' | 'failed';
  gatewayStatus?: string;
  trxId: string;
  mode: 'live' | 'sandbox';
  autoCredited?: boolean;
  createdAt: number;
  verifiedSignature?: string;
}

const gatewaySessions = new Map<string, GatewaySession>();

function cleanEnvSecret(raw: string | undefined): string {
  let val = (raw || '').trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function getPayPulseConfig() {
  const baseUrl = cleanEnvSecret(process.env.PAYPULSE_BASE_URL || process.env.CUSTOM_GATEWAY_URL);
  const apiKey = cleanEnvSecret(process.env.PAYPULSE_API_KEY || process.env.CUSTOM_GATEWAY_API_KEY)
    .replace(/^Bearer\s+/i, '')
    .trim();
  const webhookSecret = cleanEnvSecret(process.env.PAYMENT_WEBHOOK_SECRET);
  const checkoutPath = cleanEnvSecret(process.env.CUSTOM_GATEWAY_CHECKOUT_PATH) || '/checkout';
  return { baseUrl, apiKey, webhookSecret, checkoutPath };
}

function normalizePayPulseMethod(raw: unknown): PayPulseMethod {
  const upper = String(raw || 'BKASH').trim().toUpperCase();
  if (upper.includes('NAGAD')) return 'NAGAD';
  if (upper.includes('ROCKET')) return 'ROCKET';
  return 'BKASH';
}

function formatMethodDisplayName(method: string): string {
  const upper = method.toUpperCase();
  if (upper.includes('NAGAD')) return 'Nagad (PayPulse)';
  if (upper.includes('ROCKET')) return 'Rocket (PayPulse)';
  if (upper.includes('BKASH')) return 'bKash (PayPulse)';
  return 'PayPulse Gateway';
}

function sanitizeFirestoreId(raw: string, prefix = ''): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_');
  const combined = prefix ? `${prefix}${clean}` : clean;
  return combined.slice(0, 120) || `${prefix}${Date.now()}`;
}

function sanitizeTrxId(raw: string, fallback: string): string {
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 64);
  if (clean.length >= 4) return clean;
  const fb = fallback.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 64);
  return fb.length >= 4 ? fb : `PP_${Date.now()}`;
}

function signInvoiceReceipt(invoiceId: string, userId: string, amount: number, trxId: string): string {
  return crypto
    .createHmac('sha256', SANDBOX_RECEIPT_KEY)
    .update(`${invoiceId}:${userId}:${amount}:${trxId}`)
    .digest('hex');
}

function verifyHexHmacSignature(signatureHeader: string, secret: string, rawBody: Buffer): boolean {
  const cleanSig = signatureHeader.trim().toLowerCase().replace(/^sha256=/, '');
  if (!/^[0-9a-f]{64}$/.test(cleanSig)) return false;
  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  if (cleanSig.length !== expectedHex.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(cleanSig, 'hex'), Buffer.from(expectedHex, 'hex'));
  } catch {
    return false;
  }
}

interface AuthenticatedRequest extends Request {
  authUser?: {
    uid: string;
    email?: string;
    emailVerified?: boolean;
  };
  rawBody?: Buffer;
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!isFirebaseConfigured) {
    res.status(503).json({ error: 'Firebase project is not provisioned.' });
    return;
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const decoded = await getAuth(getApp()).verifyIdToken(token);
    req.authUser = {
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: decoded.email_verified,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
  }
}

async function requireFirebaseAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const user = req.authUser;
  if (!user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  if (user.email && user.email.toLowerCase() === PRIMARY_ADMIN_EMAIL && user.emailVerified) {
    next();
    return;
  }

  if (firebaseAdminDb) {
    try {
      const [adminSnap, userSnap] = await Promise.all([
        firebaseAdminDb.collection('admins').doc(user.uid).get(),
        firebaseAdminDb.collection('users').doc(user.uid).get(),
      ]);
      if (adminSnap.exists || (userSnap.exists && userSnap.data()?.role === 'admin')) {
        next();
        return;
      }
    } catch {
      // Admin SDK DB check failed (e.g. missing local ADC)
    }
  }

  res.status(403).json({ error: 'Admin privileges required.' });
}

interface CreditResult {
  credited: boolean;
  alreadyCredited: boolean;
  depositId?: string;
  error?: string;
}

async function creditPayPulseDepositOnce(params: {
  invoiceId: string;
  userId: string;
  userName?: string;
  amount: number;
  trxId: string;
  method: string;
  source: 'webhook' | 'status_poll' | 'admin_manual_review';
  reviewedBy?: string;
}): Promise<CreditResult> {
  if (!firebaseAdminDb) {
    return { credited: false, alreadyCredited: false, error: 'Admin Firestore unavailable' };
  }

  const safeInvoiceId = sanitizeFirestoreId(params.invoiceId);
  const depositId = sanitizeFirestoreId(params.invoiceId, 'pp_');
  const normalizedTrx = sanitizeTrxId(params.trxId, params.invoiceId);
  const amount = Number(params.amount);

  if (!params.userId || !Number.isFinite(amount) || amount <= 0) {
    return { credited: false, alreadyCredited: false, error: 'Missing valid userId or amount' };
  }

  const methodLabel = formatMethodDisplayName(params.method).slice(0, 40);
  const adminNote =
    params.source === 'admin_manual_review'
      ? 'Approved via PayPulse Manual Review'
      : 'Auto-verified via PayPulse Gateway';
  const reviewer = (params.reviewedBy || `paypulse_${params.source}`).slice(0, 128);

  try {
    const result = await firebaseAdminDb.runTransaction<CreditResult>(async (tx) => {
      const depRef = firebaseAdminDb!.collection('deposits').doc(depositId);
      const trxRef = firebaseAdminDb!.collection('trxIds').doc(normalizedTrx);
      const userRef = firebaseAdminDb!.collection('users').doc(params.userId);
      const invRef = firebaseAdminDb!.collection('gatewayInvoices').doc(safeInvoiceId);

      const [depSnap, trxSnap, userSnap] = await Promise.all([
        tx.get(depRef),
        tx.get(trxRef),
        tx.get(userRef),
      ]);

      if (depSnap.exists && depSnap.data()?.status === 'approved') {
        return { credited: true, alreadyCredited: true, depositId };
      }

      if (!userSnap.exists) {
        return { credited: false, alreadyCredited: false, error: 'User profile not found' };
      }

      const existingTrxData = trxSnap.exists ? trxSnap.data() : null;
      if (existingTrxData) {
        const linkedDepId = String(existingTrxData.depositId || '');
        if (linkedDepId && linkedDepId !== depositId) {
          const linkedDepSnap = await tx.get(firebaseAdminDb!.collection('deposits').doc(linkedDepId));
          const linkedData = linkedDepSnap.data();
          if (linkedData?.status === 'approved') {
            return { credited: true, alreadyCredited: true, depositId: linkedDepId };
          }
          if (
            linkedDepSnap.exists &&
            linkedData?.status === 'pending' &&
            linkedData?.userId === params.userId &&
            Number(linkedData?.amount) === amount
          ) {
            const user = userSnap.data()!;
            const newDeposit = Number(user.depositBalance || 0) + amount;
            const totalAfter = newDeposit + Number(user.winningBalance || 0);
            const txId = sanitizeFirestoreId(params.invoiceId, 'tx_pp_');
            const notifId = sanitizeFirestoreId(params.invoiceId, 'notif_pp_');

            tx.update(linkedDepSnap.ref, {
              status: 'approved',
              method: methodLabel,
              adminNote,
              reviewedBy: reviewer,
              gatewayInvoiceId: params.invoiceId.slice(0, 128),
              updatedAt: FieldValue.serverTimestamp(),
            });
            tx.update(userRef, {
              depositBalance: newDeposit,
              updatedAt: FieldValue.serverTimestamp(),
            });
            tx.set(firebaseAdminDb!.collection('transactions').doc(txId), {
              id: txId,
              userId: params.userId,
              type: 'deposit',
              walletBucket: 'deposit',
              amount,
              balanceAfter: totalAfter,
              description: `PayPulse auto deposit via ${methodLabel} (${normalizedTrx})`.slice(0, 200),
              referenceId: linkedDepId,
              createdAt: FieldValue.serverTimestamp(),
            });
            tx.set(firebaseAdminDb!.collection('notifications').doc(notifId), {
              id: notifId,
              userId: params.userId,
              title: 'Deposit Credited',
              titleBn: 'ডিপোজিট যুক্ত হয়েছে',
              message: `৳${amount} added to your Deposit Balance via ${methodLabel} (${normalizedTrx}).`,
              messageBn: `${methodLabel}-এর মাধ্যমে আপনার ডিপোজিট ব্যালেন্সে ৳${amount} যুক্ত হয়েছে (${normalizedTrx})।`,
              type: 'wallet',
              read: false,
              createdAt: FieldValue.serverTimestamp(),
            });
            tx.set(
              invRef,
              {
                invoiceId: params.invoiceId,
                userId: params.userId,
                status: 'completed',
                trxId: normalizedTrx,
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
            return { credited: true, alreadyCredited: false, depositId: linkedDepId };
          }
          return {
            credited: false,
            alreadyCredited: false,
            error: 'Transaction ID already used on another deposit',
          };
        }
      }

      const user = userSnap.data()!;
      const userName = String(params.userName || user.displayName || 'Player').slice(0, 60) || 'Player';
      const newDeposit = Number(user.depositBalance || 0) + amount;
      const totalAfter = newDeposit + Number(user.winningBalance || 0);
      const txId = sanitizeFirestoreId(params.invoiceId, 'tx_pp_');
      const notifId = sanitizeFirestoreId(params.invoiceId, 'notif_pp_');

      if (!trxSnap.exists) {
        tx.set(trxRef, {
          trxId: normalizedTrx,
          userId: params.userId,
          depositId,
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      tx.set(depRef, {
        id: depositId,
        userId: params.userId,
        userName,
        method: methodLabel,
        mode: 'automatic',
        amount,
        trxId: normalizedTrx,
        gatewayInvoiceId: params.invoiceId.slice(0, 128),
        status: 'approved',
        adminNote,
        reviewedBy: reviewer,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.update(userRef, {
        depositBalance: newDeposit,
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.set(firebaseAdminDb!.collection('transactions').doc(txId), {
        id: txId,
        userId: params.userId,
        type: 'deposit',
        walletBucket: 'deposit',
        amount,
        balanceAfter: totalAfter,
        description: `PayPulse auto deposit via ${methodLabel} (${normalizedTrx})`.slice(0, 200),
        referenceId: depositId,
        createdAt: FieldValue.serverTimestamp(),
      });

      tx.set(firebaseAdminDb!.collection('notifications').doc(notifId), {
        id: notifId,
        userId: params.userId,
        title: 'Deposit Credited',
        titleBn: 'ডিপোজিট যুক্ত হয়েছে',
        message: `৳${amount} added to your Deposit Balance via ${methodLabel} (${normalizedTrx}).`,
        messageBn: `${methodLabel}-এর মাধ্যমে আপনার ডিপোজিট ব্যালেন্সে ৳${amount} যুক্ত হয়েছে (${normalizedTrx})।`,
        type: 'wallet',
        read: false,
        createdAt: FieldValue.serverTimestamp(),
      });

      tx.set(
        invRef,
        {
          invoiceId: params.invoiceId,
          userId: params.userId,
          userName,
          paymentMethod: params.method,
          amount,
          trxId: normalizedTrx,
          status: 'completed',
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return { credited: true, alreadyCredited: false, depositId };
    });

    return result;
  } catch (err) {
    return {
      credited: false,
      alreadyCredited: false,
      error: err instanceof Error ? err.message : 'Admin transaction failed',
    };
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as AuthenticatedRequest).rawBody = buf;
      },
    })
  );

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again shortly.' },
  });

  const paymentInitiateLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 12,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Rate limit exceeded for payment initiation.' },
  });

  app.use('/api', apiLimiter);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  const resolveAppUrl = (req: Request): string => {
    const envUrl = process.env.APP_URL?.trim();
    if (envUrl && envUrl !== 'MY_APP_URL') {
      try {
        const parsed = new URL(envUrl);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          return parsed.origin;
        }
      } catch {
        // ignore invalid APP_URL
      }
    }
    const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || '')
      .split(',')[0]
      .trim();
    if (/^[a-zA-Z0-9.-]+(:\d+)?$/.test(rawHost)) {
      const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
      const proto = forwardedProto === 'https' || req.protocol === 'https' ? 'https' : 'http';
      return `${proto}://${rawHost}`;
    }
    return `http://localhost:${PORT}`;
  };

  const validatePublicHttpsUrl = (rawUrl: string): URL => {
    const parsed = new URL(rawUrl.trim());
    if (parsed.username || parsed.password) {
      throw new Error('Gateway URL must not contain embedded credentials.');
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    const isPrivateHost =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^fe80:/i.test(host) ||
      /^f[cd][0-9a-f]{2}:/i.test(host) ||
      /^10\./.test(host) ||
      /^127\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host);

    if (parsed.protocol !== 'https:' || isPrivateHost) {
      throw new Error('PayPulse Base URL must be a public HTTPS endpoint.');
    }
    return parsed;
  };

  const buildPayPulseOrigin = (parsedBase: URL): string => {
    const cleanPath = parsedBase.pathname.replace(/\/+$/, '');
    if (!cleanPath || cleanPath === '/checkout' || cleanPath === '/api') {
      return parsedBase.origin;
    }
    return `${parsedBase.origin}${cleanPath}`;
  };

  const buildGatewayCandidateUrls = (parsedBase: URL, explicitCheckoutPath?: string): string[] => {
    const cleanPath = parsedBase.pathname.replace(/\/+$/, '');
    const origin = parsedBase.origin;
    const candidates: string[] = [];
    const addCandidate = (pathSuffix: string) => {
      const normalized = pathSuffix.startsWith('/') ? pathSuffix : `/${pathSuffix}`;
      const full = `${origin}${normalized === '/' ? '' : normalized}`;
      if (!candidates.includes(full)) candidates.push(full);
    };

    if (explicitCheckoutPath && explicitCheckoutPath.trim()) {
      const exp = explicitCheckoutPath.trim().startsWith('/')
        ? explicitCheckoutPath.trim()
        : `/${explicitCheckoutPath.trim()}`;
      if (cleanPath.endsWith('/api') && exp.startsWith('/api/')) {
        addCandidate(`${cleanPath}${exp.slice(4)}`);
      } else if (cleanPath && cleanPath.endsWith(exp)) {
        addCandidate(cleanPath);
      } else {
        addCandidate(`${cleanPath}${exp}`);
      }
    }

    const looksLikeFullEndpoint = /\/(checkout|invoices?|create|create-invoice|pay|initiate|session)$/i.test(
      cleanPath
    );
    if (looksLikeFullEndpoint) {
      addCandidate(cleanPath);
    }

    const suffixes = cleanPath.endsWith('/api')
      ? ['/checkout', '/v1/invoices', '/invoices', '/v1/checkout', '/merchant/invoices']
      : ['/checkout', '/api/checkout', '/v1/invoices', '/api/v1/invoices', '/invoices', '/api/invoices'];

    for (const s of suffixes) {
      addCandidate(`${cleanPath}${s}`);
    }

    if (cleanPath) {
      addCandidate(cleanPath);
    }

    return candidates;
  };

  const extractGatewayPaymentUrl = (payload: Record<string, unknown>): string | undefined => {
    const nestedData =
      payload.data && typeof payload.data === 'object'
        ? (payload.data as Record<string, unknown>)
        : undefined;
    const nestedInvoice =
      payload.invoice && typeof payload.invoice === 'object'
        ? (payload.invoice as Record<string, unknown>)
        : undefined;

    const candidates = [
      payload.payment_url,
      payload.paymentUrl,
      payload.checkout_url,
      payload.checkoutUrl,
      payload.invoice_url,
      payload.invoiceUrl,
      payload.redirect_url,
      payload.redirectUrl,
      payload.url,
      nestedData?.payment_url,
      nestedData?.paymentUrl,
      nestedData?.checkout_url,
      nestedData?.checkoutUrl,
      nestedData?.invoice_url,
      nestedData?.url,
      nestedInvoice?.payment_url,
      nestedInvoice?.checkout_url,
      nestedInvoice?.url,
    ];

    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.trim()) {
        try {
          const parsed = new URL(candidate.trim());
          if (parsed.protocol === 'https:') {
            return parsed.toString();
          }
        } catch {
          // ignore malformed payment URL
        }
      }
    }
    return undefined;
  };

  app.get('/api/payments/providers', async (req: Request, res: Response) => {
    const { baseUrl, apiKey, webhookSecret } = getPayPulseConfig();
    let validUrl = false;
    let parsedBase: URL | null = null;
    if (baseUrl) {
      try {
        parsedBase = validatePublicHttpsUrl(baseUrl);
        validUrl = true;
      } catch {
        validUrl = false;
      }
    }

    let health: { reachable: boolean; status?: number; latencyMs?: number; error?: string } | undefined;
    if (req.query.probe === '1' && parsedBase) {
      const origin = buildPayPulseOrigin(parsedBase);
      const started = Date.now();
      try {
        const probeResp = await fetch(`${origin}/api/v1/health`, {
          method: 'GET',
          signal: AbortSignal.timeout(6000),
          headers: { Accept: 'application/json' },
        });
        health = {
          reachable: probeResp.ok,
          status: probeResp.status,
          latencyMs: Date.now() - started,
        };
      } catch (err) {
        health = {
          reachable: false,
          latencyMs: Date.now() - started,
          error: err instanceof Error ? err.message : 'Health probe failed',
        };
      }
    }

    res.json({
      custom_gateway: {
        configured: Boolean(baseUrl && apiKey),
        validUrl,
        label: 'PayPulse Gateway (bKash / Nagad / Rocket)',
      },
      webhookSecretConfigured: Boolean(webhookSecret),
      health,
    });
  });

  app.post(
    '/api/payments/initiate',
    paymentInitiateLimiter,
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.authUser?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const body = req.body as {
        amount?: unknown;
        provider?: unknown;
        paymentMethod?: unknown;
        payment_method?: unknown;
        fullName?: unknown;
        email?: unknown;
        phone?: unknown;
      };

      const amount = Number(body.amount);
      const provider = 'custom_gateway' as const;
      const paymentMethod = normalizePayPulseMethod(body.paymentMethod || body.payment_method);

      if (!Number.isFinite(amount) || amount < 10 || amount > 100000) {
        res.status(400).json({ error: 'Amount must be between 10 and 100,000 BDT.' });
        return;
      }

      const invoiceId = `PP_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const trxId = `GW_${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
      const appUrl = resolveAppUrl(req);
      const customerName = String(body.fullName || 'LudoArena Player').trim().slice(0, 60) || 'Player';
      const customerEmail = String(body.email || req.authUser?.email || 'player@ludoarena.app');
      const customerPhone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 25) : '';

      const { baseUrl, apiKey, checkoutPath } = getPayPulseConfig();

      if (baseUrl && apiKey) {
        let parsedBase: URL;
        try {
          parsedBase = validatePublicHttpsUrl(baseUrl);
        } catch (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : 'Invalid PAYPULSE_BASE_URL configuration.',
          });
          return;
        }

        const requestPayload = JSON.stringify({
          invoice_id: invoiceId,
          amount,
          currency: 'BDT',
          payment_method: paymentMethod,
          app_name: 'LudoArena Pro',
          customer: {
            id: uid,
            name: customerName,
            email: customerEmail,
            ...(customerPhone ? { phone: customerPhone } : {}),
          },
          redirect_url: `${appUrl}/wallet?invoice=${invoiceId}`,
          cancel_url: `${appUrl}/wallet?cancelled=1`,
          webhook_url: `${appUrl}/api/webhooks/paypulse`,
          metadata: {
            invoice_id: invoiceId,
            userId: uid,
            user_id: uid,
            paymentMethod,
            purpose: 'wallet_deposit',
          },
        });

        const candidateUrls = buildGatewayCandidateUrls(parsedBase, checkoutPath);

        let lastFailure =
          'PayPulse server did not return a valid payment_url. Verify PAYPULSE_BASE_URL and PAYPULSE_API_KEY.';

        for (const targetUrl of candidateUrls) {
          try {
            const resp = await fetch(targetUrl, {
              method: 'POST',
              redirect: 'manual',
              signal: AbortSignal.timeout(12000),
              headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiKey}`,
                'x-api-key': apiKey,
              },
              body: requestPayload,
            });

            if (resp.status >= 300 && resp.status < 400) {
              lastFailure = `PayPulse endpoint returned redirect (${resp.status}) instead of JSON.`;
              continue;
            }

            const rawText = await resp.text();
            const trimmed = rawText.trimStart();
            const contentType = (resp.headers.get('content-type') || '').toLowerCase();

            if (trimmed.startsWith('<') || contentType.includes('text/html')) {
              lastFailure =
                'PayPulse returned an HTML page instead of JSON. Check PAYPULSE_BASE_URL points to the PayPulse server root.';
              continue;
            }

            let parsedJson: Record<string, unknown> | null = null;
            try {
              parsedJson = JSON.parse(rawText) as Record<string, unknown>;
            } catch {
              lastFailure = `PayPulse returned non-JSON response (HTTP ${resp.status}).`;
              continue;
            }

            const resolvedPaymentUrl = extractGatewayPaymentUrl(parsedJson);
            const remoteInvoiceId =
              typeof parsedJson.invoice_id === 'string' && parsedJson.invoice_id.trim()
                ? parsedJson.invoice_id.trim()
                : invoiceId;

            if (resp.ok && resolvedPaymentUrl) {
              gatewaySessions.set(remoteInvoiceId, {
                invoiceId: remoteInvoiceId,
                userId: uid,
                userName: customerName,
                provider,
                paymentMethod,
                amount,
                status: 'pending',
                gatewayStatus: 'CREATED',
                trxId,
                mode: 'live',
                createdAt: Date.now(),
              });

              if (firebaseAdminDb) {
                void firebaseAdminDb
                  .collection('gatewayInvoices')
                  .doc(sanitizeFirestoreId(remoteInvoiceId))
                  .set({
                    invoiceId: remoteInvoiceId,
                    userId: uid,
                    userName: customerName,
                    paymentMethod,
                    amount,
                    status: 'pending',
                    mode: 'live',
                    createdAt: FieldValue.serverTimestamp(),
                    updatedAt: FieldValue.serverTimestamp(),
                  })
                  .catch(() => {});
              }

              res.json({
                invoiceId: remoteInvoiceId,
                trxId,
                provider,
                paymentMethod,
                mode: 'live',
                paymentUrl: resolvedPaymentUrl,
              });
              return;
            }

            const remoteMessage =
              (typeof parsedJson.error === 'string' && parsedJson.error) ||
              (typeof parsedJson.message === 'string' && parsedJson.message) ||
              (typeof parsedJson.detail === 'string' && parsedJson.detail) ||
              '';

            if (resp.status === 404) {
              lastFailure = remoteMessage || 'Checkout endpoint not found (404).';
              continue;
            }

            if (resp.status === 401 || resp.status === 403 || resp.status === 400 || resp.status === 422) {
              res.status(resp.status).json({
                error:
                  remoteMessage ||
                  `PayPulse rejected the checkout request (HTTP ${resp.status}). Verify PAYPULSE_API_KEY.`,
              });
              return;
            }

            lastFailure =
              remoteMessage || `PayPulse response missing payment_url (HTTP ${resp.status}).`;
          } catch (err) {
            lastFailure =
              err instanceof Error ? `PayPulse connection failed: ${err.message}` : 'PayPulse connection failed.';
          }
        }

        res.status(502).json({ error: lastFailure });
        return;
      }

      // Sandbox checkout preview when PayPulse env credentials are not yet added
      gatewaySessions.set(invoiceId, {
        invoiceId,
        userId: uid,
        userName: customerName,
        provider,
        paymentMethod,
        amount,
        status: 'pending',
        gatewayStatus: 'SANDBOX',
        trxId,
        mode: 'sandbox',
        createdAt: Date.now(),
      });

      res.json({
        invoiceId,
        trxId,
        provider,
        paymentMethod,
        mode: 'sandbox',
        amount,
      });
    }
  );

  // PayPulse Signed Webhook Receiver (x-webhook-signature HMAC-SHA256 hex over rawBody)
  const handlePayPulseWebhook = async (req: Request, res: Response) => {
    if (req.params.provider && req.params.provider !== 'custom_gateway' && req.params.provider !== 'paypulse') {
      res.status(400).json({ ok: false, error: 'Unknown payment provider.' });
      return;
    }

    const { webhookSecret } = getPayPulseConfig();
    if (!webhookSecret) {
      res.status(503).json({ ok: false, error: 'PAYMENT_WEBHOOK_SECRET is not configured.' });
      return;
    }

    const signatureHeader = String(
      req.headers['x-webhook-signature'] || req.headers['x-paypulse-signature'] || ''
    );
    const rawBuf = (req as AuthenticatedRequest).rawBody || Buffer.from(JSON.stringify(req.body ?? {}));

    if (!verifyHexHmacSignature(signatureHeader, webhookSecret, rawBuf)) {
      res.status(401).json({ ok: false, error: 'INVALID_SIGNATURE' });
      return;
    }

    const payload = (req.body || {}) as {
      invoice_id?: string;
      invoiceId?: string;
      status?: string;
      amount?: number;
      transaction_id?: string;
      transactionId?: string;
      trxId?: string;
      payment_method?: string;
      customer?: { id?: string; name?: string };
      metadata?: {
        invoice_id?: string;
        userId?: string;
        user_id?: string;
        paymentMethod?: string;
      };
    };

    const invoiceId = String(
      payload.invoice_id || payload.invoiceId || payload.metadata?.invoice_id || ''
    ).trim();

    if (!invoiceId) {
      res.status(400).json({ ok: false, error: 'Missing invoice_id' });
      return;
    }

    let session = gatewaySessions.get(invoiceId);
    let storedUserId = session?.userId || payload.metadata?.userId || payload.metadata?.user_id || payload.customer?.id || '';
    let storedUserName = session?.userName || payload.customer?.name || 'Player';
    let storedAmount = Number(payload.amount || session?.amount || 0);
    let storedMethod = String(
      payload.payment_method || payload.metadata?.paymentMethod || session?.paymentMethod || 'BKASH'
    );

    if ((!storedUserId || !storedAmount) && firebaseAdminDb) {
      try {
        const invSnap = await firebaseAdminDb
          .collection('gatewayInvoices')
          .doc(sanitizeFirestoreId(invoiceId))
          .get();
        if (invSnap.exists) {
          const invData = invSnap.data()!;
          storedUserId = storedUserId || String(invData.userId || '');
          storedUserName = storedUserName || String(invData.userName || 'Player');
          storedAmount = storedAmount || Number(invData.amount || 0);
          storedMethod = storedMethod || String(invData.paymentMethod || 'BKASH');
        }
      } catch {
        // continue gracefully
      }
    }

    const normalizedStatus = String(payload.status || '').toUpperCase();
    const isCompleted =
      normalizedStatus === 'COMPLETED' ||
      normalizedStatus === 'PAID' ||
      normalizedStatus === 'VALID' ||
      normalizedStatus === 'SUCCESS';
    const isFailed =
      normalizedStatus === 'FAILED' ||
      normalizedStatus === 'EXPIRED' ||
      normalizedStatus === 'REJECTED' ||
      normalizedStatus === 'CANCELLED';

    if (isCompleted) {
      const finalTrxId = sanitizeTrxId(
        String(payload.transaction_id || payload.transactionId || payload.trxId || session?.trxId || invoiceId),
        invoiceId
      );

      let autoCredited = false;
      if (storedUserId && storedAmount > 0) {
        const creditRes = await creditPayPulseDepositOnce({
          invoiceId,
          userId: storedUserId,
          userName: storedUserName,
          amount: storedAmount,
          trxId: finalTrxId,
          method: storedMethod,
          source: 'webhook',
        });
        autoCredited = creditRes.credited;
      }

      session = {
        invoiceId,
        userId: storedUserId,
        userName: storedUserName,
        provider: 'custom_gateway',
        paymentMethod: normalizePayPulseMethod(storedMethod),
        amount: storedAmount,
        status: 'paid',
        gatewayStatus: normalizedStatus,
        trxId: finalTrxId,
        mode: session?.mode || 'live',
        autoCredited,
        createdAt: session?.createdAt || Date.now(),
        verifiedSignature: signInvoiceReceipt(invoiceId, storedUserId, storedAmount, finalTrxId),
      };
      gatewaySessions.set(invoiceId, session);
    } else if (isFailed) {
      if (session) {
        session.status = 'failed';
        session.gatewayStatus = normalizedStatus;
        gatewaySessions.set(invoiceId, session);
      }
    } else if (session) {
      session.gatewayStatus = normalizedStatus;
      gatewaySessions.set(invoiceId, session);
    }

    res.status(200).json({ ok: true, received: true, invoiceId, status: normalizedStatus || 'OK' });
  };

  app.post('/api/webhooks/paypulse', handlePayPulseWebhook);
  app.post('/api/payments/webhook', handlePayPulseWebhook);
  app.post('/api/payments/webhook/:provider', handlePayPulseWebhook);

  // Sandbox completion endpoint (authenticated) to test checkout flow in preview
  app.post(
    '/api/payments/sandbox-complete',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.authUser?.uid;
      const { invoiceId } = req.body as { invoiceId?: string };
      if (!invoiceId || !uid) {
        res.status(400).json({ error: 'invoiceId is required.' });
        return;
      }
      const session = gatewaySessions.get(invoiceId);
      if (!session || session.userId !== uid) {
        res.status(404).json({ error: 'Invoice session not found.' });
        return;
      }
      if (session.mode !== 'sandbox') {
        res.status(403).json({ error: 'Cannot sandbox-complete a live gateway invoice.' });
        return;
      }

      const creditRes = await creditPayPulseDepositOnce({
        invoiceId: session.invoiceId,
        userId: uid,
        userName: session.userName,
        amount: session.amount,
        trxId: session.trxId,
        method: session.paymentMethod,
        source: 'status_poll',
      });

      session.status = 'paid';
      session.gatewayStatus = 'COMPLETED';
      session.autoCredited = creditRes.credited;
      session.verifiedSignature = signInvoiceReceipt(
        session.invoiceId,
        session.userId,
        session.amount,
        session.trxId
      );
      gatewaySessions.set(invoiceId, session);

      res.json({
        invoiceId: session.invoiceId,
        trxId: session.trxId,
        amount: session.amount,
        provider: session.provider,
        paymentMethod: session.paymentMethod,
        status: session.status,
        autoCredited: session.autoCredited,
        verifiedSignature: session.verifiedSignature,
      });
    }
  );

  // Return Status Poller (checks RAM session, Firestore, and PayPulse GET /api/v1/checkout/status/:invoiceId)
  app.get(
    '/api/payments/status/:invoiceId',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.authUser?.uid;
      const invoiceId = String(req.params.invoiceId || '').trim();
      if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(invoiceId)) {
        res.status(400).json({ error: 'Invalid invoiceId.' });
        return;
      }

      const safeInvoiceId = sanitizeFirestoreId(invoiceId);
      let session = gatewaySessions.get(invoiceId);

      // Recover persisted tracking record if server restarted
      if (!session && firebaseAdminDb) {
        try {
          const [depSnap, invSnap] = await Promise.all([
            firebaseAdminDb.collection('deposits').doc(`pp_${safeInvoiceId}`).get(),
            firebaseAdminDb.collection('gatewayInvoices').doc(safeInvoiceId).get(),
          ]);
          if (depSnap.exists) {
            const d = depSnap.data()!;
            if (d.userId !== uid) {
              res.status(403).json({ error: 'Forbidden' });
              return;
            }
            if (d.status === 'approved') {
              res.json({
                invoiceId,
                userId: uid,
                provider: 'custom_gateway',
                paymentMethod: normalizePayPulseMethod(d.method),
                amount: Number(d.amount),
                status: 'paid',
                gatewayStatus: 'COMPLETED',
                trxId: String(d.trxId),
                mode: 'live',
                autoCredited: true,
              });
              return;
            }
          }
          if (invSnap.exists) {
            const inv = invSnap.data()!;
            if (inv.userId !== uid) {
              res.status(403).json({ error: 'Forbidden' });
              return;
            }
            session = {
              invoiceId,
              userId: uid,
              userName: String(inv.userName || 'Player'),
              provider: 'custom_gateway',
              paymentMethod: normalizePayPulseMethod(inv.paymentMethod),
              amount: Number(inv.amount || 0),
              status: inv.status === 'completed' ? 'paid' : 'pending',
              trxId: String(inv.trxId || invoiceId),
              mode: 'live',
              autoCredited: false,
              createdAt: Date.now(),
            };
          }
        } catch {
          // ignore Admin DB lookup error locally
        }
      }

      if (session && session.userId !== uid) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      // If not already paid & credited, poll PayPulse GET /api/v1/checkout/status/:invoiceId
      const { baseUrl, apiKey } = getPayPulseConfig();
      if ((!session || session.status === 'pending') && baseUrl && apiKey) {
        try {
          const parsedBase = validatePublicHttpsUrl(baseUrl);
          const origin = buildPayPulseOrigin(parsedBase);
          const statusResp = await fetch(
            `${origin}/api/v1/checkout/status/${encodeURIComponent(invoiceId)}`,
            {
              method: 'GET',
              signal: AbortSignal.timeout(8000),
              headers: {
                Accept: 'application/json',
                Authorization: `Bearer ${apiKey}`,
              },
            }
          );

          const rawText = await statusResp.text();
          if (statusResp.ok && !rawText.trimStart().startsWith('<')) {
            const remote = JSON.parse(rawText) as Record<string, unknown>;
            const remoteInv =
              remote.invoice && typeof remote.invoice === 'object'
                ? (remote.invoice as Record<string, unknown>)
                : remote.data && typeof remote.data === 'object'
                ? (remote.data as Record<string, unknown>)
                : remote;

            const remoteMeta =
              remoteInv.metadata && typeof remoteInv.metadata === 'object'
                ? (remoteInv.metadata as Record<string, unknown>)
                : undefined;
            const remoteCust =
              remoteInv.customer && typeof remoteInv.customer === 'object'
                ? (remoteInv.customer as Record<string, unknown>)
                : undefined;

            const ownerId = String(
              session?.userId || remoteMeta?.userId || remoteMeta?.user_id || remoteCust?.id || ''
            );

            if (ownerId && ownerId !== uid) {
              res.status(403).json({ error: 'Forbidden' });
              return;
            }

            const remoteStatus = String(remoteInv.status || remote.status || '').toUpperCase();
            const resolvedAmount = Number(remoteInv.amount || session?.amount || 0);
            const resolvedMethod = normalizePayPulseMethod(
              remoteInv.payment_method || remoteMeta?.paymentMethod || session?.paymentMethod
            );
            const resolvedTrx = sanitizeTrxId(
              String(
                remoteInv.transaction_id ||
                  remoteInv.transactionId ||
                  remoteInv.trxId ||
                  session?.trxId ||
                  invoiceId
              ),
              invoiceId
            );

            if (
              remoteStatus === 'COMPLETED' ||
              remoteStatus === 'PAID' ||
              remoteStatus === 'VALID' ||
              remoteStatus === 'SUCCESS'
            ) {
              let autoCredited = session?.autoCredited || false;
              if (!autoCredited && resolvedAmount > 0) {
                const creditRes = await creditPayPulseDepositOnce({
                  invoiceId,
                  userId: uid,
                  userName: String(remoteCust?.name || session?.userName || 'Player'),
                  amount: resolvedAmount,
                  trxId: resolvedTrx,
                  method: resolvedMethod,
                  source: 'status_poll',
                });
                autoCredited = creditRes.credited;
              }

              session = {
                invoiceId,
                userId: uid,
                userName: String(remoteCust?.name || session?.userName || 'Player'),
                provider: 'custom_gateway',
                paymentMethod: resolvedMethod,
                amount: resolvedAmount,
                status: 'paid',
                gatewayStatus: remoteStatus,
                trxId: resolvedTrx,
                mode: 'live',
                autoCredited,
                createdAt: session?.createdAt || Date.now(),
              };
              gatewaySessions.set(invoiceId, session);
            } else if (
              remoteStatus === 'EXPIRED' ||
              remoteStatus === 'FAILED' ||
              remoteStatus === 'REJECTED' ||
              remoteStatus === 'CANCELLED'
            ) {
              session = {
                invoiceId,
                userId: uid,
                provider: 'custom_gateway',
                paymentMethod: resolvedMethod,
                amount: resolvedAmount,
                status: 'failed',
                gatewayStatus: remoteStatus,
                trxId: resolvedTrx,
                mode: 'live',
                createdAt: session?.createdAt || Date.now(),
              };
              gatewaySessions.set(invoiceId, session);
            } else if (!session && ownerId === uid) {
              session = {
                invoiceId,
                userId: uid,
                provider: 'custom_gateway',
                paymentMethod: resolvedMethod,
                amount: resolvedAmount,
                status: 'pending',
                gatewayStatus: remoteStatus || 'CREATED',
                trxId: resolvedTrx,
                mode: 'live',
                createdAt: Date.now(),
              };
              gatewaySessions.set(invoiceId, session);
            }
          }
        } catch {
          // Return local session state if PayPulse probe briefly fails
        }
      }

      if (!session) {
        res.status(404).json({ error: 'Invoice not found.' });
        return;
      }

      res.json(session);
    }
  );

  // =========================================================================
  // Admin Self-Service PayPulse Diagnostics, Invoices & Manual Approve/Reject
  // =========================================================================
  app.get(
    '/api/admin/paypulse/diagnostics',
    requireFirebaseAuth,
    requireFirebaseAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const { baseUrl, apiKey, webhookSecret } = getPayPulseConfig();
      const expectedWebhookUrl = `${resolveAppUrl(req)}/api/webhooks/paypulse`;
      let validUrl = false;
      let parsedBase: URL | null = null;
      if (baseUrl) {
        try {
          parsedBase = validatePublicHttpsUrl(baseUrl);
          validUrl = true;
        } catch {
          validUrl = false;
        }
      }

      let healthReachable = false;
      let healthStatus: number | undefined;
      let healthLatencyMs: number | undefined;
      let merchantApiReachable = false;
      let merchantApiStatus: number | undefined;
      let merchantApiMessage: string | undefined;

      if (parsedBase) {
        const origin = buildPayPulseOrigin(parsedBase);
        const started = Date.now();
        try {
          const hResp = await fetch(`${origin}/api/v1/health`, {
            method: 'GET',
            signal: AbortSignal.timeout(6000),
            headers: { Accept: 'application/json' },
          });
          healthReachable = hResp.ok;
          healthStatus = hResp.status;
          healthLatencyMs = Date.now() - started;
        } catch {
          healthReachable = false;
          healthLatencyMs = Date.now() - started;
        }

        if (apiKey) {
          try {
            const mResp = await fetch(`${origin}/api/v1/merchant/invoices?limit=1`, {
              method: 'GET',
              signal: AbortSignal.timeout(7000),
              headers: {
                Accept: 'application/json',
                Authorization: `Bearer ${apiKey}`,
                'x-api-key': apiKey,
              },
            });
            merchantApiStatus = mResp.status;
            const rawText = await mResp.text();
            merchantApiReachable = mResp.ok && !rawText.trimStart().startsWith('<');
            if (!merchantApiReachable) {
              if (rawText.trimStart().startsWith('<')) {
                merchantApiMessage = 'PayPulse returned HTML on /api/v1/merchant/invoices';
              } else {
                try {
                  const errJson = JSON.parse(rawText) as Record<string, unknown>;
                  const errCode =
                    (typeof errJson.error === 'string' && errJson.error) ||
                    (typeof errJson.message === 'string' && errJson.message) ||
                    `HTTP ${mResp.status}`;
                  merchantApiMessage = errCode;
                } catch {
                  merchantApiMessage = `HTTP ${mResp.status}`;
                }
              }
            }
          } catch (err) {
            merchantApiReachable = false;
            merchantApiMessage = err instanceof Error ? err.message : 'Request failed';
          }
        }
      }

      let autoCreditReady = false;
      if (firebaseAdminDb) {
        try {
          await firebaseAdminDb.collection('settings').doc('platform').get();
          autoCreditReady = true;
        } catch {
          autoCreditReady = false;
        }
      }

      res.json({
        configured: Boolean(baseUrl && apiKey),
        validUrl,
        webhookSecretConfigured: Boolean(webhookSecret),
        expectedWebhookUrl,
        health: {
          reachable: healthReachable,
          status: healthStatus,
          latencyMs: healthLatencyMs,
        },
        merchantApi: {
          reachable: merchantApiReachable,
          status: merchantApiStatus,
          message: merchantApiMessage,
        },
        autoCreditReady,
      });
    }
  );

  app.get(
    '/api/admin/paypulse/invoices',
    requireFirebaseAuth,
    requireFirebaseAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const { baseUrl, apiKey } = getPayPulseConfig();
      if (!baseUrl || !apiKey) {
        res.json({
          configured: false,
          invoices: [],
          message: 'Set PAYPULSE_BASE_URL and PAYPULSE_API_KEY in server environment secrets.',
        });
        return;
      }

      let parsedBase: URL;
      try {
        parsedBase = validatePublicHttpsUrl(baseUrl);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Invalid PAYPULSE_BASE_URL.',
        });
        return;
      }

      const origin = buildPayPulseOrigin(parsedBase);
      const searchParams = new URLSearchParams();
      if (typeof req.query.status === 'string' && /^[a-zA-Z_]{1,30}$/.test(req.query.status)) {
        searchParams.set('status', req.query.status);
      }
      if (typeof req.query.limit === 'string' && /^\d{1,3}$/.test(req.query.limit)) {
        searchParams.set('limit', req.query.limit);
      }
      const qs = searchParams.toString();
      const targetUrl = `${origin}/api/v1/merchant/invoices${qs ? `?${qs}` : ''}`;

      try {
        const resp = await fetch(targetUrl, {
          method: 'GET',
          signal: AbortSignal.timeout(10000),
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'x-api-key': apiKey,
          },
        });

        const rawText = await resp.text();
        if (rawText.trimStart().startsWith('<')) {
          res.status(502).json({
            error: 'PayPulse returned HTML instead of JSON. Check PAYPULSE_BASE_URL.',
          });
          return;
        }

        const parsed = JSON.parse(rawText) as Record<string, unknown>;
        if (!resp.ok) {
          res.status(resp.status).json({
            error:
              (typeof parsed.error === 'string' && parsed.error) ||
              (typeof parsed.message === 'string' && parsed.message) ||
              `PayPulse rejected request (${resp.status}).`,
          });
          return;
        }

        const rawList = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed.invoices)
          ? parsed.invoices
          : Array.isArray(parsed.data)
          ? parsed.data
          : [];

        const normalized = await Promise.all(
          rawList.map(async (item: unknown) => {
            const inv = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
            const meta =
              inv.metadata && typeof inv.metadata === 'object'
                ? (inv.metadata as Record<string, unknown>)
                : {};
            const cust =
              inv.customer && typeof inv.customer === 'object'
                ? (inv.customer as Record<string, unknown>)
                : {};

            const invoiceId = String(inv.invoice_id || inv.invoiceId || inv.id || '');
            const userId = String(
              inv.customer_id || cust.id || meta.userId || meta.user_id || ''
            );
            const userName = String(inv.customer_name || cust.name || 'Player');
            const status = String(inv.status || 'CREATED').toUpperCase();
            const paymentMethod = String(
              inv.payment_method || inv.paymentMethod || meta.paymentMethod || 'BKASH'
            ).toUpperCase();
            const transactionId = String(
              inv.transaction_id || inv.transactionId || inv.submitted_trx_id || inv.trxId || ''
            );
            const senderNumber = String(inv.sender_number || inv.senderNumber || '');
            const reason = String(inv.reason || inv.rejection_reason || inv.admin_note || '');
            const amount = Number(inv.amount || 0);

            let localCredited = false;
            if (firebaseAdminDb && invoiceId) {
              try {
                const depSnap = await firebaseAdminDb
                  .collection('deposits')
                  .doc(sanitizeFirestoreId(invoiceId, 'pp_'))
                  .get();
                localCredited = depSnap.exists && depSnap.data()?.status === 'approved';
              } catch {
                // ignore
              }
            }

            return {
              invoiceId,
              userId,
              userName,
              amount,
              paymentMethod,
              transactionId,
              senderNumber,
              status,
              reason,
              createdAt: inv.created_at || inv.createdAt || null,
              updatedAt: inv.updated_at || inv.updatedAt || null,
              localCredited,
            };
          })
        );

        res.json({ configured: true, invoices: normalized });
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error
              ? `Failed to fetch PayPulse invoices: ${err.message}`
              : 'Failed to fetch PayPulse invoices.',
        });
      }
    }
  );

  app.get(
    '/api/admin/paypulse/invoices/:invoiceId',
    requireFirebaseAuth,
    requireFirebaseAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const invoiceId = String(req.params.invoiceId || '').trim();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(invoiceId)) {
        res.status(400).json({ error: 'Invalid invoiceId.' });
        return;
      }

      const { baseUrl, apiKey } = getPayPulseConfig();
      if (!baseUrl || !apiKey) {
        res.status(503).json({
          error: 'PAYPULSE_BASE_URL and PAYPULSE_API_KEY must be configured.',
        });
        return;
      }

      let parsedBase: URL;
      try {
        parsedBase = validatePublicHttpsUrl(baseUrl);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Invalid PAYPULSE_BASE_URL.',
        });
        return;
      }

      const origin = buildPayPulseOrigin(parsedBase);
      const targetUrl = `${origin}/api/v1/merchant/invoices/${encodeURIComponent(invoiceId)}`;

      try {
        const resp = await fetch(targetUrl, {
          method: 'GET',
          signal: AbortSignal.timeout(10000),
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'x-api-key': apiKey,
          },
        });

        const rawText = await resp.text();
        if (rawText.trimStart().startsWith('<')) {
          res.status(502).json({ error: 'PayPulse returned HTML instead of JSON.' });
          return;
        }

        const parsed = JSON.parse(rawText) as Record<string, unknown>;
        if (!resp.ok) {
          res.status(resp.status).json({
            error:
              (typeof parsed.error === 'string' && parsed.error) ||
              (typeof parsed.message === 'string' && parsed.message) ||
              `PayPulse rejected invoice inspect (${resp.status}).`,
          });
          return;
        }

        const inv =
          parsed.invoice && typeof parsed.invoice === 'object'
            ? (parsed.invoice as Record<string, unknown>)
            : parsed.data && typeof parsed.data === 'object'
            ? (parsed.data as Record<string, unknown>)
            : parsed;
        const meta =
          inv.metadata && typeof inv.metadata === 'object'
            ? (inv.metadata as Record<string, unknown>)
            : {};
        const cust =
          inv.customer && typeof inv.customer === 'object'
            ? (inv.customer as Record<string, unknown>)
            : {};

        const resolvedId = String(inv.invoice_id || inv.invoiceId || inv.id || invoiceId);
        let localCredited = false;
        if (firebaseAdminDb && resolvedId) {
          try {
            const depSnap = await firebaseAdminDb
              .collection('deposits')
              .doc(sanitizeFirestoreId(resolvedId, 'pp_'))
              .get();
            localCredited = depSnap.exists && depSnap.data()?.status === 'approved';
          } catch {
            // ignore Admin DB lookup restriction
          }
        }

        res.json({
          ok: true,
          invoice: {
            invoiceId: resolvedId,
            userId: String(inv.customer_id || cust.id || meta.userId || meta.user_id || ''),
            userName: String(inv.customer_name || cust.name || 'Player'),
            userPhone: String(inv.customer_phone || cust.phone || ''),
            userEmail: String(inv.customer_email || cust.email || ''),
            amount: Number(inv.amount || 0),
            currency: String(inv.currency || 'BDT'),
            paymentMethod: String(
              inv.payment_method || inv.paymentMethod || meta.paymentMethod || 'BKASH'
            ).toUpperCase(),
            transactionId: String(
              inv.transaction_id || inv.transactionId || inv.submitted_trx_id || inv.trxId || ''
            ),
            senderNumber: String(inv.sender_number || inv.senderNumber || ''),
            receivingNumber: String(inv.receiving_number || inv.receivingNumber || inv.wallet_number || ''),
            status: String(inv.status || 'CREATED').toUpperCase(),
            reason: String(inv.reason || inv.rejection_reason || inv.admin_note || ''),
            webhookStatus: String(inv.webhook_status || inv.webhookStatus || ''),
            paymentUrl: String(inv.payment_url || inv.paymentUrl || ''),
            createdAt: inv.created_at || inv.createdAt || null,
            updatedAt: inv.updated_at || inv.updatedAt || null,
            localCredited,
          },
        });
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error
              ? `Failed to inspect PayPulse invoice: ${err.message}`
              : 'Failed to inspect PayPulse invoice.',
        });
      }
    }
  );

  app.post(
    '/api/admin/paypulse/invoices/:invoiceId/resend-webhook',
    requireFirebaseAuth,
    requireFirebaseAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const invoiceId = String(req.params.invoiceId || '').trim();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(invoiceId)) {
        res.status(400).json({ error: 'Invalid invoiceId.' });
        return;
      }

      const { baseUrl, apiKey } = getPayPulseConfig();
      if (!baseUrl || !apiKey) {
        res.status(503).json({
          error: 'PAYPULSE_BASE_URL and PAYPULSE_API_KEY must be configured.',
        });
        return;
      }

      let parsedBase: URL;
      try {
        parsedBase = validatePublicHttpsUrl(baseUrl);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Invalid PAYPULSE_BASE_URL.',
        });
        return;
      }

      const origin = buildPayPulseOrigin(parsedBase);
      const targetUrl = `${origin}/api/v1/merchant/invoices/${encodeURIComponent(invoiceId)}/resend-webhook`;

      try {
        const resp = await fetch(targetUrl, {
          method: 'POST',
          signal: AbortSignal.timeout(10000),
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'x-api-key': apiKey,
          },
        });

        const rawText = await resp.text();
        if (rawText.trimStart().startsWith('<')) {
          res.status(502).json({ error: 'PayPulse returned HTML instead of JSON.' });
          return;
        }

        const parsed = JSON.parse(rawText) as Record<string, unknown>;
        if (!resp.ok) {
          res.status(resp.status).json({
            error:
              (typeof parsed.error === 'string' && parsed.error) ||
              (typeof parsed.message === 'string' && parsed.message) ||
              `PayPulse rejected webhook resend (${resp.status}).`,
          });
          return;
        }

        res.json({
          ok: true,
          message:
            (typeof parsed.message === 'string' && parsed.message) ||
            `Webhook re-sent for invoice ${invoiceId}.`,
          result: parsed,
        });
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error
              ? `Webhook resend failed: ${err.message}`
              : 'Webhook resend failed.',
        });
      }
    }
  );

  app.post(
    '/api/admin/paypulse/invoices/:invoiceId/manual-review',
    requireFirebaseAuth,
    requireFirebaseAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const invoiceId = String(req.params.invoiceId || '').trim();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(invoiceId)) {
        res.status(400).json({ error: 'Invalid invoiceId.' });
        return;
      }

      const { baseUrl, apiKey } = getPayPulseConfig();
      if (!baseUrl || !apiKey) {
        res.status(503).json({
          error: 'PAYPULSE_BASE_URL and PAYPULSE_API_KEY must be configured.',
        });
        return;
      }

      let parsedBase: URL;
      try {
        parsedBase = validatePublicHttpsUrl(baseUrl);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Invalid PAYPULSE_BASE_URL.',
        });
        return;
      }

      const body = req.body as {
        approve?: unknown;
        transactionId?: unknown;
        reason?: unknown;
        userId?: unknown;
        userName?: unknown;
        amount?: unknown;
        paymentMethod?: unknown;
      };

      const approve = Boolean(body.approve);
      const transactionId =
        typeof body.transactionId === 'string' ? body.transactionId.trim().slice(0, 64) : undefined;
      const reason =
        typeof body.reason === 'string' ? body.reason.trim().slice(0, 200) : undefined;

      const origin = buildPayPulseOrigin(parsedBase);
      const targetUrl = `${origin}/api/v1/merchant/invoices/${encodeURIComponent(invoiceId)}/manual-review`;

      try {
        const resp = await fetch(targetUrl, {
          method: 'POST',
          signal: AbortSignal.timeout(10000),
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'x-api-key': apiKey,
          },
          body: JSON.stringify({
            approve,
            ...(transactionId ? { transactionId } : {}),
            ...(reason ? { reason } : {}),
          }),
        });

        const rawText = await resp.text();
        if (rawText.trimStart().startsWith('<')) {
          res.status(502).json({ error: 'PayPulse returned HTML instead of JSON.' });
          return;
        }

        const parsed = JSON.parse(rawText) as Record<string, unknown>;
        if (!resp.ok) {
          res.status(resp.status).json({
            error:
              (typeof parsed.error === 'string' && parsed.error) ||
              (typeof parsed.message === 'string' && parsed.message) ||
              `PayPulse rejected manual review (${resp.status}).`,
          });
          return;
        }

        const remoteInv =
          parsed.invoice && typeof parsed.invoice === 'object'
            ? (parsed.invoice as Record<string, unknown>)
            : parsed.data && typeof parsed.data === 'object'
            ? (parsed.data as Record<string, unknown>)
            : parsed;
        const meta =
          remoteInv.metadata && typeof remoteInv.metadata === 'object'
            ? (remoteInv.metadata as Record<string, unknown>)
            : {};
        const cust =
          remoteInv.customer && typeof remoteInv.customer === 'object'
            ? (remoteInv.customer as Record<string, unknown>)
            : {};

        let creditResult: CreditResult = { credited: false, alreadyCredited: false };

        if (approve) {
          const session = gatewaySessions.get(invoiceId);
          const resolvedUid = String(
            body.userId || session?.userId || meta.userId || meta.user_id || cust.id || ''
          );
          const resolvedAmount = Number(
            body.amount || remoteInv.amount || session?.amount || 0
          );
          const resolvedMethod = String(
            body.paymentMethod || remoteInv.payment_method || session?.paymentMethod || 'BKASH'
          );
          const resolvedTrx = sanitizeTrxId(
            String(transactionId || remoteInv.transaction_id || session?.trxId || invoiceId),
            invoiceId
          );
          const resolvedName = String(
            body.userName || cust.name || session?.userName || 'Player'
          );

          if (resolvedUid && resolvedAmount > 0) {
            creditResult = await creditPayPulseDepositOnce({
              invoiceId,
              userId: resolvedUid,
              userName: resolvedName,
              amount: resolvedAmount,
              trxId: resolvedTrx,
              method: resolvedMethod,
              source: 'admin_manual_review',
              reviewedBy: req.authUser?.email || req.authUser?.uid || 'admin',
            });
          }

          if (session) {
            session.status = 'paid';
            session.gatewayStatus = 'COMPLETED';
            session.trxId = resolvedTrx;
            session.autoCredited = creditResult.credited;
            gatewaySessions.set(invoiceId, session);
          }
        } else {
          const session = gatewaySessions.get(invoiceId);
          if (session) {
            session.status = 'failed';
            session.gatewayStatus = 'REJECTED';
            gatewaySessions.set(invoiceId, session);
          }
        }

        res.json({
          ok: true,
          approved: approve,
          autoCredited: creditResult.credited,
          alreadyCredited: creditResult.alreadyCredited,
          creditError: creditResult.error,
          invoice: remoteInv,
        });
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error
              ? `Manual review request failed: ${err.message}`
              : 'Manual review request failed.',
        });
      }
    }
  );

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LudoArena server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
