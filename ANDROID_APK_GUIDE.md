# RapiGo — Android APK & Mobile Packaging Guide

RapiGo (`com.rapigo.bihar`) is already prepared as a mobile-responsive Progressive Web App (PWA) with a Web App Manifest, Service Worker, icons, and `capacitor.config.json`.

## Option 1: Build an Android APK with Capacitor (Recommended)

1. **Install Capacitor CLI & Android platform** (in your local dev machine):
   ```bash
   npm install @capacitor/core @capacitor/android
   npm install -D @capacitor/cli
   ```
2. **Build the production web bundle**:
   ```bash
   npm run build
   ```
3. **Add the Android project & sync assets**:
   ```bash
   npx cap add android
   npx cap sync android
   ```
4. **Configure Android permissions** in `android/app/src/main/AndroidManifest.xml`:
   - `INTERNET`
   - `ACCESS_COARSE_LOCATION`
   - `ACCESS_FINE_LOCATION`
   - Optional (background tracking for drivers): `FOREGROUND_SERVICE` & `FOREGROUND_SERVICE_LOCATION`
5. **Connect to your live backend server**:
   - The web app calls relative `/api/*` endpoints. Before packaging the APK, deploy `server.ts` on an HTTPS host (e.g., Cloud Run, Railway, Render, VPS) and set your production API origin (or configure `server.url` in `capacitor.config.json` to load the live HTTPS deployment).
6. **Build APK / AAB in Android Studio**:
   ```bash
   npx cap open android
   ```
   - Build → Generate Signed Bundle / APK → choose **APK** (direct install) or **AAB** (Google Play Store).

## Option 2: Trusted Web Activity (Bubblewrap / PWABuilder)

Once RapiGo is deployed on HTTPS:
- Visit **PWABuilder.com**, paste your HTTPS URL, and download the signed Android APK/AAB generated directly from the PWA manifest.

## Production Checklist Before Public Launch

- Replace **preview OTP** with a real DLT-approved SMS OTP gateway (MSG91 / Twilio / Fast2SMS).
- Replace **manual UTR verification** with a live payment gateway webhook (Razorpay / Cashfree / PhonePe PG).
- Restrict your production **Google Maps API key** to your HTTPS domain / Android package SHA-1 fingerprint.
- Move persistent JSON database (`data/rapigo_db.json`) to a managed database (PostgreSQL / Firestore) when scaling across districts.
