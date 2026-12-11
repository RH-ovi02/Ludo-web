import React from 'react';
import { ShieldCheck, MessageSquare, HelpCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { t } from '../../lib/i18n';

export function RulesSupportView() {
  const { settings, language } = useAuth();

  const rulesList =
    language === 'bn'
      ? [
          'অ্যাকাউন্টে আপনার সঠিক Ludo King ইউজারনেম ব্যবহার করুন। ভুল নামে খেললে পুরস্কার বাতিল হতে পারে।',
          'রুম কোড ম্যাচ শুরুর ১০ মিনিট আগে "আমার ম্যাচ" সেকশনে দেওয়া হবে। কোড কারো সাথে শেয়ার করবেন না।',
          'ম্যাচ শেষ হওয়ার পর অবশ্যই জয়ী স্ক্রিনের পরিষ্কার স্ক্রিনশট আপলোড করুন। এডিট করা স্ক্রিনশট দিলে অ্যাকাউন্ট স্থায়ীভাবে ব্যান করা হবে।',
          'শুধুমাত্র উইনিং ব্যালেন্স থেকে টাকা উইথড্র করা যাবে। ডিপোজিট ব্যালেন্স দিয়ে শুধুমাত্র টুর্নামেন্ট খেলা যাবে।',
          'কোনো ম্যাচ অ্যাডমিন বাতিল করলে আপনার এন্ট্রি ফি সম্পূর্ণভাবে ডিপোজিট ব্যালেন্সে ফেরত দেওয়া হবে।',
        ]
      : [
          'Use your exact in-game Ludo King username when joining a slot. Mismatched usernames may forfeit prizes.',
          'Private room codes are unlocked inside My Matches 10 minutes before start time. Sharing codes with non-participants leads to an immediate ban.',
          'Upload a clear, unedited victory screenshot after the match finishes. Doctored screenshots result in permanent suspension.',
          'Withdrawals are processed exclusively from your Winning Balance. Deposit Balance is reserved for tournament entry fees.',
          'If a tournament is cancelled by an admin, 100% of your entry fee is automatically refunded to your Deposit Balance.',
        ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-emerald-600" />
          <h1 className="text-lg font-bold text-slate-900">{t(language, 'rulesTitle')}</h1>
        </div>

        <ol className="space-y-3 text-sm text-slate-700 leading-relaxed list-decimal pl-5">
          {rulesList.map((rule, idx) => (
            <li key={idx}>{rule}</li>
          ))}
        </ol>
      </div>

      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-6 space-y-4 h-fit shadow-2xs">
        <div className="flex items-center gap-2.5">
          <HelpCircle className="w-5 h-5 text-amber-600" />
          <h2 className="text-base font-bold text-slate-900">{t(language, 'supportTitle')}</h2>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          {language === 'bn'
            ? 'ডিপোজিট, উইথড্র বা ম্যাচ বিরোধের জন্য সরাসরি সাপোর্ট টিমের সাথে যোগাযোগ করুন।'
            : 'Need help with a deposit TrxID, match dispute, or payout? Reach our verified support desk:'}
        </p>

        <div className="space-y-2.5 text-xs">
          {settings.supportWhatsapp && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span className="text-slate-600">WhatsApp</span>
              <span className="font-mono font-semibold text-emerald-700">
                {settings.supportWhatsapp}
              </span>
            </div>
          )}
          {settings.supportTelegram && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span className="text-slate-600">Telegram</span>
              <span className="font-mono font-semibold text-slate-900 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                {settings.supportTelegram}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
