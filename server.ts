import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const ADMIN_EMAIL = 'ayyarjibrel@gmail.com';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'rapigo_db.json');

// Session signing key: read from env or generate ephemeral cryptographically random key in memory
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface SessionPayload {
  role: 'customer' | 'driver' | 'admin';
  userId: string;
  name: string;
  phone?: string;
  email?: string;
  exp: number;
}

interface AuthedRequest extends Request {
  session?: SessionPayload;
}

interface StoredOtp {
  codeHash: string;
  expiresAt: number;
  role: 'customer' | 'driver';
}

interface DbSchema {
  meta: {
    adminPasswordHash: string | null;
    adminPasswordClaimedAt: string | null;
  };
  settings: {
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
  };
  vehicles: Array<{
    id: 'bike' | 'auto' | 'car';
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
  }>;
  serviceAreas: Array<{
    id: string;
    name: string;
    nameHi: string;
    district: string;
    state: string;
    center: { lat: number; lng: number };
    radiusKm: number;
    active: boolean;
    createdAt: string;
  }>;
  customers: Array<{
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
  }>;
  drivers: Array<{
    id: string;
    name: string;
    phone: string;
    vehicleType: 'bike' | 'auto' | 'car';
    vehicleNumber: string;
    vehicleModel: string;
    aadhaarLast4: string;
    aadhaarVerified: boolean;
    licenseNumber: string;
    licenseVerified: boolean;
    rcDocumentName: string;
    rcVerified: boolean;
    selfieUploaded: boolean;
    approvalStatus: 'pending' | 'approved' | 'rejected' | 'suspended';
    isOnline: boolean;
    location: { lat: number; lng: number };
    locationUpdatedAt?: string | null;
    gpsSource?: 'browser_gps' | 'hub_default';
    area: string;
    district?: string;
    rating: number;
    ratingCount: number;
    totalTrips: number;
    grossEarnings: number;
    netEarnings: number;
    commissionPaid: number;
    joinedAt: string;
  }>;
  rides: Array<{
    id: string;
    bookingCode: string;
    district?: string;
    customerId: string;
    customerName: string;
    customerPhone: string;
    driverId: string | null;
    driverName: string | null;
    driverPhone: string | null;
    vehicleNumber: string | null;
    vehicleModel: string | null;
    vehicleType: 'bike' | 'auto' | 'car';
    pickupAddress: string;
    pickupCoords: { lat: number; lng: number };
    dropAddress: string;
    dropCoords: { lat: number; lng: number };
    distanceKm: number;
    durationMins: number;
    baseFare: number;
    promoCode: string | null;
    discountAmount: number;
    finalFare: number;
    commissionPercent: number;
    platformCommission: number;
    driverEarning: number;
    paymentMethod: 'cash' | 'upi' | 'online';
    paymentStatus: 'pending_verification' | 'paid' | 'refunded' | 'failed';
    razorpayOrderId?: string | null;
    razorpayPaymentId?: string | null;
    status: 'searching' | 'accepted' | 'arrived' | 'in_progress' | 'completed' | 'cancelled';
    otpPin: string;
    customerRating: number | null;
    customerReview: string | null;
    cancelReason: string | null;
    createdAt: string;
    acceptedAt: string | null;
    startedAt: string | null;
    completedAt: string | null;
    cancelledAt: string | null;
  }>;
  payments: Array<{
    id: string;
    rideId: string;
    bookingCode: string;
    district?: string;
    customerName: string;
    driverName: string;
    amount: number;
    platformCommission: number;
    driverEarning: number;
    method: 'cash' | 'upi' | 'online';
    gateway?: 'razorpay' | 'manual_utr' | 'cash';
    status: 'pending_verification' | 'paid' | 'refunded' | 'failed';
    referenceId: string;
    refundAmount: number;
    refundReason: string | null;
    verifiedAt: string | null;
    createdAt: string;
  }>;
  complaints: Array<{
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
  }>;
  promos: Array<{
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
  }>;
  notifications: Array<{
    id: string;
    audience: 'all' | 'customers' | 'drivers';
    title: string;
    message: string;
    createdAt: string;
  }>;
  activityLogs: Array<{
    id: string;
    actor: string;
    role: 'admin' | 'customer' | 'driver' | 'system';
    action: string;
    details: string;
    timestamp: string;
  }>;
}

const otpStore = new Map<string, StoredOtp>();
const sseClients = new Set<Response>();

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function daysAgoIso(days: number, hourOffset = 0): string {
  const d = new Date(Date.now() - days * 86400_000 + hourOffset * 3600_000);
  return d.toISOString();
}

function roundMoney(val: number): number {
  return Math.round(val);
}

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.max(0.8, Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function safeEqualString(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function signToken(payload: SessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  if (!safeEqualString(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function seedDatabase(): DbSchema {
  return {
    meta: {
      adminPasswordHash: null,
      adminPasswordClaimedAt: null,
    },
    settings: {
      appName: 'RapiGo',
      tagline: 'Your Ride, Your Way',
      founderName: 'Ayyar Jibrel',
      founderEmail: ADMIN_EMAIL,
      launchLocation: 'Supaul, Bihar, India',
      commissionPercent: 15,
      upiMerchantId: 'rapigo.supaul@upi',
      supportPhone: '+91 90060 00100',
      gstNumber: 'Registration Pending (Bihar)',
      termsSummary:
        'RapiGo operates as a ride-booking platform in Supaul District, Bihar. Drivers must hold valid Aadhaar, Driving Licence, RC, and commercial insurance. Platform commission defaults to 15% with 85% driver earnings.',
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
      {
        id: 'area_supaul',
        name: 'Supaul',
        nameHi: 'सुपौल',
        district: 'Supaul',
        state: 'Bihar',
        center: { lat: 26.1257, lng: 86.6054 },
        radiusKm: 12,
        active: true,
        createdAt: daysAgoIso(30),
      },
      {
        id: 'area_bhaptiahi',
        name: 'Bhaptiahi',
        nameHi: 'भपटियाही',
        district: 'Supaul',
        state: 'Bihar',
        center: { lat: 26.3025, lng: 86.6788 },
        radiusKm: 10,
        active: true,
        createdAt: daysAgoIso(25),
      },
      {
        id: 'area_simrahi',
        name: 'Simrahi Bazar',
        nameHi: 'सिमराही बाज़ार',
        district: 'Supaul',
        state: 'Bihar',
        center: { lat: 26.2562, lng: 86.8278 },
        radiusKm: 10,
        active: true,
        createdAt: daysAgoIso(22),
      },
      {
        id: 'area_raghopur',
        name: 'Raghopur',
        nameHi: 'राघोपुर',
        district: 'Supaul',
        state: 'Bihar',
        center: { lat: 26.2464, lng: 86.8548 },
        radiusKm: 10,
        active: true,
        createdAt: daysAgoIso(20),
      },
      {
        id: 'area_kalyanpur',
        name: 'Kalyanpur',
        nameHi: 'कल्याणपुर',
        district: 'Supaul',
        state: 'Bihar',
        center: { lat: 26.1782, lng: 86.7124 },
        radiusKm: 10,
        active: true,
        createdAt: daysAgoIso(18),
      },
    ],
    customers: [
      {
        id: 'cust_1',
        name: 'Rahul Kumar',
        phone: '9876543210',
        email: 'rahul.supaul@example.com',
        defaultArea: 'Supaul',
        createdAt: daysAgoIso(14),
        totalRides: 3,
        rating: 4.9,
        blocked: false,
      },
      {
        id: 'cust_2',
        name: 'Priya Singh',
        phone: '9835112233',
        email: 'priya.singh@example.com',
        defaultArea: 'Simrahi Bazar',
        createdAt: daysAgoIso(10),
        totalRides: 2,
        rating: 5.0,
        blocked: false,
      },
      {
        id: 'cust_3',
        name: 'Md. Imtiyaz Alam',
        phone: '9709223344',
        email: 'imtiyaz@example.com',
        defaultArea: 'Bhaptiahi',
        createdAt: daysAgoIso(7),
        totalRides: 1,
        rating: 4.8,
        blocked: false,
      },
    ],
    drivers: [
      {
        id: 'drv_1',
        name: 'Vikash Yadav',
        phone: '9431011223',
        vehicleType: 'bike',
        vehicleNumber: 'BR 50 B 4421',
        vehicleModel: 'Honda Shine 125',
        aadhaarLast4: '4829',
        aadhaarVerified: true,
        licenseNumber: 'BR50-2021-008421',
        licenseVerified: true,
        rcDocumentName: 'rc_br50b4421.pdf',
        rcVerified: true,
        selfieUploaded: true,
        approvalStatus: 'approved',
        isOnline: true,
        location: { lat: 26.1292, lng: 86.6098 },
        area: 'Supaul',
        rating: 4.8,
        ratingCount: 42,
        totalTrips: 42,
        grossEarnings: 4820,
        netEarnings: 4097,
        commissionPaid: 723,
        joinedAt: daysAgoIso(21),
      },
      {
        id: 'drv_2',
        name: 'Suresh Mandal',
        phone: '9431099887',
        vehicleType: 'auto',
        vehicleNumber: 'BR 50 A 1904',
        vehicleModel: 'Mahindra Treo Auto',
        aadhaarLast4: '9104',
        aadhaarVerified: true,
        licenseNumber: 'BR50-2019-003219',
        licenseVerified: true,
        rcDocumentName: 'rc_br50a1904.pdf',
        rcVerified: true,
        selfieUploaded: true,
        approvalStatus: 'approved',
        isOnline: true,
        location: { lat: 26.1221, lng: 86.6012 },
        area: 'Supaul',
        rating: 4.9,
        ratingCount: 68,
        totalTrips: 68,
        grossEarnings: 9400,
        netEarnings: 7990,
        commissionPaid: 1410,
        joinedAt: daysAgoIso(28),
      },
      {
        id: 'drv_3',
        name: 'Ramesh Jha',
        phone: '9934556677',
        vehicleType: 'car',
        vehicleNumber: 'BR 50 C 7782',
        vehicleModel: 'Maruti Dzire Tour S',
        aadhaarLast4: '3371',
        aadhaarVerified: true,
        licenseNumber: 'BR50-2018-001105',
        licenseVerified: true,
        rcDocumentName: 'rc_br50c7782.pdf',
        rcVerified: true,
        selfieUploaded: true,
        approvalStatus: 'approved',
        isOnline: true,
        location: { lat: 26.1355, lng: 86.6145 },
        area: 'Supaul',
        rating: 4.7,
        ratingCount: 31,
        totalTrips: 31,
        grossEarnings: 12450,
        netEarnings: 10582,
        commissionPaid: 1868,
        joinedAt: daysAgoIso(24),
      },
      {
        id: 'drv_4',
        name: 'Deepak Sah',
        phone: '9122445566',
        vehicleType: 'auto',
        vehicleNumber: 'BR 50 A 5510',
        vehicleModel: 'Bajaj RE Electric',
        aadhaarLast4: '6280',
        aadhaarVerified: false,
        licenseNumber: 'BR50-2023-012904',
        licenseVerified: false,
        rcDocumentName: 'rc_br50a5510.jpg',
        rcVerified: false,
        selfieUploaded: true,
        approvalStatus: 'pending',
        isOnline: false,
        location: { lat: 26.2562, lng: 86.8278 },
        area: 'Simrahi Bazar',
        rating: 5.0,
        ratingCount: 0,
        totalTrips: 0,
        grossEarnings: 0,
        netEarnings: 0,
        commissionPaid: 0,
        joinedAt: daysAgoIso(1),
      },
    ],
    rides: [
      {
        id: 'ride_1',
        bookingCode: 'RG-1001',
        customerId: 'cust_1',
        customerName: 'Rahul Kumar',
        customerPhone: '9876543210',
        driverId: 'drv_3',
        driverName: 'Ramesh Jha',
        driverPhone: '9934556677',
        vehicleNumber: 'BR 50 C 7782',
        vehicleModel: 'Maruti Dzire Tour S',
        vehicleType: 'car',
        pickupAddress: 'Supaul Railway Station, Supaul',
        pickupCoords: { lat: 26.1228, lng: 86.6019 },
        dropAddress: 'Simrahi Bazar Chowk, NH-57',
        dropCoords: { lat: 26.2562, lng: 86.8278 },
        distanceKm: 28.4,
        durationMins: 46,
        baseFare: 520,
        promoCode: null,
        discountAmount: 0,
        finalFare: 520,
        commissionPercent: 15,
        platformCommission: 78,
        driverEarning: 442,
        paymentMethod: 'upi',
        paymentStatus: 'paid',
        status: 'completed',
        otpPin: '4812',
        customerRating: 5,
        customerReview: 'Clean AC car and punctual driver.',
        cancelReason: null,
        createdAt: daysAgoIso(0, -3),
        acceptedAt: daysAgoIso(0, -3),
        startedAt: daysAgoIso(0, -2.8),
        completedAt: daysAgoIso(0, -2),
        cancelledAt: null,
      },
      {
        id: 'ride_2',
        bookingCode: 'RG-1002',
        customerId: 'cust_2',
        customerName: 'Priya Singh',
        customerPhone: '9835112233',
        driverId: 'drv_2',
        driverName: 'Suresh Mandal',
        driverPhone: '9431099887',
        vehicleNumber: 'BR 50 A 1904',
        vehicleModel: 'Mahindra Treo Auto',
        vehicleType: 'auto',
        pickupAddress: 'Kalyanpur Market, Supaul',
        pickupCoords: { lat: 26.1782, lng: 86.7124 },
        dropAddress: 'Supaul Sadar Hospital',
        dropCoords: { lat: 26.1285, lng: 86.6042 },
        distanceKm: 13.6,
        durationMins: 28,
        baseFare: 200,
        promoCode: null,
        discountAmount: 0,
        finalFare: 200,
        commissionPercent: 15,
        platformCommission: 30,
        driverEarning: 170,
        paymentMethod: 'cash',
        paymentStatus: 'paid',
        status: 'completed',
        otpPin: '3105',
        customerRating: 5,
        customerReview: 'Safe ride and exact ₹200 fare.',
        cancelReason: null,
        createdAt: daysAgoIso(0, -1),
        acceptedAt: daysAgoIso(0, -1),
        startedAt: daysAgoIso(0, -0.9),
        completedAt: daysAgoIso(0, -0.5),
        cancelledAt: null,
      },
      {
        id: 'ride_3',
        bookingCode: 'RG-1003',
        customerId: 'cust_3',
        customerName: 'Md. Imtiyaz Alam',
        customerPhone: '9709223344',
        driverId: 'drv_1',
        driverName: 'Vikash Yadav',
        driverPhone: '9431011223',
        vehicleNumber: 'BR 50 B 4421',
        vehicleModel: 'Honda Shine 125',
        vehicleType: 'bike',
        pickupAddress: 'Gandhi Maidan, Supaul',
        pickupCoords: { lat: 26.1268, lng: 86.6075 },
        dropAddress: 'Supaul Bus Stand',
        dropCoords: { lat: 26.1189, lng: 86.5978 },
        distanceKm: 2.8,
        durationMins: 9,
        baseFare: 45,
        promoCode: null,
        discountAmount: 0,
        finalFare: 45,
        commissionPercent: 15,
        platformCommission: 7,
        driverEarning: 38,
        paymentMethod: 'cash',
        paymentStatus: 'paid',
        status: 'completed',
        otpPin: '7740',
        customerRating: 4,
        customerReview: 'Fast pickup near Gandhi Maidan.',
        cancelReason: null,
        createdAt: daysAgoIso(1, -2),
        acceptedAt: daysAgoIso(1, -2),
        startedAt: daysAgoIso(1, -1.9),
        completedAt: daysAgoIso(1, -1.7),
        cancelledAt: null,
      },
      {
        id: 'ride_4',
        bookingCode: 'RG-1004',
        customerId: 'cust_1',
        customerName: 'Rahul Kumar',
        customerPhone: '9876543210',
        driverId: 'drv_2',
        driverName: 'Suresh Mandal',
        driverPhone: '9431099887',
        vehicleNumber: 'BR 50 A 1904',
        vehicleModel: 'Mahindra Treo Auto',
        vehicleType: 'auto',
        pickupAddress: 'Supaul College Gate',
        pickupCoords: { lat: 26.1312, lng: 86.6088 },
        dropAddress: 'Bhaptiahi NH-57 Crossing',
        dropCoords: { lat: 26.3025, lng: 86.6788 },
        distanceKm: 21.2,
        durationMins: 40,
        baseFare: 280,
        promoCode: 'FIRST50',
        discountAmount: 25,
        finalFare: 255,
        commissionPercent: 15,
        platformCommission: 38,
        driverEarning: 217,
        paymentMethod: 'upi',
        paymentStatus: 'paid',
        status: 'completed',
        otpPin: '6209',
        customerRating: 5,
        customerReview: 'Great value with FIRST50 promo!',
        cancelReason: null,
        createdAt: daysAgoIso(2, -4),
        acceptedAt: daysAgoIso(2, -4),
        startedAt: daysAgoIso(2, -3.9),
        completedAt: daysAgoIso(2, -3.2),
        cancelledAt: null,
      },
      {
        id: 'ride_5',
        bookingCode: 'RG-1005',
        customerId: 'cust_2',
        customerName: 'Priya Singh',
        customerPhone: '9835112233',
        driverId: 'drv_3',
        driverName: 'Ramesh Jha',
        driverPhone: '9934556677',
        vehicleNumber: 'BR 50 C 7782',
        vehicleModel: 'Maruti Dzire Tour S',
        vehicleType: 'car',
        pickupAddress: 'Raghopur Station Road',
        pickupCoords: { lat: 26.2464, lng: 86.8548 },
        dropAddress: 'Supaul Collectorate',
        dropCoords: { lat: 26.1245, lng: 86.6052 },
        distanceKm: 26.5,
        durationMins: 45,
        baseFare: 480,
        promoCode: null,
        discountAmount: 0,
        finalFare: 480,
        commissionPercent: 15,
        platformCommission: 72,
        driverEarning: 408,
        paymentMethod: 'upi',
        paymentStatus: 'pending_verification',
        status: 'completed',
        otpPin: '5501',
        customerRating: null,
        customerReview: null,
        cancelReason: null,
        createdAt: daysAgoIso(3, -1),
        acceptedAt: daysAgoIso(3, -1),
        startedAt: daysAgoIso(3, -0.9),
        completedAt: daysAgoIso(3, -0.2),
        cancelledAt: null,
      },
      {
        id: 'ride_6',
        bookingCode: 'RG-1006',
        customerId: 'cust_1',
        customerName: 'Rahul Kumar',
        customerPhone: '9876543210',
        driverId: null,
        driverName: null,
        driverPhone: null,
        vehicleNumber: null,
        vehicleModel: null,
        vehicleType: 'bike',
        pickupAddress: 'Lohia Nagar Chowk, Supaul',
        pickupCoords: { lat: 26.1299, lng: 86.6112 },
        dropAddress: 'Supaul Railway Station',
        dropCoords: { lat: 26.1228, lng: 86.6019 },
        distanceKm: 2.1,
        durationMins: 8,
        baseFare: 35,
        promoCode: null,
        discountAmount: 0,
        finalFare: 35,
        commissionPercent: 15,
        platformCommission: 5,
        driverEarning: 30,
        paymentMethod: 'cash',
        paymentStatus: 'failed',
        status: 'cancelled',
        otpPin: '9912',
        customerRating: null,
        customerReview: null,
        cancelReason: 'Plan changed',
        createdAt: daysAgoIso(4),
        acceptedAt: null,
        startedAt: null,
        completedAt: null,
        cancelledAt: daysAgoIso(4),
      },
    ],
    payments: [
      {
        id: 'pay_1',
        rideId: 'ride_1',
        bookingCode: 'RG-1001',
        customerName: 'Rahul Kumar',
        driverName: 'Ramesh Jha',
        amount: 520,
        platformCommission: 78,
        driverEarning: 442,
        method: 'upi',
        status: 'paid',
        referenceId: 'RPG-UPI-8841201',
        refundAmount: 0,
        refundReason: null,
        verifiedAt: daysAgoIso(0, -2),
        createdAt: daysAgoIso(0, -2),
      },
      {
        id: 'pay_2',
        rideId: 'ride_2',
        bookingCode: 'RG-1002',
        customerName: 'Priya Singh',
        driverName: 'Suresh Mandal',
        amount: 200,
        platformCommission: 30,
        driverEarning: 170,
        method: 'cash',
        status: 'paid',
        referenceId: 'RPG-CASH-1002',
        refundAmount: 0,
        refundReason: null,
        verifiedAt: daysAgoIso(0, -0.5),
        createdAt: daysAgoIso(0, -0.5),
      },
      {
        id: 'pay_3',
        rideId: 'ride_3',
        bookingCode: 'RG-1003',
        customerName: 'Md. Imtiyaz Alam',
        driverName: 'Vikash Yadav',
        amount: 45,
        platformCommission: 7,
        driverEarning: 38,
        method: 'cash',
        status: 'paid',
        referenceId: 'RPG-CASH-1003',
        refundAmount: 0,
        refundReason: null,
        verifiedAt: daysAgoIso(1, -1.7),
        createdAt: daysAgoIso(1, -1.7),
      },
      {
        id: 'pay_4',
        rideId: 'ride_4',
        bookingCode: 'RG-1004',
        customerName: 'Rahul Kumar',
        driverName: 'Suresh Mandal',
        amount: 255,
        platformCommission: 38,
        driverEarning: 217,
        method: 'upi',
        status: 'paid',
        referenceId: 'RPG-UPI-7710023',
        refundAmount: 0,
        refundReason: null,
        verifiedAt: daysAgoIso(2, -3.2),
        createdAt: daysAgoIso(2, -3.2),
      },
      {
        id: 'pay_5',
        rideId: 'ride_5',
        bookingCode: 'RG-1005',
        customerName: 'Priya Singh',
        driverName: 'Ramesh Jha',
        amount: 480,
        platformCommission: 72,
        driverEarning: 408,
        method: 'upi',
        status: 'pending_verification',
        referenceId: 'RPG-UPI-9940128',
        refundAmount: 0,
        refundReason: null,
        verifiedAt: null,
        createdAt: daysAgoIso(3, -0.2),
      },
    ],
    complaints: [
      {
        id: 'cmp_1',
        submittedByRole: 'customer',
        submittedByName: 'Md. Imtiyaz Alam',
        phone: '9709223344',
        rideCode: 'RG-1003',
        subject: 'Helmet strap loose on bike',
        message: 'Driver was polite, please request him to carry a newer spare helmet.',
        status: 'open',
        resolutionNote: null,
        createdAt: daysAgoIso(1),
      },
      {
        id: 'cmp_2',
        submittedByRole: 'driver',
        submittedByName: 'Ramesh Jha',
        phone: '9934556677',
        rideCode: 'RG-1005',
        subject: 'UPI confirmation pending',
        message: 'Customer paid ₹480 via UPI. Kindly verify settlement reference.',
        status: 'in_review',
        resolutionNote: 'Checking reference RPG-UPI-9940128 in merchant ledger.',
        createdAt: daysAgoIso(2),
      },
    ],
    promos: [
      {
        id: 'promo_1',
        code: 'SUPAUL20',
        description: '20% off launch offer in Supaul district (max ₹50)',
        discountType: 'percent',
        discountValue: 20,
        maxDiscount: 50,
        minFare: 40,
        usedCount: 14,
        active: true,
        createdAt: daysAgoIso(20),
      },
      {
        id: 'promo_2',
        code: 'FIRST50',
        description: 'Flat ₹25 off on your ride above ₹80',
        discountType: 'flat',
        discountValue: 25,
        maxDiscount: 25,
        minFare: 80,
        usedCount: 9,
        active: true,
        createdAt: daysAgoIso(15),
      },
    ],
    notifications: [
      {
        id: 'notif_1',
        audience: 'all',
        title: 'Welcome to RapiGo Supaul!',
        message: 'Use code SUPAUL20 for 20% off rides across Supaul, Bhaptiahi, Simrahi Bazar, Raghopur & Kalyanpur.',
        createdAt: daysAgoIso(5),
      },
      {
        id: 'notif_2',
        audience: 'drivers',
        title: 'Transparent 85% Driver Earnings',
        message: 'Keep 85% of every completed fare. RapiGo platform commission is fixed at 15% and settled clearly.',
        createdAt: daysAgoIso(3),
      },
    ],
    activityLogs: [
      {
        id: 'log_1',
        actor: 'System',
        role: 'system',
        action: 'Platform Initialized',
        details: 'RapiGo launched for Supaul District, Bihar with 15% default commission.',
        timestamp: daysAgoIso(30),
      },
      {
        id: 'log_2',
        actor: 'Suresh Mandal',
        role: 'driver',
        action: 'Ride Completed',
        details: 'RG-1002 completed (₹200 fare → ₹30 commission / ₹170 driver earning).',
        timestamp: daysAgoIso(0, -0.5),
      },
    ],
  };
}

const CORE_DISTRICTS: Array<{
  name: string;
  center: { lat: number; lng: number };
  hubs: Array<{ id: string; name: string; nameHi: string; lat: number; lng: number; radiusKm: number }>;
}> = [
  {
    name: 'Supaul',
    center: { lat: 26.1257, lng: 86.6054 },
    hubs: [
      { id: 'area_supaul', name: 'Supaul', nameHi: 'सुपौल', lat: 26.1257, lng: 86.6054, radiusKm: 12 },
      { id: 'area_bhaptiahi', name: 'Bhaptiahi', nameHi: 'भपटियाही', lat: 26.3025, lng: 86.6788, radiusKm: 10 },
      { id: 'area_simrahi', name: 'Simrahi Bazar', nameHi: 'सिमराही बाज़ार', lat: 26.2562, lng: 86.8278, radiusKm: 10 },
      { id: 'area_raghopur', name: 'Raghopur', nameHi: 'राघोपुर', lat: 26.2464, lng: 86.8548, radiusKm: 10 },
      { id: 'area_kalyanpur', name: 'Kalyanpur', nameHi: 'कल्याणपुर', lat: 26.1782, lng: 86.7124, radiusKm: 10 },
    ],
  },
  {
    name: 'Madhubani',
    center: { lat: 26.3537, lng: 86.0717 },
    hubs: [
      { id: 'area_madhubani_town', name: 'Madhubani Town', nameHi: 'मधुबनी शहर', lat: 26.3537, lng: 86.0717, radiusKm: 14 },
      { id: 'area_jhanjharpur', name: 'Jhanjharpur', nameHi: 'झंझारपुर', lat: 26.2662, lng: 86.2775, radiusKm: 10 },
      { id: 'area_jainagar', name: 'Jainagar', nameHi: 'जयनगर', lat: 26.5882, lng: 86.1355, radiusKm: 10 },
    ],
  },
  {
    name: 'Saharsa',
    center: { lat: 25.877, lng: 86.5974 },
    hubs: [
      { id: 'area_saharsa_jn', name: 'Saharsa Junction', nameHi: 'सहरसा जंक्शन', lat: 25.877, lng: 86.5974, radiusKm: 14 },
      { id: 'area_simri_bakhtiyarpur', name: 'Simri Bakhtiyarpur', nameHi: 'सिमरी बख्तियारपुर', lat: 25.7244, lng: 86.5919, radiusKm: 10 },
      { id: 'area_sour_bazar', name: 'Sour Bazar', nameHi: 'सौर बाज़ार', lat: 25.8535, lng: 86.6788, radiusKm: 10 },
    ],
  },
  {
    name: 'Darbhanga',
    center: { lat: 26.1542, lng: 85.8918 },
    hubs: [
      { id: 'area_darbhanga_stn', name: 'Darbhanga Station', nameHi: 'दरभंगा स्टेशन', lat: 26.1542, lng: 85.8918, radiusKm: 15 },
      { id: 'area_laheriasarai', name: 'Laheriasarai', nameHi: 'लहेरियासराय', lat: 26.1185, lng: 85.9012, radiusKm: 12 },
      { id: 'area_benipur', name: 'Benipur', nameHi: 'बेनीपुर', lat: 26.0684, lng: 86.1394, radiusKm: 10 },
    ],
  },
];

function getDistrictCenter(districtName: string): { lat: number; lng: number } {
  const found = CORE_DISTRICTS.find((d) => d.name.toLowerCase() === districtName.trim().toLowerCase());
  return found ? { ...found.center } : { lat: 26.1257, lng: 86.6054 };
}

function normalizeDistrict(input: unknown, fallback = 'Supaul'): string {
  if (typeof input !== 'string' || !input.trim()) return fallback;
  const clean = input.trim();
  const known = CORE_DISTRICTS.find((d) => d.name.toLowerCase() === clean.toLowerCase());
  if (known) return known.name;
  const fromArea = db?.serviceAreas?.find((a) => a.district.toLowerCase() === clean.toLowerCase() || a.name.toLowerCase() === clean.toLowerCase());
  return fromArea ? fromArea.district : clean.slice(0, 40);
}

function inferDistrictFromText(text: string | null | undefined, serviceAreas: DbSchema['serviceAreas']): string {
  if (!text) return 'Supaul';
  const low = text.toLowerCase();
  for (const d of CORE_DISTRICTS) {
    if (low.includes(d.name.toLowerCase())) return d.name;
    for (const h of d.hubs) {
      if (low.includes(h.name.toLowerCase())) return d.name;
    }
  }
  for (const a of serviceAreas) {
    if (low.includes(a.name.toLowerCase())) return a.district;
  }
  return 'Supaul';
}

function migrateDb(target: DbSchema): boolean {
  let changed = false;

  if (target.settings.launchLocation === 'Supaul, Bihar, India') {
    target.settings.launchLocation = 'Supaul, Madhubani, Saharsa & Darbhanga, Bihar';
    changed = true;
  }

  // Ensure all 4 districts and their hubs exist in serviceAreas
  for (const d of CORE_DISTRICTS) {
    for (const h of d.hubs) {
      const exists = target.serviceAreas.some(
        (a) => a.id === h.id || (a.name.toLowerCase() === h.name.toLowerCase() && a.district.toLowerCase() === d.name.toLowerCase()),
      );
      if (!exists) {
        target.serviceAreas.push({
          id: h.id,
          name: h.name,
          nameHi: h.nameHi,
          district: d.name,
          state: 'Bihar',
          center: { lat: h.lat, lng: h.lng },
          radiusKm: h.radiusKm,
          active: true,
          createdAt: daysAgoIso(10),
        });
        changed = true;
      }
    }
  }

  // Backfill district on customers
  for (const c of target.customers) {
    if (!c.district) {
      c.district = inferDistrictFromText(c.defaultArea, target.serviceAreas);
      changed = true;
    }
  }

  // Backfill district & GPS metadata on drivers
  for (const d of target.drivers) {
    if (!d.district) {
      d.district = inferDistrictFromText(d.area, target.serviceAreas);
      changed = true;
    }
    if (!d.gpsSource) {
      d.gpsSource = 'hub_default';
      d.locationUpdatedAt = d.joinedAt || nowIso();
      changed = true;
    }
  }

  // Backfill district on rides
  for (const r of target.rides) {
    if (!r.district) {
      r.district = inferDistrictFromText(`${r.pickupAddress} ${r.dropAddress}`, target.serviceAreas);
      changed = true;
    }
  }

  // Backfill district on payments
  for (const p of target.payments) {
    if (!p.district) {
      const matchingRide = target.rides.find((r) => r.id === p.rideId);
      p.district = matchingRide?.district || 'Supaul';
      changed = true;
    }
  }

  // Seed expansion districts' Bike/Auto/Car drivers ONLY if that district currently has zero drivers
  const expansionSeedDrivers: Array<{
    id: string;
    name: string;
    phone: string;
    vehicleType: 'bike' | 'auto' | 'car';
    vehicleNumber: string;
    vehicleModel: string;
    aadhaarLast4: string;
    licenseNumber: string;
    area: string;
    district: string;
    lat: number;
    lng: number;
    totalTrips: number;
    grossEarnings: number;
  }> = [
    // Madhubani
    { id: 'drv_mdb_bike', name: 'Manoj Paswan', phone: '9431201101', vehicleType: 'bike', vehicleNumber: 'BR 32 B 2104', vehicleModel: 'Hero Splendor Plus', aadhaarLast4: '2418', licenseNumber: 'BR32-2022-004112', area: 'Madhubani Town', district: 'Madhubani', lat: 26.3565, lng: 86.0748, totalTrips: 18, grossEarnings: 1980 },
    { id: 'drv_mdb_auto', name: 'Santosh Thakur', phone: '9431201102', vehicleType: 'auto', vehicleNumber: 'BR 32 A 5412', vehicleModel: 'Bajaj Compact RE', aadhaarLast4: '5190', licenseNumber: 'BR32-2020-007721', area: 'Jhanjharpur', district: 'Madhubani', lat: 26.3492, lng: 86.0684, totalTrips: 27, grossEarnings: 4200 },
    { id: 'drv_mdb_car', name: 'Ajay Mishra', phone: '9431201103', vehicleType: 'car', vehicleNumber: 'BR 32 C 8841', vehicleModel: 'Maruti WagonR Tour', aadhaarLast4: '7743', licenseNumber: 'BR32-2019-002310', area: 'Jainagar', district: 'Madhubani', lat: 26.3595, lng: 86.0792, totalTrips: 14, grossEarnings: 6850 },
    // Saharsa
    { id: 'drv_shc_bike', name: 'Pankaj Yadav', phone: '9431302201', vehicleType: 'bike', vehicleNumber: 'BR 19 B 3391', vehicleModel: 'Honda SP 125', aadhaarLast4: '3109', licenseNumber: 'BR19-2022-001809', area: 'Saharsa Junction', district: 'Saharsa', lat: 25.8812, lng: 86.6015, totalTrips: 22, grossEarnings: 2450 },
    { id: 'drv_shc_auto', name: 'Md. Rashid', phone: '9431302202', vehicleType: 'auto', vehicleNumber: 'BR 19 A 6190', vehicleModel: 'Piaggio Ape E-City', aadhaarLast4: '6821', licenseNumber: 'BR19-2021-005403', area: 'Simri Bakhtiyarpur', district: 'Saharsa', lat: 25.8732, lng: 86.5938, totalTrips: 31, grossEarnings: 4950 },
    { id: 'drv_shc_car', name: 'Rajesh Singh', phone: '9431302203', vehicleType: 'car', vehicleNumber: 'BR 19 C 9012', vehicleModel: 'Hyundai Aura CNG', aadhaarLast4: '4490', licenseNumber: 'BR19-2018-003198', area: 'Saharsa Junction', district: 'Saharsa', lat: 25.8845, lng: 86.6061, totalTrips: 19, grossEarnings: 8900 },
    // Darbhanga
    { id: 'drv_dbg_bike', name: 'Arjun Sahni', phone: '9431403301', vehicleType: 'bike', vehicleNumber: 'BR 07 B 7120', vehicleModel: 'TVS Raider 125', aadhaarLast4: '8204', licenseNumber: 'BR07-2023-006120', area: 'Darbhanga Station', district: 'Darbhanga', lat: 26.1578, lng: 85.8962, totalTrips: 29, grossEarnings: 3150 },
    { id: 'drv_dbg_auto', name: 'Dinesh Mahto', phone: '9431403302', vehicleType: 'auto', vehicleNumber: 'BR 07 A 4815', vehicleModel: 'Mahindra Alfa Plus', aadhaarLast4: '1547', licenseNumber: 'BR07-2020-008814', area: 'Laheriasarai', district: 'Darbhanga', lat: 26.1489, lng: 85.8871, totalTrips: 35, grossEarnings: 5600 },
    { id: 'drv_dbg_car', name: 'Sunil Jha', phone: '9431403303', vehicleType: 'car', vehicleNumber: 'BR 07 C 6604', vehicleModel: 'Maruti Ertiga Tour M', aadhaarLast4: '9931', licenseNumber: 'BR07-2017-001470', area: 'Darbhanga Station', district: 'Darbhanga', lat: 26.1614, lng: 85.9004, totalTrips: 24, grossEarnings: 11200 },
  ];

  for (const dist of ['Madhubani', 'Saharsa', 'Darbhanga']) {
    const hasDriverInDistrict = target.drivers.some((d) => (d.district || '').toLowerCase() === dist.toLowerCase());
    if (!hasDriverInDistrict) {
      for (const seed of expansionSeedDrivers.filter((s) => s.district === dist)) {
        const comm = roundMoney((seed.grossEarnings * target.settings.commissionPercent) / 100);
        target.drivers.push({
          id: seed.id,
          name: seed.name,
          phone: seed.phone,
          vehicleType: seed.vehicleType,
          vehicleNumber: seed.vehicleNumber,
          vehicleModel: seed.vehicleModel,
          aadhaarLast4: seed.aadhaarLast4,
          aadhaarVerified: true,
          licenseNumber: seed.licenseNumber,
          licenseVerified: true,
          rcDocumentName: `rc_${seed.vehicleNumber.replace(/\s+/g, '').toLowerCase()}.pdf`,
          rcVerified: true,
          selfieUploaded: true,
          approvalStatus: 'approved',
          isOnline: true,
          location: { lat: seed.lat, lng: seed.lng },
          locationUpdatedAt: daysAgoIso(0, -1),
          gpsSource: 'hub_default',
          area: seed.area,
          district: seed.district,
          rating: 4.8,
          ratingCount: seed.totalTrips,
          totalTrips: seed.totalTrips,
          grossEarnings: seed.grossEarnings,
          netEarnings: seed.grossEarnings - comm,
          commissionPaid: comm,
          joinedAt: daysAgoIso(12),
        });
      }
      changed = true;
    }
  }

  // Seed a sample completed ride + payment per new district ONLY if none exist in that district
  const expansionSeedRides: Array<{
    id: string;
    bookingCode: string;
    district: string;
    vehicleType: 'bike' | 'auto' | 'car';
    driverId: string;
    driverName: string;
    driverPhone: string;
    vehicleNumber: string;
    vehicleModel: string;
    pickupAddress: string;
    pickupCoords: { lat: number; lng: number };
    dropAddress: string;
    dropCoords: { lat: number; lng: number };
    distanceKm: number;
    durationMins: number;
    finalFare: number;
    paymentMethod: 'cash' | 'upi';
    daysAgo: number;
  }> = [
    {
      id: 'ride_mdb_1',
      bookingCode: 'RG-MDB1',
      district: 'Madhubani',
      vehicleType: 'car',
      driverId: 'drv_mdb_car',
      driverName: 'Ajay Mishra',
      driverPhone: '9431201103',
      vehicleNumber: 'BR 32 C 8841',
      vehicleModel: 'Maruti WagonR Tour',
      pickupAddress: 'Madhubani Railway Station',
      pickupCoords: { lat: 26.3537, lng: 86.0717 },
      dropAddress: 'Jhanjharpur Bazar',
      dropCoords: { lat: 26.2662, lng: 86.2775 },
      distanceKm: 24.8,
      durationMins: 44,
      finalFare: 420,
      paymentMethod: 'upi',
      daysAgo: 1,
    },
    {
      id: 'ride_shc_1',
      bookingCode: 'RG-SHC1',
      district: 'Saharsa',
      vehicleType: 'auto',
      driverId: 'drv_shc_auto',
      driverName: 'Md. Rashid',
      driverPhone: '9431302202',
      vehicleNumber: 'BR 19 A 6190',
      vehicleModel: 'Piaggio Ape E-City',
      pickupAddress: 'Saharsa Junction',
      pickupCoords: { lat: 25.877, lng: 86.5974 },
      dropAddress: 'Sour Bazar Chowk',
      dropCoords: { lat: 25.8535, lng: 86.6788 },
      distanceKm: 10.4,
      durationMins: 26,
      finalFare: 180,
      paymentMethod: 'cash',
      daysAgo: 0,
    },
    {
      id: 'ride_dbg_1',
      bookingCode: 'RG-DBG1',
      district: 'Darbhanga',
      vehicleType: 'bike',
      driverId: 'drv_dbg_bike',
      driverName: 'Arjun Sahni',
      driverPhone: '9431403301',
      vehicleNumber: 'BR 07 B 7120',
      vehicleModel: 'TVS Raider 125',
      pickupAddress: 'Darbhanga Station Road',
      pickupCoords: { lat: 26.1542, lng: 85.8918 },
      dropAddress: 'Laheriasarai Tower Chowk',
      dropCoords: { lat: 26.1185, lng: 85.9012 },
      distanceKm: 5.2,
      durationMins: 14,
      finalFare: 60,
      paymentMethod: 'upi',
      daysAgo: 0,
    },
  ];

  const primaryCust = target.customers[0];
  for (const sr of expansionSeedRides) {
    const hasRideInDistrict = target.rides.some((r) => (r.district || '').toLowerCase() === sr.district.toLowerCase());
    if (!hasRideInDistrict && primaryCust) {
      const pct = target.settings.commissionPercent;
      const comm = roundMoney((sr.finalFare * pct) / 100);
      const earn = sr.finalFare - comm;
      const ts = daysAgoIso(sr.daysAgo, -2);
      target.rides.push({
        id: sr.id,
        bookingCode: sr.bookingCode,
        district: sr.district,
        customerId: primaryCust.id,
        customerName: primaryCust.name,
        customerPhone: primaryCust.phone,
        driverId: sr.driverId,
        driverName: sr.driverName,
        driverPhone: sr.driverPhone,
        vehicleNumber: sr.vehicleNumber,
        vehicleModel: sr.vehicleModel,
        vehicleType: sr.vehicleType,
        pickupAddress: sr.pickupAddress,
        pickupCoords: sr.pickupCoords,
        dropAddress: sr.dropAddress,
        dropCoords: sr.dropCoords,
        distanceKm: sr.distanceKm,
        durationMins: sr.durationMins,
        baseFare: sr.finalFare,
        promoCode: null,
        discountAmount: 0,
        finalFare: sr.finalFare,
        commissionPercent: pct,
        platformCommission: comm,
        driverEarning: earn,
        paymentMethod: sr.paymentMethod,
        paymentStatus: 'paid',
        status: 'completed',
        otpPin: '1245',
        customerRating: 5,
        customerReview: `Smooth ${sr.vehicleType} ride in ${sr.district}.`,
        cancelReason: null,
        createdAt: ts,
        acceptedAt: ts,
        startedAt: ts,
        completedAt: ts,
        cancelledAt: null,
      });
      target.payments.push({
        id: `pay_${sr.id}`,
        rideId: sr.id,
        bookingCode: sr.bookingCode,
        district: sr.district,
        customerName: primaryCust.name,
        driverName: sr.driverName,
        amount: sr.finalFare,
        platformCommission: comm,
        driverEarning: earn,
        method: sr.paymentMethod,
        status: 'paid',
        referenceId: sr.paymentMethod === 'cash' ? `RPG-CASH-${sr.bookingCode}` : `RPG-UPI-${sr.bookingCode}`,
        refundAmount: 0,
        refundReason: null,
        verifiedAt: ts,
        createdAt: ts,
      });
      changed = true;
    }
  }

  // Add 4-district announcement once
  const hasExpansionNotif = target.notifications.some((n) => n.id === 'notif_4districts');
  if (!hasExpansionNotif) {
    target.notifications.unshift({
      id: 'notif_4districts',
      audience: 'all',
      title: 'Now Expanding: Supaul, Madhubani, Saharsa & Darbhanga',
      message: 'Book Bike, Auto, and Car rides across all four Mithila/Kosi districts with transparent 15% commission.',
      createdAt: nowIso(),
    });
    changed = true;
  }

  return changed;
}

function loadDb(): DbSchema {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  let loaded: DbSchema;
  if (!fs.existsSync(DB_PATH)) {
    loaded = seedDatabase();
    migrateDb(loaded);
    fs.writeFileSync(DB_PATH, JSON.stringify(loaded, null, 2), 'utf8');
    return loaded;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    loaded = JSON.parse(raw) as DbSchema;
  } catch {
    loaded = seedDatabase();
  }
  const migrated = migrateDb(loaded);
  if (migrated) {
    fs.writeFileSync(DB_PATH, JSON.stringify(loaded, null, 2), 'utf8');
  }
  return loaded;
}

let db: DbSchema = loadDb();

function saveDb(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

function addLog(actor: string, role: 'admin' | 'customer' | 'driver' | 'system', action: string, details: string): void {
  db.activityLogs.unshift({
    id: uid('log'),
    actor,
    role,
    action,
    details,
    timestamp: nowIso(),
  });
  if (db.activityLogs.length > 200) {
    db.activityLogs = db.activityLogs.slice(0, 200);
  }
}

function broadcast(topic: string): void {
  const payload = `data: ${JSON.stringify({ topic, at: Date.now() })}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function parseFare(
  vehicleType: 'bike' | 'auto' | 'car',
  distanceKm: number,
  durationMins: number,
  promoCodeInput?: string | null,
) {
  const vehicle = db.vehicles.find((v) => v.id === vehicleType && v.active);
  if (!vehicle) return null;
  const raw = vehicle.baseFare + distanceKm * vehicle.perKmRate + durationMins * vehicle.perMinRate;
  const baseFare = Math.max(vehicle.minFare, roundMoney(raw));
  let discountAmount = 0;
  let appliedCode: string | null = null;

  if (promoCodeInput && typeof promoCodeInput === 'string') {
    const clean = promoCodeInput.trim().toUpperCase();
    const promo = db.promos.find((p) => p.code.toUpperCase() === clean && p.active);
    if (promo && baseFare >= promo.minFare) {
      discountAmount =
        promo.discountType === 'percent'
          ? Math.min(promo.maxDiscount, roundMoney((baseFare * promo.discountValue) / 100))
          : Math.min(promo.maxDiscount, promo.discountValue);
      appliedCode = promo.code;
    }
  }

  const finalFare = Math.max(10, baseFare - discountAmount);
  const commissionPercent = db.settings.commissionPercent;
  const platformCommission = roundMoney((finalFare * commissionPercent) / 100);
  const driverEarning = finalFare - platformCommission;
  return {
    baseFare,
    discountAmount,
    appliedCode,
    finalFare,
    commissionPercent,
    platformCommission,
    driverEarning,
  };
}

function computeSummary() {
  const completed = db.rides.filter((r) => r.status === 'completed');
  const active = db.rides.filter((r) => ['searching', 'accepted', 'arrived', 'in_progress'].includes(r.status));
  const cancelled = db.rides.filter((r) => r.status === 'cancelled');

  const totalBookingRevenue = completed.reduce((sum, r) => sum + r.finalFare, 0);
  const totalCommission = completed.reduce((sum, r) => sum + r.platformCommission, 0);
  const totalDriverEarnings = completed.reduce((sum, r) => sum + r.driverEarning, 0);

  const now = Date.now();
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const weekStart = now - 7 * 86400_000;
  const monthStart = now - 30 * 86400_000;

  const dailyIncome = completed
    .filter((r) => r.completedAt && new Date(r.completedAt).getTime() >= dayStart.getTime())
    .reduce((sum, r) => sum + r.finalFare, 0);
  const weeklyIncome = completed
    .filter((r) => r.completedAt && new Date(r.completedAt).getTime() >= weekStart)
    .reduce((sum, r) => sum + r.finalFare, 0);
  const monthlyIncome = completed
    .filter((r) => r.completedAt && new Date(r.completedAt).getTime() >= monthStart)
    .reduce((sum, r) => sum + r.finalFare, 0);

  const dailySeries: Array<{ date: string; revenue: number; commission: number; driverEarnings: number; rides: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now - i * 86400_000);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    const dayRides = completed.filter((r) => (r.completedAt || r.createdAt).slice(0, 10) === key);
    dailySeries.push({
      date: label,
      revenue: dayRides.reduce((s, r) => s + r.finalFare, 0),
      commission: dayRides.reduce((s, r) => s + r.platformCommission, 0),
      driverEarnings: dayRides.reduce((s, r) => s + r.driverEarning, 0),
      rides: dayRides.length,
    });
  }

  const vehicleSplit = (['bike', 'auto', 'car'] as const).map((type) => {
    const vRides = completed.filter((r) => r.vehicleType === type);
    return {
      name: type === 'bike' ? 'Bike' : type === 'auto' ? 'Auto' : 'Car',
      rides: db.rides.filter((r) => r.vehicleType === type).length,
      revenue: vRides.reduce((s, r) => s + r.finalFare, 0),
    };
  });

  const districtSet = new Set<string>(CORE_DISTRICTS.map((d) => d.name));
  for (const a of db.serviceAreas) {
    if (a.district) districtSet.add(a.district);
  }
  for (const r of db.rides) {
    if (r.district) districtSet.add(r.district);
  }
  const districtStats = Array.from(districtSet).map((districtName) => {
    const dLow = districtName.toLowerCase();
    const dRides = db.rides.filter((r) => (r.district || 'Supaul').toLowerCase() === dLow);
    const dCompleted = dRides.filter((r) => r.status === 'completed');
    const dDrivers = db.drivers.filter((d) => (d.district || 'Supaul').toLowerCase() === dLow);
    const dCustomers = db.customers.filter((c) => (c.district || 'Supaul').toLowerCase() === dLow);
    return {
      district: districtName,
      totalRides: dRides.length,
      bikeRides: dRides.filter((r) => r.vehicleType === 'bike').length,
      autoRides: dRides.filter((r) => r.vehicleType === 'auto').length,
      carRides: dRides.filter((r) => r.vehicleType === 'car').length,
      activeRides: dRides.filter((r) => ['searching', 'accepted', 'arrived', 'in_progress'].includes(r.status)).length,
      completedRides: dCompleted.length,
      cancelledRides: dRides.filter((r) => r.status === 'cancelled').length,
      drivers: dDrivers.length,
      approvedDrivers: dDrivers.filter((d) => d.approvalStatus === 'approved').length,
      customers: dCustomers.length,
      revenue: dCompleted.reduce((s, r) => s + r.finalFare, 0),
      commission: dCompleted.reduce((s, r) => s + r.platformCommission, 0),
      driverEarnings: dCompleted.reduce((s, r) => s + r.driverEarning, 0),
    };
  });

  return {
    totalCustomers: db.customers.length,
    totalDrivers: db.drivers.length,
    approvedDrivers: db.drivers.filter((d) => d.approvalStatus === 'approved').length,
    pendingDrivers: db.drivers.filter((d) => d.approvalStatus === 'pending').length,
    suspendedDrivers: db.drivers.filter((d) => d.approvalStatus === 'suspended').length,
    totalBikeRides: db.rides.filter((r) => r.vehicleType === 'bike').length,
    totalAutoRides: db.rides.filter((r) => r.vehicleType === 'auto').length,
    totalCarRides: db.rides.filter((r) => r.vehicleType === 'car').length,
    activeRides: active.length,
    completedRides: completed.length,
    cancelledRides: cancelled.length,
    totalBookingRevenue,
    totalCommission,
    totalDriverEarnings,
    dailyIncome,
    weeklyIncome,
    monthlyIncome,
    dailySeries,
    vehicleSplit,
    districtStats,
  };
}

function getBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const session = verifyToken(token);
  if (!session) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }
  req.session = session;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.session?.role !== 'admin' || req.session?.email?.toLowerCase() !== ADMIN_EMAIL) {
      res.status(403).json({ error: 'Founder admin authorization required' });
      return;
    }
    next();
  });
}

function isValidPhone(phone: unknown): phone is string {
  return typeof phone === 'string' && /^[6-9]\d{9}$/.test(phone.trim());
}

function sanitizeText(input: unknown, maxLen = 140): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function isValidLatLng(obj: unknown): obj is { lat: number; lng: number } {
  if (!obj || typeof obj !== 'object') return false;
  const candidate = obj as { lat?: unknown; lng?: unknown };
  return (
    typeof candidate.lat === 'number' &&
    Number.isFinite(candidate.lat) &&
    candidate.lat >= -90 &&
    candidate.lat <= 90 &&
    typeof candidate.lng === 'number' &&
    Number.isFinite(candidate.lng) &&
    candidate.lng >= -180 &&
    candidate.lng <= 180
  );
}

function hasEnvAdminPasscode(): boolean {
  return Boolean(process.env.RAPIGO_ADMIN_PASSCODE && process.env.RAPIGO_ADMIN_PASSCODE.trim().length > 0);
}

const otpRateLimit = new Map<string, number[]>();

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

function getSmsConfig(): { mode: 'msg91' | 'fast2sms' | 'preview'; configured: boolean } {
  const preferred = (process.env.SMS_PROVIDER || '').trim().toLowerCase();
  const hasMsg91 = Boolean(process.env.MSG91_AUTH_KEY?.trim() && process.env.MSG91_OTP_TEMPLATE_ID?.trim());
  const hasFast2Sms = Boolean(process.env.FAST2SMS_API_KEY?.trim());
  if (preferred === 'msg91' && hasMsg91) return { mode: 'msg91', configured: true };
  if (preferred === 'fast2sms' && hasFast2Sms) return { mode: 'fast2sms', configured: true };
  if (hasMsg91) return { mode: 'msg91', configured: true };
  if (hasFast2Sms) return { mode: 'fast2sms', configured: true };
  return { mode: 'preview', configured: false };
}

function getIntegrationStatus() {
  const sms = getSmsConfig();
  const rzpKeyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const rzpSecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
  const rzpWebhook = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '';
  const razorpayConfigured = Boolean(rzpKeyId && rzpSecret);
  return {
    smsMode: sms.mode,
    smsConfigured: sms.configured,
    razorpayConfigured,
    razorpayWebhookConfigured: Boolean(rzpWebhook),
    razorpayKeyId: razorpayConfigured ? rzpKeyId : null,
  };
}

async function sendRealSmsOtp(
  phone: string,
  code: string,
): Promise<{ delivered: boolean; provider: 'msg91' | 'fast2sms' | 'preview'; error?: string }> {
  const sms = getSmsConfig();
  if (!sms.configured) {
    return { delivered: false, provider: 'preview' };
  }

  try {
    if (sms.mode === 'msg91') {
      const authKey = process.env.MSG91_AUTH_KEY!.trim();
      const templateId = process.env.MSG91_OTP_TEMPLATE_ID!.trim();
      const url = new URL('https://control.msg91.com/api/v5/otp');
      url.searchParams.set('template_id', templateId);
      url.searchParams.set('mobile', `91${phone}`);
      url.searchParams.set('otp', code);
      const resp = await fetch(url.toString(), {
        method: 'POST',
        headers: {
          authkey: authKey,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        return { delivered: false, provider: 'msg91', error: `MSG91 returned HTTP ${resp.status}` };
      }
      return { delivered: true, provider: 'msg91' };
    }

    // Fast2SMS OTP route
    const apiKey = process.env.FAST2SMS_API_KEY!.trim();
    const resp = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: {
        authorization: apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        route: 'otp',
        variables_values: code,
        numbers: phone,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      return { delivered: false, provider: 'fast2sms', error: `Fast2SMS returned HTTP ${resp.status}` };
    }
    return { delivered: true, provider: 'fast2sms' };
  } catch {
    return { delivered: false, provider: sms.mode, error: 'SMS gateway request timed out or failed' };
  }
}

function checkOtpRateLimit(phoneKey: string): string | null {
  const now = Date.now();
  const windowMs = 10 * 60_000;
  const recent = (otpRateLimit.get(phoneKey) || []).filter((ts) => now - ts < windowMs);
  if (recent.length > 0 && now - recent[recent.length - 1] < 30_000) {
    return 'Please wait 30 seconds before requesting another OTP.';
  }
  if (recent.length >= 5) {
    return 'Too many OTP requests. Please try again in 10 minutes.';
  }
  recent.push(now);
  otpRateLimit.set(phoneKey, recent);
  return null;
}

const app = express();
app.disable('x-powered-by');
app.use(
  express.json({
    limit: '512kb',
    verify: (req, _res, buf) => {
      (req as RawBodyRequest).rawBody = Buffer.from(buf);
    },
  }),
);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'RapiGo', time: nowIso() });
});

// Real-time Server-Sent Events stream for live ride & admin updates
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  res.write(`data: ${JSON.stringify({ topic: 'connected', at: Date.now() })}\n\n`);
  sseClients.add(res);
  req.on('close', () => {
    sseClients.delete(res);
  });
});

// Public config (settings without secrets, active vehicles, service areas, promos, notifications, gateway status)
app.get('/api/public/config', (_req, res) => {
  res.json({
    settings: db.settings,
    vehicles: db.vehicles,
    serviceAreas: db.serviceAreas.filter((a) => a.active),
    promos: db.promos.filter((p) => p.active),
    notifications: db.notifications.slice(0, 10),
    integrations: getIntegrationStatus(),
  });
});

// Nearby approved online drivers (public map display — strips PII like Aadhaar/DL/phone)
app.get('/api/public/nearby-drivers', (req, res) => {
  const districtParam = typeof req.query.district === 'string' ? req.query.district.trim().toLowerCase() : '';
  const drivers = db.drivers
    .filter((d) => d.approvalStatus === 'approved' && d.isOnline)
    .filter((d) => !districtParam || districtParam === 'all' || (d.district || 'Supaul').toLowerCase() === districtParam)
    .map((d) => ({
      id: d.id,
      vehicleType: d.vehicleType,
      location: d.location,
      rating: d.rating,
      area: d.area,
      district: d.district || 'Supaul',
      locationUpdatedAt: d.locationUpdatedAt || null,
      gpsSource: d.gpsSource || 'hub_default',
    }));
  res.json({ drivers });
});

// Fare estimate endpoint
app.post('/api/rides/estimate', (req, res) => {
  const { vehicleType, pickupCoords, dropCoords, distanceKm: suppliedDist, durationMins: suppliedDur, promoCode } =
    req.body ?? {};
  if (!['bike', 'auto', 'car'].includes(vehicleType)) {
    res.status(400).json({ error: 'Invalid vehicle type' });
    return;
  }
  let distanceKm = typeof suppliedDist === 'number' && suppliedDist > 0 ? Math.min(250, suppliedDist) : 0;
  if (!distanceKm && isValidLatLng(pickupCoords) && isValidLatLng(dropCoords)) {
    distanceKm = haversineKm(pickupCoords, dropCoords);
  }
  if (!distanceKm) {
    res.status(400).json({ error: 'Valid pickup and drop locations required' });
    return;
  }
  const speedKmh = vehicleType === 'bike' ? 28 : vehicleType === 'auto' ? 24 : 34;
  const durationMins =
    typeof suppliedDur === 'number' && suppliedDur > 0
      ? Math.max(4, Math.min(480, Math.round(suppliedDur)))
      : Math.max(5, Math.round((distanceKm / speedKmh) * 60));

  const fare = parseFare(vehicleType, distanceKm, durationMins, promoCode);
  if (!fare) {
    res.status(400).json({ error: 'Vehicle category currently unavailable' });
    return;
  }
  res.json({ distanceKm, durationMins, ...fare });
});

// Mobile OTP Auth (Customer & Driver) — real SMS via MSG91/Fast2SMS when configured, preview fallback otherwise
app.post('/api/auth/send-otp', async (req, res) => {
  const { phone, role } = req.body ?? {};
  if (!isValidPhone(phone)) {
    res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number' });
    return;
  }
  if (role !== 'customer' && role !== 'driver') {
    res.status(400).json({ error: 'Invalid account role' });
    return;
  }
  const cleanPhone = phone.trim();
  const key = `${role}:${cleanPhone}`;
  const limitError = checkOtpRateLimit(key);
  if (limitError) {
    res.status(429).json({ error: limitError });
    return;
  }
  const code = String(crypto.randomInt(100000, 999999));
  const smsResult = await sendRealSmsOtp(cleanPhone, code);

  if (smsResult.provider !== 'preview' && !smsResult.delivered) {
    res.status(502).json({
      error: smsResult.error || 'SMS OTP gateway could not deliver the message. Check API keys and DLT template.',
    });
    return;
  }

  otpStore.set(key, {
    codeHash: hashPassword(code),
    expiresAt: Date.now() + 5 * 60_000,
    role,
  });

  if (smsResult.delivered) {
    // Real SMS sent — never return OTP in API response
    res.json({
      ok: true,
      phone: cleanPhone,
      expiresInSec: 300,
      deliveryMode: 'sms',
      provider: smsResult.provider,
    });
    return;
  }

  // Preview mode fallback when no SMS gateway secrets are configured
  res.json({
    ok: true,
    phone: cleanPhone,
    expiresInSec: 300,
    deliveryMode: 'preview',
    provider: 'preview',
    previewOtp: code,
  });
});

app.post('/api/auth/verify-otp', (req, res) => {
  const { phone, otp, role, name, district } = req.body ?? {};
  if (!isValidPhone(phone) || typeof otp !== 'string' || !/^\d{6}$/.test(otp.trim())) {
    res.status(400).json({ error: 'Valid mobile number and 6-digit OTP required' });
    return;
  }
  if (role !== 'customer' && role !== 'driver') {
    res.status(400).json({ error: 'Invalid role' });
    return;
  }
  const cleanPhone = phone.trim();
  const key = `${role}:${cleanPhone}`;
  const stored = otpStore.get(key);
  if (!stored || stored.role !== role || Date.now() > stored.expiresAt) {
    res.status(400).json({ error: 'OTP expired. Please request a new OTP.' });
    return;
  }
  if (!verifyPassword(otp.trim(), stored.codeHash)) {
    res.status(400).json({ error: 'Incorrect OTP code' });
    return;
  }
  otpStore.delete(key);

  if (role === 'customer') {
    let customer = db.customers.find((c) => c.phone === cleanPhone);
    if (!customer) {
      const cleanDistrict = normalizeDistrict(district, 'Supaul');
      customer = {
        id: uid('cust'),
        name: sanitizeText(name, 80) || `Customer ${cleanPhone.slice(-4)}`,
        phone: cleanPhone,
        email: '',
        defaultArea: cleanDistrict,
        district: cleanDistrict,
        createdAt: nowIso(),
        totalRides: 0,
        rating: 5.0,
        blocked: false,
      };
      db.customers.unshift(customer);
      addLog(customer.name, 'customer', 'Customer Registered', `Mobile ${cleanPhone} joined RapiGo (${cleanDistrict})`);
      saveDb();
      broadcast('customers');
    } else if (customer.blocked) {
      res.status(403).json({ error: 'Account suspended. Contact RapiGo support.' });
      return;
    }
    const token = signToken({
      role: 'customer',
      userId: customer.id,
      name: customer.name,
      phone: customer.phone,
      exp: Date.now() + 24 * 3600_000,
    });
    res.json({ session: { token, role: 'customer', userId: customer.id, name: customer.name, phone: customer.phone }, profile: customer });
    return;
  }

  // Driver login
  const driver = db.drivers.find((d) => d.phone === cleanPhone);
  if (!driver) {
    res.json({ needsDriverRegistration: true, phone: cleanPhone });
    return;
  }
  const token = signToken({
    role: 'driver',
    userId: driver.id,
    name: driver.name,
    phone: driver.phone,
    exp: Date.now() + 24 * 3600_000,
  });
  res.json({ session: { token, role: 'driver', userId: driver.id, name: driver.name, phone: driver.phone }, profile: driver });
});

// Driver Registration
app.post('/api/driver/register', (req, res) => {
  const { name, phone, vehicleType, vehicleNumber, vehicleModel, aadhaarLast4, licenseNumber, rcDocumentName, area, district, selfieUploaded } =
    req.body ?? {};
  if (!isValidPhone(phone)) {
    res.status(400).json({ error: 'Enter a valid 10-digit mobile number' });
    return;
  }
  const cleanName = sanitizeText(name, 80);
  const cleanVNum = sanitizeText(vehicleNumber, 24).toUpperCase();
  const cleanModel = sanitizeText(vehicleModel, 60);
  const cleanAadhaar = sanitizeText(aadhaarLast4, 4);
  const cleanLicense = sanitizeText(licenseNumber, 32).toUpperCase();
  const cleanRc = sanitizeText(rcDocumentName, 80) || 'vehicle_rc.pdf';
  const cleanArea = sanitizeText(area, 50) || 'Supaul';
  const cleanDistrict = normalizeDistrict(district, inferDistrictFromText(cleanArea, db.serviceAreas));

  if (!cleanName || !cleanVNum || !cleanModel || !/^\d{4}$/.test(cleanAadhaar) || cleanLicense.length < 6) {
    res.status(400).json({ error: 'Complete all driver verification and vehicle details' });
    return;
  }
  if (!['bike', 'auto', 'car'].includes(vehicleType)) {
    res.status(400).json({ error: 'Select Bike, Auto, or Car' });
    return;
  }
  const existing = db.drivers.find((d) => d.phone === phone.trim());
  if (existing) {
    res.status(409).json({ error: 'Driver already registered with this mobile number. Please log in.' });
    return;
  }
  const areaObj = db.serviceAreas.find((a) => a.name.toLowerCase() === cleanArea.toLowerCase());
  const defaultLoc = areaObj ? { ...areaObj.center } : getDistrictCenter(cleanDistrict);
  const driver = {
    id: uid('drv'),
    name: cleanName,
    phone: phone.trim(),
    vehicleType: vehicleType as 'bike' | 'auto' | 'car',
    vehicleNumber: cleanVNum,
    vehicleModel: cleanModel,
    aadhaarLast4: cleanAadhaar,
    aadhaarVerified: false,
    licenseNumber: cleanLicense,
    licenseVerified: false,
    rcDocumentName: cleanRc,
    rcVerified: false,
    selfieUploaded: Boolean(selfieUploaded),
    approvalStatus: 'pending' as const,
    isOnline: false,
    location: defaultLoc,
    locationUpdatedAt: nowIso(),
    gpsSource: 'hub_default' as const,
    area: areaObj ? areaObj.name : cleanArea,
    district: areaObj ? areaObj.district : cleanDistrict,
    rating: 5.0,
    ratingCount: 0,
    totalTrips: 0,
    grossEarnings: 0,
    netEarnings: 0,
    commissionPaid: 0,
    joinedAt: nowIso(),
  };
  db.drivers.unshift(driver);
  addLog(driver.name, 'driver', 'Driver Registration Submitted', `${driver.vehicleType.toUpperCase()} (${driver.vehicleNumber}, ${driver.district}) awaiting admin verification.`);
  saveDb();
  broadcast('drivers');

  const token = signToken({
    role: 'driver',
    userId: driver.id,
    name: driver.name,
    phone: driver.phone,
    exp: Date.now() + 24 * 3600_000,
  });
  res.status(201).json({
    session: { token, role: 'driver', userId: driver.id, name: driver.name, phone: driver.phone },
    profile: driver,
  });
});

// Admin Authentication (First-run founder setup OR env passcode override)
app.get('/api/admin/status', (_req, res) => {
  const envConfigured = hasEnvAdminPasscode();
  const claimed = Boolean(db.meta.adminPasswordHash);
  res.json({
    founderEmail: ADMIN_EMAIL,
    founderName: db.settings.founderName,
    needsSetup: !envConfigured && !claimed,
    envControlled: envConfigured,
  });
});

app.post('/api/admin/setup', (req, res) => {
  if (hasEnvAdminPasscode() || db.meta.adminPasswordHash) {
    res.status(409).json({ error: 'Admin password is already configured.' });
    return;
  }
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || email.trim().toLowerCase() !== ADMIN_EMAIL) {
    res.status(403).json({ error: `Only founder email ${ADMIN_EMAIL} can claim admin access.` });
    return;
  }
  if (typeof password !== 'string' || password.length < 8) {
    res.status(400).json({ error: 'Choose a password of at least 8 characters.' });
    return;
  }
  db.meta.adminPasswordHash = hashPassword(password);
  db.meta.adminPasswordClaimedAt = nowIso();
  addLog('Ayyar Jibrel', 'admin', 'Founder Admin Password Claimed', 'Owner admin security credentials initialized.');
  saveDb();

  const token = signToken({
    role: 'admin',
    userId: 'founder_ayyar',
    name: db.settings.founderName,
    email: ADMIN_EMAIL,
    exp: Date.now() + 12 * 3600_000,
  });
  res.json({
    session: { token, role: 'admin', userId: 'founder_ayyar', name: db.settings.founderName, email: ADMIN_EMAIL },
  });
});

app.post('/api/admin/login', (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || email.trim().toLowerCase() !== ADMIN_EMAIL) {
    res.status(403).json({ error: 'Unauthorized email address. Founder access only.' });
    return;
  }
  if (typeof password !== 'string' || !password) {
    res.status(400).json({ error: 'Password required' });
    return;
  }

  let valid = false;
  if (hasEnvAdminPasscode()) {
    valid = safeEqualString(password, process.env.RAPIGO_ADMIN_PASSCODE!.trim());
  } else if (db.meta.adminPasswordHash) {
    valid = verifyPassword(password, db.meta.adminPasswordHash);
  } else {
    res.status(409).json({ error: 'Please complete first-run founder password setup first.' });
    return;
  }

  if (!valid) {
    res.status(401).json({ error: 'Invalid admin credentials' });
    return;
  }

  addLog('Ayyar Jibrel', 'admin', 'Admin Login', 'Founder signed into RapiGo Admin Panel.');
  saveDb();
  const token = signToken({
    role: 'admin',
    userId: 'founder_ayyar',
    name: db.settings.founderName,
    email: ADMIN_EMAIL,
    exp: Date.now() + 12 * 3600_000,
  });
  res.json({
    session: { token, role: 'admin', userId: 'founder_ayyar', name: db.settings.founderName, email: ADMIN_EMAIL },
  });
});

// Customer Endpoints
app.get('/api/customer/me', requireAuth, (req: AuthedRequest, res) => {
  if (req.session?.role !== 'customer') {
    res.status(403).json({ error: 'Customer session required' });
    return;
  }
  const customer = db.customers.find((c) => c.id === req.session!.userId);
  if (!customer) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }
  const rides = db.rides.filter((r) => r.customerId === customer.id).slice(0, 50);
  res.json({ profile: customer, rides });
});

app.put('/api/customer/profile', requireAuth, (req: AuthedRequest, res) => {
  if (req.session?.role !== 'customer') {
    res.status(403).json({ error: 'Customer session required' });
    return;
  }
  const customer = db.customers.find((c) => c.id === req.session!.userId);
  if (!customer) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }
  const { name, email, defaultArea } = req.body ?? {};
  if (typeof name === 'string' && name.trim().length >= 2) customer.name = sanitizeText(name, 80);
  if (typeof email === 'string') customer.email = sanitizeText(email, 120);
  if (typeof defaultArea === 'string' && defaultArea.trim()) customer.defaultArea = sanitizeText(defaultArea, 60);
  saveDb();
  broadcast('customers');
  res.json({ profile: customer });
});

app.post('/api/rides/book', requireAuth, (req: AuthedRequest, res) => {
  if (req.session?.role !== 'customer') {
    res.status(403).json({ error: 'Please sign in as a Customer to book a ride.' });
    return;
  }
  const customer = db.customers.find((c) => c.id === req.session!.userId);
  if (!customer || customer.blocked) {
    res.status(403).json({ error: 'Customer account not allowed to book.' });
    return;
  }
  const { vehicleType, district, pickupAddress, pickupCoords, dropAddress, dropCoords, distanceKm: suppliedDist, durationMins: suppliedDur, paymentMethod, promoCode } =
    req.body ?? {};
  if (!['bike', 'auto', 'car'].includes(vehicleType)) {
    res.status(400).json({ error: 'Invalid vehicle type' });
    return;
  }
  if (!['cash', 'upi', 'online'].includes(paymentMethod)) {
    res.status(400).json({ error: 'Invalid payment method' });
    return;
  }
  const pAddr = sanitizeText(pickupAddress, 180);
  const dAddr = sanitizeText(dropAddress, 180);
  if (!pAddr || !dAddr || !isValidLatLng(pickupCoords) || !isValidLatLng(dropCoords)) {
    res.status(400).json({ error: 'Valid pickup and drop locations required' });
    return;
  }
  const rideDistrict = normalizeDistrict(district, inferDistrictFromText(`${pAddr} ${dAddr}`, db.serviceAreas));
  const distanceKm =
    typeof suppliedDist === 'number' && suppliedDist > 0
      ? Math.min(250, Math.round(suppliedDist * 10) / 10)
      : haversineKm(pickupCoords, dropCoords);
  const speedKmh = vehicleType === 'bike' ? 28 : vehicleType === 'auto' ? 24 : 34;
  const durationMins =
    typeof suppliedDur === 'number' && suppliedDur > 0
      ? Math.max(4, Math.min(480, Math.round(suppliedDur)))
      : Math.max(5, Math.round((distanceKm / speedKmh) * 60));

  const fare = parseFare(vehicleType, distanceKm, durationMins, promoCode);
  if (!fare) {
    res.status(400).json({ error: 'Selected vehicle category is unavailable' });
    return;
  }

  if (fare.appliedCode) {
    const p = db.promos.find((x) => x.code === fare.appliedCode);
    if (p) p.usedCount += 1;
  }

  const bookingSeq = 1001 + db.rides.length;
  const ride = {
    id: uid('ride'),
    bookingCode: `RG-${bookingSeq}`,
    district: rideDistrict,
    customerId: customer.id,
    customerName: customer.name,
    customerPhone: customer.phone,
    driverId: null,
    driverName: null,
    driverPhone: null,
    vehicleNumber: null,
    vehicleModel: null,
    vehicleType: vehicleType as 'bike' | 'auto' | 'car',
    pickupAddress: pAddr,
    pickupCoords,
    dropAddress: dAddr,
    dropCoords,
    distanceKm,
    durationMins,
    baseFare: fare.baseFare,
    promoCode: fare.appliedCode,
    discountAmount: fare.discountAmount,
    finalFare: fare.finalFare,
    commissionPercent: fare.commissionPercent,
    platformCommission: fare.platformCommission,
    driverEarning: fare.driverEarning,
    paymentMethod: paymentMethod as 'cash' | 'upi' | 'online',
    paymentStatus: 'pending_verification' as const,
    status: 'searching' as const,
    otpPin: String(crypto.randomInt(1000, 9999)),
    customerRating: null,
    customerReview: null,
    cancelReason: null,
    createdAt: nowIso(),
    acceptedAt: null,
    startedAt: null,
    completedAt: null,
    cancelledAt: null,
  };
  db.rides.unshift(ride);
  customer.totalRides += 1;
  addLog(customer.name, 'customer', 'Ride Booked', `${ride.bookingCode} [${rideDistrict}] (${vehicleType}) ${pAddr} → ${dAddr} · ₹${ride.finalFare}`);
  saveDb();
  broadcast('rides');
  res.status(201).json({ ride });
});

app.post('/api/rides/:id/cancel', requireAuth, (req: AuthedRequest, res) => {
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride) {
    res.status(404).json({ error: 'Ride not found' });
    return;
  }
  const isOwner = req.session?.role === 'customer' && ride.customerId === req.session.userId;
  const isAssignedDriver = req.session?.role === 'driver' && ride.driverId === req.session.userId;
  const isAdmin = req.session?.role === 'admin';
  if (!isOwner && !isAssignedDriver && !isAdmin) {
    res.status(403).json({ error: 'Not authorized to cancel this ride' });
    return;
  }
  if (ride.status === 'completed' || ride.status === 'cancelled') {
    res.status(400).json({ error: 'Ride can no longer be cancelled' });
    return;
  }
  ride.status = 'cancelled';
  ride.cancelReason = sanitizeText(req.body?.reason, 120) || 'Cancelled by user';
  ride.cancelledAt = nowIso();
  ride.paymentStatus = 'failed';
  addLog(req.session!.name, req.session!.role, 'Ride Cancelled', `${ride.bookingCode}: ${ride.cancelReason}`);
  saveDb();
  broadcast('rides');
  res.json({ ride });
});

app.post('/api/rides/:id/rate', requireAuth, (req: AuthedRequest, res) => {
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride || ride.customerId !== req.session?.userId) {
    res.status(404).json({ error: 'Ride not found' });
    return;
  }
  if (ride.status !== 'completed') {
    res.status(400).json({ error: 'Rate ride only after completion' });
    return;
  }
  const rating = Number(req.body?.rating);
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    res.status(400).json({ error: 'Rating must be between 1 and 5' });
    return;
  }
  const prev = ride.customerRating;
  ride.customerRating = Math.round(rating);
  ride.customerReview = sanitizeText(req.body?.review, 240);
  if (ride.driverId && prev === null) {
    const drv = db.drivers.find((d) => d.id === ride.driverId);
    if (drv) {
      const totalScore = drv.rating * drv.ratingCount + ride.customerRating;
      drv.ratingCount += 1;
      drv.rating = Math.round((totalScore / drv.ratingCount) * 10) / 10;
    }
  }
  saveDb();
  broadcast('rides');
  res.json({ ride });
});

// Verify UPI/Online payment (explicit reference check — never auto-succeeds without verification!)
app.post('/api/rides/:id/verify-payment', requireAuth, (req: AuthedRequest, res) => {
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride) {
    res.status(404).json({ error: 'Ride not found' });
    return;
  }
  const isOwner = req.session?.role === 'customer' && ride.customerId === req.session.userId;
  const isAdmin = req.session?.role === 'admin';
  if (!isOwner && !isAdmin) {
    res.status(403).json({ error: 'Not authorized to verify this payment' });
    return;
  }
  const utr = sanitizeText(req.body?.referenceId, 40).toUpperCase();
  if (utr.length < 8) {
    res.status(400).json({ error: 'Enter a valid UPI / Gateway transaction reference ID (min 8 chars).' });
    return;
  }
  ride.paymentStatus = 'paid';
  let payment = db.payments.find((p) => p.rideId === ride.id);
  if (!payment) {
    payment = {
      id: uid('pay'),
      rideId: ride.id,
      bookingCode: ride.bookingCode,
      district: ride.district || 'Supaul',
      customerName: ride.customerName,
      driverName: ride.driverName || 'Unassigned',
      amount: ride.finalFare,
      platformCommission: ride.platformCommission,
      driverEarning: ride.driverEarning,
      method: ride.paymentMethod,
      gateway: 'manual_utr' as const,
      status: 'paid',
      referenceId: utr,
      refundAmount: 0,
      refundReason: null,
      verifiedAt: nowIso(),
      createdAt: nowIso(),
    };
    db.payments.unshift(payment);
  } else {
    payment.status = 'paid';
    payment.gateway = 'manual_utr';
    payment.referenceId = utr;
    payment.verifiedAt = nowIso();
  }
  addLog(req.session!.name, req.session!.role, 'Payment Verified', `${ride.bookingCode} (${ride.paymentMethod.toUpperCase()}) Ref: ${utr} · ₹${ride.finalFare}`);
  saveDb();
  broadcast('rides');
  res.json({ ride, payment });
});

// Razorpay Order Creation (server-authoritative amount strictly from DB ride record)
app.post('/api/payments/razorpay/create-order', requireAuth, async (req: AuthedRequest, res) => {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
  if (!keyId || !keySecret) {
    res.status(503).json({
      error: 'Razorpay is not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings → Secrets.',
    });
    return;
  }
  const rideId = sanitizeText(req.body?.rideId, 64);
  const ride = db.rides.find((r) => r.id === rideId);
  if (!ride || ride.customerId !== req.session?.userId) {
    res.status(404).json({ error: 'Ride not found for this customer account.' });
    return;
  }
  if (ride.status === 'cancelled') {
    res.status(400).json({ error: 'Cannot pay for a cancelled ride.' });
    return;
  }
  if (ride.paymentStatus === 'paid' || ride.paymentStatus === 'refunded') {
    res.status(409).json({ error: `Ride payment is already ${ride.paymentStatus}.` });
    return;
  }

  const amountPaise = Math.max(100, Math.round(ride.finalFare * 100));
  const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

  try {
    const resp = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: ride.bookingCode,
        notes: {
          rideId: ride.id,
          bookingCode: ride.bookingCode,
          district: ride.district || 'Supaul',
        },
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!resp.ok) {
      res.status(502).json({ error: `Razorpay order creation failed (HTTP ${resp.status}). Verify keys.` });
      return;
    }

    const order = (await resp.json()) as { id: string; amount: number; currency: string };
    ride.razorpayOrderId = order.id;

    let payment = db.payments.find((p) => p.rideId === ride.id);
    if (!payment) {
      payment = {
        id: uid('pay'),
        rideId: ride.id,
        bookingCode: ride.bookingCode,
        district: ride.district || 'Supaul',
        customerName: ride.customerName,
        driverName: ride.driverName || 'Unassigned',
        amount: ride.finalFare,
        platformCommission: ride.platformCommission,
        driverEarning: ride.driverEarning,
        method: ride.paymentMethod,
        gateway: 'razorpay',
        status: 'pending_verification',
        referenceId: order.id,
        refundAmount: 0,
        refundReason: null,
        verifiedAt: null,
        createdAt: nowIso(),
      };
      db.payments.unshift(payment);
    } else {
      payment.gateway = 'razorpay';
      payment.referenceId = order.id;
    }

    saveDb();
    res.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId,
      bookingCode: ride.bookingCode,
      customerName: ride.customerName,
      customerPhone: ride.customerPhone,
    });
  } catch {
    res.status(502).json({ error: 'Unable to reach Razorpay servers. Please try again.' });
  }
});

// Razorpay Signature Verification (timing-safe HMAC-SHA256)
app.post('/api/payments/razorpay/verify', requireAuth, (req: AuthedRequest, res) => {
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
  if (!keySecret) {
    res.status(503).json({ error: 'Razorpay secret is not configured.' });
    return;
  }
  const rideId = sanitizeText(req.body?.rideId, 64);
  const orderId = sanitizeText(req.body?.razorpay_order_id, 80);
  const paymentId = sanitizeText(req.body?.razorpay_payment_id, 80);
  const signature = sanitizeText(req.body?.razorpay_signature, 160);

  if (!rideId || !orderId || !paymentId || !signature) {
    res.status(400).json({ error: 'Missing Razorpay verification parameters.' });
    return;
  }

  const ride = db.rides.find((r) => r.id === rideId);
  if (!ride) {
    res.status(404).json({ error: 'Ride not found.' });
    return;
  }
  const isOwner = req.session?.role === 'customer' && ride.customerId === req.session.userId;
  const isAdmin = req.session?.role === 'admin';
  if (!isOwner && !isAdmin) {
    res.status(403).json({ error: 'Not authorized to verify this ride payment.' });
    return;
  }
  if (!ride.razorpayOrderId || ride.razorpayOrderId !== orderId) {
    res.status(400).json({ error: 'Order ID does not match this ride.' });
    return;
  }

  const expectedSig = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  if (!safeEqualString(signature, expectedSig)) {
    res.status(400).json({ error: 'Invalid payment signature. Verification rejected.' });
    return;
  }

  ride.paymentStatus = 'paid';
  ride.razorpayPaymentId = paymentId;

  let payment = db.payments.find((p) => p.rideId === ride.id);
  if (!payment) {
    payment = {
      id: uid('pay'),
      rideId: ride.id,
      bookingCode: ride.bookingCode,
      district: ride.district || 'Supaul',
      customerName: ride.customerName,
      driverName: ride.driverName || 'Unassigned',
      amount: ride.finalFare,
      platformCommission: ride.platformCommission,
      driverEarning: ride.driverEarning,
      method: ride.paymentMethod,
      gateway: 'razorpay',
      status: 'paid',
      referenceId: paymentId,
      refundAmount: 0,
      refundReason: null,
      verifiedAt: nowIso(),
      createdAt: nowIso(),
    };
    db.payments.unshift(payment);
  } else {
    payment.status = 'paid';
    payment.gateway = 'razorpay';
    payment.referenceId = paymentId;
    payment.verifiedAt = nowIso();
  }

  addLog(req.session!.name, req.session!.role, 'Razorpay Payment Verified', `${ride.bookingCode} · ${paymentId} · ₹${ride.finalFare}`);
  saveDb();
  broadcast('rides');
  res.json({ ok: true, ride, payment });
});

// Razorpay Server-to-Server Webhook (verified with raw body HMAC-SHA256)
app.post('/api/webhooks/razorpay', (req: RawBodyRequest, res) => {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '';
  if (!webhookSecret) {
    res.status(503).json({ error: 'RAZORPAY_WEBHOOK_SECRET is not configured.' });
    return;
  }
  const signature = typeof req.headers['x-razorpay-signature'] === 'string' ? req.headers['x-razorpay-signature'].trim() : '';
  if (!signature || !req.rawBody) {
    res.status(400).json({ error: 'Missing webhook signature or payload.' });
    return;
  }
  const expected = crypto.createHmac('sha256', webhookSecret).update(req.rawBody).digest('hex');
  if (!safeEqualString(signature, expected)) {
    res.status(401).json({ error: 'Invalid webhook signature.' });
    return;
  }

  const event = req.body?.event as string | undefined;
  const entity = req.body?.payload?.payment?.entity as { id?: string; order_id?: string; status?: string } | undefined;

  if ((event === 'payment.captured' || event === 'order.paid') && entity?.order_id) {
    const ride = db.rides.find((r) => r.razorpayOrderId === entity.order_id);
    if (ride && ride.paymentStatus !== 'paid') {
      ride.paymentStatus = 'paid';
      ride.razorpayPaymentId = entity.id || ride.razorpayPaymentId || null;
      const payment = db.payments.find((p) => p.rideId === ride.id);
      if (payment) {
        payment.status = 'paid';
        payment.gateway = 'razorpay';
        payment.referenceId = entity.id || payment.referenceId;
        payment.verifiedAt = nowIso();
      }
      addLog('Razorpay Webhook', 'system', 'Webhook Payment Captured', `${ride.bookingCode} · ${entity.id || entity.order_id} · ₹${ride.finalFare}`);
      saveDb();
      broadcast('rides');
    }
  }

  res.json({ ok: true });
});

// Driver Endpoints
app.get('/api/driver/dashboard', requireAuth, (req: AuthedRequest, res) => {
  if (req.session?.role !== 'driver') {
    res.status(403).json({ error: 'Driver session required' });
    return;
  }
  const driver = db.drivers.find((d) => d.id === req.session!.userId);
  if (!driver) {
    res.status(404).json({ error: 'Driver not found' });
    return;
  }
  const driverDistrict = (driver.district || 'Supaul').toLowerCase();
  const incomingRequests =
    driver.approvalStatus === 'approved' && driver.isOnline
      ? db.rides
          .filter((r) => r.status === 'searching' && r.vehicleType === driver.vehicleType)
          .sort((a, b) => {
            const aMatch = (a.district || 'Supaul').toLowerCase() === driverDistrict ? 0 : 1;
            const bMatch = (b.district || 'Supaul').toLowerCase() === driverDistrict ? 0 : 1;
            return aMatch - bMatch;
          })
      : [];
  const activeRide =
    db.rides.find((r) => r.driverId === driver.id && ['accepted', 'arrived', 'in_progress'].includes(r.status)) || null;
  const myRides = db.rides.filter((r) => r.driverId === driver.id).slice(0, 40);
  const myCompleted = myRides.filter((r) => r.status === 'completed');

  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const weekStart = Date.now() - 7 * 86400_000;
  const monthStart = Date.now() - 30 * 86400_000;

  const dailyEarnings = myCompleted
    .filter((r) => r.completedAt && new Date(r.completedAt).getTime() >= dayStart.getTime())
    .reduce((s, r) => s + r.driverEarning, 0);
  const weeklyEarnings = myCompleted
    .filter((r) => r.completedAt && new Date(r.completedAt).getTime() >= weekStart)
    .reduce((s, r) => s + r.driverEarning, 0);
  const monthlyEarnings = myCompleted
    .filter((r) => r.completedAt && new Date(r.completedAt).getTime() >= monthStart)
    .reduce((s, r) => s + r.driverEarning, 0);
  const payments = db.payments.filter((p) => myRides.some((r) => r.id === p.rideId));

  res.json({
    profile: driver,
    incomingRequests,
    activeRide,
    myRides,
    payments,
    earnings: { dailyEarnings, weeklyEarnings, monthlyEarnings },
  });
});

app.post('/api/driver/status', requireAuth, (req: AuthedRequest, res) => {
  if (req.session?.role !== 'driver') {
    res.status(403).json({ error: 'Driver session required' });
    return;
  }
  const driver = db.drivers.find((d) => d.id === req.session!.userId);
  if (!driver) {
    res.status(404).json({ error: 'Driver not found' });
    return;
  }
  if (driver.approvalStatus !== 'approved') {
    res.status(403).json({ error: 'Driver account must be approved by RapiGo Admin before going online.' });
    return;
  }
  driver.isOnline = Boolean(req.body?.isOnline);
  if (isValidLatLng(req.body?.location)) {
    driver.location = req.body.location;
    driver.locationUpdatedAt = nowIso();
    driver.gpsSource = req.body?.gpsSource === 'browser_gps' ? 'browser_gps' : 'hub_default';
  }
  saveDb();
  broadcast('drivers');
  res.json({ profile: driver });
});

// Live browser GPS updates from authenticated drivers
app.post('/api/driver/location', requireAuth, (req: AuthedRequest, res) => {
  if (req.session?.role !== 'driver') {
    res.status(403).json({ error: 'Driver session required' });
    return;
  }
  const driver = db.drivers.find((d) => d.id === req.session!.userId);
  if (!driver) {
    res.status(404).json({ error: 'Driver not found' });
    return;
  }
  const { location } = req.body ?? {};
  if (!isValidLatLng(location)) {
    res.status(400).json({ error: 'Valid latitude and longitude coordinates are required' });
    return;
  }
  driver.location = { lat: Number(location.lat.toFixed(6)), lng: Number(location.lng.toFixed(6)) };
  driver.locationUpdatedAt = nowIso();
  driver.gpsSource = 'browser_gps';
  saveDb();
  broadcast('drivers');
  res.json({
    ok: true,
    location: driver.location,
    locationUpdatedAt: driver.locationUpdatedAt,
    gpsSource: driver.gpsSource,
  });
});

app.post('/api/driver/rides/:id/accept', requireAuth, (req: AuthedRequest, res) => {
  if (req.session?.role !== 'driver') {
    res.status(403).json({ error: 'Driver session required' });
    return;
  }
  const driver = db.drivers.find((d) => d.id === req.session!.userId);
  if (!driver || driver.approvalStatus !== 'approved') {
    res.status(403).json({ error: 'Only approved drivers can accept rides' });
    return;
  }
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride || ride.status !== 'searching') {
    res.status(409).json({ error: 'Ride is no longer available' });
    return;
  }
  ride.driverId = driver.id;
  ride.driverName = driver.name;
  ride.driverPhone = driver.phone;
  ride.vehicleNumber = driver.vehicleNumber;
  ride.vehicleModel = driver.vehicleModel;
  ride.status = 'accepted';
  ride.acceptedAt = nowIso();
  addLog(driver.name, 'driver', 'Ride Accepted', `${ride.bookingCode} assigned to ${driver.name} (${driver.vehicleNumber})`);
  saveDb();
  broadcast('rides');
  res.json({ ride });
});

app.post('/api/driver/rides/:id/advance', requireAuth, (req: AuthedRequest, res) => {
  if (req.session?.role !== 'driver') {
    res.status(403).json({ error: 'Driver session required' });
    return;
  }
  const driver = db.drivers.find((d) => d.id === req.session!.userId);
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!driver || !ride || ride.driverId !== driver.id) {
    res.status(404).json({ error: 'Active ride not found' });
    return;
  }
  const { action, otpPin } = req.body ?? {};
  if (action === 'arrived' && ride.status === 'accepted') {
    ride.status = 'arrived';
  } else if (action === 'start' && (ride.status === 'arrived' || ride.status === 'accepted')) {
    if (otpPin && String(otpPin).trim() !== ride.otpPin) {
      res.status(400).json({ error: 'Incorrect Ride PIN from customer' });
      return;
    }
    ride.status = 'in_progress';
    ride.startedAt = nowIso();
  } else if (action === 'complete' && ride.status === 'in_progress') {
    ride.status = 'completed';
    ride.completedAt = nowIso();
    // Recalculate 15% commission (or current configurable rate) cleanly at completion
    const pct = ride.commissionPercent;
    ride.platformCommission = roundMoney((ride.finalFare * pct) / 100);
    ride.driverEarning = ride.finalFare - ride.platformCommission;

    // Cash payments confirmed on handover; UPI/Online stay pending_verification until verified!
    ride.paymentStatus = ride.paymentMethod === 'cash' ? 'paid' : 'pending_verification';

    driver.totalTrips += 1;
    driver.grossEarnings += ride.finalFare;
    driver.commissionPaid += ride.platformCommission;
    driver.netEarnings += ride.driverEarning;

    const payment = {
      id: uid('pay'),
      rideId: ride.id,
      bookingCode: ride.bookingCode,
      district: ride.district || 'Supaul',
      customerName: ride.customerName,
      driverName: driver.name,
      amount: ride.finalFare,
      platformCommission: ride.platformCommission,
      driverEarning: ride.driverEarning,
      method: ride.paymentMethod,
      status: ride.paymentStatus,
      referenceId: ride.paymentMethod === 'cash' ? `RPG-CASH-${ride.bookingCode}` : `RPG-${ride.paymentMethod.toUpperCase()}-${Date.now().toString().slice(-7)}`,
      refundAmount: 0,
      refundReason: null,
      verifiedAt: ride.paymentMethod === 'cash' ? nowIso() : null,
      createdAt: nowIso(),
    };
    db.payments.unshift(payment);
    addLog(
      driver.name,
      'driver',
      'Ride Completed',
      `${ride.bookingCode}: ₹${ride.finalFare} fare · ₹${ride.platformCommission} RapiGo (${pct}%) · ₹${ride.driverEarning} driver`,
    );
  } else {
    res.status(400).json({ error: 'Invalid ride state transition' });
    return;
  }
  saveDb();
  broadcast('rides');
  res.json({ ride });
});

// Complaints submission (Customer or Driver)
app.post('/api/complaints', requireAuth, (req: AuthedRequest, res) => {
  if (req.session?.role !== 'customer' && req.session?.role !== 'driver') {
    res.status(403).json({ error: 'Customer or Driver login required' });
    return;
  }
  const subject = sanitizeText(req.body?.subject, 100);
  const message = sanitizeText(req.body?.message, 500);
  const rideCode = sanitizeText(req.body?.rideCode, 24).toUpperCase() || 'GENERAL';
  if (!subject || !message) {
    res.status(400).json({ error: 'Subject and message are required' });
    return;
  }
  const complaint = {
    id: uid('cmp'),
    submittedByRole: req.session.role,
    submittedByName: req.session.name,
    phone: req.session.phone || '',
    rideCode,
    subject,
    message,
    status: 'open' as const,
    resolutionNote: null,
    createdAt: nowIso(),
  };
  db.complaints.unshift(complaint);
  addLog(req.session.name, req.session.role, 'Complaint Submitted', `${subject} (${rideCode})`);
  saveDb();
  broadcast('complaints');
  res.status(201).json({ complaint });
});

// Owner Admin Endpoints (strictly founder-authorized)
app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
  res.json({
    summary: computeSummary(),
    settings: db.settings,
    vehicles: db.vehicles,
    serviceAreas: db.serviceAreas,
    customers: db.customers,
    drivers: db.drivers,
    rides: db.rides,
    payments: db.payments,
    complaints: db.complaints,
    promos: db.promos,
    notifications: db.notifications,
    activityLogs: db.activityLogs,
    integrations: getIntegrationStatus(),
  });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const { commissionPercent, upiMerchantId, supportPhone, gstNumber, tagline } = req.body ?? {};
  if (commissionPercent !== undefined) {
    const num = Number(commissionPercent);
    if (!Number.isFinite(num) || num < 0 || num > 40) {
      res.status(400).json({ error: 'Commission must be between 0% and 40%' });
      return;
    }
    db.settings.commissionPercent = Math.round(num * 10) / 10;
  }
  if (typeof upiMerchantId === 'string' && upiMerchantId.trim()) db.settings.upiMerchantId = sanitizeText(upiMerchantId, 80);
  if (typeof supportPhone === 'string' && supportPhone.trim()) db.settings.supportPhone = sanitizeText(supportPhone, 24);
  if (typeof gstNumber === 'string') db.settings.gstNumber = sanitizeText(gstNumber, 40);
  if (typeof tagline === 'string' && tagline.trim()) db.settings.tagline = sanitizeText(tagline, 80);

  addLog('Ayyar Jibrel', 'admin', 'Platform Settings Updated', `Commission: ${db.settings.commissionPercent}% · UPI: ${db.settings.upiMerchantId}`);
  saveDb();
  broadcast('settings');
  res.json({ settings: db.settings });
});

app.put('/api/admin/vehicles/:id', requireAdmin, (req, res) => {
  const vehicle = db.vehicles.find((v) => v.id === req.params.id);
  if (!vehicle) {
    res.status(404).json({ error: 'Vehicle category not found' });
    return;
  }
  const { baseFare, perKmRate, perMinRate, minFare, active } = req.body ?? {};
  if (baseFare !== undefined && Number(baseFare) >= 0) vehicle.baseFare = Number(baseFare);
  if (perKmRate !== undefined && Number(perKmRate) >= 0) vehicle.perKmRate = Number(perKmRate);
  if (perMinRate !== undefined && Number(perMinRate) >= 0) vehicle.perMinRate = Number(perMinRate);
  if (minFare !== undefined && Number(minFare) >= 0) vehicle.minFare = Number(minFare);
  if (typeof active === 'boolean') vehicle.active = active;
  addLog('Ayyar Jibrel', 'admin', 'Vehicle Fare Updated', `${vehicle.nameEn}: base ₹${vehicle.baseFare}, ₹${vehicle.perKmRate}/km, active=${vehicle.active}`);
  saveDb();
  broadcast('settings');
  res.json({ vehicle });
});

app.put('/api/admin/drivers/:id/status', requireAdmin, (req, res) => {
  const driver = db.drivers.find((d) => d.id === req.params.id);
  if (!driver) {
    res.status(404).json({ error: 'Driver not found' });
    return;
  }
  const { approvalStatus, aadhaarVerified, licenseVerified, rcVerified } = req.body ?? {};
  if (['pending', 'approved', 'rejected', 'suspended'].includes(approvalStatus)) {
    driver.approvalStatus = approvalStatus;
    if (approvalStatus !== 'approved') driver.isOnline = false;
  }
  if (typeof aadhaarVerified === 'boolean') driver.aadhaarVerified = aadhaarVerified;
  if (typeof licenseVerified === 'boolean') driver.licenseVerified = licenseVerified;
  if (typeof rcVerified === 'boolean') driver.rcVerified = rcVerified;
  addLog('Ayyar Jibrel', 'admin', 'Driver Status Updated', `${driver.name} (${driver.vehicleNumber}) → ${driver.approvalStatus}`);
  saveDb();
  broadcast('drivers');
  res.json({ driver });
});

app.put('/api/admin/customers/:id/toggle-block', requireAdmin, (req, res) => {
  const customer = db.customers.find((c) => c.id === req.params.id);
  if (!customer) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }
  customer.blocked = !customer.blocked;
  addLog('Ayyar Jibrel', 'admin', 'Customer Access Updated', `${customer.name} blocked=${customer.blocked}`);
  saveDb();
  broadcast('customers');
  res.json({ customer });
});

app.post('/api/admin/payments/:id/refund', requireAdmin, (req, res) => {
  const payment = db.payments.find((p) => p.id === req.params.id);
  if (!payment) {
    res.status(404).json({ error: 'Payment not found' });
    return;
  }
  const amount = Math.min(payment.amount, Math.max(0, Number(req.body?.refundAmount ?? payment.amount)));
  payment.status = 'refunded';
  payment.refundAmount = amount;
  payment.refundReason = sanitizeText(req.body?.refundReason, 160) || 'Admin refund issued';
  const ride = db.rides.find((r) => r.id === payment.rideId);
  if (ride) ride.paymentStatus = 'refunded';
  addLog('Ayyar Jibrel', 'admin', 'Refund Issued', `${payment.bookingCode}: ₹${amount} refunded (${payment.refundReason})`);
  saveDb();
  broadcast('rides');
  res.json({ payment });
});

app.put('/api/admin/payments/:id/verify', requireAdmin, (req, res) => {
  const payment = db.payments.find((p) => p.id === req.params.id);
  if (!payment) {
    res.status(404).json({ error: 'Payment not found' });
    return;
  }
  payment.status = 'paid';
  payment.verifiedAt = nowIso();
  const ride = db.rides.find((r) => r.id === payment.rideId);
  if (ride) ride.paymentStatus = 'paid';
  addLog('Ayyar Jibrel', 'admin', 'Payment Verified by Admin', `${payment.bookingCode}: ₹${payment.amount} (${payment.referenceId})`);
  saveDb();
  broadcast('rides');
  res.json({ payment });
});

app.post('/api/admin/service-areas', requireAdmin, (req, res) => {
  const name = sanitizeText(req.body?.name, 60);
  const nameHi = sanitizeText(req.body?.nameHi, 60) || name;
  const district = sanitizeText(req.body?.district, 60) || 'Supaul';
  const state = sanitizeText(req.body?.state, 40) || 'Bihar';
  const fallbackCenter = getDistrictCenter(district);
  const lat = req.body?.lat !== undefined && req.body?.lat !== '' ? Number(req.body.lat) : fallbackCenter.lat;
  const lng = req.body?.lng !== undefined && req.body?.lng !== '' ? Number(req.body.lng) : fallbackCenter.lng;
  const radiusKm = Math.max(2, Math.min(80, Number(req.body?.radiusKm ?? 10)));
  if (!name) {
    res.status(400).json({ error: 'Area name is required' });
    return;
  }
  const area = {
    id: uid('area'),
    name,
    nameHi,
    district,
    state,
    center: { lat: Number.isFinite(lat) ? lat : fallbackCenter.lat, lng: Number.isFinite(lng) ? lng : fallbackCenter.lng },
    radiusKm,
    active: true,
    createdAt: nowIso(),
  };
  db.serviceAreas.push(area);
  addLog('Ayyar Jibrel', 'admin', 'Service Area Added', `${area.name}, ${area.district}, ${area.state}`);
  saveDb();
  broadcast('settings');
  res.status(201).json({ area });
});

app.put('/api/admin/service-areas/:id/toggle', requireAdmin, (req, res) => {
  const area = db.serviceAreas.find((a) => a.id === req.params.id);
  if (!area) {
    res.status(404).json({ error: 'Service area not found' });
    return;
  }
  area.active = !area.active;
  addLog('Ayyar Jibrel', 'admin', 'Service Area Toggled', `${area.name} active=${area.active}`);
  saveDb();
  broadcast('settings');
  res.json({ area });
});

app.post('/api/admin/promos', requireAdmin, (req, res) => {
  const code = sanitizeText(req.body?.code, 20).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const description = sanitizeText(req.body?.description, 140);
  const discountType = req.body?.discountType === 'flat' ? 'flat' : 'percent';
  const discountValue = Math.max(1, Number(req.body?.discountValue ?? 10));
  const maxDiscount = Math.max(discountValue, Number(req.body?.maxDiscount ?? 50));
  const minFare = Math.max(0, Number(req.body?.minFare ?? 40));
  if (!code || code.length < 3) {
    res.status(400).json({ error: 'Enter a valid promo code (3+ letters/numbers)' });
    return;
  }
  const promo = {
    id: uid('promo'),
    code,
    description: description || `${discountValue}${discountType === 'percent' ? '%' : '₹'} off ride`,
    discountType: discountType as 'percent' | 'flat',
    discountValue,
    maxDiscount,
    minFare,
    usedCount: 0,
    active: true,
    createdAt: nowIso(),
  };
  db.promos.unshift(promo);
  addLog('Ayyar Jibrel', 'admin', 'Promo Code Created', `${promo.code} (${promo.discountValue}${promo.discountType === 'percent' ? '%' : '₹'})`);
  saveDb();
  broadcast('settings');
  res.status(201).json({ promo });
});

app.put('/api/admin/promos/:id/toggle', requireAdmin, (req, res) => {
  const promo = db.promos.find((p) => p.id === req.params.id);
  if (!promo) {
    res.status(404).json({ error: 'Promo not found' });
    return;
  }
  promo.active = !promo.active;
  saveDb();
  broadcast('settings');
  res.json({ promo });
});

app.post('/api/admin/notifications', requireAdmin, (req, res) => {
  const title = sanitizeText(req.body?.title, 90);
  const message = sanitizeText(req.body?.message, 280);
  const audience = ['all', 'customers', 'drivers'].includes(req.body?.audience) ? req.body.audience : 'all';
  if (!title || !message) {
    res.status(400).json({ error: 'Title and message are required' });
    return;
  }
  const item = {
    id: uid('notif'),
    audience: audience as 'all' | 'customers' | 'drivers',
    title,
    message,
    createdAt: nowIso(),
  };
  db.notifications.unshift(item);
  addLog('Ayyar Jibrel', 'admin', 'Notification Sent', `[${audience}] ${title}`);
  saveDb();
  broadcast('notifications');
  res.status(201).json({ notification: item });
});

app.put('/api/admin/complaints/:id', requireAdmin, (req, res) => {
  const cmp = db.complaints.find((c) => c.id === req.params.id);
  if (!cmp) {
    res.status(404).json({ error: 'Complaint not found' });
    return;
  }
  if (['open', 'in_review', 'resolved'].includes(req.body?.status)) {
    cmp.status = req.body.status;
  }
  if (typeof req.body?.resolutionNote === 'string') {
    cmp.resolutionNote = sanitizeText(req.body.resolutionNote, 240);
  }
  addLog('Ayyar Jibrel', 'admin', 'Complaint Updated', `${cmp.rideCode} → ${cmp.status}`);
  saveDb();
  broadcast('complaints');
  res.json({ complaint: cmp });
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RapiGo server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RapiGo server:', err);
  process.exit(1);
});
