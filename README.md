# LudoArena Pro — Ludo Tournament Platform

A mobile-first, bilingual (English + বাংলা) Ludo tournament platform built with React, Tailwind CSS, Express, and Firebase (Auth, Firestore, Storage, and Cloud Functions).

---

## Core Architecture

- **Frontend (`src/`)**: Mobile-first dark interface with a fixed bottom navigation bar for players, desktop top bar, and a dedicated sidebar Admin Console at `/admin`.
- **Server & Modular Payment Layer (`server.ts` & `functions/src/index.ts`)**:
  - **Mode 1 — Manual Payment (TrxID Verification)**: Players send funds to admin-configured bKash, Nagad, Rocket, or Binance Pay numbers and submit an amount, unique `TrxID`, and optional screenshot.
  - **Mode 2 — Automatic Custom Gateway API**: Connects directly to your own self-hosted payment gateway app via server-side endpoints (`/api/payments/initiate`, `/api/payments/webhook/custom_gateway`) and Firebase Cloud Functions (`initiateGatewayPayment`, `paymentWebhook`). All API keys and HMAC webhook secrets stay strictly in server environment variables (`process.env`).
- **Dual-Bucket Wallet & Atomic Ledger**:
  - **Deposit Balance**: Playable for tournament entry fees.
  - **Winning Balance**: Credited on tournament wins; withdrawable to bKash/Nagad/Rocket/Binance.
  - All match joins, withdrawals, deposit approvals, and winner payouts run inside atomic Firestore `runTransaction` blocks paired with immutable `transactions` and `auditLogs`.

---

## Setup & Deployment Guide

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and populate server-side payment gateway credentials (never prefix private secrets with `VITE_`):
```bash
cp .env.example .env
```

### 3. Enable Firebase Authentication Providers
In the **Firebase Console** -> **Authentication** -> **Sign-in method**:
1. **Google** is enabled by default for one-click sign-in.
2. Enable **Email/Password** so players can register and sign in with email or mobile number + password.
3. *(Optional)* Enable **Phone** if you want SMS OTP verification.

### 4. Deploy Firestore Security Rules
Review `firestore.rules` before deploying broadly:
```bash
npx eslint firestore.rules
firebase deploy --only firestore:rules
```

### 5. Deploy Cloud Functions (Firebase Blaze Plan)
To run server-side Cloud Functions (`joinTournament`, `initiateGatewayPayment`, `paymentWebhook`, `adminDeclareWinners`) in production:
```bash
cd functions
npm install
npm run build
firebase functions:secrets:set CUSTOM_GATEWAY_URL CUSTOM_GATEWAY_API_KEY PAYMENT_WEBHOOK_SECRET
firebase deploy --only functions
```

### 6. Run Locally
```bash
npm run dev
```
The app and `/api/*` payment endpoints run on `http://localhost:3000`.

### 7. Go Live on VPS / Cloud Run / Node Server
```bash
npm install
npm run build
npm start
```
Set `APP_URL`, `CUSTOM_GATEWAY_URL`, `CUSTOM_GATEWAY_API_KEY`, and `PAYMENT_WEBHOOK_SECRET` in your hosting environment variables, and make sure your live domain is added under **Firebase Console -> Authentication -> Settings -> Authorized domains**.

### 8. Accessing the Admin Panel
Navigate to `/admin` while signed in as an account listed in `/admins/{uid}` (or the bootstrapped admin email with `email_verified == true`).
