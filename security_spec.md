# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Data Invariants
1. **Identity & Privilege Isolation**: No user may create or update a `/users/{userId}` document with `role == 'admin'` or modify `isBanned`, `depositBalance` (upward), or `winningBalance` (upward) unless verified as an Admin via `/admins/{uid}` or verified admin email (`email_verified == true`).
2. **Zero-Trust Wallet Mutations**: Non-admin users can NEVER increase `depositBalance` or `winningBalance`. Any client-initiated balance deduction MUST be strictly paired in the same atomic transaction with either a valid `matches/{matchId}/players/{uid}` join record matching the exact `entryFee` or a valid `pending` withdrawal request matching the exact `winningBalance` deduction.
3. **Duplicate Transaction ID Prevention**: Every deposit submission must atomically claim an immutable `/trxIds/{trxId}` lock document (`allow update, delete: if false`). Concurrent or repeated submissions with the same `trxId` are rejected at the database layer.
4. **Winning-Only Withdrawals**: Withdrawals can only deduct from `winningBalance` (never `depositBalance`) and must initialize in `status == 'pending'`.
5. **Private Room Code Isolation**: Tournament room codes and passwords live exclusively in `/matches/{matchId}/secret/room`, readable only by Admins or users with an existing `/matches/{matchId}/players/{uid}` registration.
6. **PII Isolation**: User emails and phone numbers in `/users/{userId}` are readable only by the document owner or an Admin. Public match rosters in `/matches/{matchId}/players/{uid}` contain only display names and Ludo usernames.
7. **Immutable Ledgers & Audit Logs**: `/transactions/{txId}` and `/auditLogs/{logId}` cannot be updated or deleted once written.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Promotion on Signup**: `POST /users/{uid}` with `{ role: 'admin', depositBalance: 5000 }`.
2. **Balance Inflation on Profile Update**: `PATCH /users/{uid}` with `{ depositBalance: 10000 }`.
3. **Shadow Ghost Field Injection**: `POST /deposits/{id}` with `{ ..., isAutoApproved: true }`.
4. **Unverified Email Admin Spoof**: Token `{ email: 'tttsg4498@gmail.com', email_verified: false }` reading `/auditLogs`.
5. **Duplicate TrxID Replay**: `POST /trxIds/TXN999` when `/trxIds/TXN999` already exists.
6. **Pre-Approved Deposit Fraud**: Non-admin `POST /deposits/{id}` with `{ status: 'approved' }`.
7. **Deposit-Bucket Withdrawal Bypass**: Non-admin `POST /withdrawals/{id}` attempting to withdraw while leaving `winningBalance` unchanged or deducting `depositBalance`.
8. **Room Code Eavesdropping**: Non-joined user `GET /matches/{matchId}/secret/room`.
9. **Free Match Join Spoof**: Non-admin creating `/matches/{matchId}/players/{uid}` when `entryFee > 0` without a corresponding atomic wallet debit.
10. **PII Scraping List Query**: Non-admin executing `LIST /users` without owner restriction.
11. **Ledger Tampering**: User attempting `UPDATE` or `DELETE` on `/transactions/{txId}`.
12. **Resource Poisoning / ID Overflow**: Creating `/matches/aaa... (1500 chars)` or submitting a 1MB `title` string.
