import { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { apiRequest } from '../lib/api';
import { DISTRICTS } from '../lib/assets';
import { formatINR } from '../lib/i18n';
import type { AdminDashboardData, AuthSession, DriverApprovalStatus } from '../types';
import {
  LayoutDashboard,
  Users,
  CarFront,
  Route,
  Wallet,
  MessageSquare,
  SlidersHorizontal,
  MapPin,
  Bell,
  ShieldCheck,
  Download,
  Printer,
  CheckCircle2,
  XCircle,
  Ban,
} from 'lucide-react';

interface AdminViewProps {
  session: AuthSession | null;
  onRequireLogin: (role: 'admin') => void;
  refreshTrigger: number;
}

type AdminSection =
  | 'overview'
  | 'drivers'
  | 'customers'
  | 'rides'
  | 'payments'
  | 'complaints'
  | 'fares'
  | 'areas'
  | 'notifications'
  | 'legal';

export function AdminView({ session, onRequireLogin, refreshTrigger }: AdminViewProps) {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [section, setSection] = useState<AdminSection>('overview');
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Settings drafts
  const [commissionDraft, setCommissionDraft] = useState('15');
  const [upiDraft, setUpiDraft] = useState('');
  const [supportDraft, setSupportDraft] = useState('');
  const [gstDraft, setGstDraft] = useState('');

  // Add Service Area
  const [newAreaName, setNewAreaName] = useState('');
  const [newAreaNameHi, setNewAreaNameHi] = useState('');
  const [newAreaDistrict, setNewAreaDistrict] = useState('Supaul');
  const [newAreaState, setNewAreaState] = useState('Bihar');

  // Add Promo
  const [promoCode, setPromoCode] = useState('');
  const [promoDesc, setPromoDesc] = useState('');
  const [promoType, setPromoType] = useState<'percent' | 'flat'>('percent');
  const [promoVal, setPromoVal] = useState('15');

  // Notification
  const [notifAudience, setNotifAudience] = useState<'all' | 'customers' | 'drivers'>('all');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMsg, setNotifMsg] = useState('');

  // Search & District filter
  const [rideFilter, setRideFilter] = useState<'all' | 'active' | 'completed' | 'cancelled'>('all');
  const [districtFilter, setDistrictFilter] = useState<string>('all');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  }, []);

  const loadAdmin = useCallback(async () => {
    if (!session || session.role !== 'admin') {
      setData(null);
      return;
    }
    try {
      const res = await apiRequest<AdminDashboardData>('/api/admin/dashboard', { token: session.token });
      setData(res);
      setCommissionDraft(String(res.settings.commissionPercent));
      setUpiDraft(res.settings.upiMerchantId);
      setSupportDraft(res.settings.supportPhone);
      setGstDraft(res.settings.gstNumber);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin dashboard');
    }
  }, [session]);

  useEffect(() => {
    void loadAdmin();
  }, [loadAdmin, refreshTrigger]);

  if (!session || session.role !== 'admin') {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 lg:p-12">
          <ShieldCheck className="w-10 h-10 text-[#0B1B3B] mx-auto mb-3" />
          <h1 className="font-display text-2xl font-bold text-[#0B1B3B]">
            Owner Admin Panel
          </h1>
          <p className="text-sm text-slate-600 mt-2 max-w-md mx-auto">
            Restricted strictly to founder <strong>Ayyar Jibrel</strong> (ayyarjibrel@gmail.com). Sign in to manage drivers, fares, 15% commission, payments, service areas, and reports.
          </p>
          <button
            type="button"
            onClick={() => onRequireLogin('admin')}
            className="mt-6 px-7 py-3 rounded-xl bg-[#0B1B3B] hover:bg-[#142A57] text-white text-sm font-semibold transition-colors"
          >
            Founder Admin Sign In
          </button>
        </div>
      </div>
    );
  }

  if (error) {
    return <div className="max-w-4xl mx-auto px-4 py-12 text-center text-sm text-red-700">{error}</div>;
  }

  if (!data) {
    return <div className="max-w-4xl mx-auto px-4 py-12 text-center text-sm text-slate-500">Loading founder dashboard...</div>;
  }

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const summaryRows = [
      { Metric: 'Total Customers', Value: data.summary.totalCustomers },
      { Metric: 'Total Drivers', Value: data.summary.totalDrivers },
      { Metric: 'Approved Drivers', Value: data.summary.approvedDrivers },
      { Metric: 'Pending Driver Approvals', Value: data.summary.pendingDrivers },
      { Metric: 'Total Bike Rides', Value: data.summary.totalBikeRides },
      { Metric: 'Total Auto Rides', Value: data.summary.totalAutoRides },
      { Metric: 'Total Car Rides', Value: data.summary.totalCarRides },
      { Metric: 'Completed Rides', Value: data.summary.completedRides },
      { Metric: 'Cancelled Rides', Value: data.summary.cancelledRides },
      { Metric: 'Total Booking Revenue (INR)', Value: data.summary.totalBookingRevenue },
      { Metric: `RapiGo Commission (${data.settings.commissionPercent}%)`, Value: data.summary.totalCommission },
      { Metric: 'Driver Earnings (INR)', Value: data.summary.totalDriverEarnings },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.summary.districtStats || []), 'District_Reports');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.rides), 'Rides');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.payments), 'Payments');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.drivers), 'Drivers');
    XLSX.writeFile(wb, `RapiGo_Report_${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast('Excel report (with District_Reports sheet) downloaded.');
  };

  const handleDriverAction = async (
    driverId: string,
    payload: {
      approvalStatus?: DriverApprovalStatus;
      aadhaarVerified?: boolean;
      licenseVerified?: boolean;
      rcVerified?: boolean;
    },
  ) => {
    try {
      await apiRequest(`/api/admin/drivers/${driverId}/status`, {
        method: 'PUT',
        token: session.token,
        body: payload,
      });
      showToast('Driver record updated.');
      await loadAdmin();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PUT',
        token: session.token,
        body: {
          commissionPercent: Number(commissionDraft),
          upiMerchantId: upiDraft,
          supportPhone: supportDraft,
          gstNumber: gstDraft,
        },
      });
      showToast('Platform settings saved and live across app.');
      await loadAdmin();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed');
    }
  };

  const handleUpdateVehicle = async (id: string, patch: Record<string, unknown>) => {
    try {
      await apiRequest(`/api/admin/vehicles/${id}`, {
        method: 'PUT',
        token: session.token,
        body: patch,
      });
      showToast('Vehicle fare configuration updated.');
      await loadAdmin();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleVerifyPayment = async (id: string) => {
    try {
      await apiRequest(`/api/admin/payments/${id}/verify`, { method: 'PUT', token: session.token });
      showToast('Payment marked verified.');
      await loadAdmin();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleRefund = async (id: string, amount: number) => {
    try {
      await apiRequest(`/api/admin/payments/${id}/refund`, {
        method: 'POST',
        token: session.token,
        body: { refundAmount: amount, refundReason: 'Refunded by Founder Admin' },
      });
      showToast(`Refund of ${formatINR(amount)} recorded.`);
      await loadAdmin();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Refund failed');
    }
  };

  const handleAddArea = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/service-areas', {
        method: 'POST',
        token: session.token,
        body: { name: newAreaName, nameHi: newAreaNameHi, district: newAreaDistrict, state: newAreaState },
      });
      setNewAreaName('');
      setNewAreaNameHi('');
      showToast('New service area added.');
      await loadAdmin();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleAddPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/promos', {
        method: 'POST',
        token: session.token,
        body: {
          code: promoCode,
          description: promoDesc,
          discountType: promoType,
          discountValue: Number(promoVal),
          maxDiscount: 60,
          minFare: 40,
        },
      });
      setPromoCode('');
      setPromoDesc('');
      showToast('Promo code created.');
      await loadAdmin();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/notifications', {
        method: 'POST',
        token: session.token,
        body: { audience: notifAudience, title: notifTitle, message: notifMsg },
      });
      setNotifTitle('');
      setNotifMsg('');
      showToast('Notification broadcast sent.');
      await loadAdmin();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed');
    }
  };

  const matchesDistrict = (d?: string | null) =>
    districtFilter === 'all' || (d || 'Supaul').toLowerCase() === districtFilter.toLowerCase();

  const filteredDrivers = data.drivers.filter((d) => matchesDistrict(d.district));
  const filteredCustomers = data.customers.filter((c) => matchesDistrict(c.district));
  const filteredPayments = data.payments.filter((p) => matchesDistrict(p.district));
  const filteredAreas = data.serviceAreas.filter((a) => matchesDistrict(a.district));

  const filteredRides = data.rides.filter((r) => {
    if (!matchesDistrict(r.district)) return false;
    if (rideFilter === 'active') return ['searching', 'accepted', 'arrived', 'in_progress'].includes(r.status);
    if (rideFilter === 'completed') return r.status === 'completed';
    if (rideFilter === 'cancelled') return r.status === 'cancelled';
    return true;
  });

  const navItems: Array<[AdminSection, string, typeof LayoutDashboard]> = [
    ['overview', 'Overview & Analytics', LayoutDashboard],
    ['drivers', `Drivers (${data.summary.pendingDrivers} pending)`, CarFront],
    ['customers', 'Customers', Users],
    ['rides', 'Rides', Route],
    ['payments', 'Payments & Refunds', Wallet],
    ['complaints', 'Complaints', MessageSquare],
    ['fares', 'Fares & Commission', SlidersHorizontal],
    ['areas', 'Areas & Promos', MapPin],
    ['notifications', 'Alerts & Audit Logs', Bell],
    ['legal', 'Launch & Legal', ShieldCheck],
  ];

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6">
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-xl bg-[#0B1B3B] text-white text-sm font-medium shadow-xl no-print">
          {toast}
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Sidebar */}
        <aside className="lg:w-64 shrink-0 no-print">
          <div className="bg-[#0B1B3B] text-white rounded-2xl p-4">
            <div className="px-3 pb-4 mb-3 border-b border-white/10">
              <div className="font-display font-bold text-base">Owner Control Center</div>
              <div className="text-xs text-blue-200 mt-0.5">{data.settings.founderName}</div>
              <div className="text-[11px] text-slate-400 truncate">{data.settings.founderEmail}</div>
            </div>
            <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
              {navItems.map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSection(id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 text-left ${
                    section === id ? 'bg-[#1D4ED8] text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 print-container">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#0B1B3B]">
                {navItems.find((x) => x[0] === section)?.[1]}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                RapiGo · 100% Founder Owned · {data.settings.launchLocation}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 no-print">
              <select
                value={districtFilter}
                onChange={(e) => setDistrictFilter(e.target.value)}
                aria-label="Filter by district"
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#0B1B3B] outline-none focus:border-[#1D4ED8]"
              >
                <option value="all">All Districts (4)</option>
                {DISTRICTS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleExportExcel}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0B1B3B] flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3.5 py-2 rounded-lg bg-[#0B1B3B] hover:bg-[#142A57] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> Print / PDF
              </button>
            </div>
          </div>

          {section === 'overview' && (
            <div className="space-y-6">
              {/* Primary Financial KPIs */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Total Booking Revenue</div>
                  <div className="font-mono text-2xl font-bold text-[#0B1B3B] mt-1 tabular-nums">
                    {formatINR(data.summary.totalBookingRevenue)}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">RapiGo Commission ({data.settings.commissionPercent}%)</div>
                  <div className="font-mono text-2xl font-bold text-[#1D4ED8] mt-1 tabular-nums">
                    {formatINR(data.summary.totalCommission)}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Driver Earnings ({100 - data.settings.commissionPercent}%)</div>
                  <div className="font-mono text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                    {formatINR(data.summary.totalDriverEarnings)}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Daily / Weekly / Monthly</div>
                  <div className="font-mono text-sm font-bold text-[#0B1B3B] mt-2 tabular-nums">
                    {formatINR(data.summary.dailyIncome)} / {formatINR(data.summary.weeklyIncome)} / {formatINR(data.summary.monthlyIncome)}
                  </div>
                </div>
              </div>

              {/* Operational KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
                {[
                  ['Customers', data.summary.totalCustomers],
                  ['Drivers', data.summary.totalDrivers],
                  ['Approved', data.summary.approvedDrivers],
                  ['Pending', data.summary.pendingDrivers],
                  ['Bike Rides', data.summary.totalBikeRides],
                  ['Auto Rides', data.summary.totalAutoRides],
                  ['Car Rides', data.summary.totalCarRides],
                  ['Active', data.summary.activeRides],
                ].map(([label, val]) => (
                  <div key={String(label)} className="bg-white border border-slate-200 rounded-xl p-3">
                    <div className="text-[11px] text-slate-500">{label}</div>
                    <div className="font-mono text-xl font-bold text-[#0B1B3B] mt-0.5 tabular-nums">{val}</div>
                  </div>
                ))}
              </div>

              {/* Analytics Charts */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5">
                  <h2 className="font-display text-base font-bold text-[#0B1B3B] mb-4">
                    7-Day Revenue, Commission & Driver Earnings
                  </h2>
                  <div className="h-[260px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.summary.dailySeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#475569' }} />
                        <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
                        <Tooltip formatter={(value) => formatINR(Number(value))} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="revenue" name="Total Fare" fill="#0B1B3B" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="driverEarnings" name="Driver Share" fill="#059669" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="commission" name="RapiGo Fee" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5">
                  <h2 className="font-display text-base font-bold text-[#0B1B3B] mb-4">Vehicle Revenue Split</h2>
                  <div className="h-[260px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.summary.vehicleSplit}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                        <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
                        <Tooltip formatter={(value) => formatINR(Number(value))} />
                        <Bar dataKey="revenue" name="Revenue" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* District-Wise Booking Reports */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#0B1B3B]">
                      District-wise Booking Reports
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Supaul · Madhubani · Saharsa · Darbhanga — Bike, Auto &amp; Car breakdown with {data.settings.commissionPercent}% commission split
                    </p>
                  </div>
                </div>
                <div className="h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.summary.districtStats || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="district" tick={{ fontSize: 12, fill: '#475569' }} />
                      <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
                      <Tooltip formatter={(value) => formatINR(Number(value))} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="revenue" name="Revenue" fill="#0B1B3B" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="driverEarnings" name="Driver Share" fill="#059669" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="commission" name="RapiGo Fee" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                        <th className="py-2.5 pr-4 font-semibold">District</th>
                        <th className="py-2.5 pr-3 text-right font-semibold">Drivers</th>
                        <th className="py-2.5 pr-3 text-right font-semibold">Customers</th>
                        <th className="py-2.5 pr-3 text-right font-semibold">Bike</th>
                        <th className="py-2.5 pr-3 text-right font-semibold">Auto</th>
                        <th className="py-2.5 pr-3 text-right font-semibold">Car</th>
                        <th className="py-2.5 pr-3 text-right font-semibold">Done</th>
                        <th className="py-2.5 pr-3 text-right font-semibold">Revenue</th>
                        <th className="py-2.5 pr-3 text-right font-semibold">RapiGo ({data.settings.commissionPercent}%)</th>
                        <th className="py-2.5 text-right font-semibold">Driver ({100 - data.settings.commissionPercent}%)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(data.summary.districtStats || []).map((ds) => (
                        <tr key={ds.district} className="hover:bg-slate-50">
                          <td className="py-2.5 pr-4 font-semibold text-[#0B1B3B]">{ds.district}</td>
                          <td className="py-2.5 pr-3 text-right font-mono text-xs tabular-nums">
                            {ds.approvedDrivers}/{ds.drivers}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono text-xs tabular-nums">{ds.customers}</td>
                          <td className="py-2.5 pr-3 text-right font-mono text-xs tabular-nums">{ds.bikeRides}</td>
                          <td className="py-2.5 pr-3 text-right font-mono text-xs tabular-nums">{ds.autoRides}</td>
                          <td className="py-2.5 pr-3 text-right font-mono text-xs tabular-nums">{ds.carRides}</td>
                          <td className="py-2.5 pr-3 text-right font-mono text-xs tabular-nums">{ds.completedRides}</td>
                          <td className="py-2.5 pr-3 text-right font-mono text-xs font-semibold tabular-nums">{formatINR(ds.revenue)}</td>
                          <td className="py-2.5 pr-3 text-right font-mono text-xs text-[#1D4ED8] tabular-nums">{formatINR(ds.commission)}</td>
                          <td className="py-2.5 text-right font-mono text-xs text-emerald-700 tabular-nums">{formatINR(ds.driverEarnings)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {section === 'drivers' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="py-3 pr-4 font-semibold">Driver</th>
                    <th className="py-3 pr-4 font-semibold">Vehicle & Area</th>
                    <th className="py-3 pr-4 font-semibold">KYC Verification</th>
                    <th className="py-3 pr-4 font-semibold">Status</th>
                    <th className="py-3 pr-4 text-right font-semibold">Earnings</th>
                    <th className="py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDrivers.map((d) => (
                    <tr key={d.id}>
                      <td className="py-3 pr-4">
                        <div className="font-semibold text-[#0B1B3B]">{d.name}</div>
                        <div className="text-xs font-mono text-slate-500">+91 {d.phone}</div>
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        <div className="capitalize font-medium">{d.vehicleType} · {d.vehicleModel}</div>
                        <div className="font-mono text-slate-500">
                          {d.vehicleNumber} · {d.area} ({d.district || 'Supaul'})
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {d.gpsSource === 'browser_gps' ? 'Browser GPS active' : 'Hub default location'}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-xs space-y-0.5">
                        <div className="flex items-center gap-1">
                          <span className={d.aadhaarVerified ? 'text-emerald-700' : 'text-amber-700'}>
                            Aadhaar ****{d.aadhaarLast4}
                          </span>
                          {!d.aadhaarVerified && (
                            <button
                              type="button"
                              onClick={() => handleDriverAction(d.id, { aadhaarVerified: true })}
                              className="text-[#1D4ED8] underline ml-1"
                            >
                              Verify
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <span className={d.licenseVerified ? 'text-emerald-700' : 'text-amber-700'}>
                            DL {d.licenseNumber}
                          </span>
                          {!d.licenseVerified && (
                            <button
                              type="button"
                              onClick={() => handleDriverAction(d.id, { licenseVerified: true })}
                              className="text-[#1D4ED8] underline ml-1"
                            >
                              Verify
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <span className={d.rcVerified ? 'text-emerald-700' : 'text-amber-700'}>
                            RC {d.rcDocumentName}
                          </span>
                          {!d.rcVerified && (
                            <button
                              type="button"
                              onClick={() => handleDriverAction(d.id, { rcVerified: true })}
                              className="text-[#1D4ED8] underline ml-1"
                            >
                              Verify
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-xs font-semibold capitalize">
                        <span
                          className={
                            d.approvalStatus === 'approved'
                              ? 'text-emerald-700'
                              : d.approvalStatus === 'pending'
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }
                        >
                          {d.approvalStatus}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-xs tabular-nums">
                        <div>{formatINR(d.netEarnings)}</div>
                        <div className="text-slate-400">Fee {formatINR(d.commissionPaid)}</div>
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {d.approvalStatus !== 'approved' && (
                            <button
                              type="button"
                              onClick={() =>
                                handleDriverAction(d.id, {
                                  approvalStatus: 'approved',
                                  aadhaarVerified: true,
                                  licenseVerified: true,
                                  rcVerified: true,
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                            </button>
                          )}
                          {d.approvalStatus === 'pending' && (
                            <button
                              type="button"
                              onClick={() => handleDriverAction(d.id, { approvalStatus: 'rejected' })}
                              className="px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-1"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </button>
                          )}
                          {d.approvalStatus === 'approved' && (
                            <button
                              type="button"
                              onClick={() => handleDriverAction(d.id, { approvalStatus: 'suspended' })}
                              className="px-2.5 py-1.5 rounded-lg border border-amber-200 text-amber-800 text-xs font-semibold flex items-center gap-1"
                            >
                              <Ban className="w-3.5 h-3.5" /> Suspend
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {section === 'customers' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="py-3 pr-4 font-semibold">Name</th>
                    <th className="py-3 pr-4 font-semibold">Phone</th>
                    <th className="py-3 pr-4 font-semibold">Area</th>
                    <th className="py-3 pr-4 text-right font-semibold">Rides</th>
                    <th className="py-3 pr-4 font-semibold">Access</th>
                    <th className="py-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCustomers.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 pr-4 font-semibold text-[#0B1B3B]">{c.name}</td>
                      <td className="py-3 pr-4 font-mono text-xs">+91 {c.phone}</td>
                      <td className="py-3 pr-4 text-xs text-slate-600">
                        {c.defaultArea} ({c.district || 'Supaul'})
                      </td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums">{c.totalRides}</td>
                      <td className="py-3 pr-4 text-xs font-semibold">{c.blocked ? 'Blocked' : 'Active'}</td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/admin/customers/${c.id}/toggle-block`, {
                              method: 'PUT',
                              token: session.token,
                            });
                            await loadAdmin();
                          }}
                          className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                        >
                          {c.blocked ? 'Unblock' : 'Block'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {section === 'rides' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit mb-4">
                {(['all', 'active', 'completed', 'cancelled'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setRideFilter(f)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize ${
                      rideFilter === f ? 'bg-white text-[#0B1B3B] shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                      <th className="py-3 pr-4 font-semibold">Code</th>
                      <th className="py-3 pr-4 font-semibold">District</th>
                      <th className="py-3 pr-4 font-semibold">Customer / Driver</th>
                      <th className="py-3 pr-4 font-semibold">Route</th>
                      <th className="py-3 pr-4 font-semibold">Status</th>
                      <th className="py-3 pr-4 text-right font-semibold">Fare</th>
                      <th className="py-3 pr-4 text-right font-semibold">Fee</th>
                      <th className="py-3 text-right font-semibold">Driver</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRides.map((r) => (
                      <tr key={r.id}>
                        <td className="py-3 pr-4 font-mono text-xs">{r.bookingCode}</td>
                        <td className="py-3 pr-4 text-xs font-medium text-slate-700">{r.district || 'Supaul'}</td>
                        <td className="py-3 pr-4 text-xs">
                          <div className="font-semibold text-[#0B1B3B]">{r.customerName}</div>
                          <div className="text-slate-500">{r.driverName || 'Unassigned'}</div>
                        </td>
                        <td className="py-3 pr-4 text-xs max-w-[240px] truncate">
                          {r.pickupAddress} → {r.dropAddress}
                        </td>
                        <td className="py-3 pr-4 text-xs capitalize">{r.status.replace('_', ' ')}</td>
                        <td className="py-3 pr-4 text-right font-mono tabular-nums">{formatINR(r.finalFare)}</td>
                        <td className="py-3 pr-4 text-right font-mono text-[#1D4ED8] tabular-nums">{formatINR(r.platformCommission)}</td>
                        <td className="py-3 text-right font-mono text-emerald-700 tabular-nums">{formatINR(r.driverEarning)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'payments' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="py-3 pr-4 font-semibold">Booking / Ref</th>
                    <th className="py-3 pr-4 font-semibold">Customer / Driver</th>
                    <th className="py-3 pr-4 font-semibold">Method</th>
                    <th className="py-3 pr-4 font-semibold">Status</th>
                    <th className="py-3 pr-4 text-right font-semibold">Amount</th>
                    <th className="py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPayments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 pr-4 text-xs font-mono">
                        <div className="font-semibold text-[#0B1B3B]">
                          {p.bookingCode} <span className="font-sans font-normal text-slate-400">· {p.district || 'Supaul'}</span>
                        </div>
                        <div className="text-slate-500">{p.referenceId}</div>
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        <div>{p.customerName}</div>
                        <div className="text-slate-500">{p.driverName}</div>
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        <span className="uppercase">{p.method}</span>
                        {p.gateway && (
                          <div className="text-[11px] text-slate-400 font-mono">
                            {p.gateway === 'razorpay' ? 'Razorpay' : p.gateway === 'manual_utr' ? 'Manual UTR' : 'Cash'}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-xs font-semibold capitalize">
                        <span
                          className={
                            p.status === 'paid'
                              ? 'text-emerald-700'
                              : p.status === 'refunded'
                                ? 'text-slate-500'
                                : 'text-amber-700'
                          }
                        >
                          {p.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-right font-mono font-semibold tabular-nums">{formatINR(p.amount)}</td>
                      <td className="py-3 text-right space-x-2">
                        {p.status === 'pending_verification' && (
                          <button
                            type="button"
                            onClick={() => handleVerifyPayment(p.id)}
                            className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                          >
                            Verify
                          </button>
                        )}
                        {p.status === 'paid' && (
                          <button
                            type="button"
                            onClick={() => handleRefund(p.id, p.amount)}
                            className="text-xs font-semibold text-red-700 hover:underline"
                          >
                            Refund
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {section === 'complaints' && (
            <div className="space-y-3">
              {data.complaints.map((c) => (
                <div key={c.id} className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-500 font-mono">
                      {c.submittedByRole.toUpperCase()} · {c.submittedByName} · {c.rideCode}
                    </div>
                    <div className="font-semibold text-sm text-[#0B1B3B] mt-0.5">{c.subject}</div>
                    <p className="text-xs text-slate-600 mt-1">{c.message}</p>
                    {c.resolutionNote && <p className="text-xs text-emerald-700 mt-1">Note: {c.resolutionNote}</p>}
                  </div>
                  <select
                    value={c.status}
                    onChange={async (e) => {
                      await apiRequest(`/api/admin/complaints/${c.id}`, {
                        method: 'PUT',
                        token: session.token,
                        body: { status: e.target.value, resolutionNote: `Marked ${e.target.value} by Founder Admin` },
                      });
                      await loadAdmin();
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
                  >
                    <option value="open">Open</option>
                    <option value="in_review">In Review</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>
              ))}
            </div>
          )}

          {section === 'fares' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <h2 className="font-display text-base font-bold text-[#0B1B3B]">Platform Commission & Payout Settings</h2>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    RapiGo Commission % (default 15%)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="40"
                    value={commissionDraft}
                    onChange={(e) => setCommissionDraft(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-300 outline-none focus:border-[#1D4ED8]"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Example ₹200 fare → RapiGo {formatINR(Math.round((200 * Number(commissionDraft || 0)) / 100))} · Driver {formatINR(200 - Math.round((200 * Number(commissionDraft || 0)) / 100))}
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Merchant UPI ID</label>
                  <input value={upiDraft} onChange={(e) => setUpiDraft(e.target.value)} className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-300 outline-none focus:border-[#1D4ED8]" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Support Phone</label>
                  <input value={supportDraft} onChange={(e) => setSupportDraft(e.target.value)} className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-300 outline-none focus:border-[#1D4ED8]" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">GST / Registration Status</label>
                  <input value={gstDraft} onChange={(e) => setGstDraft(e.target.value)} className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 outline-none focus:border-[#1D4ED8]" />
                </div>
                <div className="text-[11px] text-slate-600 pt-1">
                  Razorpay Checkout:{' '}
                  <span className={data.integrations?.razorpayConfigured ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
                    {data.integrations?.razorpayConfigured ? 'Connected' : 'Awaiting Secrets (Manual UTR Fallback Active)'}
                  </span>
                </div>
                <button type="submit" className="w-full py-3 rounded-xl bg-[#0B1B3B] text-white text-sm font-semibold">
                  Save Platform Settings
                </button>
              </form>

              <div className="space-y-4">
                {data.vehicles.map((v) => (
                  <div key={v.id} className="bg-white border border-slate-200 rounded-2xl p-5">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="font-display font-bold text-sm text-[#0B1B3B]">{v.nameEn}</h3>
                      <button
                        type="button"
                        onClick={() => handleUpdateVehicle(v.id, { active: !v.active })}
                        className={`text-xs font-semibold px-3 py-1 rounded-lg ${
                          v.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {v.active ? 'Active' : 'Paused'}
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-3 text-xs">
                      <div>
                        <label className="text-slate-500">Base (₹)</label>
                        <input
                          type="number"
                          defaultValue={v.baseFare}
                          onBlur={(e) => handleUpdateVehicle(v.id, { baseFare: Number(e.target.value) })}
                          className="w-full mt-1 px-2.5 py-1.5 font-mono rounded-lg border border-slate-300"
                        />
                      </div>
                      <div>
                        <label className="text-slate-500">Per Km (₹)</label>
                        <input
                          type="number"
                          defaultValue={v.perKmRate}
                          onBlur={(e) => handleUpdateVehicle(v.id, { perKmRate: Number(e.target.value) })}
                          className="w-full mt-1 px-2.5 py-1.5 font-mono rounded-lg border border-slate-300"
                        />
                      </div>
                      <div>
                        <label className="text-slate-500">Min Fare (₹)</label>
                        <input
                          type="number"
                          defaultValue={v.minFare}
                          onBlur={(e) => handleUpdateVehicle(v.id, { minFare: Number(e.target.value) })}
                          className="w-full mt-1 px-2.5 py-1.5 font-mono rounded-lg border border-slate-300"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'areas' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <h2 className="font-display text-base font-bold text-[#0B1B3B]">Service Locations (4 Bihar Districts)</h2>
                <form onSubmit={handleAddArea} className="grid grid-cols-2 gap-2">
                  <input required value={newAreaName} onChange={(e) => setNewAreaName(e.target.value)} placeholder="Town / Village name" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
                  <input value={newAreaNameHi} onChange={(e) => setNewAreaNameHi(e.target.value)} placeholder="Hindi name" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
                  <select
                    value={newAreaDistrict}
                    onChange={(e) => setNewAreaDistrict(e.target.value)}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                  >
                    {DISTRICTS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                  <input value={newAreaState} onChange={(e) => setNewAreaState(e.target.value)} placeholder="State" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
                  <button type="submit" className="col-span-2 py-2.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-semibold">
                    Add Service Area
                  </button>
                </form>
                <div className="divide-y divide-slate-100 text-sm">
                  {filteredAreas.map((a) => (
                    <div key={a.id} className="py-2.5 flex items-center justify-between">
                      <div>
                        <div className="font-semibold text-[#0B1B3B]">{a.name} ({a.nameHi})</div>
                        <div className="text-xs text-slate-500">{a.district}, {a.state}</div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/service-areas/${a.id}/toggle`, {
                            method: 'PUT',
                            token: session.token,
                          });
                          await loadAdmin();
                        }}
                        className={`text-xs font-semibold ${a.active ? 'text-emerald-700' : 'text-slate-400'}`}
                      >
                        {a.active ? 'Active' : 'Disabled'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <h2 className="font-display text-base font-bold text-[#0B1B3B]">Promo Codes</h2>
                <form onSubmit={handleAddPromo} className="grid grid-cols-2 gap-2">
                  <input required value={promoCode} onChange={(e) => setPromoCode(e.target.value.toUpperCase())} placeholder="BIHAR10" className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-300" />
                  <select value={promoType} onChange={(e) => setPromoType(e.target.value as 'percent' | 'flat')} className="px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white">
                    <option value="percent">Percent %</option>
                    <option value="flat">Flat ₹</option>
                  </select>
                  <input type="number" required value={promoVal} onChange={(e) => setPromoVal(e.target.value)} placeholder="Value" className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-300" />
                  <input value={promoDesc} onChange={(e) => setPromoDesc(e.target.value)} placeholder="Offer description" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
                  <button type="submit" className="col-span-2 py-2.5 rounded-lg bg-[#0B1B3B] text-white text-xs font-semibold">
                    Create Promo Code
                  </button>
                </form>
                <div className="divide-y divide-slate-100 text-sm">
                  {data.promos.map((p) => (
                    <div key={p.id} className="py-2.5 flex items-center justify-between">
                      <div>
                        <div className="font-mono font-bold text-[#1D4ED8]">{p.code}</div>
                        <div className="text-xs text-slate-600">{p.description} · Used {p.usedCount}x</div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/promos/${p.id}/toggle`, {
                            method: 'PUT',
                            token: session.token,
                          });
                          await loadAdmin();
                        }}
                        className={`text-xs font-semibold ${p.active ? 'text-emerald-700' : 'text-slate-400'}`}
                      >
                        {p.active ? 'Active' : 'Off'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === 'notifications' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form onSubmit={handleSendNotification} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 h-fit">
                <h2 className="font-display text-base font-bold text-[#0B1B3B]">Broadcast Notification</h2>
                <select value={notifAudience} onChange={(e) => setNotifAudience(e.target.value as 'all' | 'customers' | 'drivers')} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white">
                  <option value="all">All Users (Customers & Drivers)</option>
                  <option value="customers">Customers Only</option>
                  <option value="drivers">Drivers Only</option>
                </select>
                <input required value={notifTitle} onChange={(e) => setNotifTitle(e.target.value)} placeholder="Notification title" className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300" />
                <textarea required rows={3} value={notifMsg} onChange={(e) => setNotifMsg(e.target.value)} placeholder="Message content..." className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300" />
                <button type="submit" className="w-full py-3 rounded-xl bg-[#1D4ED8] text-white text-sm font-semibold">
                  Send Notification
                </button>
              </form>
              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <h2 className="font-display text-base font-bold text-[#0B1B3B] mb-3">Security & Activity Logs</h2>
                <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto text-xs">
                  {data.activityLogs.map((log) => (
                    <div key={log.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#0B1B3B]">{log.action}</span>
                        <span className="font-mono text-slate-400">
                          {new Date(log.timestamp).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}
                        </span>
                      </div>
                      <div className="text-slate-600 mt-0.5">{log.actor} ({log.role}) — {log.details}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === 'legal' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5 max-w-3xl">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0B1B3B]">Ownership & Legal Readiness</h2>
                <p className="text-sm text-slate-600 mt-1">
                  100% owned and controlled by Founder <strong>Ayyar Jibrel</strong> ({data.settings.founderEmail}). Configured across Supaul, Madhubani, Saharsa &amp; Darbhanga, Bihar.
                </p>
              </div>
              {/* Payment & SMS Gateways Status (Read-only from server env) */}
              <div className="border border-slate-200 rounded-xl p-4 bg-[#F4F7FB] space-y-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#0B1B3B]">Payment &amp; SMS Gateways Status</h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Add keys inside AI Studio <strong>Settings → Secrets</strong> (never stored in the browser or UI).
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="bg-white border border-slate-200 rounded-lg p-3">
                    <div className="text-slate-500">SMS OTP Delivery</div>
                    <div className={`font-semibold mt-0.5 ${data.integrations?.smsConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {data.integrations?.smsConfigured
                        ? `Connected (${data.integrations.smsMode.toUpperCase()})`
                        : 'Preview Fallback Active'}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 mt-1 break-words">
                      MSG91_AUTH_KEY, MSG91_OTP_TEMPLATE_ID or FAST2SMS_API_KEY
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-3">
                    <div className="text-slate-500">Razorpay Checkout</div>
                    <div className={`font-semibold mt-0.5 ${data.integrations?.razorpayConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {data.integrations?.razorpayConfigured ? 'Connected' : 'Pending Keys'}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 mt-1 break-words">
                      RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-3">
                    <div className="text-slate-500">Razorpay Webhook</div>
                    <div className={`font-semibold mt-0.5 ${data.integrations?.razorpayWebhookConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {data.integrations?.razorpayWebhookConfigured ? 'Connected' : 'Pending Secret'}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 mt-1 break-words">
                      RAZORPAY_WEBHOOK_SECRET · /api/webhooks/razorpay
                    </div>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-slate-100 text-sm">
                {[
                  [
                    'Live Integrations Status (Honest Check)',
                    `Browser GPS and Express booking DB are connected. SMS OTP: ${
                      data.integrations?.smsConfigured
                        ? `${data.integrations.smsMode.toUpperCase()} connected`
                        : 'NOT configured yet (preview OTP active)'
                    }. Razorpay UPI/Card: ${
                      data.integrations?.razorpayConfigured
                        ? 'connected (Checkout + HMAC verification)'
                        : 'NOT configured yet (manual UTR fallback active)'
                    }. Razorpay Webhook: ${
                      data.integrations?.razorpayWebhookConfigured ? 'connected' : 'pending secret'
                    }.`,
                  ],
                  ['Business Registration', 'Register sole proprietorship / Pvt Ltd / LLP under Indian law'],
                  ['GST Compliance', 'Apply for GSTIN once applicable aggregator threshold is met'],
                  ['Driver KYC & Permits', 'Enforce Aadhaar, DL, Vehicle RC, commercial permit & insurance checks before approval'],
                  ['Bihar Transport Rules', 'Review Motor Vehicle Aggregator Guidelines & Bihar state transport permit requirements'],
                  ['Production SMS & Payment Gateway', 'MSG91/Fast2SMS DLT OTP and Razorpay Orders/Verify/Webhook endpoints are wired server-side. Configure keys in Settings → Secrets and run a live test transaction before public launch.'],
                  ['Android APK Generation (Capacitor / TWA)', 'PWA manifest, service worker, icons, and capacitor.config.json are configured. Run npm run build, npx cap add android, npx cap sync, and build signed APK inside Android Studio (see ANDROID_APK_GUIDE.md).'],
                ].map(([title, desc]) => (
                  <div key={String(title)} className="py-3">
                    <div className="font-semibold text-[#0B1B3B]">{title}</div>
                    <div className="text-xs text-slate-600 mt-0.5">{desc}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
