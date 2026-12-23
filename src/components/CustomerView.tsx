import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/api';
import { DISTRICTS, RAPIGO_ASSETS, getDistrictInfo } from '../lib/assets';
import { formatINR, t } from '../lib/i18n';
import { loadRazorpayCheckout } from '../lib/razorpay';
import type {
  AuthSession,
  CustomerProfile,
  Language,
  LatLng,
  NearbyDriverPin,
  PaymentMethod,
  PublicConfig,
  RideRecord,
  SupportedDistrict,
  VehicleType,
} from '../types';
import { PlaceSearchInput, RapiGoMapView, type RouteMetrics } from './RapiGoMap';
import {
  MapPin,
  Navigation,
  Phone,
  Star,
  Clock,
  CheckCircle2,
  XCircle,
  LifeBuoy,
  User,
  CarFront,
  Banknote,
  Smartphone,
  CreditCard,
  LocateFixed,
} from 'lucide-react';

interface CustomerViewProps {
  lang: Language;
  config: PublicConfig;
  session: AuthSession | null;
  nearbyDrivers: NearbyDriverPin[];
  onRequireLogin: (role: 'customer') => void;
  refreshTrigger: number;
}

type CustomerTab = 'book' | 'history' | 'profile' | 'support';

function getVehicleImage(type: VehicleType): string {
  if (type === 'bike') return RAPIGO_ASSETS.bike;
  if (type === 'auto') return RAPIGO_ASSETS.auto;
  return RAPIGO_ASSETS.car;
}

function approxKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.max(1.2, Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10);
}

export function CustomerView({
  lang,
  config,
  session,
  nearbyDrivers,
  onRequireLogin,
  refreshTrigger,
}: CustomerViewProps) {
  const [activeTab, setActiveTab] = useState<CustomerTab>('book');
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [rides, setRides] = useState<RideRecord[]>([]);

  // Booking form state
  const [selectedDistrict, setSelectedDistrict] = useState<SupportedDistrict>('Supaul');
  const [pickupAddress, setPickupAddress] = useState('');
  const [pickupCoords, setPickupCoords] = useState<LatLng | null>(null);
  const [dropAddress, setDropAddress] = useState('');
  const [dropCoords, setDropCoords] = useState<LatLng | null>(null);
  const [pickMode, setPickMode] = useState<'pickup' | 'drop' | null>(null);
  const [routeMetrics, setRouteMetrics] = useState<RouteMetrics | null>(null);
  const [selectedVehicle, setSelectedVehicle] = useState<VehicleType>('auto');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null);
  const [promoFeedback, setPromoFeedback] = useState<string | null>(null);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'active' | 'denied' | 'unavailable'>('idle');
  const [mapRecenterKey, setMapRecenterKey] = useState('district-Supaul');
  const [mapCenterOverride, setMapCenterOverride] = useState<LatLng>(getDistrictInfo('Supaul').center);
  const [toast, setToast] = useState<string | null>(null);

  // Payment verification & rating
  const [utrInput, setUtrInput] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingReview, setRatingReview] = useState('');

  // Profile edit
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editArea, setEditArea] = useState('Supaul');

  // Support complaint
  const [cmpSubject, setCmpSubject] = useState('');
  const [cmpRideCode, setCmpRideCode] = useState('');
  const [cmpMessage, setCmpMessage] = useState('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  }, []);

  const loadCustomerData = useCallback(async () => {
    if (!session || session.role !== 'customer') {
      setProfile(null);
      setRides([]);
      return;
    }
    try {
      const data = await apiRequest<{ profile: CustomerProfile; rides: RideRecord[] }>('/api/customer/me', {
        token: session.token,
      });
      setProfile(data.profile);
      setRides(data.rides);
      setEditName(data.profile.name);
      setEditEmail(data.profile.email || '');
      setEditArea(data.profile.defaultArea || 'Supaul');
    } catch {
      // session might have expired
    }
  }, [session]);

  useEffect(() => {
    void loadCustomerData();
  }, [loadCustomerData, refreshTrigger]);

  // Active ride (either ongoing or just completed awaiting payment/rating)
  const activeRide = useMemo(
    () =>
      rides.find(
        (r) =>
          ['searching', 'accepted', 'arrived', 'in_progress'].includes(r.status) ||
          (r.status === 'completed' && (r.paymentStatus === 'pending_verification' || r.customerRating === null)),
      ) || null,
    [rides],
  );

  // Calculate live fare estimates across all 3 categories
  const effectiveDistKm = useMemo(() => {
    if (routeMetrics?.distanceKm) return routeMetrics.distanceKm;
    if (pickupCoords && dropCoords) return approxKm(pickupCoords, dropCoords);
    return 0;
  }, [routeMetrics, pickupCoords, dropCoords]);

  const fareEstimates = useMemo(() => {
    const out: Record<VehicleType, { base: number; discount: number; final: number; commission: number; driverEarn: number; mins: number }> = {
      bike: { base: 0, discount: 0, final: 0, commission: 0, driverEarn: 0, mins: 0 },
      auto: { base: 0, discount: 0, final: 0, commission: 0, driverEarn: 0, mins: 0 },
      car: { base: 0, discount: 0, final: 0, commission: 0, driverEarn: 0, mins: 0 },
    };
    const dist = effectiveDistKm || 5.0; // preview baseline when route not chosen yet
    for (const v of config.vehicles) {
      const speed = v.id === 'bike' ? 28 : v.id === 'auto' ? 24 : 34;
      const mins = routeMetrics?.durationMins && v.id === selectedVehicle ? routeMetrics.durationMins : Math.max(6, Math.round((dist / speed) * 60));
      const base = Math.max(v.minFare, Math.round(v.baseFare + dist * v.perKmRate + mins * v.perMinRate));
      let discount = 0;
      if (appliedPromo) {
        const promo = config.promos.find((p) => p.code.toUpperCase() === appliedPromo.toUpperCase() && p.active);
        if (promo && base >= promo.minFare) {
          discount =
            promo.discountType === 'percent'
              ? Math.min(promo.maxDiscount, Math.round((base * promo.discountValue) / 100))
              : Math.min(promo.maxDiscount, promo.discountValue);
        }
      }
      const final = Math.max(10, base - discount);
      const commission = Math.round((final * config.settings.commissionPercent) / 100);
      out[v.id] = {
        base,
        discount,
        final,
        commission,
        driverEarn: final - commission,
        mins,
      };
    }
    return out;
  }, [config.vehicles, config.promos, config.settings.commissionPercent, effectiveDistKm, routeMetrics, selectedVehicle, appliedPromo]);

  const handleApplyPromo = () => {
    const clean = promoInput.trim().toUpperCase();
    if (!clean) {
      setAppliedPromo(null);
      setPromoFeedback(null);
      return;
    }
    const found = config.promos.find((p) => p.code.toUpperCase() === clean && p.active);
    if (!found) {
      setPromoFeedback('Invalid or expired promo code.');
      setAppliedPromo(null);
      return;
    }
    setAppliedPromo(found.code);
    setPromoFeedback(`${found.code} applied — ${found.description}`);
  };

  const districtInfo = useMemo(() => getDistrictInfo(selectedDistrict), [selectedDistrict]);

  const districtHubs = useMemo(
    () => config.serviceAreas.filter((a) => a.district.toLowerCase() === selectedDistrict.toLowerCase()),
    [config.serviceAreas, selectedDistrict],
  );

  const districtDrivers = useMemo(
    () => nearbyDrivers.filter((d) => (d.district || 'Supaul').toLowerCase() === selectedDistrict.toLowerCase()),
    [nearbyDrivers, selectedDistrict],
  );

  const handleDistrictChange = (nextDistrict: SupportedDistrict) => {
    setSelectedDistrict(nextDistrict);
    const info = getDistrictInfo(nextDistrict);
    setMapCenterOverride(info.center);
    setMapRecenterKey(`district-${nextDistrict}-${Date.now()}`);
    setPickupAddress('');
    setPickupCoords(null);
    setDropAddress('');
    setDropCoords(null);
    setRouteMetrics(null);
    setGpsStatus('idle');
  };

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('unavailable');
      showToast(t(lang, 'gpsUnavailable'));
      return;
    }
    setGpsStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setPickupCoords(coords);
        setPickupAddress(`Current GPS (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`);
        setMapCenterOverride(coords);
        setMapRecenterKey(`gps-${Date.now()}`);
        setRouteMetrics(null);
        setGpsStatus('active');
        showToast(t(lang, 'gpsLiveActive'));
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatus('denied');
          showToast(t(lang, 'gpsDenied'));
        } else {
          setGpsStatus('unavailable');
          showToast(t(lang, 'gpsUnavailable'));
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
    );
  };

  const handleSelectHub = (hub: PublicConfig['serviceAreas'][number], target: 'pickup' | 'drop') => {
    if (target === 'pickup') {
      setPickupAddress(`${hub.name}, ${hub.district}, ${hub.state}`);
      setPickupCoords(hub.center);
      setMapCenterOverride(hub.center);
      setMapRecenterKey(`hub-${hub.id}-${Date.now()}`);
    } else {
      setDropAddress(`${hub.name}, ${hub.district}, ${hub.state}`);
      setDropCoords(hub.center);
    }
    setRouteMetrics(null);
  };

  const handleBookRide = async () => {
    if (!session || session.role !== 'customer') {
      onRequireLogin('customer');
      return;
    }
    if (!pickupCoords || !dropCoords) {
      showToast('Please select both pickup and drop locations.');
      return;
    }
    setBookingBusy(true);
    try {
      await apiRequest('/api/rides/book', {
        method: 'POST',
        token: session.token,
        body: {
          district: selectedDistrict,
          vehicleType: selectedVehicle,
          pickupAddress,
          pickupCoords,
          dropAddress,
          dropCoords,
          distanceKm: effectiveDistKm,
          durationMins: fareEstimates[selectedVehicle].mins,
          paymentMethod,
          promoCode: appliedPromo,
        },
      });
      showToast(`Ride requested in ${selectedDistrict}! Searching nearby approved drivers.`);
      setActiveTab('book');
      await loadCustomerData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Booking failed');
    } finally {
      setBookingBusy(false);
    }
  };

  const handleCancelRide = async (rideId: string) => {
    if (!session) return;
    try {
      await apiRequest(`/api/rides/${rideId}/cancel`, {
        method: 'POST',
        token: session.token,
        body: { reason: 'Cancelled by customer' },
      });
      showToast('Ride cancelled.');
      await loadCustomerData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel ride');
    }
  };

  const handleVerifyUpi = async (rideId: string) => {
    if (!session) return;
    try {
      await apiRequest(`/api/rides/${rideId}/verify-payment`, {
        method: 'POST',
        token: session.token,
        body: { referenceId: utrInput.trim() },
      });
      setUtrInput('');
      showToast('Payment reference verified and recorded.');
      await loadCustomerData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Verification failed');
    }
  };

  const handleRazorpayPay = async (ride: RideRecord) => {
    if (!session) return;
    setPayBusy(true);
    try {
      const order = await apiRequest<{
        orderId: string;
        amount: number;
        currency: string;
        keyId: string;
        bookingCode: string;
        customerName: string;
        customerPhone: string;
      }>('/api/payments/razorpay/create-order', {
        method: 'POST',
        token: session.token,
        body: { rideId: ride.id },
      });

      const loaded = await loadRazorpayCheckout();
      if (!loaded || !window.Razorpay) {
        showToast('Could not load Razorpay Checkout. Check internet connection or use manual UTR below.');
        setPayBusy(false);
        return;
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: 'RapiGo',
        description: `Ride ${order.bookingCode} (${ride.district || selectedDistrict})`,
        order_id: order.orderId,
        prefill: {
          name: order.customerName,
          contact: order.customerPhone,
        },
        theme: {
          color: '#1D4ED8',
        },
        handler: (response) => {
          void (async () => {
            try {
              await apiRequest('/api/payments/razorpay/verify', {
                method: 'POST',
                token: session.token,
                body: {
                  rideId: ride.id,
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                },
              });
              showToast('Payment verified via Razorpay!');
              await loadCustomerData();
            } catch (verifyErr) {
              showToast(verifyErr instanceof Error ? verifyErr.message : 'Razorpay verification failed');
            } finally {
              setPayBusy(false);
            }
          })();
        },
        modal: {
          ondismiss: () => {
            setPayBusy(false);
          },
        },
      });
      rzp.open();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not start Razorpay payment');
      setPayBusy(false);
    }
  };

  const handleRateRide = async (rideId: string) => {
    if (!session) return;
    try {
      await apiRequest(`/api/rides/${rideId}/rate`, {
        method: 'POST',
        token: session.token,
        body: { rating: ratingStars, review: ratingReview },
      });
      setRatingReview('');
      showToast('Thank you for rating your ride!');
      await loadCustomerData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not submit rating');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    try {
      await apiRequest('/api/customer/profile', {
        method: 'PUT',
        token: session.token,
        body: { name: editName, email: editEmail, defaultArea: editArea },
      });
      showToast('Profile updated.');
      await loadCustomerData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleSubmitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || session.role !== 'customer') {
      onRequireLogin('customer');
      return;
    }
    try {
      await apiRequest('/api/complaints', {
        method: 'POST',
        token: session.token,
        body: { subject: cmpSubject, rideCode: cmpRideCode, message: cmpMessage },
      });
      setCmpSubject('');
      setCmpRideCode('');
      setCmpMessage('');
      showToast('Support request submitted to RapiGo Admin.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Submission failed');
    }
  };

  const mapPickup = activeRide ? activeRide.pickupCoords : pickupCoords;
  const mapDrop = activeRide ? activeRide.dropCoords : dropCoords;
  const activeDriverRecord = useMemo(() => {
    if (!activeRide?.driverId || !['accepted', 'arrived', 'in_progress'].includes(activeRide.status)) return null;
    return nearbyDrivers.find((d) => d.id === activeRide.driverId) || null;
  }, [activeRide, nearbyDrivers]);
  const activeDriverPin = activeDriverRecord?.location || (activeRide?.driverId && ['accepted', 'arrived', 'in_progress'].includes(activeRide.status) ? activeRide.pickupCoords : null);

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-5 pb-24 lg:pb-8">
      {toast && (
        <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-xl bg-[#0B1B3B] text-white text-sm font-medium shadow-xl animate-sheet">
          {toast}
        </div>
      )}

      {/* Sub-navigation bar */}
      <div className="hidden lg:flex items-center justify-between mb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1B3B] tracking-tight">
            {lang === 'hi'
              ? 'सुपौल, मधुबनी, सहरसा और दरभंगा में सवारी बुक करें'
              : 'Book Bike, Auto & Car across 4 Bihar Districts'}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {DISTRICTS.map((d) => (lang === 'hi' ? d.nameHi : d.name)).join(' · ')}
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
          {(
            [
              ['book', t(lang, 'bookRide')],
              ['history', t(lang, 'history')],
              ['profile', t(lang, 'profile')],
              ['support', t(lang, 'support')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                activeTab === id ? 'bg-[#0B1B3B] text-white' : 'text-slate-600 hover:text-[#0B1B3B]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'book' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Panel: Booking or Active Ride */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {activeRide ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm animate-sheet">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
                  <div>
                    <div className="text-xs font-mono text-slate-500">
                      {activeRide.bookingCode} · {activeRide.district || selectedDistrict}
                    </div>
                    <h2 className="font-display text-lg font-bold text-[#0B1B3B] mt-0.5">
                      {activeRide.status === 'searching' && t(lang, 'searchingDriver')}
                      {activeRide.status === 'accepted' && t(lang, 'driverAssigned')}
                      {activeRide.status === 'arrived' && t(lang, 'driverArrived')}
                      {activeRide.status === 'in_progress' && t(lang, 'rideInProgress')}
                      {activeRide.status === 'completed' && t(lang, 'rideCompleted')}
                    </h2>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-500">{t(lang, 'shareOtp')}</div>
                    <div className="font-mono text-lg font-bold text-[#1D4ED8] tracking-wider tabular-nums">
                      {activeRide.otpPin}
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 text-sm mb-4">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs text-slate-500">Pickup</div>
                      <div className="font-medium text-[#0B1B3B]">{activeRide.pickupAddress}</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Navigation className="w-4 h-4 text-[#0B1B3B] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs text-slate-500">Drop</div>
                      <div className="font-medium text-[#0B1B3B]">{activeRide.dropAddress}</div>
                    </div>
                  </div>
                </div>

                {activeRide.driverName && (
                  <div className="p-3.5 rounded-xl bg-[#F4F7FB] flex items-center justify-between mb-4">
                    <div>
                      <div className="font-semibold text-sm text-[#0B1B3B]">{activeRide.driverName}</div>
                      <div className="text-xs text-slate-600 mt-0.5 font-mono">
                        {activeRide.vehicleModel} · {activeRide.vehicleNumber}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {activeDriverRecord?.gpsSource === 'browser_gps'
                          ? `Live GPS updated ${activeDriverRecord.locationUpdatedAt ? new Date(activeDriverRecord.locationUpdatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'recently'}`
                          : 'Driver pin at hub (awaiting live GPS share)'}
                      </div>
                    </div>
                    {activeRide.driverPhone && (
                      <a
                        href={`tel:+91${activeRide.driverPhone}`}
                        className="px-3.5 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>{t(lang, 'callDriver')}</span>
                      </a>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 text-center py-3 border-y border-slate-100 mb-4">
                  <div>
                    <div className="text-[11px] text-slate-500">Fare</div>
                    <div className="font-mono font-bold text-[#0B1B3B] tabular-nums">{formatINR(activeRide.finalFare)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">RapiGo ({activeRide.commissionPercent}%)</div>
                    <div className="font-mono font-semibold text-slate-700 tabular-nums">{formatINR(activeRide.platformCommission)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Driver ({100 - activeRide.commissionPercent}%)</div>
                    <div className="font-mono font-semibold text-emerald-700 tabular-nums">{formatINR(activeRide.driverEarning)}</div>
                  </div>
                </div>

                {/* Explicit Razorpay / Manual UPI payment verification */}
                {activeRide.paymentMethod !== 'cash' &&
                  activeRide.paymentStatus === 'pending_verification' &&
                  activeRide.status === 'completed' && (
                    <div className="p-4 rounded-xl bg-[#EFF4FF] border border-blue-200 mb-4 space-y-3">
                      <div>
                        <div className="text-xs font-semibold text-[#0B1B3B] mb-1">
                          Complete {activeRide.paymentMethod.toUpperCase()} Payment
                        </div>
                        {config.integrations?.razorpayConfigured ? (
                          <div className="space-y-2">
                            <button
                              type="button"
                              disabled={payBusy}
                              onClick={() => void handleRazorpayPay(activeRide)}
                              className="w-full py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold transition-colors disabled:opacity-60"
                            >
                              {payBusy
                                ? 'Opening Razorpay...'
                                : `Pay ${formatINR(activeRide.finalFare)} via Razorpay (UPI / Card)`}
                            </button>
                            <div className="text-[11px] text-slate-500">
                              Or enter a manual UPI transaction reference (UTR) below as fallback.
                            </div>
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-600 mb-1">
                            {lang === 'hi'
                              ? 'ऑनलाइन Razorpay गेटवे Keys अभी Settings → Secrets में नहीं जोड़े गए हैं। नीचे मैन्युअल UTR से भुगतान सत्यापित करें।'
                              : 'Razorpay gateway keys are not yet configured in Settings → Secrets. Verify payment manually with your UTR below.'}
                          </p>
                        )}
                      </div>
                      <div className="pt-2 border-t border-blue-200/70">
                        <p className="text-xs text-slate-600 mb-1.5">
                          Pay {formatINR(activeRide.finalFare)} to <span className="font-mono font-medium">{config.settings.upiMerchantId}</span> and enter your UTR reference.
                        </p>
                        <p className="text-[11px] text-slate-500 mb-2">{t(lang, 'manualUpiNotice')}</p>
                        <div className="flex gap-2">
                          <input
                            value={utrInput}
                            onChange={(e) => setUtrInput(e.target.value)}
                            placeholder="e.g. UTR123456789"
                            className="flex-1 px-3 py-2 text-xs font-mono bg-white rounded-lg border border-blue-200 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleVerifyUpi(activeRide.id)}
                            className="px-4 py-2 rounded-lg bg-[#0B1B3B] hover:bg-[#142A57] text-white text-xs font-semibold whitespace-nowrap"
                          >
                            {t(lang, 'verifyUpiPayment')}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                {/* Rating form after trip completes */}
                {activeRide.status === 'completed' && activeRide.customerRating === null && (
                  <div className="space-y-3">
                    <div className="text-sm font-semibold text-[#0B1B3B]">{t(lang, 'rateTrip')}</div>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setRatingStars(n)}
                          className="p-1"
                          aria-label={`Rate ${n} stars`}
                        >
                          <Star
                            className={`w-6 h-6 ${n <= ratingStars ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`}
                          />
                        </button>
                      ))}
                    </div>
                    <input
                      value={ratingReview}
                      onChange={(e) => setRatingReview(e.target.value)}
                      placeholder="Write a short review (optional)"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 outline-none focus:border-[#1D4ED8]"
                    />
                    <button
                      type="button"
                      onClick={() => handleRateRide(activeRide.id)}
                      className="w-full py-2.5 rounded-xl bg-[#0B1B3B] text-white text-sm font-semibold"
                    >
                      {t(lang, 'submitRating')}
                    </button>
                  </div>
                )}

                {['searching', 'accepted', 'arrived'].includes(activeRide.status) && (
                  <button
                    type="button"
                    onClick={() => handleCancelRide(activeRide.id)}
                    className="w-full py-2.5 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-sm font-semibold transition-colors"
                  >
                    {t(lang, 'cancelRide')}
                  </button>
                )}
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-5">
                {/* 4-District Selector */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700">{t(lang, 'selectDistrict')}</label>
                    <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {districtDrivers.length} online
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-slate-100 rounded-xl">
                    {DISTRICTS.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => handleDistrictChange(d.id)}
                        className={`py-2 px-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap truncate ${
                          selectedDistrict === d.id
                            ? 'bg-white text-[#0B1B3B] shadow-sm'
                            : 'text-slate-600 hover:text-[#0B1B3B]'
                        }`}
                      >
                        {lang === 'hi' ? d.nameHi : d.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Pickup & Drop inputs */}
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between mb-1 gap-2">
                      <label className="text-xs font-semibold text-slate-700">{t(lang, 'pickupLocation')}</label>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={handleUseCurrentGps}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
                        >
                          <LocateFixed className="w-3.5 h-3.5" />
                          <span>{gpsStatus === 'locating' ? t(lang, 'gpsLocating') : t(lang, 'useCurrentGps')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPickMode(pickMode === 'pickup' ? null : 'pickup')}
                          className={`text-xs font-medium whitespace-nowrap ${pickMode === 'pickup' ? 'text-[#1D4ED8] underline' : 'text-slate-500 hover:text-[#1D4ED8]'}`}
                        >
                          {pickMode === 'pickup' ? 'Click map...' : 'Tap map'}
                        </button>
                      </div>
                    </div>
                    <div className="px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50/70 focus-within:border-[#1D4ED8] focus-within:bg-white transition-colors">
                      <PlaceSearchInput
                        placeholder={`${t(lang, 'searchAddress')} (${selectedDistrict})`}
                        valueLabel={pickupAddress}
                        biasCenter={districtInfo.center}
                        onSelect={(p) => {
                          setPickupAddress(p.address);
                          setPickupCoords(p.coords);
                          setRouteMetrics(null);
                        }}
                        onClear={() => {
                          setPickupAddress('');
                          setPickupCoords(null);
                          setRouteMetrics(null);
                          setGpsStatus('idle');
                        }}
                      />
                    </div>
                    {gpsStatus !== 'idle' && (
                      <div className="text-[11px] text-slate-600 mt-1">
                        {gpsStatus === 'active' && t(lang, 'gpsLiveActive')}
                        {gpsStatus === 'denied' && t(lang, 'gpsDenied')}
                        {gpsStatus === 'unavailable' && t(lang, 'gpsUnavailable')}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {districtHubs.slice(0, 5).map((hub) => (
                        <button
                          key={hub.id}
                          type="button"
                          onClick={() => handleSelectHub(hub, pickupCoords ? 'drop' : 'pickup')}
                          className="text-xs px-2.5 py-1 rounded-md bg-slate-100 hover:bg-[#EFF4FF] hover:text-[#1D4ED8] text-slate-700 transition-colors"
                        >
                          {lang === 'hi' ? hub.nameHi : hub.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-slate-700">{t(lang, 'dropLocation')}</label>
                      <button
                        type="button"
                        onClick={() => setPickMode(pickMode === 'drop' ? null : 'drop')}
                        className={`text-xs font-medium ${pickMode === 'drop' ? 'text-[#1D4ED8] underline' : 'text-slate-500 hover:text-[#1D4ED8]'}`}
                      >
                        {pickMode === 'drop' ? 'Click map now...' : 'Tap map to set'}
                      </button>
                    </div>
                    <div className="px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50/70 focus-within:border-[#1D4ED8] focus-within:bg-white transition-colors">
                      <PlaceSearchInput
                        placeholder={t(lang, 'dropLocation')}
                        valueLabel={dropAddress}
                        biasCenter={districtInfo.center}
                        onSelect={(p) => {
                          setDropAddress(p.address);
                          setDropCoords(p.coords);
                          setRouteMetrics(null);
                        }}
                        onClear={() => {
                          setDropAddress('');
                          setDropCoords(null);
                          setRouteMetrics(null);
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Vehicle selection */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-700">{t(lang, 'selectVehicle')}</span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {effectiveDistKm ? `${effectiveDistKm} km` : 'Sample 5 km estimate'}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {config.vehicles
                      .filter((v) => v.active)
                      .map((v) => {
                        const est = fareEstimates[v.id];
                        const isSelected = selectedVehicle === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => setSelectedVehicle(v.id)}
                            className={`w-full flex items-center gap-3.5 p-2.5 rounded-xl border text-left transition-all ${
                              isSelected
                                ? 'border-[#1D4ED8] bg-[#EFF4FF]/70'
                                : 'border-slate-200 hover:border-slate-300 bg-white'
                            }`}
                          >
                            <div className="w-20 h-14 rounded-lg overflow-hidden bg-[#F4F7FB] shrink-0">
                              <img
                                src={getVehicleImage(v.id)}
                                alt={v.nameEn}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="font-display font-bold text-sm text-[#0B1B3B] flex items-center justify-between gap-2">
                                <span className="truncate">{lang === 'hi' ? v.nameHi : v.nameEn}</span>
                                <span className="font-mono text-base tabular-nums shrink-0">{formatINR(est.final)}</span>
                              </div>
                              <div className="text-xs text-slate-600 mt-0.5 truncate">
                                {lang === 'hi' ? v.descriptionHi : v.descriptionEn}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                                {est.mins} min · {v.capacity} seat{v.capacity > 1 ? 's' : ''}
                                {est.discount > 0 ? ` · Saved ${formatINR(est.discount)}` : ''}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* Promo & Payment Method */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">{t(lang, 'promoCode')}</label>
                    <div className="flex gap-1.5">
                      <input
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                        placeholder="SUPAUL20"
                        className="flex-1 min-w-0 px-3 py-2 text-xs font-mono uppercase rounded-lg border border-slate-300 outline-none focus:border-[#1D4ED8]"
                      />
                      <button
                        type="button"
                        onClick={handleApplyPromo}
                        className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#0B1B3B] whitespace-nowrap"
                      >
                        {t(lang, 'apply')}
                      </button>
                    </div>
                    {promoFeedback && <p className="text-[11px] text-[#1D4ED8] mt-1">{promoFeedback}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">{t(lang, 'paymentMethod')}</label>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                      {(
                        [
                          ['cash', t(lang, 'cash'), Banknote],
                          ['upi', t(lang, 'upi'), Smartphone],
                          ['online', t(lang, 'online'), CreditCard],
                        ] as const
                      ).map(([m, label, Icon]) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setPaymentMethod(m)}
                          className={`py-1.5 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
                            paymentMethod === m ? 'bg-white text-[#0B1B3B] shadow-sm' : 'text-slate-600'
                          }`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Transparent Commission Split */}
                <div className="px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] flex items-center justify-between text-xs text-slate-600">
                  <span>{t(lang, 'commissionBreakdown')}</span>
                  <span className="font-mono tabular-nums">
                    RapiGo {config.settings.commissionPercent}%: {formatINR(fareEstimates[selectedVehicle].commission)} · Driver: {formatINR(fareEstimates[selectedVehicle].driverEarn)}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={bookingBusy}
                  onClick={handleBookRide}
                  className="w-full py-3.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-display font-bold text-sm transition-colors shadow-sm disabled:opacity-60"
                >
                  {bookingBusy
                    ? 'Booking...'
                    : `${t(lang, 'confirmBooking')} · ${formatINR(fareEstimates[selectedVehicle].final)}`}
                </button>
                <p className="text-[11px] text-slate-500 text-center">{t(lang, 'locationConsent')}</p>
              </div>
            )}
          </div>

          {/* Right Panel: Live Google Map */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            <div className="w-full h-[420px] lg:h-full lg:min-h-[600px] rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-sm">
              <RapiGoMapView
                lang={lang}
                pickup={mapPickup}
                drop={mapDrop}
                pickupLabel={activeRide?.pickupAddress || pickupAddress}
                dropLabel={activeRide?.dropAddress || dropAddress}
                vehicleType={activeRide?.vehicleType || selectedVehicle}
                nearbyDrivers={districtDrivers}
                activeDriverLocation={activeDriverPin}
                activeDriverLabel={activeRide?.driverName}
                activeDriverGpsSource={activeDriverRecord?.gpsSource}
                centerOverride={mapCenterOverride}
                recenterKey={mapRecenterKey}
                onRouteMetrics={setRouteMetrics}
                onMapPick={(coords) => {
                  if (pickMode === 'pickup') {
                    setPickupCoords(coords);
                    setPickupAddress(`Pinned Pickup (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`);
                    setPickMode(null);
                  } else if (pickMode === 'drop') {
                    setDropCoords(coords);
                    setDropAddress(`Pinned Drop (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`);
                    setPickMode(null);
                  }
                }}
              >
                {pickMode && (
                  <div className="absolute top-3 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-[#0B1B3B] text-white text-xs font-semibold shadow-lg">
                    Tap anywhere on map to set {pickMode}
                  </div>
                )}
                <div className="hidden sm:flex items-center gap-3 absolute bottom-4 left-4 px-3.5 py-2 rounded-xl bg-white/95 backdrop-blur border border-slate-200 shadow-sm text-xs text-[#0B1B3B]">
                  <span className="font-semibold font-mono tabular-nums">{districtDrivers.length} online in {selectedDistrict}</span>
                  <span className="text-slate-300">|</span>
                  <span className="text-slate-600">{nearbyDrivers.length} across 4 districts</span>
                </div>
              </RapiGoMapView>
            </div>
          </div>
        </div>
      )}

      {/* Below-the-fold Hero Strip on Book Tab */}
      {activeTab === 'book' && (
        <div className="mt-8 rounded-2xl overflow-hidden border border-slate-200 bg-white grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-5 relative min-h-[200px]">
            <img
              src={RAPIGO_ASSETS.hero}
              alt="Bihar district highways and bridges"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-7 p-6 lg:p-8 flex flex-col justify-center">
            <div className="text-xs font-semibold text-[#1D4ED8] mb-1">
              {config.settings.launchLocation} · 100% Founder Owned
            </div>
            <h2 className="font-display text-2xl font-bold text-[#0B1B3B] text-balance">
              Transparent fares across Supaul, Madhubani, Saharsa &amp; Darbhanga
            </h2>
            <p className="text-sm text-slate-600 mt-2 max-w-2xl">
              Every completed ride automatically shares {config.settings.commissionPercent}% with RapiGo and sends {100 - config.settings.commissionPercent}% directly to verified local drivers. Built for Android, iOS &amp; web across Mithila and Kosi.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 pt-5 border-t border-slate-100">
              <div>
                <div className="font-mono font-bold text-lg text-[#0B1B3B] tabular-nums">{config.settings.commissionPercent}%</div>
                <div className="text-xs text-slate-500">Platform Fee</div>
              </div>
              <div>
                <div className="font-mono font-bold text-lg text-[#0B1B3B] tabular-nums">{100 - config.settings.commissionPercent}%</div>
                <div className="text-xs text-slate-500">Driver Share</div>
              </div>
              <div>
                <div className="font-mono font-bold text-lg text-[#0B1B3B] tabular-nums">4</div>
                <div className="text-xs text-slate-500">Active Districts</div>
              </div>
              <div>
                <div className="font-mono font-bold text-lg text-[#0B1B3B] tabular-nums">{config.serviceAreas.length}</div>
                <div className="text-xs text-slate-500">Service Hubs</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <h2 className="font-display text-xl font-bold text-[#0B1B3B] mb-4">{t(lang, 'history')}</h2>
          {!session || session.role !== 'customer' ? (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-600 mb-4">Sign in with your mobile number to view your RapiGo ride history.</p>
              <button
                type="button"
                onClick={() => onRequireLogin('customer')}
                className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white text-sm font-semibold"
              >
                {t(lang, 'signIn')}
              </button>
            </div>
          ) : rides.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">{t(lang, 'noRidesYet')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="py-3 pr-4 font-semibold">Booking</th>
                    <th className="py-3 pr-4 font-semibold">District</th>
                    <th className="py-3 pr-4 font-semibold">Route</th>
                    <th className="py-3 pr-4 font-semibold">Vehicle</th>
                    <th className="py-3 pr-4 font-semibold">Status</th>
                    <th className="py-3 pr-4 font-semibold">Payment</th>
                    <th className="py-3 text-right font-semibold">Fare</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rides.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-4 font-mono text-xs text-[#0B1B3B]">{r.bookingCode}</td>
                      <td className="py-3 pr-4 text-xs font-medium text-slate-700">{r.district || 'Supaul'}</td>
                      <td className="py-3 pr-4">
                        <div className="font-medium text-[#0B1B3B] truncate max-w-[260px]">{r.pickupAddress}</div>
                        <div className="text-xs text-slate-500 truncate max-w-[260px]">→ {r.dropAddress}</div>
                      </td>
                      <td className="py-3 pr-4 capitalize text-slate-700">{r.vehicleType}</td>
                      <td className="py-3 pr-4 text-xs text-slate-700">
                        <span className="inline-flex items-center gap-1 capitalize">
                          {r.status === 'completed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          ) : r.status === 'cancelled' ? (
                            <XCircle className="w-3.5 h-3.5 text-red-600" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-[#1D4ED8]" />
                          )}
                          {r.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600 uppercase">
                        {r.paymentMethod} · {r.paymentStatus.replace('_', ' ')}
                      </td>
                      <td className="py-3 text-right font-mono font-semibold text-[#0B1B3B] tabular-nums">
                        {formatINR(r.finalFare)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'profile' && (
        <div className="max-w-lg bg-white border border-slate-200 rounded-2xl p-6">
          <h2 className="font-display text-xl font-bold text-[#0B1B3B] mb-4">{t(lang, 'profile')}</h2>
          {!session || session.role !== 'customer' || !profile ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-600 mb-4">Sign in to manage your customer profile.</p>
              <button
                type="button"
                onClick={() => onRequireLogin('customer')}
                className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white text-sm font-semibold"
              >
                {t(lang, 'signIn')}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number</label>
                <input readOnly value={`+91 ${profile.phone}`} className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 rounded-xl border border-slate-200 text-slate-600" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 outline-none focus:border-[#1D4ED8]" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                <input value={editEmail} onChange={(e) => setEditEmail(e.target.value)} placeholder="optional@email.com" className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 outline-none focus:border-[#1D4ED8]" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Default Service Area</label>
                <select value={editArea} onChange={(e) => setEditArea(e.target.value)} className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white outline-none focus:border-[#1D4ED8]">
                  {config.serviceAreas.map((a) => (
                    <option key={a.id} value={a.name}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" className="w-full py-3 rounded-xl bg-[#0B1B3B] text-white text-sm font-semibold">
                Save Profile
              </button>
            </form>
          )}
        </div>
      )}

      {activeTab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6">
            <h2 className="font-display text-xl font-bold text-[#0B1B3B] mb-2">{t(lang, 'support')}</h2>
            <p className="text-sm text-slate-600 mb-4">
              Founder support helpline: <span className="font-mono font-semibold text-[#0B1B3B]">{config.settings.supportPhone}</span> · Email: {config.settings.founderEmail}
            </p>
            <form onSubmit={handleSubmitComplaint} className="space-y-3">
              <input
                required
                value={cmpSubject}
                onChange={(e) => setCmpSubject(e.target.value)}
                placeholder="Subject (e.g., Fare issue, Lost item)"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 outline-none focus:border-[#1D4ED8]"
              />
              <input
                value={cmpRideCode}
                onChange={(e) => setCmpRideCode(e.target.value)}
                placeholder="Booking code (optional, e.g. RG-1001)"
                className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-300 outline-none focus:border-[#1D4ED8]"
              />
              <textarea
                required
                rows={4}
                value={cmpMessage}
                onChange={(e) => setCmpMessage(e.target.value)}
                placeholder="Describe your issue..."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 outline-none focus:border-[#1D4ED8]"
              />
              <button type="submit" className="w-full py-3 rounded-xl bg-[#1D4ED8] text-white text-sm font-semibold">
                Submit Complaint / Feedback
              </button>
            </form>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-6">
            <h2 className="font-display text-lg font-bold text-[#0B1B3B] mb-3">Latest Updates</h2>
            <div className="divide-y divide-slate-100">
              {config.notifications
                .filter((n) => n.audience === 'all' || n.audience === 'customers')
                .map((n) => (
                  <div key={n.id} className="py-3">
                    <div className="font-semibold text-sm text-[#0B1B3B]">{n.title}</div>
                    <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile fixed bottom navigation bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur border-t border-slate-200 grid grid-cols-4 h-16">
        {(
          [
            ['book', t(lang, 'bookRide'), CarFront],
            ['history', t(lang, 'history'), Clock],
            ['profile', t(lang, 'profile'), User],
            ['support', t(lang, 'support'), LifeBuoy],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] ${
              activeTab === id ? 'text-[#1D4ED8]' : 'text-slate-500'
            }`}
          >
            <Icon className="w-5 h-5" />
            <span className="text-[10px] font-semibold">{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
