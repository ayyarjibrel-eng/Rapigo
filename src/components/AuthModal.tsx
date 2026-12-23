import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import { DISTRICTS } from '../lib/assets';
import { t } from '../lib/i18n';
import type { AuthSession, IntegrationStatus, Language, ServiceArea, SupportedDistrict, VehicleType } from '../types';
import { X, ShieldCheck, Phone, Upload, Camera, Info, CheckCircle2 } from 'lucide-react';

interface AuthModalProps {
  open: boolean;
  initialRole: 'customer' | 'driver' | 'admin';
  lang: Language;
  serviceAreas: ServiceArea[];
  integrations?: IntegrationStatus;
  onClose: () => void;
  onAuthenticated: (session: AuthSession) => void;
}

export function AuthModal({
  open,
  initialRole,
  lang,
  serviceAreas,
  integrations,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [role, setRole] = useState<'customer' | 'driver' | 'admin'>(initialRole);
  const [step, setStep] = useState<'phone' | 'otp' | 'driver_register'>('phone');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [otp, setOtp] = useState('');
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);
  const [smsDeliveryMode, setSmsDeliveryMode] = useState<'sms' | 'preview' | null>(null);
  const [smsProvider, setSmsProvider] = useState<string | null>(null);
  const [district, setDistrict] = useState<SupportedDistrict>('Supaul');

  // Driver registration fields
  const [vehicleType, setVehicleType] = useState<VehicleType>('bike');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [aadhaarLast4, setAadhaarLast4] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [rcDocumentName, setRcDocumentName] = useState('');
  const [area, setArea] = useState('Supaul');
  const [selfieUploaded, setSelfieUploaded] = useState(false);

  // Admin fields
  const [adminNeedsSetup, setAdminNeedsSetup] = useState(false);
  const [adminEmail, setAdminEmail] = useState('ayyarjibrel@gmail.com');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setRole(initialRole);
    setStep('phone');
    setError(null);
    setOtp('');
    setPreviewOtp(null);
    setSmsDeliveryMode(null);
    setSmsProvider(null);
    setAdminPassword('');
    setAdminConfirmPassword('');

    void apiRequest<{ needsSetup: boolean; founderEmail: string }>('/api/admin/status')
      .then((res) => {
        setAdminNeedsSetup(res.needsSetup);
        setAdminEmail(res.founderEmail || 'ayyarjibrel@gmail.com');
      })
      .catch(() => {});
  }, [open, initialRole]);

  if (!open) return null;

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        previewOtp?: string;
        deliveryMode?: 'sms' | 'preview';
        provider?: string;
      }>('/api/auth/send-otp', {
        method: 'POST',
        body: { phone: phone.trim(), role },
      });
      setSmsDeliveryMode(res.deliveryMode || (res.previewOtp ? 'preview' : 'sms'));
      setSmsProvider(res.provider || null);
      setPreviewOtp(res.previewOtp || null);
      setStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        session?: AuthSession;
        needsDriverRegistration?: boolean;
      }>('/api/auth/verify-otp', {
        method: 'POST',
        body: { phone: phone.trim(), otp: otp.trim(), role, name: name.trim(), district },
      });
      if (res.needsDriverRegistration) {
        const firstHub = serviceAreas.find((a) => a.district.toLowerCase() === district.toLowerCase());
        if (firstHub) setArea(firstHub.name);
        setStep('driver_register');
        return;
      }
      if (res.session) {
        onAuthenticated(res.session);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDriverRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ session: AuthSession }>('/api/driver/register', {
        method: 'POST',
        body: {
          name: name.trim(),
          phone: phone.trim(),
          vehicleType,
          vehicleNumber: vehicleNumber.trim(),
          vehicleModel: vehicleModel.trim(),
          aadhaarLast4: aadhaarLast4.trim(),
          licenseNumber: licenseNumber.trim(),
          rcDocumentName: rcDocumentName || 'vehicle_rc_upload.pdf',
          area,
          district,
          selfieUploaded,
        },
      });
      onAuthenticated(res.session);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (adminNeedsSetup && adminPassword !== adminConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const endpoint = adminNeedsSetup ? '/api/admin/setup' : '/api/admin/login';
      const res = await apiRequest<{ session: AuthSession }>(endpoint, {
        method: 'POST',
        body: { email: adminEmail.trim(), password: adminPassword },
      });
      onAuthenticated(res.session);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1B3B]/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-sheet max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0B1B3B]">
              {role === 'admin'
                ? adminNeedsSetup
                  ? 'Claim Founder Admin Password'
                  : 'Owner Admin Sign In'
                : step === 'driver_register'
                  ? t(lang, 'registerDriver')
                  : t(lang, 'loginTitle')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {role === 'admin' ? 'Founder access · Ayyar Jibrel' : 'RapiGo · Supaul · Madhubani · Saharsa · Darbhanga'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-600"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Role switcher */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
            {(['customer', 'driver', 'admin'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setRole(r);
                  setStep('phone');
                  setError(null);
                  setPreviewOtp(null);
                  setSmsDeliveryMode(null);
                  setSmsProvider(null);
                }}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  role === r ? 'bg-white text-[#0B1B3B] shadow-sm' : 'text-slate-600 hover:text-[#0B1B3B]'
                }`}
              >
                {r === 'customer' ? t(lang, 'customerMode') : r === 'driver' ? t(lang, 'driverMode') : 'Admin'}
              </button>
            ))}
          </div>
        </div>

        <div className="p-6">
          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          {role === 'admin' ? (
            <form onSubmit={handleAdminSubmit} className="space-y-4">
              {adminNeedsSetup && (
                <div className="p-3 rounded-xl bg-[#EFF4FF] border border-blue-200 text-xs text-[#0B1B3B] flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
                  <span>
                    First-time setup: choose a strong password (8+ chars) for founder account <strong>{adminEmail}</strong>. Once saved, this setup screen locks automatically.
                  </span>
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Founder Email</label>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/20 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {adminNeedsSetup ? 'Create Founder Password' : 'Password'}
                </label>
                <input
                  type="password"
                  required
                  minLength={adminNeedsSetup ? 8 : 1}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder={adminNeedsSetup ? 'Minimum 8 characters' : 'Enter password'}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/20 outline-none"
                />
              </div>
              {adminNeedsSetup && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Confirm Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={adminConfirmPassword}
                    onChange={(e) => setAdminConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/20 outline-none"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#0B1B3B] hover:bg-[#142A57] text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {loading ? 'Verifying...' : adminNeedsSetup ? 'Set Password & Enter Admin Panel' : 'Sign In to Admin Panel'}
              </button>
            </form>
          ) : step === 'phone' ? (
            <form onSubmit={handleSendOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t(lang, 'namePlaceholder')}</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={role === 'customer' ? 'Rahul Kumar' : 'Vikash Yadav'}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/20 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t(lang, 'phonePlaceholder')}</label>
                <div className="flex items-center rounded-xl border border-slate-300 focus-within:border-[#1D4ED8] focus-within:ring-2 focus-within:ring-[#1D4ED8]/20 overflow-hidden">
                  <span className="px-3 py-2.5 bg-slate-50 text-sm text-slate-600 font-mono border-r border-slate-200">
                    +91
                  </span>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    pattern="[6-9][0-9]{9}"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="9876543210"
                    className="w-full px-3 py-2.5 text-sm font-mono outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t(lang, 'selectDistrict')}</label>
                <select
                  value={district}
                  onChange={(e) => {
                    const next = e.target.value as SupportedDistrict;
                    setDistrict(next);
                    const firstHub = serviceAreas.find((a) => a.district.toLowerCase() === next.toLowerCase());
                    if (firstHub) setArea(firstHub.name);
                  }}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white focus:border-[#1D4ED8] outline-none"
                >
                  {DISTRICTS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {lang === 'hi' ? `${d.nameHi} (${d.name})` : d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="text-xs text-slate-500 flex flex-wrap gap-x-2 gap-y-1">
                <span>Test accounts:</span>
                {role === 'customer' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPhone('9876543210');
                      setName('Rahul Kumar');
                    }}
                    className="text-[#1D4ED8] hover:underline font-mono"
                  >
                    9876543210
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setPhone('9431011223');
                        setName('Vikash Yadav');
                      }}
                      className="text-[#1D4ED8] hover:underline font-mono"
                    >
                      9431011223 (Bike)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPhone('9431099887');
                        setName('Suresh Mandal');
                      }}
                      className="text-[#1D4ED8] hover:underline font-mono"
                    >
                      9431099887 (Auto)
                    </button>
                  </>
                )}
              </div>
              <div className="text-[11px] text-slate-500">
                {integrations?.smsConfigured
                  ? `Live SMS OTP enabled via ${integrations.smsMode.toUpperCase()}.`
                  : lang === 'hi'
                    ? 'टेस्ट मोड: SMS गेटवे Secrets अभी सेट नहीं हैं, इसलिए प्रीव्यू OTP दिखाया जाएगा।'
                    : 'Test mode: SMS gateway secrets are not configured yet, so a preview OTP will be shown.'}
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Phone className="w-4 h-4" />
                <span>{loading ? 'Sending...' : t(lang, 'sendOtp')}</span>
              </button>
            </form>
          ) : step === 'otp' ? (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              {smsDeliveryMode === 'sms' ? (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    {lang === 'hi'
                      ? `6 अंकों का OTP ${(smsProvider || 'SMS').toUpperCase()} द्वारा +91 ${phone} पर भेजा गया है।`
                      : `6-digit OTP sent via ${(smsProvider || 'SMS').toUpperCase()} to +91 ${phone}.`}
                  </span>
                </div>
              ) : previewOtp ? (
                <div className="p-3 rounded-xl bg-[#EFF4FF] border border-blue-200 text-xs text-[#0B1B3B] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{t(lang, 'previewOtpNote')}</span>
                    <button
                      type="button"
                      onClick={() => setOtp(previewOtp)}
                      className="font-mono font-bold text-sm text-[#1D4ED8] tracking-widest hover:underline"
                    >
                      {previewOtp}
                    </button>
                  </div>
                  <div className="flex items-start gap-1.5 text-[11px] text-slate-600">
                    <Info className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0 mt-0.5" />
                    <span>
                      {lang === 'hi'
                        ? 'टेस्ट मोड: असली SMS भेजने के लिए Settings → Secrets में MSG91 या Fast2SMS keys जोड़ें।'
                        : 'Test mode: add MSG91 or Fast2SMS secrets in Settings → Secrets to send real SMS.'}
                    </span>
                  </div>
                </div>
              ) : null}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Enter 6-digit OTP for +91 {phone}
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="• • • • • •"
                  className="w-full px-4 py-3 text-center text-xl font-mono tracking-[0.4em] rounded-xl border border-slate-300 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/20 outline-none"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep('phone')}
                  className="px-4 py-3 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-3 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {loading ? 'Verifying...' : t(lang, 'verifyOtp')}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleDriverRegister} className="space-y-3">
              <div className="text-xs text-slate-600 mb-2">
                New driver partner for <strong>+91 {phone}</strong>. Complete verification documents for Admin approval.
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Driver full name"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">District</label>
                  <select
                    value={district}
                    onChange={(e) => {
                      const next = e.target.value as SupportedDistrict;
                      setDistrict(next);
                      const firstHub = serviceAreas.find((a) => a.district.toLowerCase() === next.toLowerCase());
                      if (firstHub) setArea(firstHub.name);
                    }}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 outline-none focus:border-[#1D4ED8] bg-white"
                  >
                    {DISTRICTS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {lang === 'hi' ? d.nameHi : d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Service Area Hub</label>
                  <select
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 outline-none focus:border-[#1D4ED8] bg-white"
                  >
                    {serviceAreas
                      .filter((a) => a.district.toLowerCase() === district.toLowerCase())
                      .map((a) => (
                        <option key={a.id} value={a.name}>
                          {lang === 'hi' ? a.nameHi : a.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vehicle Type</label>
                  <select
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 outline-none focus:border-[#1D4ED8] bg-white"
                  >
                    <option value="bike">RapiGo Bike</option>
                    <option value="auto">RapiGo Auto</option>
                    <option value="car">RapiGo Car</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vehicle Reg No.</label>
                  <input
                    required
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                    placeholder="BR 50 B 1234"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vehicle Model</label>
                  <input
                    required
                    value={vehicleModel}
                    onChange={(e) => setVehicleModel(e.target.value)}
                    placeholder="Honda Shine"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Aadhaar Last 4</label>
                  <input
                    required
                    maxLength={4}
                    pattern="\d{4}"
                    value={aadhaarLast4}
                    onChange={(e) => setAadhaarLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="4821"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Driving Licence</label>
                  <input
                    required
                    value={licenseNumber}
                    onChange={(e) => setLicenseNumber(e.target.value.toUpperCase())}
                    placeholder="BR50-2024-001234"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 outline-none focus:border-[#1D4ED8]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-dashed border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  <span className="truncate">{rcDocumentName || 'Upload RC'}</span>
                  <input
                    type="file"
                    className="hidden"
                    accept="image/*,.pdf"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) setRcDocumentName(file.name);
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setSelfieUploaded(true)}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border text-xs font-medium transition-colors ${
                    selfieUploaded
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : 'border-dashed border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{selfieUploaded ? 'Selfie Captured' : 'Take Selfie'}</span>
                </button>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 mt-2 rounded-xl bg-[#0B1B3B] hover:bg-[#142A57] text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {loading ? 'Submitting...' : 'Submit for Admin Approval'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
