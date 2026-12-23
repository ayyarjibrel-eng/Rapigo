export type Language = 'en' | 'hi';
export type AppMode = 'customer' | 'driver' | 'admin';
export type VehicleType = 'bike' | 'auto' | 'car';
export type SupportedDistrict = 'Supaul' | 'Madhubani' | 'Saharsa' | 'Darbhanga';
export type GpsSource = 'browser_gps' | 'hub_default';
export type RideStatus =
  | 'searching'
  | 'accepted'
  | 'arrived'
  | 'in_progress'
  | 'completed'
  | 'cancelled';
export type PaymentMethod = 'cash' | 'upi' | 'online';
export type PaymentStatus = 'pending_verification' | 'paid' | 'refunded' | 'failed';
export type DriverApprovalStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface NearbyDriverPin {
  id: string;
  vehicleType: VehicleType;
  location: LatLng;
  rating: number;
  area: string;
  district: string;
  locationUpdatedAt?: string | null;
  gpsSource?: GpsSource;
}

export interface VehicleCategory {
  id: VehicleType;
  nameEn: string;
  nameHi: string;
  descriptionEn: string;
  descriptionHi: string;
  baseFare: number;
  perKmRate: number;
  perMinRate: number;
  minFare: number;
  capacity: number;
  etaMins: number;
  active: boolean;
}

export interface ServiceArea {
  id: string;
  name: string;
  nameHi: string;
  district: string;
  state: string;
  center: LatLng;
  radiusKm: number;
  active: boolean;
  createdAt: string;
}

export interface CustomerProfile {
  id: string;
  name: string;
  phone: string;
  email: string;
  defaultArea: string;
  district?: string;
  createdAt: string;
  totalRides: number;
  rating: number;
  blocked: boolean;
}

export interface DriverProfile {
  id: string;
  name: string;
  phone: string;
  vehicleType: VehicleType;
  vehicleNumber: string;
  vehicleModel: string;
  aadhaarLast4: string;
  aadhaarVerified: boolean;
  licenseNumber: string;
  licenseVerified: boolean;
  rcDocumentName: string;
  rcVerified: boolean;
  selfieUploaded: boolean;
  approvalStatus: DriverApprovalStatus;
  isOnline: boolean;
  location: LatLng;
  locationUpdatedAt?: string | null;
  gpsSource?: GpsSource;
  area: string;
  district: string;
  rating: number;
  ratingCount: number;
  totalTrips: number;
  grossEarnings: number;
  netEarnings: number;
  commissionPaid: number;
  joinedAt: string;
}

export interface RideRecord {
  id: string;
  bookingCode: string;
  district: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  driverId: string | null;
  driverName: string | null;
  driverPhone: string | null;
  vehicleNumber: string | null;
  vehicleModel: string | null;
  vehicleType: VehicleType;
  pickupAddress: string;
  pickupCoords: LatLng;
  dropAddress: string;
  dropCoords: LatLng;
  distanceKm: number;
  durationMins: number;
  baseFare: number;
  promoCode: string | null;
  discountAmount: number;
  finalFare: number;
  commissionPercent: number;
  platformCommission: number;
  driverEarning: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  status: RideStatus;
  otpPin: string;
  customerRating: number | null;
  customerReview: string | null;
  cancelReason: string | null;
  createdAt: string;
  acceptedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
}

export interface PaymentRecord {
  id: string;
  rideId: string;
  bookingCode: string;
  district?: string;
  customerName: string;
  driverName: string;
  amount: number;
  platformCommission: number;
  driverEarning: number;
  method: PaymentMethod;
  gateway?: 'razorpay' | 'manual_utr' | 'cash';
  status: PaymentStatus;
  referenceId: string;
  refundAmount: number;
  refundReason: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export interface ComplaintRecord {
  id: string;
  submittedByRole: 'customer' | 'driver';
  submittedByName: string;
  phone: string;
  rideCode: string;
  subject: string;
  message: string;
  status: 'open' | 'in_review' | 'resolved';
  resolutionNote: string | null;
  createdAt: string;
}

export interface PromoCode {
  id: string;
  code: string;
  description: string;
  discountType: 'percent' | 'flat';
  discountValue: number;
  maxDiscount: number;
  minFare: number;
  usedCount: number;
  active: boolean;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  audience: 'all' | 'customers' | 'drivers';
  title: string;
  message: string;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  actor: string;
  role: 'admin' | 'customer' | 'driver' | 'system';
  action: string;
  details: string;
  timestamp: string;
}

export interface PlatformSettings {
  appName: string;
  tagline: string;
  founderName: string;
  founderEmail: string;
  launchLocation: string;
  commissionPercent: number;
  upiMerchantId: string;
  supportPhone: string;
  gstNumber: string;
  termsSummary: string;
}

export interface IntegrationStatus {
  smsMode: 'msg91' | 'fast2sms' | 'preview';
  smsConfigured: boolean;
  razorpayConfigured: boolean;
  razorpayWebhookConfigured: boolean;
  razorpayKeyId: string | null;
}

export interface PublicConfig {
  settings: PlatformSettings;
  vehicles: VehicleCategory[];
  serviceAreas: ServiceArea[];
  promos: PromoCode[];
  notifications: NotificationItem[];
  integrations?: IntegrationStatus;
}

export interface AuthSession {
  token: string;
  role: 'customer' | 'driver' | 'admin';
  userId: string;
  name: string;
  phone?: string;
  email?: string;
}

export interface DistrictStats {
  district: string;
  totalRides: number;
  bikeRides: number;
  autoRides: number;
  carRides: number;
  activeRides: number;
  completedRides: number;
  cancelledRides: number;
  drivers: number;
  approvedDrivers: number;
  customers: number;
  revenue: number;
  commission: number;
  driverEarnings: number;
}

export interface AdminSummary {
  totalCustomers: number;
  totalDrivers: number;
  approvedDrivers: number;
  pendingDrivers: number;
  suspendedDrivers: number;
  totalBikeRides: number;
  totalAutoRides: number;
  totalCarRides: number;
  activeRides: number;
  completedRides: number;
  cancelledRides: number;
  totalBookingRevenue: number;
  totalCommission: number;
  totalDriverEarnings: number;
  dailyIncome: number;
  weeklyIncome: number;
  monthlyIncome: number;
  dailySeries: Array<{ date: string; revenue: number; commission: number; driverEarnings: number; rides: number }>;
  vehicleSplit: Array<{ name: string; rides: number; revenue: number }>;
  districtStats: DistrictStats[];
}

export interface AdminDashboardData {
  summary: AdminSummary;
  settings: PlatformSettings;
  vehicles: VehicleCategory[];
  serviceAreas: ServiceArea[];
  customers: CustomerProfile[];
  drivers: DriverProfile[];
  rides: RideRecord[];
  payments: PaymentRecord[];
  complaints: ComplaintRecord[];
  promos: PromoCode[];
  notifications: NotificationItem[];
  activityLogs: ActivityLog[];
  integrations?: IntegrationStatus;
}
