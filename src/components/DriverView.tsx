import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../lib/api';
import { getDistrictInfo } from '../lib/assets';
import { formatINR, t } from '../lib/i18n';
import type { AuthSession, DriverProfile, Language, PaymentRecord, PublicConfig, RideRecord } from '../types';
import { RapiGoMapView } from './RapiGoMap';
import {
  Power,
  Navigation,
  Phone,
  CheckCircle2,
  Clock,
  ShieldCheck,
  AlertCircle,
  ExternalLink,
  Star,
  LocateFixed,
} from 'lucide-react';

interface DriverViewProps {
  lang: Language;
  config: PublicConfig;
  session: AuthSession | null;
  onRequireLogin: (role: 'driver') => void;
  refreshTrigger: number;
}

interface DriverDashboardResponse {
  profile: DriverProfile;
  incomingRequests: RideRecord[];
  activeRide: RideRecord | null;
  myRides: RideRecord[];
  payments: PaymentRecord[];
  earnings: {
    dailyEarnings: number;
    weeklyEarnings: number;
    monthlyEarnings: number;
  };
}

export function DriverView({ lang, config, session, onRequireLogin, refreshTrigger }: DriverViewProps) {
  const [data, setData] = useState<DriverDashboardResponse | null>(null);
  const [activeTab, setActiveTab] = useState<'trips' | 'earnings' | 'docs' | 'support'>('trips');
  const [rejectedIds, setRejectedIds] = useState<string[]>([]);
  const [pinInput, setPinInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [cmpSubject, setCmpSubject] = useState('');
  const [cmpMessage, setCmpMessage] = useState('');
  const [gpsSharing, setGpsSharing] = useState(false);
  const [gpsState, setGpsState] = useState<'idle' | 'active' | 'denied' | 'unavailable'>('idle');
  const [gpsLastSent, setGpsLastSent] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const lastPushRef = useRef<number>(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!session || session.role !== 'driver') {
      setData(null);
      return;
    }
    try {
      const res = await apiRequest<DriverDashboardResponse>('/api/driver/dashboard', { token: session.token });
      setData(res);
    } catch {
      // handled cleanly
    }
  }, [session]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard, refreshTrigger]);

  // Real browser geolocation watcher for live driver GPS broadcasting
  useEffect(() => {
    if (!gpsSharing || !session || session.role !== 'driver') {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }
    if (!navigator.geolocation) {
      setGpsState('unavailable');
      setGpsSharing(false);
      showToast(t(lang, 'gpsUnavailable'));
      return;
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsState('active');
        const now = Date.now();
        if (now - lastPushRef.current < 4000) return;
        lastPushRef.current = now;
        const location = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        void apiRequest('/api/driver/location', {
          method: 'POST',
          token: session.token,
          body: { location },
        })
          .then(() => {
            setGpsLastSent(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
          })
          .catch(() => {});
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsState('denied');
          setGpsSharing(false);
          showToast(t(lang, 'gpsDenied'));
        } else {
          setGpsState('unavailable');
        }
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
    );

    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [gpsSharing, session, lang, showToast]);

  if (!session || session.role !== 'driver') {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 lg:p-12">
          <div className="text-xs font-semibold text-[#1D4ED8] mb-2">
            RapiGo Partner · Supaul · Madhubani · Saharsa · Darbhanga
          </div>
          <h1 className="font-display text-3xl font-bold text-[#0B1B3B] text-balance">
            Drive with RapiGo and keep {100 - config.settings.commissionPercent}% of every fare
          </h1>
          <p className="text-sm text-slate-600 mt-3 max-w-xl mx-auto">
            Register your Bike, Auto, or Car across all four Bihar districts with Aadhaar, Driving Licence, and RC verification. Transparent {config.settings.commissionPercent}% platform commission with daily, weekly, and monthly earnings tracking.
          </p>
          <div className="grid grid-cols-3 gap-4 max-w-md mx-auto my-8 py-4 border-y border-slate-100">
            <div>
              <div className="font-mono text-2xl font-bold text-[#0B1B3B] tabular-nums">
                {100 - config.settings.commissionPercent}%
              </div>
              <div className="text-xs text-slate-500">Driver Share</div>
            </div>
            <div>
              <div className="font-mono text-2xl font-bold text-[#1D4ED8] tabular-nums">
                {config.settings.commissionPercent}%
              </div>
              <div className="text-xs text-slate-500">Platform Fee</div>
            </div>
            <div>
              <div className="font-mono text-2xl font-bold text-[#0B1B3B] tabular-nums">₹170</div>
              <div className="text-xs text-slate-500">On ₹200 Ride</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onRequireLogin('driver')}
            className="px-7 py-3.5 rounded-xl bg-[#0B1B3B] hover:bg-[#142A57] text-white font-display font-bold text-sm transition-colors"
          >
            {t(lang, 'loginTitle')} / {t(lang, 'registerDriver')}
          </button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-12 text-center text-sm text-slate-500">
        Loading driver dashboard...
      </div>
    );
  }

  const { profile, incomingRequests, activeRide, myRides, payments, earnings } = data;
  const visibleRequests = incomingRequests.filter((r) => !rejectedIds.includes(r.id));

  const toggleOnline = async () => {
    setBusy(true);
    try {
      await apiRequest('/api/driver/status', {
        method: 'POST',
        token: session.token,
        body: { isOnline: !profile.isOnline },
      });
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not change status');
    } finally {
      setBusy(false);
    }
  };

  const acceptRide = async (rideId: string) => {
    setBusy(true);
    try {
      await apiRequest(`/api/driver/rides/${rideId}/accept`, {
        method: 'POST',
        token: session.token,
      });
      showToast('Ride accepted! Head to pickup location.');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ride unavailable');
    } finally {
      setBusy(false);
    }
  };

  const advanceRide = async (rideId: string, action: 'arrived' | 'start' | 'complete') => {
    setBusy(true);
    try {
      await apiRequest(`/api/driver/rides/${rideId}/advance`, {
        method: 'POST',
        token: session.token,
        body: { action, otpPin: action === 'start' ? pinInput.trim() : undefined },
      });
      if (action === 'start') setPinInput('');
      if (action === 'complete') showToast('Ride completed! Earnings & 15% commission updated.');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const submitSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/complaints', {
        method: 'POST',
        token: session.token,
        body: { subject: cmpSubject, message: cmpMessage, rideCode: activeRide?.bookingCode || 'DRIVER' },
      });
      setCmpSubject('');
      setCmpMessage('');
      showToast('Message sent to RapiGo Admin.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send');
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-20">
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-xl bg-[#0B1B3B] text-white text-sm font-medium shadow-xl">
          {toast}
        </div>
      )}

      {/* Driver Top Status Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="capitalize">{profile.vehicleType}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{profile.vehicleNumber}</span>
            <span aria-hidden="true">·</span>
            <span>{profile.area}</span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-[#0B1B3B]">{profile.district || 'Supaul'}</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-[#0B1B3B] mt-0.5 flex items-center gap-2">
            <span>{profile.name}</span>
            <span className="inline-flex items-center gap-1 text-sm font-mono font-semibold text-amber-600">
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              {profile.rating.toFixed(1)}
            </span>
          </h1>
          <div className="mt-1 text-xs font-semibold flex flex-wrap items-center gap-3">
            {profile.approvalStatus === 'approved' ? (
              <span className="text-emerald-700 inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> {t(lang, 'approvalApproved')}
              </span>
            ) : (
              <span className="text-amber-700 inline-flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" />
                {profile.approvalStatus === 'pending' && t(lang, 'approvalPending')}
                {profile.approvalStatus === 'rejected' && t(lang, 'approvalRejected')}
                {profile.approvalStatus === 'suspended' && t(lang, 'approvalSuspended')}
              </span>
            )}
            <span className={`text-[11px] font-medium ${gpsState === 'active' ? 'text-[#1D4ED8]' : 'text-slate-500'}`}>
              {gpsState === 'active'
                ? `${t(lang, 'gpsLiveActive')}${gpsLastSent ? ` (${gpsLastSent})` : ''}`
                : gpsState === 'denied'
                  ? t(lang, 'gpsDenied')
                  : gpsState === 'unavailable'
                    ? t(lang, 'gpsUnavailable')
                    : profile.gpsSource === 'browser_gps'
                      ? 'Last position: Browser GPS'
                      : 'Position: District hub default'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                ['trips', 'Trips'],
                ['earnings', 'Earnings'],
                ['docs', 'KYC Docs'],
                ['support', t(lang, 'support')],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  activeTab === id ? 'bg-white text-[#0B1B3B] shadow-sm' : 'text-slate-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              if (!gpsSharing) {
                setGpsSharing(true);
              } else {
                setGpsSharing(false);
                setGpsState('idle');
              }
            }}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
              gpsSharing
                ? 'border-[#1D4ED8] bg-[#EFF4FF] text-[#1D4ED8]'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <LocateFixed className="w-4 h-4" />
            <span>{gpsSharing ? t(lang, 'stopGpsSharing') : t(lang, 'startGpsSharing')}</span>
          </button>

          <button
            type="button"
            disabled={busy || profile.approvalStatus !== 'approved'}
            onClick={toggleOnline}
            className={`px-5 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap disabled:opacity-50 ${
              profile.isOnline
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-[#0B1B3B] hover:bg-[#142A57] text-white'
            }`}
          >
            <Power className="w-4 h-4" />
            <span>{profile.isOnline ? t(lang, 'goOffline') : t(lang, 'goOnline')}</span>
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{t(lang, 'dailyEarnings')}</div>
          <div className="font-mono text-2xl font-bold text-[#0B1B3B] mt-1 tabular-nums">
            {formatINR(earnings.dailyEarnings)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{t(lang, 'weeklyEarnings')}</div>
          <div className="font-mono text-2xl font-bold text-[#0B1B3B] mt-1 tabular-nums">
            {formatINR(earnings.weeklyEarnings)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{t(lang, 'monthlyEarnings')}</div>
          <div className="font-mono text-2xl font-bold text-[#0B1B3B] mt-1 tabular-nums">
            {formatINR(earnings.monthlyEarnings)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">RapiGo Commission Paid</div>
          <div className="font-mono text-2xl font-bold text-[#1D4ED8] mt-1 tabular-nums">
            {formatINR(profile.commissionPaid)}
          </div>
        </div>
      </div>

      {activeTab === 'trips' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-6 space-y-4">
            {activeRide ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                  <div>
                    <div className="text-xs font-mono text-slate-500">{activeRide.bookingCode}</div>
                    <h2 className="font-display text-lg font-bold text-[#0B1B3B]">
                      Active Trip · {activeRide.status.replace('_', ' ')}
                    </h2>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-xl font-bold text-emerald-700 tabular-nums">
                      {formatINR(activeRide.driverEarning)}
                    </div>
                    <div className="text-[11px] text-slate-500">Your 85% share</div>
                  </div>
                </div>

                <div className="flex items-center justify-between p-3 rounded-xl bg-[#F4F7FB] mb-4">
                  <div>
                    <div className="font-semibold text-sm text-[#0B1B3B]">{activeRide.customerName}</div>
                    <div className="text-xs text-slate-600 font-mono">
                      {activeRide.paymentMethod.toUpperCase()} · Fare {formatINR(activeRide.finalFare)}
                    </div>
                  </div>
                  <a
                    href={`tel:+91${activeRide.customerPhone}`}
                    className="px-3.5 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Phone className="w-3.5 h-3.5" /> Call
                  </a>
                </div>

                <div className="space-y-2.5 text-sm mb-4">
                  <div>
                    <div className="text-xs text-slate-500">Pickup</div>
                    <div className="font-medium text-[#0B1B3B]">{activeRide.pickupAddress}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Drop</div>
                    <div className="font-medium text-[#0B1B3B]">{activeRide.dropAddress}</div>
                  </div>
                </div>

                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${
                    activeRide.status === 'in_progress'
                      ? `${activeRide.dropCoords.lat},${activeRide.dropCoords.lng}`
                      : `${activeRide.pickupCoords.lat},${activeRide.pickupCoords.lng}`
                  }`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 mb-3 rounded-xl border border-[#1D4ED8] text-[#1D4ED8] hover:bg-[#EFF4FF] text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Open Google Maps Navigation</span>
                  <ExternalLink className="w-3 h-3" />
                </a>

                {activeRide.status === 'accepted' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => advanceRide(activeRide.id, 'arrived')}
                    className="w-full py-3 rounded-xl bg-[#0B1B3B] text-white text-sm font-semibold"
                  >
                    {t(lang, 'arrivedPickup')}
                  </button>
                )}

                {activeRide.status === 'arrived' && (
                  <div className="space-y-2">
                    <input
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="Enter 4-digit customer Ride PIN"
                      className="w-full px-3.5 py-2.5 text-center font-mono tracking-widest rounded-xl border border-slate-300 outline-none focus:border-[#1D4ED8]"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => advanceRide(activeRide.id, 'start')}
                      className="w-full py-3 rounded-xl bg-[#1D4ED8] text-white text-sm font-semibold"
                    >
                      {t(lang, 'startRide')}
                    </button>
                  </div>
                )}

                {activeRide.status === 'in_progress' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => advanceRide(activeRide.id, 'complete')}
                    className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                  >
                    {t(lang, 'completeRide')} ({formatINR(activeRide.finalFare)})
                  </button>
                )}
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <h2 className="font-display text-lg font-bold text-[#0B1B3B] mb-3">
                  {t(lang, 'incomingRequests')} ({visibleRequests.length})
                </h2>
                {profile.approvalStatus !== 'approved' ? (
                  <p className="text-sm text-amber-700 py-6">
                    Your KYC documents are pending approval by Founder Ayyar Jibrel. You will start receiving ride requests once approved.
                  </p>
                ) : !profile.isOnline ? (
                  <p className="text-sm text-slate-600 py-6">
                    Toggle <strong>Go Online</strong> above to start receiving {profile.vehicleType} ride requests in {profile.district || 'Supaul'}.
                  </p>
                ) : visibleRequests.length === 0 ? (
                  <p className="text-sm text-slate-500 py-6">
                    Waiting for customer requests matching <strong>RapiGo {profile.vehicleType}</strong>...
                  </p>
                ) : (
                  <div className="space-y-3">
                    {visibleRequests.map((req) => (
                      <div key={req.id} className="p-4 rounded-xl border border-slate-200 bg-[#F4F7FB]">
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div>
                            <div className="font-mono text-xs text-slate-500">
                              {req.bookingCode} · {req.district || 'Supaul'} · {req.distanceKm} km
                            </div>
                            <div className="font-semibold text-sm text-[#0B1B3B]">{req.customerName}</div>
                          </div>
                          <div className="text-right">
                            <div className="font-mono text-lg font-bold text-emerald-700 tabular-nums">
                              {formatINR(req.driverEarning)}
                            </div>
                            <div className="text-[11px] text-slate-500">Fare {formatINR(req.finalFare)}</div>
                          </div>
                        </div>
                        <div className="text-xs text-slate-700 space-y-1 mb-3">
                          <div><strong>Pickup:</strong> {req.pickupAddress}</div>
                          <div><strong>Drop:</strong> {req.dropAddress}</div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setRejectedIds((prev) => [...prev, req.id])}
                            className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                          >
                            {t(lang, 'rejectRide')}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => acceptRide(req.id)}
                            className="flex-1 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold"
                          >
                            {t(lang, 'acceptRide')}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-6">
            <div className="w-full h-[380px] lg:h-full lg:min-h-[460px] rounded-2xl overflow-hidden border border-slate-200 bg-white">
              <RapiGoMapView
                lang={lang}
                pickup={activeRide?.pickupCoords || profile.location}
                drop={activeRide?.dropCoords || null}
                pickupLabel={activeRide?.pickupAddress || `${profile.area}, ${profile.district || 'Supaul'}`}
                dropLabel={activeRide?.dropAddress}
                vehicleType={profile.vehicleType}
                nearbyDrivers={[]}
                activeDriverLocation={profile.location}
                activeDriverLabel={profile.name}
                activeDriverGpsSource={gpsState === 'active' ? 'browser_gps' : profile.gpsSource}
                centerOverride={profile.location || getDistrictInfo(profile.district).center}
                recenterKey={`drv-${profile.id}-${profile.district || 'Supaul'}`}
              />
            </div>
          </div>
        </div>
      )}

      {activeTab === 'earnings' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <h2 className="font-display text-lg font-bold text-[#0B1B3B] mb-1">Earnings & Commission Ledger</h2>
          <p className="text-xs text-slate-600 mb-4">
            Lifetime Gross Fare: <strong className="font-mono">{formatINR(profile.grossEarnings)}</strong> · RapiGo Commission ({config.settings.commissionPercent}%): <strong className="font-mono">{formatINR(profile.commissionPaid)}</strong> · Net Driver Earnings: <strong className="font-mono text-emerald-700">{formatINR(profile.netEarnings)}</strong>
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="py-3 pr-4 font-semibold">Booking</th>
                  <th className="py-3 pr-4 font-semibold">Method</th>
                  <th className="py-3 pr-4 font-semibold">Status</th>
                  <th className="py-3 pr-4 text-right font-semibold">Gross Fare</th>
                  <th className="py-3 pr-4 text-right font-semibold">RapiGo Fee</th>
                  <th className="py-3 text-right font-semibold">Your Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myRides.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500 text-xs">
                      No completed trips yet.
                    </td>
                  </tr>
                ) : (
                  myRides.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 pr-4 font-mono text-xs">{r.bookingCode}</td>
                      <td className="py-3 pr-4 uppercase text-xs text-slate-600">{r.paymentMethod}</td>
                      <td className="py-3 pr-4 text-xs capitalize">{r.paymentStatus.replace('_', ' ')}</td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums">{formatINR(r.finalFare)}</td>
                      <td className="py-3 pr-4 text-right font-mono text-slate-600 tabular-nums">-{formatINR(r.platformCommission)}</td>
                      <td className="py-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">{formatINR(r.driverEarning)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {payments.length > 0 && (
            <p className="text-[11px] text-slate-500 mt-4">
              Total payment ledger entries synced: {payments.length}
            </p>
          )}
        </div>
      )}

      {activeTab === 'docs' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-2xl">
          <h2 className="font-display text-lg font-bold text-[#0B1B3B] mb-4">{t(lang, 'driverDocs')}</h2>
          <div className="divide-y divide-slate-100 text-sm">
            {[
              ['Aadhaar Verification', `XXXX-XXXX-${profile.aadhaarLast4}`, profile.aadhaarVerified],
              ['Driving Licence', profile.licenseNumber, profile.licenseVerified],
              ['Vehicle Registration (RC)', profile.rcDocumentName, profile.rcVerified],
              ['Driver Selfie Photo', profile.selfieUploaded ? 'Uploaded' : 'Missing', profile.selfieUploaded],
            ].map(([label, val, verified]) => (
              <div key={String(label)} className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-semibold text-[#0B1B3B]">{label}</div>
                  <div className="text-xs font-mono text-slate-500 mt-0.5">{val}</div>
                </div>
                <span className={`text-xs font-semibold inline-flex items-center gap-1 ${verified ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {verified ? <CheckCircle2 className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
                  {verified ? 'Verified' : 'Pending Review'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'support' && (
        <div className="max-w-xl bg-white border border-slate-200 rounded-2xl p-6">
          <h2 className="font-display text-lg font-bold text-[#0B1B3B] mb-2">Driver Support</h2>
          <p className="text-xs text-slate-600 mb-4">
            Contact RapiGo Operations: <span className="font-mono font-semibold">{config.settings.supportPhone}</span>
          </p>
          <form onSubmit={submitSupport} className="space-y-3">
            <input
              required
              value={cmpSubject}
              onChange={(e) => setCmpSubject(e.target.value)}
              placeholder="Issue subject"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 outline-none focus:border-[#1D4ED8]"
            />
            <textarea
              required
              rows={4}
              value={cmpMessage}
              onChange={(e) => setCmpMessage(e.target.value)}
              placeholder="Describe your payout or trip issue..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 outline-none focus:border-[#1D4ED8]"
            />
            <button type="submit" className="w-full py-3 rounded-xl bg-[#0B1B3B] text-white text-sm font-semibold">
              Send to Admin
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
