import { useEffect, useRef, useState } from 'react';
import { GoogleMap, APIProvider } from './GoogleMapPrimitives';
import { AdvancedMarker, InfoWindow, useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import type { Language, LatLng, NearbyDriverPin, VehicleType } from '../types';
import { SUPAUL_CENTER } from '../lib/assets';
import { Bike, CarFront, Navigation } from 'lucide-react';

export interface RouteMetrics {
  distanceKm: number;
  durationMins: number;
}

interface PlaceSearchProps {
  placeholder: string;
  onSelect: (place: { address: string; coords: LatLng }) => void;
  valueLabel: string;
  onClear?: () => void;
  biasCenter?: LatLng;
  id?: string;
}

function isQuotaError(err: unknown): boolean {
  const msg = String(err ?? '');
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT') || msg.includes('Quota');
}

/**
 * Modern Places API (New) autocomplete element mounted imperatively inside React ref.
 * Avoids deprecated google.maps.places.Autocomplete and React JSX prop stringification.
 */
export function PlaceSearchInput({ placeholder, onSelect, valueLabel, onClear, biasCenter }: PlaceSearchProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const placesLib = useMapsLibrary('places');
  const map = useMap();
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [fallbackError, setFallbackError] = useState(false);

  const biasLat = biasCenter?.lat ?? SUPAUL_CENTER.lat;
  const biasLng = biasCenter?.lng ?? SUPAUL_CENTER.lng;

  useEffect(() => {
    if (!placesLib || !containerRef.current) return;
    let element: HTMLElement | null = null;
    try {
      const autocomplete = new placesLib.PlaceAutocompleteElement();
      autocomplete.setAttribute('placeholder', placeholder);
      autocomplete.style.width = '100%';
      autocomplete.style.colorScheme = 'light';

      // Bias predictions around active district (Supaul, Madhubani, Saharsa, or Darbhanga)
      autocomplete.locationBias = {
        center: { lat: biasLat, lng: biasLng },
        radius: 45000,
      };
      autocomplete.includedRegionCodes = ['in'];

      const handleSelect = (e: Event) => {
        const event = e as unknown as {
          placePrediction?: {
            toPlace: () => google.maps.places.Place;
          };
        };
        const prediction = event.placePrediction;
        if (!prediction) return;
        const place = prediction.toPlace();
        void place
          .fetchFields({ fields: ['location', 'displayName', 'formattedAddress'] })
          .then(() => {
            if (place.location) {
              const lat = place.location.lat();
              const lng = place.location.lng();
              const label = place.displayName || place.formattedAddress || 'Selected location';
              const full =
                place.formattedAddress && place.displayName && !place.formattedAddress.startsWith(place.displayName)
                  ? `${place.displayName}, ${place.formattedAddress}`
                  : label;
              onSelectRef.current({ address: full, coords: { lat, lng } });
              if (map) {
                map.panTo({ lat, lng });
              }
            }
          })
          .catch((err: unknown) => {
            if (isQuotaError(err)) {
              window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            }
          });
      };

      autocomplete.addEventListener('gmp-select', handleSelect);
      containerRef.current.innerHTML = '';
      containerRef.current.appendChild(autocomplete);
      element = autocomplete;

      return () => {
        autocomplete.removeEventListener('gmp-select', handleSelect);
        if (containerRef.current) {
          containerRef.current.innerHTML = '';
        }
      };
    } catch {
      setFallbackError(true);
    }
    return () => {
      if (element && containerRef.current?.contains(element)) {
        containerRef.current.removeChild(element);
      }
    };
  }, [placesLib, map, placeholder, biasLat, biasLng]);

  if (fallbackError) {
    return (
      <input
        type="text"
        value={valueLabel}
        readOnly
        placeholder={placeholder}
        className="w-full text-sm text-[#0B1B3B] bg-transparent outline-none py-1"
      />
    );
  }

  return (
    <div className="w-full">
      <div ref={containerRef} className="w-full min-h-[40px]" />
      {valueLabel && (
        <div className="flex items-center justify-between gap-2 mt-1 text-xs text-slate-600">
          <span className="truncate">{valueLabel}</span>
          {onClear && (
            <button
              type="button"
              onClick={onClear}
              className="text-[#1D4ED8] hover:underline shrink-0 whitespace-nowrap"
            >
              Change
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface RouteOverlayProps {
  pickup: LatLng | null;
  drop: LatLng | null;
  vehicleType: VehicleType;
  onRouteMetrics?: (metrics: RouteMetrics) => void;
}

/**
 * Modern Routes API implementation using Route.computeRoutes() via useMapsLibrary('routes').
 * Uses primitive request keys and shared inFlightRef to avoid StrictMode duplicate calls or loops.
 */
function RouteOverlay({ pickup, drop, vehicleType, onRouteMetrics }: RouteOverlayProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const onMetricsRef = useRef(onRouteMetrics);
  onMetricsRef.current = onRouteMetrics;

  const originKey = pickup ? `${pickup.lat.toFixed(5)},${pickup.lng.toFixed(5)}` : '';
  const destKey = drop ? `${drop.lat.toFixed(5)},${drop.lng.toFixed(5)}` : '';
  const travelMode = vehicleType === 'bike' ? 'TWO_WHEELER' : 'DRIVE';
  const requestKey = originKey && destKey ? `${originKey}|${destKey}|${travelMode}` : '';

  useEffect(() => {
    // Clear existing polylines when pickup/drop cleared
    const clearLines = () => {
      for (const line of polylinesRef.current) {
        line.setMap(null);
      }
      polylinesRef.current = [];
    };

    if (!map || !pickup || !drop || !requestKey) {
      clearLines();
      return;
    }

    // Fit map bounds around pickup and drop immediately
    const bounds = new google.maps.LatLngBounds();
    bounds.extend(pickup);
    bounds.extend(drop);
    map.fitBounds(bounds, { top: 60, right: 60, bottom: 60, left: 60 });

    if (!routesLib || lastFetchedKeyRef.current === requestKey) {
      return;
    }

    let cancelled = false;
    const run = async () => {
      try {
        const result = await routesLib.Route.computeRoutes({
          origin: pickup,
          destination: drop,
          travelMode: travelMode as google.maps.TravelModeString,
          fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
        });
        if (cancelled) return;
        const route = result?.routes?.[0];
        clearLines();
        if (route) {
          const created = route.createPolylines({
            polylineOptions: {
              strokeColor: '#1D4ED8',
              strokeOpacity: 0.92,
              strokeWeight: 5,
            },
          });
          for (const line of created) {
            line.setMap(map);
          }
          polylinesRef.current = created;
          if (route.viewport) {
            map.fitBounds(route.viewport, { top: 64, right: 64, bottom: 64, left: 64 });
          }
          const meters = Number(route.distanceMeters || 0);
          const millis = Number(route.durationMillis || 0);
          if (meters > 0 && onMetricsRef.current) {
            onMetricsRef.current({
              distanceKm: Math.max(0.8, Math.round((meters / 1000) * 10) / 10),
              durationMins: Math.max(4, Math.round(millis / 60000)),
            });
          }
        }
        lastFetchedKeyRef.current = requestKey;
      } catch (err: unknown) {
        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        // Fallback straight dashed line so route remains visually clear even if Routes API quota is hit
        clearLines();
        const fallbackLine = new google.maps.Polyline({
          path: [pickup, drop],
          geodesic: true,
          strokeColor: '#1D4ED8',
          strokeOpacity: 0.7,
          strokeWeight: 4,
          map,
        });
        polylinesRef.current = [fallbackLine];
      } finally {
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
      }
    };

    if (!inFlightRef.current || inFlightRef.current.key !== requestKey) {
      inFlightRef.current = { key: requestKey, promise: run() };
    }

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, originKey, destKey, travelMode, requestKey]);

  return null;
}

function MapRecenterController({
  center,
  recenterKey,
  skipWhenRoute,
}: {
  center?: LatLng | null;
  recenterKey?: string;
  skipWhenRoute?: boolean;
}) {
  const map = useMap();
  const lastKeyRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!map || !center || !recenterKey || skipWhenRoute) return;
    if (lastKeyRef.current === recenterKey) return;
    lastKeyRef.current = recenterKey;
    map.panTo(center);
    map.setZoom(13);
  }, [map, center, recenterKey, skipWhenRoute]);
  return null;
}

interface RapiGoMapViewProps {
  lang: Language;
  pickup: LatLng | null;
  drop: LatLng | null;
  pickupLabel?: string;
  dropLabel?: string;
  vehicleType: VehicleType;
  nearbyDrivers: NearbyDriverPin[];
  activeDriverLocation?: LatLng | null;
  activeDriverLabel?: string | null;
  activeDriverGpsSource?: 'browser_gps' | 'hub_default';
  centerOverride?: LatLng | null;
  recenterKey?: string;
  onRouteMetrics?: (metrics: RouteMetrics) => void;
  onMapPick?: (coords: LatLng) => void;
  children?: React.ReactNode;
}

export function RapiGoMapsProvider({ lang, children }: { lang: Language; children: React.ReactNode }) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  if (!apiKey) {
    return <>{children}</>;
  }
  return (
    <APIProvider apiKey={apiKey} region="IN" language={lang === 'hi' ? 'hi' : 'en'}>
      {children}
    </APIProvider>
  );
}

export function RapiGoMapView({
  pickup,
  drop,
  pickupLabel,
  dropLabel,
  vehicleType,
  nearbyDrivers,
  activeDriverLocation,
  activeDriverLabel,
  activeDriverGpsSource,
  centerOverride,
  recenterKey,
  onRouteMetrics,
  onMapPick,
  children,
}: RapiGoMapViewProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const [selectedPin, setSelectedPin] = useState<'pickup' | 'drop' | 'driver' | null>(null);

  if (!apiKey) {
    return (
      <div className="w-full h-full min-h-[380px] flex flex-col items-center justify-center bg-[#EFF4FF] text-[#0B1B3B] p-8 text-center">
        <Navigation className="w-8 h-8 text-[#1D4ED8] mb-3" />
        <p className="font-display font-semibold text-base">Google Maps API Key Not Loaded</p>
        <p className="text-sm text-slate-600 mt-1 max-w-sm">
          Connect your Google Maps API key via Settings to enable interactive pickup/drop search and live route tracking across Supaul, Madhubani, Saharsa, and Darbhanga.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full min-h-[380px]">
      <GoogleMap
        defaultCenter={centerOverride || SUPAUL_CENTER}
        defaultZoom={13}
        mapId="DEMO_MAP_ID"
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        gestureHandling="greedy"
        disableDefaultUI={false}
        streetViewControl={false}
        mapTypeControl={false}
        fullscreenControl={false}
        className="w-full h-full"
        onClick={(e) => {
          if (onMapPick && e.detail.latLng) {
            onMapPick({ lat: e.detail.latLng.lat, lng: e.detail.latLng.lng });
          }
        }}
      >
        <MapRecenterController
          center={centerOverride}
          recenterKey={recenterKey}
          skipWhenRoute={Boolean(pickup && drop)}
        />
        <RouteOverlay pickup={pickup} drop={drop} vehicleType={vehicleType} onRouteMetrics={onRouteMetrics} />

        {/* Nearby approved online drivers */}
        {nearbyDrivers.map((drv) => (
          <AdvancedMarker
            key={drv.id}
            position={drv.location}
            title={`${drv.vehicleType.toUpperCase()} · ${drv.area} (${drv.district}) · ${drv.gpsSource === 'browser_gps' ? 'Live GPS' : 'Hub position'}`}
          >
            <div className={`w-9 h-9 rounded-full text-white flex items-center justify-center shadow-lg border-2 border-white ${drv.gpsSource === 'browser_gps' ? 'bg-[#1D4ED8]' : 'bg-[#0B1B3B]'}`}>
              {drv.vehicleType === 'bike' ? (
                <Bike className="w-4 h-4" />
              ) : drv.vehicleType === 'car' ? (
                <CarFront className="w-4 h-4" />
              ) : (
                <span className="text-[11px] font-bold">A</span>
              )}
            </div>
          </AdvancedMarker>
        ))}

        {/* Pickup marker */}
        {pickup && (
          <AdvancedMarker
            position={pickup}
            title={pickupLabel || 'Pickup'}
            onClick={() => setSelectedPin('pickup')}
          >
            <div className="flex flex-col items-center">
              <div className="w-4 h-4 rounded-full bg-[#1D4ED8] border-3 border-white shadow-md" />
              <div className="w-0.5 h-3 bg-[#1D4ED8]" />
            </div>
          </AdvancedMarker>
        )}

        {/* Drop marker */}
        {drop && (
          <AdvancedMarker position={drop} title={dropLabel || 'Drop'} onClick={() => setSelectedPin('drop')}>
            <div className="flex flex-col items-center">
              <div className="w-4 h-4 rounded-sm bg-[#0B1B3B] border-3 border-white shadow-md" />
              <div className="w-0.5 h-3 bg-[#0B1B3B]" />
            </div>
          </AdvancedMarker>
        )}

        {/* Live assigned driver marker */}
        {activeDriverLocation && (
          <AdvancedMarker
            position={activeDriverLocation}
            title={activeDriverLabel || 'Driver'}
            onClick={() => setSelectedPin('driver')}
          >
            <div className="px-2.5 py-1.5 rounded-full bg-[#1D4ED8] text-white text-xs font-semibold shadow-lg border-2 border-white flex items-center gap-1.5">
              <Navigation className="w-3.5 h-3.5" />
              <span>Driver</span>
            </div>
          </AdvancedMarker>
        )}

        {selectedPin === 'pickup' && pickup && (
          <InfoWindow position={pickup} onCloseClick={() => setSelectedPin(null)}>
            <div className="text-xs text-[#0B1B3B] max-w-[200px]">
              <div className="font-semibold">Pickup</div>
              <div className="text-slate-600 mt-0.5">{pickupLabel || 'Selected pickup point'}</div>
            </div>
          </InfoWindow>
        )}

        {selectedPin === 'drop' && drop && (
          <InfoWindow position={drop} onCloseClick={() => setSelectedPin(null)}>
            <div className="text-xs text-[#0B1B3B] max-w-[200px]">
              <div className="font-semibold">Drop</div>
              <div className="text-slate-600 mt-0.5">{dropLabel || 'Selected destination'}</div>
            </div>
          </InfoWindow>
        )}

        {selectedPin === 'driver' && activeDriverLocation && (
          <InfoWindow position={activeDriverLocation} onCloseClick={() => setSelectedPin(null)}>
            <div className="text-xs text-[#0B1B3B]">
              <div className="font-semibold">{activeDriverLabel || 'Assigned Driver'}</div>
              <div className="text-slate-600 mt-0.5">
                {activeDriverGpsSource === 'browser_gps'
                  ? 'Live browser GPS position'
                  : 'Default hub position (awaiting driver GPS)'}
              </div>
            </div>
          </InfoWindow>
        )}
      </GoogleMap>
      {children}
    </div>
  );
}
