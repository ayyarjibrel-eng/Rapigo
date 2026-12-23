import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from './lib/api';
import { t } from './lib/i18n';
import type { AppMode, AuthSession, Language, NearbyDriverPin, PublicConfig } from './types';
import { SplashScreen } from './components/SplashScreen';
import { AuthModal } from './components/AuthModal';
import { RapiGoMapsProvider } from './components/RapiGoMap';
import { CustomerView } from './components/CustomerView';
import { DriverView } from './components/DriverView';
import { AdminView } from './components/AdminView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';

const DEFAULT_CONFIG: PublicConfig = {
  settings: {
    appName: 'RapiGo',
    tagline: 'Your Ride, Your Way',
    founderName: 'Ayyar Jibrel',
    founderEmail: 'ayyarjibrel@gmail.com',
    launchLocation: 'Supaul, Madhubani, Saharsa & Darbhanga, Bihar',
    commissionPercent: 15,
    upiMerchantId: 'rapigo.supaul@upi',
    supportPhone: '+91 90060 00100',
    gstNumber: 'Registration Pending (Bihar)',
    termsSummary: '',
  },
  vehicles: [
    {
      id: 'bike',
      nameEn: 'RapiGo Bike',
      nameHi: 'RapiGo बाइक',
      descriptionEn: 'Quick solo rides through busy lanes',
      descriptionHi: 'भीड़-भाड़ वाले रास्तों के लिए तेज़ सवारी',
      baseFare: 15,
      perKmRate: 6,
      perMinRate: 1,
      minFare: 25,
      capacity: 1,
      etaMins: 3,
      active: true,
    },
    {
      id: 'auto',
      nameEn: 'RapiGo Auto',
      nameHi: 'RapiGo ऑटो',
      descriptionEn: 'Affordable everyday rides up to 3 seats',
      descriptionHi: '3 लोगों के लिए किफ़ायती दैनिक सवारी',
      baseFare: 25,
      perKmRate: 10,
      perMinRate: 1.5,
      minFare: 40,
      capacity: 3,
      etaMins: 5,
      active: true,
    },
    {
      id: 'car',
      nameEn: 'RapiGo Car',
      nameHi: 'RapiGo कार',
      descriptionEn: 'Comfortable AC sedans for families & intercity',
      descriptionHi: 'परिवार और लंबी दूरी के लिए आरामदायक एसी कार',
      baseFare: 50,
      perKmRate: 15,
      perMinRate: 2,
      minFare: 90,
      capacity: 4,
      etaMins: 7,
      active: true,
    },
  ],
  serviceAreas: [
    { id: 'area_supaul', name: 'Supaul', nameHi: 'सुपौल', district: 'Supaul', state: 'Bihar', center: { lat: 26.1257, lng: 86.6054 }, radiusKm: 12, active: true, createdAt: '' },
  ],
  promos: [],
  notifications: [],
};

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [mode, setMode] = useState<AppMode>('customer');
  const [lang, setLang] = useState<Language>('en');
  const [config, setConfig] = useState<PublicConfig>(DEFAULT_CONFIG);
  const [nearbyDrivers, setNearbyDrivers] = useState<NearbyDriverPin[]>([]);
  // Keep authenticated Bearer tokens in React memory only (never localStorage)
  const [session, setSession] = useState<AuthSession | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalRole, setAuthModalRole] = useState<'customer' | 'driver' | 'admin'>('customer');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  // Listen for Google Maps Platform quota events globally
  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const loadPublic = useCallback(async () => {
    try {
      const [cfg, drv] = await Promise.all([
        apiRequest<PublicConfig>('/api/public/config'),
        apiRequest<{ drivers: NearbyDriverPin[] }>('/api/public/nearby-drivers'),
      ]);
      setConfig(cfg);
      setNearbyDrivers(drv.drivers);
    } catch {
      // keep default config visible if backend still starting
    }
  }, []);

  useEffect(() => {
    void loadPublic();
  }, [loadPublic, refreshTrigger]);

  // Real-time updates via Server-Sent Events
  useEffect(() => {
    const es = new EventSource('/api/events');
    es.onmessage = () => {
      setRefreshTrigger((n) => n + 1);
    };
    es.onerror = () => {
      // EventSource automatically reconnects cleanly
    };
    return () => {
      es.close();
    };
  }, []);

  const openLogin = useCallback((role: 'customer' | 'driver' | 'admin') => {
    setAuthModalRole(role);
    setAuthModalOpen(true);
  }, []);

  const handleAuthenticated = useCallback((nextSession: AuthSession) => {
    setSession(nextSession);
    setMode(nextSession.role);
    setRefreshTrigger((n) => n + 1);
  }, []);

  const handleSignOut = () => {
    setSession(null);
    setRefreshTrigger((n) => n + 1);
  };

  return (
    <RapiGoMapsProvider lang={lang}>
      <div className="min-h-screen flex flex-col bg-[#F4F7FB] text-[#0B1B3B]">
        {showSplash && <SplashScreen onDone={() => setShowSplash(false)} />}
        <OfflineIndicator lang={lang} />

        {/* Case A Demo Key quota banner */}
        {quotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm no-print">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Top Bar Contract: Single row, 3 clean zones separated by gap-8 */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 no-print">
          <div className="max-w-[1440px] mx-auto px-4 lg:px-8 h-16 flex items-center justify-between gap-8">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setMode('customer');
              }}
              className="font-display text-xl font-extrabold tracking-tight text-[#0B1B3B] whitespace-nowrap shrink-0"
            >
              RapiGo
            </a>

            <nav className="flex items-center gap-4 lg:gap-7 text-sm font-medium text-slate-600 overflow-x-auto">
              <button
                type="button"
                onClick={() => setMode('customer')}
                className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 ${
                  mode === 'customer'
                    ? 'text-[#1D4ED8] font-semibold border-b-2 border-[#1D4ED8]'
                    : 'hover:text-[#0B1B3B]'
                }`}
              >
                {t(lang, 'customerMode')}
              </button>
              <button
                type="button"
                onClick={() => setMode('driver')}
                className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 ${
                  mode === 'driver'
                    ? 'text-[#1D4ED8] font-semibold border-b-2 border-[#1D4ED8]'
                    : 'hover:text-[#0B1B3B]'
                }`}
              >
                {t(lang, 'driverMode')}
              </button>
              <button
                type="button"
                onClick={() => setMode('admin')}
                className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 ${
                  mode === 'admin'
                    ? 'text-[#1D4ED8] font-semibold border-b-2 border-[#1D4ED8]'
                    : 'hover:text-[#0B1B3B]'
                }`}
              >
                {t(lang, 'adminPanel')}
              </button>
              <button
                type="button"
                onClick={() => setLang((prev) => (prev === 'en' ? 'hi' : 'en'))}
                className="whitespace-nowrap shrink-0 hover:text-[#0B1B3B] text-xs font-semibold"
              >
                {lang === 'en' ? 'हिंदी' : 'EN'}
              </button>
            </nav>

            <div className="shrink-0">
              {session ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1B3B] hover:bg-[#142A57] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {t(lang, 'signOut')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openLogin(mode)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {t(lang, 'signIn')}
                </button>
              )}
            </div>
          </div>
        </header>

        <div className="flex-1">
          {mode === 'customer' && (
            <CustomerView
              lang={lang}
              config={config}
              session={session}
              nearbyDrivers={nearbyDrivers}
              onRequireLogin={(r) => openLogin(r)}
              refreshTrigger={refreshTrigger}
            />
          )}
          {mode === 'driver' && (
            <DriverView
              lang={lang}
              config={config}
              session={session}
              onRequireLogin={(r) => openLogin(r)}
              refreshTrigger={refreshTrigger}
            />
          )}
          {mode === 'admin' && (
            <AdminView
              session={session}
              onRequireLogin={(r) => openLogin(r)}
              refreshTrigger={refreshTrigger}
            />
          )}
        </div>

        <footer className="border-t border-slate-200 bg-white mt-auto no-print">
          <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
            <div>
              © 2026 RapiGo · {config.settings.tagline} · Founded by {config.settings.founderName} ({config.settings.founderEmail})
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <PWAInstallButton lang={lang} />
              <span>{config.settings.launchLocation}</span>
              <span aria-hidden="true">·</span>
              <a
                href="https://cloud.google.com/maps-platform/terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline"
              >
                Maps Terms
              </a>
            </div>
          </div>
        </footer>

        <AuthModal
          open={authModalOpen}
          initialRole={authModalRole}
          lang={lang}
          serviceAreas={config.serviceAreas}
          integrations={config.integrations}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={handleAuthenticated}
        />
      </div>
    </RapiGoMapsProvider>
  );
}
