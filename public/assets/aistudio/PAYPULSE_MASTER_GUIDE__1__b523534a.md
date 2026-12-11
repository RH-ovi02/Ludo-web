# PayPulse Gateway — সম্পূর্ণ মাস্টার গাইড (A to Z Setup, Business & Website Integration)

> **PayPulse** হলো একটি সেলফ-হোস্টেড, মাল্টি-ক্লায়েন্ট **bKash / Nagad / Rocket** অটো পেমেন্ট গেটওয়ে সিস্টেম। এটি ব্যবহার করে আপনি নিজের যেকোনো ওয়েবসাইট/অ্যাপ (লুডু টুর্নামেন্ট, ফ্রি ফায়ার টুর্নামেন্ট, ই-কমার্স, SMM প্যানেল) চালাতে পারবেন এবং চাইলে **Payment Gateway-as-a-Service হিসেবে বাইরের ক্লায়েন্টদের কাছেও বিক্রি (Sell) করতে পারবেন।**

---

## ১. পুরো সিস্টেম কীভাবে কাজ করে? (Architecture & Control Flow)

এই সিস্টেমে **৪টি অংশ** একসাথে কাজ করে:

| অংশ | কী ও কোথায় থাকে? | মূল কাজ কী? |
| :--- | :--- | :--- |
| **১. PayPulse Admin Panel (Website)** | `https://YOUR_GATEWAY/admin/` | **সব কিছুর মেইন কন্ট্রোল রুম।** বিকাশ/নগদ/রকেট রিসিভিং নম্বর সেট করা, ম্যানুয়াল **Approve / Reject** করা, ক্লায়েন্টের **API Key (`pp_live_...`)** বানানো, Android অ্যাপের **Activation Key** তৈরি ও ডিভাইস কন্ট্রোল করা। |
| **২. PayPulse Checkout & Server** | `https://YOUR_GATEWAY/checkout/?invoice=...` | Render / Firebase-এ চলে। কাস্টমারকে অফিশিয়াল স্টাইলের bKash/Nagad/Rocket পেজ দেখায়, TrxID যাচাই করে (না মিললে `"ট্রানজেকশন আইডি পাওয়া যায়নি"` দেখায়), আর ভেরিফাই হলে মূল ওয়েবসাইটে signed Webhook পাঠায়। |
| **৩. Android Listener App** | `src/paypulse-debug.apk` (ফোনে ইনস্টল) | যে ফোনে বিকাশ/নগদ/রকেট আছে সেখানে Base URL + Activation Key দিয়ে লগইন করা থাকে। টাকা ঢুকলেই নোটিফিকেশন পড়ে অটো PayPulse সার্ভারে সিঙ্ক করে। |
| **৪. মূল ডিপোজিট ওয়েবসাইট (আপনার বা ক্লায়েন্টের সাইট)** | Ludo / FF / Shop / যেকোনো ওয়েবসাইট | শুধু `POST /checkout` কল করে পেমেন্ট লিংক নেয় এবং Webhook পেলে ইউজারের ব্যালেন্স অ্যাড করে। **মূল সাইটে বিকাশ/নগদ নম্বর বা জটিল পেমেন্ট অ্যাপ্রুভাল কোড লিখতে হয় না!** |

### টাকা ডিপোজিট করার সম্পূর্ণ ধাপ:
1. ইউজার **আপনার মূল ওয়েবসাইটে** `500 BDT Deposit` বাটনে ক্লিক করে।
2. মূল ওয়েবসাইটের ব্যাকএন্ড PayPulse সার্ভারে `POST /checkout` রিকুয়েস্ট পাঠায় (`Authorization: Bearer pp_live_...`)।
3. PayPulse সার্ভার একটি `payment_url` দেয় → ইউজারকে সেখানে রিডাইরেক্ট করা হয়।
4. ইউজার **PayPulse Checkout পেজে** PayPulse Admin থেকে সেট করা বিকাশ/নগদ/রকেট নম্বর দেখে টাকা পাঠায় এবং **TrxID** দিয়ে **Verify** চাপে।
5. ফোনে থাকা **PayPulse Android App** সাথে সাথে টাকা রিসিভের নোটিফিকেশন সার্ভারে পাঠিয়ে রাখে → TrxID মিলে গেলে পেমেন্ট **`COMPLETED`** হয়! (না মিললে `404 ট্রানজেকশন আইডি পাওয়া যায়নি` দেখায়, পেন্ডিং ফেক করে না)।
6. পেমেন্ট `COMPLETED` হওয়া মাত্র PayPulse সার্ভার আপনার মূল ওয়েবসাইটের `webhook_url`-এ **HMAC-SHA256 স্বাক্ষরিত Webhook** পাঠায় এবং মূল ওয়েবসাইটে ইউজারের টাকা অটো যুক্ত হয়ে যায়।
7. **ক্লায়েন্ট ওয়েবসাইটের নিজের Admin থেকে Approve / Reject (সবচেয়ে বড় সুবিধা!):** কখনো কাস্টমার ভুল TrxID দিলে আপনার PayPulse Master Admin-এ ঢুকতে হবে না! প্রতিটি ক্লায়েন্ট তাদের **নিজস্ব ওয়েবসাইটের Admin Panel থেকেই** নিজেদের `pp_live_...` Key দিয়ে শুধুমাত্র তাদের নিজের ইনভয়েস লিস্ট (`GET /api/v1/merchant/invoices`) ও **Approve / Reject** (`POST /api/v1/merchant/invoices/:invoiceId/manual-review`) করতে পারবে। এতে এক ক্লায়েন্ট অন্য ক্লায়েন্টের কোনো ডাটা দেখবে না (`403 Forbidden`), আর আপনার ঝামেলাও শূন্য!

---

## ২. কোথায় কী সেটআপ করতে হবে? (Quick Reference)

- **টাকা নেওয়ার বিকাশ / নগদ / রকেট নাম্বার কোথায় বসাবো?**
  → **PayPulse Admin Panel (`/admin`) → Payment Methods** (গ্লোবাল নাম্বার) অথবা **Clients & API Keys → Edit → Custom Wallets** (নির্দিষ্ট ক্লায়েন্টের আলাদা নাম্বার)।
- **ম্যানুয়াল Approve / Reject কোথায় হবে?**
  → **২টি উপায় আছে:**
  ১) **আপনার নিজের ওয়েবসাইট / মাস্টার কন্ট্রোলের জন্য:** **PayPulse Admin Panel (`/admin`) → Payment Invoices** থেকে 1-ক্লিকে Approve / Reject।
  ২) **বাইরের ক্লায়েন্টদের ওয়েবসাইটের জন্য (ঝামেলা ছাড়া):** ক্লায়েন্টের নিজের ওয়েবসাইটের Admin Panel-এ `POST /api/v1/merchant/invoices/:invoiceId/manual-review` যুক্ত করে দিন — তাহলে ক্লায়েন্ট **নিজেই তার কাস্টমারদের ডিপোজিট সমস্যা Approve/Reject করবে**, আপনাকে কিছুই করতে হবে না!
- **নতুন ওয়েবসাইট বা ক্লায়েন্টকে কানেক্ট করার Key কোথায় পাবো?**
  → **PayPulse Admin Panel (`/admin`) → Clients & API Keys** → `Create Client App & API Key`। এখান থেকেই `Test Link` ও `Client Kit` কপি করে ক্লায়েন্টকে দিতে পারবেন।
- **মোবাইল অ্যাপ লগইন করার Key কোথায় পাবো?**
  → **PayPulse Admin Panel (`/admin`) → Activation Keys** → `Generate Android Activation Key`। (অ্যাপে ঢুকে শুধু Base URL আর Activation Key দিলেই লগইন হবে)।

---

## ৩. ফ্রি হোস্টিং ও সেটআপ গাইড (Render + Firebase)

### ধাপ A: Firebase প্রজেক্ট (ডাটাবেস ও এডমিন লগইন)
- **Project ID:** `gen-lang-client-0109095458`
- **Firestore Database ID:** `ai-studio-android-paypulse-570a7201-3776-49f8-aacc-d93030f52d73`
- **Authorized Admin Email:** `tttsg4498@gmail.com`
1. Firebase Console → **Authentication → Sign-in method** → **Google** এনাবল করুন।
2. **Authorized Domains**-এ আপনার Render ডোমেইন (যেমন `getway-dzmh.onrender.com`) যুক্ত করুন (না করলে Admin Panel-এ Google Sign-In ব্লক হতে পারে)।
3. **Project Settings → Service Accounts → Generate new private key** থেকে `.json` ফাইলটি ডাউনলোড করুন।

### ধাপ B: Render ফ্রি সার্ভারে ডিপ্লয়মেন্ট (`paypulse-render-deploy.zip`)
1. রুট ফোল্ডারে থাকা **`paypulse-render-deploy.zip`** ফাইলটি Extract করে আপনার GitHub রিপোজিটরিতে (যেমন `RHOvi106/getway`) পুশ করুন।
2. Render Web Service-এ নিচের সেটিংস দিন:
   - **Build Command:** `npm --prefix backend ci && npm --prefix backend run build`
   - **Start Command:** `npm --prefix backend start`
   - **Health Check Path:** `/api/v1/health`
3. **Environment Variables** সেট করুন:
   - `FIREBASE_PROJECT_ID` = `gen-lang-client-0109095458`
   - `FIRESTORE_DATABASE_ID` = `ai-studio-android-paypulse-570a7201-3776-49f8-aacc-d93030f52d73`
   - `ADMIN_EMAILS` = `tttsg4498@gmail.com`
   - `PAYMENT_WEBHOOK_SECRET` = ৩২+ অক্ষরের একটি শক্তিশালী সিক্রেট কী
   - `HTTPS_ONLY` = `true`
   - `ALLOW_LOCAL_WEBHOOKS` = `false`
   - `FIREBASE_SERVICE_ACCOUNT_JSON` = ধাপ A-তে পাওয়া JSON ফাইলের সম্পূর্ণ কনটেন্ট

### ধাপ C: Android Listener App ইনস্টল ও চালু করা
1. `src/paypulse-debug.apk` ফাইলটি মোবাইলে ইনস্টল করুন (Play Store-এর জন্য `src/paypulse-debug.aab` বা রিলিজ বান্ডল ব্যবহার করুন)।
2. ওপেন করে:
   - **Gateway Base URL:** `https://getway-dzmh.onrender.com` (আপনার Render URL)
   - **Activation Key:** Admin Panel → **Activation Keys** থেকে নেওয়া Key দিন।
3. **Activate & Connect** চাপুন → হোম স্ক্রিনে থাকা **Grant Notification Access** বাটনে ক্লিক করে PayPulse-এর নোটিফিকেশন অ্যাক্সেস অন করুন।
4. ব্যাস! এখন মোবাইলে bKash/Nagad/Rocket টাকা এলেই সাথে সাথে সার্ভারে সিঙ্ক হবে।

---

## ৪. বিজনেস ও ক্লায়েন্টকে সেল করার নিয়ম (Multi-Client SaaS Workflow)

আপনি এই একটি গেটওয়ে দিয়েই একসাথে ১০–১০০টি প্রোজেক্ট বা ক্লায়েন্টের পেমেন্ট সিস্টেম চালাতে পারবেন:

1. **ক্লায়েন্ট অনবোর্ডিং (< ১ মিনিট):**
   - Admin Panel → **Clients & API Keys**-এ যান।
   - ক্লায়েন্টের **App / Website Name**, **Client / Buyer Name**, **Brand Color Hex** (যেমন `#0EA5E9`), **Support URL** (`https://wa.me/8801...`), এবং ক্লায়েন্টের **Webhook URL** দিন।
   - *(ঐচ্ছিক)* ক্লায়েন্ট নিজের বিকাশ/নগদ নম্বরে টাকা নিতে চাইলে **Custom Wallets** সেকশনে তাদের নম্বর দিন (সেক্ষেত্রে ক্লায়েন্টের ফোনে এই Android অ্যাপ ইনস্টল করে আলাদা Activation Key দিবেন)। আর আপনি পেমেন্ট নিয়ে পরে সেটেল করতে চাইলে Global Default নম্বর ব্যবহার করুন।
2. **Client Kit হস্তান্তর:**
   - টেবিল থেকে ওই ক্লায়েন্টের পাশে থাকা **`Client Kit`** বাটনে ক্লিক করে সম্পূর্ণ গাইড কপি করে ক্লায়েন্টকে দিন এবং আলাদা করে তৈরি হওয়া `pp_live_...` Key ও `PAYMENT_WEBHOOK_SECRET` নিরাপদে দিন।
3. **রিয়েল-টাইম টেস্ট:**
   - ক্লায়েন্টের নামের পাশের **`Test Link`** বাটনে ক্লিক করলেই ওই ক্লায়েন্টের ব্র্যান্ডিং ও নম্বর সহ ডেমো চেকআউট ওপেন হয়ে যাবে!
4. **ক্লায়েন্ট-নিজস্ব Self-Service Approve/Reject (আপনার কোনো ঝামেলা নেই):**
   - PayPulse Admin কেবল আপনার ব্যক্তিগত মাস্টার কন্ট্রোল রুম থাকবে — কোনো ক্লায়েন্টকে এর অ্যাক্সেস দিতে হবে না।
   - ক্লায়েন্টের ওয়েবসাইটের ব্যাকএন্ড তাদের `pp_live_...` API Key দিয়ে `GET /api/v1/merchant/invoices` এবং `POST /api/v1/merchant/invoices/:invoiceId/manual-review` কল করে **নিজেরা নিজেদের কাস্টমারদের Approve / Reject** করবে। সার্ভার `appId` চেক করে নিশ্চিত করে যে ক্লায়েন্ট A কখনোই ক্লায়েন্ট B-এর কোনো ডাটা দেখতে বা বদলাতে পারবে না!
5. **সাবস্ক্রিপশন / অ্যাক্সেস বন্ধ করা:**
   - ক্লায়েন্ট বিল না দিলে বা সার্ভিস বন্ধ করতে চাইলে ১ ক্লিকে **`Revoke`** চাপলেই ওই সাইটের পেমেন্ট API সাথে সাথে বন্ধ হয়ে যাবে।

---

## ৫. যেকোনো ওয়েবসাইট বা অ্যাপে কানেক্ট করার সম্পূর্ণ কোড (Drop-in Snippets)

> **নিরাপত্তা নিয়ম:** `PAYPULSE_API_KEY` (`pp_live_...`) এবং `PAYMENT_WEBHOOK_SECRET` কখনোই ফ্রন্টএন্ড HTML/React/Android কোডে রাখবেন না — সবসময় সার্ভারে (`.env`) রাখবেন।

### A. Express / Node.js (Full Checkout + Signed Webhook Receiver)

```js
import crypto from "node:crypto";
import express from "express";

const app = express();
const PAYPULSE_BASE_URL = process.env.PAYPULSE_BASE_URL; // e.g. https://getway-dzmh.onrender.com
const PAYPULSE_API_KEY = process.env.PAYPULSE_API_KEY;   // pp_live_...
const PAYMENT_WEBHOOK_SECRET = process.env.PAYMENT_WEBHOOK_SECRET;

// Capture rawBody for exact HMAC-SHA256 verification
app.use(express.json({
  verify: (req, _res, buf) => { req.rawBody = buf.toString("utf8"); }
}));

// 1. Create Deposit / Payment Session
app.post("/api/deposit/create", async (req, res) => {
  const { userId, userName, amount, method } = req.body;
  const orderId = `DEP_${userId}_${Date.now()}`;

  const response = await fetch(`${PAYPULSE_BASE_URL}/checkout`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${PAYPULSE_API_KEY}`
    },
    body: JSON.stringify({
      invoice_id: orderId,
      amount: Number(amount),
      currency: "BDT",
      payment_method: method || "BKASH", // BKASH | NAGAD | ROCKET
      customer: { id: String(userId), name: String(userName || "Player") },
      redirect_url: "https://your-website.com/deposit-success",
      cancel_url: "https://your-website.com/deposit-cancel",
      webhook_url: "https://your-website.com/api/webhooks/paypulse",
      metadata: { userId, purpose: "wallet_deposit" }
    })
  });

  const data = await response.json();
  if (!response.ok || !data.ok) {
    return res.status(400).json({ ok: false, error: data.message || "Gateway error" });
  }
  // Redirect frontend to data.payment_url
  return res.json({ ok: true, invoice_id: data.invoice_id, payment_url: data.payment_url });
});

// 2. Receive Verified Payment Webhook (Auto-credit user balance once!)
app.post("/api/webhooks/paypulse", async (req, res) => {
  const sig = req.header("x-webhook-signature") || "";
  const expected = crypto
    .createHmac("sha256", PAYMENT_WEBHOOK_SECRET)
    .update(req.rawBody || "", "utf8")
    .digest("hex");

  const valid =
    sig.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(expected, "hex"));

  if (!valid) return res.status(401).json({ ok: false, error: "INVALID_SIGNATURE" });

  const { invoice_id, status, amount, transaction_id, metadata } = req.body;
  if (status === "COMPLETED") {
    // IMPORTANT: Check DB if invoice_id / transaction_id already credited (Idempotent!)
    // await creditUserWalletOnce({ invoiceId: invoice_id, userId: metadata.userId, amount, trxId: transaction_id });
    console.log("Verified deposit:", invoice_id, amount, transaction_id);
  }
  return res.json({ ok: true });
});
```

### B. PHP (Laravel / Raw PHP) Integration

```php
<?php
// 1. Create Payment Link
$payload = json_encode([
  "invoice_id" => "ORD_" . time(),
  "amount" => 500,
  "currency" => "BDT",
  "payment_method" => "BKASH",
  "customer" => ["id" => "user_42", "name" => "Rahim"],
  "redirect_url" => "https://your-site.com/success.php",
  "webhook_url" => "https://your-site.com/paypulse_webhook.php"
]);

$ch = curl_init(getenv("PAYPULSE_BASE_URL") . "/checkout");
curl_setopt_array($ch, [
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_POST => true,
  CURLOPT_HTTPHEADER => [
    "Content-Type: application/json",
    "Authorization: Bearer " . getenv("PAYPULSE_API_KEY")
  ],
  CURLOPT_POSTFIELDS => $payload
]);
$res = json_decode(curl_exec($ch), true);
if (!empty($res["payment_url"])) {
  header("Location: " . $res["payment_url"]);
  exit;
}

// 2. Inside paypulse_webhook.php (Verify Signature)
$rawBody = file_get_contents("php://input");
$sig = $_SERVER["HTTP_X_WEBHOOK_SIGNATURE"] ?? "";
$expected = hash_hmac("sha256", $rawBody, getenv("PAYMENT_WEBHOOK_SECRET"));
if (!hash_equals($expected, $sig)) {
  http_response_code(401);
  exit("Invalid signature");
}
$event = json_decode($rawBody, true);
if (($event["status"] ?? "") === "COMPLETED") {
  // Credit user balance idempotently using $event["invoice_id"] and $event["transaction_id"]
}
http_response_code(200);
echo json_encode(["ok" => true]);
```

### C. API Endpoints Summary

| Endpoint | Method | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `/checkout` | `POST` | `Bearer pp_live_...` | নতুন পেমেন্ট ইনভয়েস ও চেকআউট লিংক তৈরি |
| `/api/v1/merchant/invoices` | `GET` | `Bearer pp_live_...` | শুধু ওই ক্লায়েন্টের নিজস্ব ইনভয়েস লিস্ট দেখা (Tenant-isolated) |
| `/api/v1/merchant/invoices/:invoiceId` | `GET` | `Bearer pp_live_...` | ক্লায়েন্টের নিজের নির্দিষ্ট ইনভয়েসের তথ্য দেখা |
| `/api/v1/merchant/invoices/:invoiceId/manual-review` | `POST` | `Bearer pp_live_...` | ক্লায়েন্টের নিজের সাইট থেকে ইনভয়েস **Approve / Reject** করা |
| `/api/v1/merchant/invoices/:invoiceId/resend-webhook` | `POST` | `Bearer pp_live_...` | COMPLETED ইনভয়েসের Webhook পুনরায় পাঠানো |
| `/api/v1/checkout/status/:invoiceId` | `GET` | Public | পেমেন্ট `COMPLETED` / `CREATED` / `EXPIRED` চেক করা |
| `/api/v1/payments/:invoiceId` | `GET` | Public | চেকআউট পেজের জন্য রিসিভিং নম্বর ও ডিটেইলস |
| `/api/v1/payments/submit-transaction` | `POST` | Public | ইউজারের দেওয়া TrxID ম্যাচ করা (`404` দেয় না মিললে) |
| `/api/v1/health` | `GET` | Public | সার্ভার হেলথ চেক |

---

## ৬. যেকোনো ভবিষ্যতের ওয়েবসাইট/গেমে যুক্ত করার জন্য Universal AI Prompt

যখনই আপনি নতুন কোনো ওয়েবসাইট, লুডু টুর্নামেন্ট, ফ্রি-ফায়ার টুর্নামেন্ট বা ই-কমার্স সাইট বানাবেন, AI-কে শুধু নিচের Prompt-টি কপি করে দিয়ে দিন:

```text
Integrate my self-hosted PayPulse Payment Gateway (bKash / Nagad / Rocket) into this project's deposit & payment system.

1. Backend Environment Variables (NEVER expose secrets in frontend/browser):
- PAYPULSE_BASE_URL = "https://getway-dzmh.onrender.com"
- PAYPULSE_API_KEY = "<paste pp_live_... key from PayPulse Admin -> Clients & API Keys>"
- PAYMENT_WEBHOOK_SECRET = "<same 32+ char secret configured on PayPulse Gateway Server>"
- (If this website uses Firebase Firestore for server-side auto-crediting on webhooks, ensure the backend has Firebase Admin credentials via FIREBASE_SERVICE_ACCOUNT_JSON or IAM role roles/datastore.user.)

2. Create Deposit / Checkout Session (Server-to-Server):
POST ${PAYPULSE_BASE_URL}/checkout
Headers:
  Authorization: Bearer ${PAYPULSE_API_KEY}
  Content-Type: application/json
Body:
  {
    "invoice_id": "ORDER_<unique_id>",
    "amount": 500,
    "currency": "BDT",
    "payment_method": "BKASH", // "BKASH" | "NAGAD" | "ROCKET" (buyer can still switch on checkout)
    "app_name": "My App Name",
    "customer": { "id": "user_123", "name": "Player Name", "phone": "017..." },
    "redirect_url": "<THIS_SITE_URL>/payment-success",
    "cancel_url": "<THIS_SITE_URL>/payment-cancel",
    "webhook_url": "<THIS_SITE_URL>/api/webhooks/paypulse",
    "metadata": { "userId": "user_123", "purpose": "wallet_topup" }
  }
Response:
  { "ok": true, "invoice_id": "...", "payment_url": "..." }
-> Redirect the user / WebView / Custom Tab to payment_url. Never hardcode bKash/Nagad numbers in this website.

3. Signed Webhook Receiver (POST <THIS_SITE_URL>/api/webhooks/paypulse):
- Capture exact rawBody string and verify header x-webhook-signature == HMAC_SHA256_HEX(rawBody, PAYMENT_WEBHOOK_SECRET) using crypto.timingSafeEqual.
- When status === "COMPLETED", run an atomic DB transaction locked by invoice_id & transaction_id so the user's balance / order / tournament entry can NEVER be double-credited, then return HTTP 200 { "ok": true }.

4. Success Return Page Polling:
GET ${PAYPULSE_BASE_URL}/api/v1/checkout/status/:invoice_id
-> Display live receipt status cleanly when the buyer returns from checkout.

5. Self-Service Approve / Reject / Credit inside THIS Website's Own Admin Panel (Admin -> Deposits -> PayPulse Invoices):
- Gate all admin deposit & diagnostics routes behind authenticated Admin role verification.
- List ONLY this website's invoices (strictly tenant-isolated by pp_live_ key):
  GET ${PAYPULSE_BASE_URL}/api/v1/merchant/invoices
  Header: Authorization: Bearer ${PAYPULSE_API_KEY}
- Inspect single invoice:
  GET ${PAYPULSE_BASE_URL}/api/v1/merchant/invoices/:invoiceId
- 1-Click Approve or Reject stuck/disputed customer deposits directly from THIS website's Admin Panel (no PayPulse Master Admin login required):
  POST ${PAYPULSE_BASE_URL}/api/v1/merchant/invoices/:invoiceId/manual-review
  Header: Authorization: Bearer ${PAYPULSE_API_KEY}
  Body: { "approve": true, "transactionId": "OPTIONAL_TRX_ID", "reason": "Verified by site admin" }
  -> Approving marks COMPLETED on PayPulse, triggers the signed webhook, and atomically credits the user's balance once. Passing "approve": false cancels the invoice.
- 1-Click "Credit / Sync" for COMPLETED invoices: if an invoice is COMPLETED on PayPulse but was not yet credited locally (e.g. webhook/DB permission issue), provide a 1-click Credit button using the same atomic invoice_id + TrxID lock (and optionally call POST ${PAYPULSE_BASE_URL}/api/v1/merchant/invoices/:invoiceId/resend-webhook).

6. Admin Settings -> "Check Gateway Health" Diagnostics:
- Verify public health: GET ${PAYPULSE_BASE_URL}/api/v1/health
- Verify Merchant API Key & Invoices API readiness: GET ${PAYPULSE_BASE_URL}/api/v1/merchant/invoices?limit=1 (with Authorization: Bearer ${PAYPULSE_API_KEY})
- Display expected Webhook URL (<THIS_SITE_URL>/api/webhooks/paypulse) and auto-credit readiness status.

7. Verification & Error Rule:
- Customers submit their TrxID on the PayPulse checkout page; PayPulse matches it automatically against the Android Notification Listener.
- If TrxID is not found, PayPulse returns HTTP 404 "ট্রানজেকশন আইডি পাওয়া যায়নি" (never credits or fakes pending).
```
