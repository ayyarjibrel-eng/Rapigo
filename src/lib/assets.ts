import type { LatLng, SupportedDistrict } from '../types';

export const RAPIGO_ASSETS = {
  logo: '/src/assets/images/rapigo_logo_mark_1797982651386.jpg',
  bike: '/src/assets/images/rapigo_vehicle_bike_1797982653370.jpg',
  auto: '/src/assets/images/rapigo_vehicle_auto_1797982653416.jpg',
  car: '/src/assets/images/rapigo_vehicle_car_1797982654101.jpg',
  hero: '/src/assets/images/rapigo_hero_banner_1797982655429.jpg',
} as const;

export const SUPAUL_CENTER: LatLng = { lat: 26.1257, lng: 86.6054 };

export interface DistrictInfo {
  id: SupportedDistrict;
  name: SupportedDistrict;
  nameHi: string;
  center: LatLng;
  state: 'Bihar';
  rtoCode: string;
}

export const DISTRICTS: DistrictInfo[] = [
  {
    id: 'Supaul',
    name: 'Supaul',
    nameHi: 'सुपौल',
    center: { lat: 26.1257, lng: 86.6054 },
    state: 'Bihar',
    rtoCode: 'BR 50',
  },
  {
    id: 'Madhubani',
    name: 'Madhubani',
    nameHi: 'मधुबनी',
    center: { lat: 26.3537, lng: 86.0717 },
    state: 'Bihar',
    rtoCode: 'BR 32',
  },
  {
    id: 'Saharsa',
    name: 'Saharsa',
    nameHi: 'सहरसा',
    center: { lat: 25.877, lng: 86.5974 },
    state: 'Bihar',
    rtoCode: 'BR 19',
  },
  {
    id: 'Darbhanga',
    name: 'Darbhanga',
    nameHi: 'दरभंगा',
    center: { lat: 26.1542, lng: 85.8918 },
    state: 'Bihar',
    rtoCode: 'BR 07',
  },
];

export function getDistrictInfo(districtName?: string | null): DistrictInfo {
  if (!districtName) return DISTRICTS[0];
  const found = DISTRICTS.find((d) => d.id.toLowerCase() === districtName.trim().toLowerCase());
  return found || DISTRICTS[0];
}

