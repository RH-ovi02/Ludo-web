import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  KeyRound,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  adminSaveSettings,
  DEFAULT_HERO_IMAGE,
  DEFAULT_HERO_SLIDES,
  DEFAULT_MODE_IMAGES,
  uploadSiteMediaFile,
} from '../../lib/firestoreService';
import type {
  AutoGatewayProvider,
  GameMode,
  HeroSlide,
  ModeImageMap,
  PaymentMethodConfig,
  PaymentMode,
} from '../../types';

interface ProviderStatus {
  custom_gateway: { configured: boolean; validUrl?: boolean; label: string };
  webhookSecretConfigured: boolean;
  expectedWebhookUrl?: string;
  health?: { reachable: boolean; status?: number; latencyMs?: number; error?: string };
  merchantApi?: { reachable: boolean; status?: number; message?: string };
  autoCreditReady?: boolean;
}

const TOURNAMENT_MODE_SLOTS: Array<{ mode: GameMode; label: string; subtitle: string }> = [
  { mode: '1v1', label: '1v1 Mode', subtitle: 'Head-to-head 2 player bracket' },
  { mode: '4-Player', label: '4-Player Mode', subtitle: 'Classic 4 player bracket' },
  { mode: 'Team 2v2', label: 'Team 2v2 Mode', subtitle: 'Co-op 2v2 squad matches' },
  { mode: 'Free Match', label: 'Free Match (ফ্রি ম্যাচ)', subtitle: 'Zero entry fee practice & giveaway rooms' },
  { mode: 'Match List', label: 'Match List (ম্যাচ লিস্ট)', subtitle: 'Hourly all-day open tournament list' },
  { mode: 'Special Match', label: 'Special Match (স্পেশাল ম্যাচ)', subtitle: 'Featured high-prize special events' },
];

export function AdminSettings() {
  const { firebaseUser, settings } = useAuth();

  const [paymentMode, setPaymentMode] = useState<PaymentMode>(settings.paymentMode);
  const [autoGatewayProvider, setAutoGatewayProvider] = useState<AutoGatewayProvider>(
    'custom_gateway'
  );
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodConfig[]>(
    settings.paymentMethods
  );
  const [minDeposit, setMinDeposit] = useState(String(settings.minDeposit));
  const [maxDeposit, setMaxDeposit] = useState(String(settings.maxDeposit));
  const [minWithdraw, setMinWithdraw] = useState(String(settings.minWithdraw));
  const [maxWithdraw, setMaxWithdraw] = useState(String(settings.maxWithdraw));
  const [commissionPercent, setCommissionPercent] = useState(String(settings.commissionPercent));
  const [announcement, setAnnouncement] = useState(settings.announcement || '');
  const [announcementBn, setAnnouncementBn] = useState(settings.announcementBn || '');
  const [maintenanceMode, setMaintenanceMode] = useState(settings.maintenanceMode);
  const [supportWhatsapp, setSupportWhatsapp] = useState(settings.supportWhatsapp || '');
  const [supportTelegram, setSupportTelegram] = useState(settings.supportTelegram || '');

  const buildInitialSlides = (): HeroSlide[] => {
    if (settings.heroSlides && settings.heroSlides.length > 0) {
      return settings.heroSlides.slice(0, 3).map((s, idx) => ({
        id: s.id || `slide_${idx + 1}`,
        imageUrl: s.imageUrl || DEFAULT_HERO_SLIDES[idx]?.imageUrl || DEFAULT_HERO_IMAGE,
        videoUrl: s.videoUrl || '',
        title: s.title || '',
      }));
    }
    return [
      {
        id: 'slide_1',
        imageUrl: settings.heroImageUrl || DEFAULT_HERO_IMAGE,
        videoUrl: '',
        title: DEFAULT_HERO_SLIDES[0].title,
      },
      ...DEFAULT_HERO_SLIDES.slice(1),
    ];
  };

  const [heroSlides, setHeroSlides] = useState<HeroSlide[]>(buildInitialSlides);
  const [modeImages, setModeImages] = useState<ModeImageMap>({
    '1v1': settings.modeImages?.['1v1'] || DEFAULT_MODE_IMAGES['1v1'],
    '4-Player': settings.modeImages?.['4-Player'] || DEFAULT_MODE_IMAGES['4-Player'],
    'Team 2v2': settings.modeImages?.['Team 2v2'] || DEFAULT_MODE_IMAGES['Team 2v2'],
    'Free Match': settings.modeImages?.['Free Match'] || DEFAULT_MODE_IMAGES['Free Match'],
    'Match List': settings.modeImages?.['Match List'] || DEFAULT_MODE_IMAGES['Match List'],
    'Special Match': settings.modeImages?.['Special Match'] || DEFAULT_MODE_IMAGES['Special Match'],
  });
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);

  const [providerStatus, setProviderStatus] = useState<ProviderStatus | null>(null);
  const [diagnosticsError, setDiagnosticsError] = useState<string | null>(null);
  const [checkingGateway, setCheckingGateway] = useState(false);
  const [generatedWebhookHex, setGeneratedWebhookHex] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const fullWebhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/webhooks/paypulse`
      : '/api/webhooks/paypulse';

  const fetchWithColdRetry = async (url: string, init?: RequestInit) => {
    let resp = await fetch(url, init);
    if (resp.status === 502 || resp.status === 503 || resp.status === 504) {
      await new Promise((r) => setTimeout(r, 2000));
      resp = await fetch(url, init);
    }
    return resp;
  };

  const describeHtmlError = (raw: string, status: number): string => {
    if (raw.includes('__cookie_check') || raw.includes('_aistudio-iframe')) {
      return 'Preview session cookie expired. Please reload the page.';
    }
    if (status === 502 || status === 503 || status === 504) {
      return `Server is waking up or restarting (HTTP ${status}). Wait a few seconds and click Check Gateway Health again.`;
    }
    return 'Backend /api server returned HTML instead of JSON (not running on this URL).';
  };

  const fetchProviderStatus = async (probeHealth = false) => {
    setCheckingGateway(true);
    setDiagnosticsError(null);
    try {
      if (probeHealth && firebaseUser) {
        const token = await firebaseUser.getIdToken();
        const diagResp = await fetchWithColdRetry('/api/admin/paypulse/diagnostics', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const raw = await diagResp.text();
        if (raw.trimStart().startsWith('<')) {
          setProviderStatus(null);
          setDiagnosticsError(describeHtmlError(raw, diagResp.status));
          return;
        }
        if (diagResp.ok) {
          const diag = JSON.parse(raw) as {
            configured: boolean;
            validUrl: boolean;
            webhookSecretConfigured: boolean;
            expectedWebhookUrl?: string;
            health?: { reachable: boolean; status?: number; latencyMs?: number };
            merchantApi?: { reachable: boolean; status?: number; message?: string };
            autoCreditReady?: boolean;
          };
          setProviderStatus({
            custom_gateway: {
              configured: diag.configured,
              validUrl: diag.validUrl,
              label: 'PayPulse Gateway (bKash / Nagad / Rocket)',
            },
            webhookSecretConfigured: diag.webhookSecretConfigured,
            expectedWebhookUrl: diag.expectedWebhookUrl,
            health: diag.health,
            merchantApi: diag.merchantApi,
            autoCreditReady: diag.autoCreditReady,
          });
          return;
        }
        try {
          const errBody = JSON.parse(raw) as { error?: string };
          if (errBody.error) {
            setDiagnosticsError(errBody.error);
          }
        } catch {
          // fall through to public provider check
        }
      }

      const r = await fetchWithColdRetry(
        probeHealth ? '/api/payments/providers?probe=1' : '/api/payments/providers'
      );
      const text = await r.text();
      if (text.trimStart().startsWith('<')) {
        setProviderStatus(null);
        setDiagnosticsError(describeHtmlError(text, r.status));
        return;
      }
      if (!r.ok) {
        setProviderStatus(null);
        return;
      }
      setProviderStatus(JSON.parse(text) as ProviderStatus);
    } catch {
      setProviderStatus(null);
    } finally {
      setCheckingGateway(false);
    }
  };

  const handleCopyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(id);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleGenerateWebhookSecret = () => {
    const bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    setGeneratedWebhookHex(hex);
  };

  useEffect(() => {
    setPaymentMode(settings.paymentMode);
    setAutoGatewayProvider('custom_gateway');
    setPaymentMethods(settings.paymentMethods);
    setMinDeposit(String(settings.minDeposit));
    setMaxDeposit(String(settings.maxDeposit));
    setMinWithdraw(String(settings.minWithdraw));
    setMaxWithdraw(String(settings.maxWithdraw));
    setCommissionPercent(String(settings.commissionPercent));
    setAnnouncement(settings.announcement || '');
    setAnnouncementBn(settings.announcementBn || '');
    setMaintenanceMode(settings.maintenanceMode);
    setSupportWhatsapp(settings.supportWhatsapp || '');
    setSupportTelegram(settings.supportTelegram || '');
    setHeroSlides(
      settings.heroSlides && settings.heroSlides.length > 0
        ? settings.heroSlides.slice(0, 3).map((s, idx) => ({
            id: s.id || `slide_${idx + 1}`,
            imageUrl: s.imageUrl || DEFAULT_HERO_SLIDES[idx]?.imageUrl || DEFAULT_HERO_IMAGE,
            videoUrl: s.videoUrl || '',
            title: s.title || '',
          }))
        : [
            {
              id: 'slide_1',
              imageUrl: settings.heroImageUrl || DEFAULT_HERO_IMAGE,
              videoUrl: '',
              title: DEFAULT_HERO_SLIDES[0].title,
            },
            ...DEFAULT_HERO_SLIDES.slice(1),
          ]
    );
    setModeImages({
      '1v1': settings.modeImages?.['1v1'] || DEFAULT_MODE_IMAGES['1v1'],
      '4-Player': settings.modeImages?.['4-Player'] || DEFAULT_MODE_IMAGES['4-Player'],
      'Team 2v2': settings.modeImages?.['Team 2v2'] || DEFAULT_MODE_IMAGES['Team 2v2'],
      'Free Match': settings.modeImages?.['Free Match'] || DEFAULT_MODE_IMAGES['Free Match'],
      'Match List': settings.modeImages?.['Match List'] || DEFAULT_MODE_IMAGES['Match List'],
      'Special Match': settings.modeImages?.['Special Match'] || DEFAULT_MODE_IMAGES['Special Match'],
    });
  }, [settings]);

  useEffect(() => {
    void fetchProviderStatus(Boolean(firebaseUser));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser]);

  const updateMethodField = (
    idx: number,
    field: keyof PaymentMethodConfig,
    value: string | boolean
  ) => {
    setPaymentMethods((prev) =>
      prev.map((m, i) => (i === idx ? { ...m, [field]: value } : m))
    );
  };

  const updateSlideField = (idx: number, field: keyof HeroSlide, value: string) => {
    setHeroSlides((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, [field]: value } : s))
    );
  };

  const handleAddSlide = () => {
    if (heroSlides.length >= 3) return;
    const nextIdx = heroSlides.length;
    setHeroSlides((prev) => [
      ...prev,
      {
        id: `slide_${Date.now()}`,
        imageUrl: DEFAULT_HERO_SLIDES[nextIdx]?.imageUrl || DEFAULT_HERO_IMAGE,
        videoUrl: '',
        title: '',
      },
    ]);
  };

  const handleRemoveSlide = (idx: number) => {
    if (heroSlides.length <= 1) return;
    setHeroSlides((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSlideUpload = async (idx: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImageError(null);
    setUploadingSlot(`slide_${idx}`);
    try {
      const url = await uploadSiteMediaFile(file, `site/hero_slide_${idx}_${Date.now()}.jpg`);
      updateSlideField(idx, 'imageUrl', url);
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'Failed to upload slide image.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleModeUpload = async (mode: GameMode, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImageError(null);
    setUploadingSlot(mode);
    try {
      const slug = mode.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const url = await uploadSiteMediaFile(file, `site/mode_${slug}_${Date.now()}.jpg`);
      setModeImages((prev) => ({ ...prev, [mode]: url }));
    } catch (err) {
      setImageError(err instanceof Error ? err.message : `Failed to upload ${mode} image.`);
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setSaveError(null);
    try {
      await adminSaveSettings({
        paymentMode,
        autoGatewayProvider,
        paymentMethods,
        minDeposit: Number(minDeposit),
        maxDeposit: Number(maxDeposit),
        minWithdraw: Number(minWithdraw),
        maxWithdraw: Number(maxWithdraw),
        commissionPercent: Number(commissionPercent),
        announcement: announcement.slice(0, 300),
        announcementBn: announcementBn.slice(0, 300),
        heroImageUrl: heroSlides[0]?.imageUrl || DEFAULT_HERO_IMAGE,
        heroSlides,
        modeImages,
        maintenanceMode,
        supportWhatsapp: supportWhatsapp.slice(0, 40),
        supportTelegram: supportTelegram.slice(0, 60),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save platform settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Platform, Media & Payment Settings</h1>
          <p className="text-slate-500">
            Configure multi-slide homepage banners with video links, tournament mode art, and payment settings.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving || Boolean(uploadingSlot)}
          className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs disabled:opacity-60 whitespace-nowrap"
        >
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      {saved && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-emerald-800">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Platform settings, banner slides & mode images saved live.</span>
        </div>
      )}

      {saveError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2 text-rose-800">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Multi-Slide Home Page Banner Manager (Up to 3 Slides + Video Link) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-emerald-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Home Page Banner Slides (1–3 Images & Clickable Video Links)
              </h2>
              <p className="text-[11px] text-slate-500">
                Add up to 3 banner images. Adding an https:// video URL makes clicking that slide open the video directly.
              </p>
            </div>
          </div>

          {heroSlides.length < 3 && (
            <button
              type="button"
              onClick={handleAddSlide}
              className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-semibold flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Slide ({heroSlides.length}/3)</span>
            </button>
          )}
        </div>

        {imageError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2 text-rose-800">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{imageError}</span>
          </div>
        )}

        <div className="space-y-4">
          {heroSlides.map((slide, idx) => (
            <div
              key={slide.id || idx}
              className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-4 items-center"
            >
              <div className="md:col-span-4 aspect-[16/9] rounded-xl overflow-hidden border border-slate-200 bg-slate-100 relative">
                <img
                  src={slide.imageUrl || DEFAULT_HERO_IMAGE}
                  alt={`Slide ${idx + 1} preview`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                {slide.videoUrl && (
                  <div className="absolute bottom-2 right-2 px-2 py-1 rounded-md bg-slate-900/80 text-white text-[10px] font-semibold flex items-center gap-1">
                    <Video className="w-3 h-3" />
                    <span>Video Linked</span>
                  </div>
                )}
              </div>

              <div className="md:col-span-8 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-slate-900 text-xs">
                    Banner Slide #{idx + 1}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateSlideField(
                          idx,
                          'imageUrl',
                          DEFAULT_HERO_SLIDES[idx]?.imageUrl || DEFAULT_HERO_IMAGE
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-700 flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                    {heroSlides.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveSlide(idx)}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[11px] font-medium text-rose-700 flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={slide.imageUrl}
                    onChange={(e) => updateSlideField(idx, 'imageUrl', e.target.value)}
                    placeholder="Image URL (https://...) or upload photo"
                    className="flex-1 h-9 px-3 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                  <label className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingSlot === `slide_${idx}` ? 'Uploading...' : 'Upload Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={Boolean(uploadingSlot)}
                      onChange={(e) => void handleSlideUpload(idx, e)}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="url"
                    maxLength={300}
                    value={slide.videoUrl || ''}
                    onChange={(e) => updateSlideField(idx, 'videoUrl', e.target.value)}
                    placeholder="Clickable Video Link (https://youtube.com/...)"
                    className="h-9 px-3 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                  <input
                    type="text"
                    maxLength={100}
                    value={slide.title || ''}
                    onChange={(e) => updateSlideField(idx, 'title', e.target.value)}
                    placeholder="Optional caption / label"
                    className="h-9 px-3 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Mode-Specific Image Slots (All 6 Modes) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-2xs">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Tournament Mode Thumbnails (All 6 Modes)
          </h2>
          <p className="text-[11px] text-slate-500">
            Shown on the Homepage Mode Directory and match cards. Click Save Settings above after editing.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {TOURNAMENT_MODE_SLOTS.map((slot) => {
            const currentUrl = modeImages[slot.mode] || DEFAULT_MODE_IMAGES[slot.mode];
            const isUploading = uploadingSlot === slot.mode;
            return (
              <div
                key={slot.mode}
                className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="aspect-[4/3] rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                    <img
                      src={currentUrl}
                      alt={slot.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <div className="font-bold text-slate-900">{slot.label}</div>
                    <div className="text-[11px] text-slate-500">{slot.subtitle}</div>
                  </div>
                </div>

                <div className="space-y-2">
                  <input
                    type="text"
                    value={modeImages[slot.mode] || ''}
                    onChange={(e) =>
                      setModeImages((prev) => ({ ...prev, [slot.mode]: e.target.value }))
                    }
                    placeholder="https://... or upload"
                    className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                  <div className="flex items-center gap-2">
                    <label className="flex-1 h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isUploading ? 'Uploading...' : 'Upload'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={Boolean(uploadingSlot)}
                        onChange={(e) => void handleModeUpload(slot.mode, e)}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setModeImages((prev) => ({
                          ...prev,
                          [slot.mode]: DEFAULT_MODE_IMAGES[slot.mode],
                        }))
                      }
                      title="Reset to default"
                      className="h-9 px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modular Payment Layer Switch */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-2xs">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <h2 className="text-sm font-bold text-slate-900">Payment Gateway Mode</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setPaymentMode('manual')}
            className={`p-4 rounded-xl border text-left transition-colors ${
              paymentMode === 'manual'
                ? 'bg-emerald-50 border-emerald-600 text-slate-900'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'
            }`}
          >
            <div className="font-bold text-sm">1. Manual (TrxID Verification)</div>
            <p className="text-[11px] text-slate-500 mt-1">
              Users send money to admin numbers below and submit TrxID for manual approval.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setPaymentMode('automatic')}
            className={`p-4 rounded-xl border text-left transition-colors ${
              paymentMode === 'automatic'
                ? 'bg-emerald-50 border-emerald-600 text-slate-900'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'
            }`}
          >
            <div className="font-bold text-sm">2. PayPulse Automatic Gateway</div>
            <p className="text-[11px] text-slate-500 mt-1">
              Redirects players to your PayPulse checkout (bKash/Nagad/Rocket) &amp; auto-credits via signed webhook.
            </p>
          </button>
        </div>

        <div className="pt-2 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-slate-700 font-medium">
              PayPulse Self-Hosted Gateway Integration (Secrets stay in Server Environment)
            </label>
            <button
              type="button"
              onClick={() => fetchProviderStatus(true)}
              disabled={checkingGateway}
              className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 hover:bg-slate-100 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3 h-3 ${checkingGateway ? 'animate-spin' : ''}`} />
              <span>Check Gateway Health</span>
            </button>
          </div>

          <div className="p-4 rounded-xl border border-emerald-200 bg-slate-50 space-y-3">
            {diagnosticsError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-800 flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                <span>{diagnosticsError}</span>
              </div>
            )}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="font-bold text-slate-900 text-xs">
                  {providerStatus?.custom_gateway?.label || 'PayPulse Gateway (bKash / Nagad / Rocket)'}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 font-mono">
                  <span className="truncate max-w-md text-slate-800">
                    {providerStatus?.expectedWebhookUrl || fullWebhookUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText('webhook', providerStatus?.expectedWebhookUrl || fullWebhookUrl)
                    }
                    className="px-2 py-0.5 rounded bg-white hover:bg-slate-100 border border-slate-200 text-emerald-700 flex items-center gap-1"
                  >
                    {copiedKey === 'webhook' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedKey === 'webhook' ? 'Copied' : 'Copy Webhook URL'}</span>
                  </button>
                </div>
              </div>
              {providerStatus && (
                <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                  <span
                    className={`px-2.5 py-1 rounded-lg border ${
                      providerStatus.custom_gateway?.configured &&
                      providerStatus.custom_gateway?.validUrl !== false
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                    }`}
                  >
                    {providerStatus.custom_gateway?.configured
                      ? providerStatus.custom_gateway?.validUrl === false
                        ? 'Invalid URL (Requires Public HTTPS)'
                        : 'PayPulse URL & Key Connected'
                      : 'Sandbox Mode (Add Secrets to Go Live)'}
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-lg border ${
                      providerStatus.webhookSecretConfigured
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    {providerStatus.webhookSecretConfigured
                      ? 'Webhook Secret Set'
                      : 'Webhook Secret Missing'}
                  </span>
                {providerStatus?.health && (
                  <span
                    className={`px-2.5 py-1 rounded-lg border ${
                      providerStatus.health.reachable
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {providerStatus.health.reachable
                      ? `Live Health OK (${providerStatus.health.latencyMs}ms)`
                      : `Health Check Failed (${providerStatus.health.error || providerStatus.health.status})`}
                  </span>
                )}
                {providerStatus?.merchantApi && (
                  <span
                    className={`px-2.5 py-1 rounded-lg border ${
                      providerStatus.merchantApi.reachable
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {providerStatus.merchantApi.reachable
                      ? 'Merchant Invoices API OK'
                      : `Merchant API Error (${providerStatus.merchantApi.message || providerStatus.merchantApi.status})`}
                  </span>
                )}
                {typeof providerStatus?.autoCreditReady === 'boolean' && (
                  <span
                    className={`px-2.5 py-1 rounded-lg border ${
                      providerStatus.autoCreditReady
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                    }`}
                  >
                    {providerStatus.autoCreditReady
                      ? 'Server Auto-Credit DB Ready'
                      : 'Admin 1-Click Credit Sync Mode'}
                  </span>
                )}
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-slate-200 space-y-2 text-[11px] text-slate-600">
              <div className="font-semibold text-slate-800">
                PayPulse Environment &amp; Receiving Number Setup:
              </div>
              <ul className="space-y-1 text-slate-600 list-disc pl-4">
                <li>
                  <code className="text-emerald-700 font-semibold">PAYPULSE_BASE_URL</code> — Your PayPulse HTTPS URL (e.g.{' '}
                  <code className="text-slate-800">https://getway-dzmh.onrender.com</code>)
                </li>
                <li>
                  <code className="text-emerald-700 font-semibold">PAYPULSE_API_KEY</code> — Client API Key (<code className="text-slate-800">pp_live_...</code>) from PayPulse Admin → <strong>Clients &amp; API Keys</strong>
                </li>
                <li>
                  <code className="text-emerald-700 font-semibold">PAYMENT_WEBHOOK_SECRET</code> — Same 32+ char HMAC secret configured on your PayPulse Gateway server
                </li>
              </ul>
              <p className="text-slate-500">
                Automatic Mode receiving numbers (bKash / Nagad / Rocket) &amp; Android Activation Keys are managed in your PayPulse Admin (<code className="text-slate-700">/admin → Payment Methods</code> or <code className="text-slate-700">Clients &amp; API Keys → Custom Wallets</code>). Self-service <strong>Approve / Reject / Credit / Resend Webhook</strong> works right inside <strong>Admin → Deposits → PayPulse Invoices</strong>.
              </p>

              <div className="pt-1 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleGenerateWebhookSecret}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 font-semibold flex items-center gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Generate 64-Char Webhook Secret</span>
                </button>
                {generatedWebhookHex && (
                  <div className="flex items-center gap-2 bg-white border border-emerald-200 px-2.5 py-1 rounded-lg font-mono text-[10px] text-emerald-800">
                    <span className="truncate max-w-[210px] sm:max-w-xs">{generatedWebhookHex}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyText('secret', generatedWebhookHex)}
                      className="text-slate-700 hover:text-emerald-700 flex items-center gap-1"
                    >
                      {copiedKey === 'secret' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedKey === 'secret' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Manual Payment Numbers */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-2xs">
        <h2 className="text-sm font-bold text-slate-900">Manual Payment Numbers</h2>
        <div className="space-y-3">
          {paymentMethods.map((m, idx) => (
            <div
              key={m.id}
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3 items-center"
            >
              <div className="flex items-center justify-between sm:justify-start gap-2">
                <input
                  type="checkbox"
                  checked={m.enabled}
                  onChange={(e) => updateMethodField(idx, 'enabled', e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span className="font-semibold text-slate-900">{m.name}</span>
              </div>
              <input
                type="text"
                value={m.accountNumber}
                onChange={(e) => updateMethodField(idx, 'accountNumber', e.target.value)}
                placeholder="Account Number"
                className="h-9 px-3 rounded-lg bg-white border border-slate-200 font-mono text-slate-900"
              />
              <input
                type="text"
                value={m.accountType}
                onChange={(e) => updateMethodField(idx, 'accountType', e.target.value)}
                placeholder="Account Type"
                className="h-9 px-3 rounded-lg bg-white border border-slate-200 text-slate-900"
              />
              <input
                type="text"
                value={m.instructions}
                onChange={(e) => updateMethodField(idx, 'instructions', e.target.value)}
                placeholder="Instructions"
                className="h-9 px-3 rounded-lg bg-white border border-slate-200 text-slate-700"
              />
            </div>
          ))}
        </div>
      </div>

      {/* Limits, Commission, Banners & Maintenance */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-2xs">
        <h2 className="text-sm font-bold text-slate-900">Limits, Commission & Controls</h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div>
            <label className="block text-slate-700 font-medium mb-1">Min Deposit</label>
            <input
              type="number"
              min={1}
              value={minDeposit}
              onChange={(e) => setMinDeposit(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
            />
          </div>
          <div>
            <label className="block text-slate-700 font-medium mb-1">Max Deposit</label>
            <input
              type="number"
              min={1}
              value={maxDeposit}
              onChange={(e) => setMaxDeposit(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
            />
          </div>
          <div>
            <label className="block text-slate-700 font-medium mb-1">Min Withdraw</label>
            <input
              type="number"
              min={1}
              value={minWithdraw}
              onChange={(e) => setMinWithdraw(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
            />
          </div>
          <div>
            <label className="block text-slate-700 font-medium mb-1">Max Withdraw</label>
            <input
              type="number"
              min={1}
              value={maxWithdraw}
              onChange={(e) => setMaxWithdraw(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
            />
          </div>
          <div>
            <label className="block text-slate-700 font-medium mb-1">Commission %</label>
            <input
              type="number"
              min={0}
              max={50}
              value={commissionPercent}
              onChange={(e) => setCommissionPercent(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-slate-700 font-medium mb-1">Notice Banner (EN)</label>
            <input
              type="text"
              maxLength={300}
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900"
            />
          </div>
          <div>
            <label className="block text-slate-700 font-medium mb-1">Notice Banner (BN)</label>
            <input
              type="text"
              maxLength={300}
              value={announcementBn}
              onChange={(e) => setAnnouncementBn(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-slate-700 font-medium mb-1">Support WhatsApp</label>
            <input
              type="text"
              maxLength={40}
              value={supportWhatsapp}
              onChange={(e) => setSupportWhatsapp(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
            />
          </div>
          <div>
            <label className="block text-slate-700 font-medium mb-1">Support Telegram</label>
            <input
              type="text"
              maxLength={60}
              value={supportTelegram}
              onChange={(e) => setSupportTelegram(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
            />
          </div>
        </div>

        <label className="flex items-center gap-3 pt-2 cursor-pointer">
          <input
            type="checkbox"
            checked={maintenanceMode}
            onChange={(e) => setMaintenanceMode(e.target.checked)}
            className="w-4 h-4 accent-amber-600"
          />
          <span className="font-semibold text-amber-700">
            Enable Maintenance Mode (locks player access while keeping Admin Panel open)
          </span>
        </label>
      </div>
    </form>
  );
}
