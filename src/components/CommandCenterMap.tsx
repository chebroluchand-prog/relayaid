import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, GeoJSON, Marker, Popup, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { collection, onSnapshot } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { useAuth } from '../lib/authContext';
import { OfficialAlert, Request, Responder, PredictiveHotspot } from '../types';
import ResourceOptimizerModal from './ResourceOptimizerModal';
import AlertDetailsModal from './AlertDetailsModal';
import { getActiveAlerts } from '../lib/alertUtils';
import { claimRequest } from '../lib/claimService';
import { 
  Sparkles,
  AlertTriangle, 
  Activity, 
  MapPin, 
  Radio, 
  ShieldAlert, 
  Bell, 
  ChevronLeft, 
  ChevronRight, 
  Zap,
  X,
  UserCheck,
  Utensils,
  Pill,
  Home,
  LifeBuoy,
  Package,
  User,
  Phone,
  Check,
  ShieldCheck,
  FileText,
  Loader2,
  CloudLightning,
  CloudRain,
  Waves,
  Flame,
  Wind,
  Globe,
  Sun,
  CloudSun,
  Filter
} from 'lucide-react';

const INDIAN_STATES: Record<string, { lat: number; lng: number; zoom: number }> = {
  'All States': { lat: 22.9734, lng: 78.6568, zoom: 5 },
  'Telangana': { lat: 17.8596, lng: 80.8441, zoom: 8 },
  'Bihar': { lat: 25.0961, lng: 85.3131, zoom: 7.5 },
  'Punjab': { lat: 31.1471, lng: 75.3412, zoom: 8 },
  'Haryana': { lat: 29.0588, lng: 76.0856, zoom: 8 },
  'Uttar Pradesh': { lat: 26.8467, lng: 80.9462, zoom: 7 },
  'West Bengal': { lat: 22.9868, lng: 87.8550, zoom: 7.5 },
  'Odisha': { lat: 20.9517, lng: 85.0985, zoom: 7.5 },
  'Maharashtra': { lat: 19.7515, lng: 75.7139, zoom: 7 },
  'Gujarat': { lat: 22.2587, lng: 71.1924, zoom: 7 },
  'Kerala': { lat: 10.8505, lng: 76.2711, zoom: 8 },
  'Tamil Nadu': { lat: 11.1271, lng: 78.6569, zoom: 7.5 },
  'Assam': { lat: 26.2006, lng: 92.9376, zoom: 7.5 },
  'Rajasthan': { lat: 27.0238, lng: 74.2179, zoom: 6.5 }
};

// Operation Types for Firebase compliance
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid || null,
      email: auth?.currentUser?.email || null,
      emailVerified: auth?.currentUser?.emailVerified || null,
    },
    operationType,
    path
  };
  console.error('Firestore Error in Map component: ', JSON.stringify(errInfo));
}

// Helper component to auto-zoom map when hazard polygon changes
function MapController({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    const currentCenter = map.getCenter();
    const currentZoom = map.getZoom();
    const latDiff = Math.abs(currentCenter.lat - center[0]);
    const lngDiff = Math.abs(currentCenter.lng - center[1]);
    
    // Only call setView if the difference is significant
    if (latDiff > 0.001 || lngDiff > 0.001 || currentZoom !== zoom) {
      map.setView(center, zoom, { animate: true });
    }
  }, [center, zoom, map]);
  return null;
}

// Listener component to capture manual user zoom actions
function MapEventsHandler({ onZoomChange }: { onZoomChange: (zoom: number) => void }) {
  const map = useMapEvents({
    zoomend: () => {
      onZoomChange(map.getZoom());
    }
  });
  return null;
}

// Custom DivIcons for Leaflet to avoid broken image paths
const createPinIcon = (color: string, label: string) =>
  L.divIcon({
    className: 'custom-map-pin',
    html: `<div style="
      background-color: ${color};
      width: 28px;
      height: 28px;
      border-radius: 50% 50% 50% 0;
      transform: rotate(-45deg);
      border: 2px solid white;
      box-shadow: 0 2px 5px rgba(0,0,0,0.3);
      display: flex;
      align-items: center;
      justify-content: center;
    ">
      <span style="transform: rotate(45deg); color: white; font-weight: bold; font-size: 11px;">${label}</span>
    </div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 28],
    popupAnchor: [0, -28],
  });

const responderPinIcon = createPinIcon('#2563eb', '✔');

// Custom Hotspot Pin Icon for Predictive Heatmap Layer
const hotspotPinIcon = L.divIcon({
  className: 'custom-hotspot-pin',
  html: `<div style="
    background: radial-gradient(circle, rgba(239,68,68,0.95) 0%, rgba(245,158,11,0.85) 60%, rgba(239,68,68,0.3) 100%);
    width: 36px;
    height: 36px;
    border-radius: 50%;
    border: 2px solid #ef4444;
    box-shadow: 0 0 15px rgba(239,68,68,0.9);
    display: flex;
    align-items: center;
    justify-content: center;
    animation: critical-pulse-anim 1.2s infinite ease-in-out;
  ">
    <span style="color: white; font-weight: 900; font-size: 13px;">🔥</span>
  </div>`,
  iconSize: [36, 36],
  iconAnchor: [18, 18],
  popupAnchor: [0, -18],
});

// Helper to create dynamic request pin icon based on status and urgency
const getRequestPinIcon = (status: string, urgency: string) => {
  let color = '#3b82f6'; // Default light blue for low pending
  if (status === 'matched' || status === 'accepted' || status === 'en_route' || status === 'in_progress') {
    color = '#f59e0b'; // Yellow/Amber
  } else if (status === 'delivered') {
    color = '#10b981'; // Green/Emerald
  } else {
    // Pending status
    if (urgency === 'critical') {
      color = '#dc2626'; // Red ONLY for critical
    } else if (urgency === 'high' || urgency === 'medium') {
      color = '#f59e0b'; // Amber
    } else {
      color = '#3b82f6'; // Blue
    }
  }

  const isCritical = urgency === 'critical' && status === 'pending';
  const label = isCritical ? '!' : 'R';

  return L.divIcon({
    className: `custom-map-pin-container ${isCritical ? 'critical-pulse' : ''}`,
    html: `<div style="
      background-color: ${color};
      width: 28px;
      height: 28px;
      border-radius: 50% 50% 50% 0;
      transform: rotate(-45deg);
      border: 2px solid white;
      box-shadow: 0 2px 5px rgba(0,0,0,0.3);
      display: flex;
      align-items: center;
      justify-content: center;
    ">
      <span style="transform: rotate(45deg); color: white; font-weight: bold; font-size: 11px;">${label}</span>
    </div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 28],
    popupAnchor: [0, -28],
  });
};


// Map Sachet space-separated coordinates string to a valid GeoJSON Feature Object
const getGeoJSONFeature = (alert: OfficialAlert) => {
  if (!alert.polygon) return null;

  const points = alert.polygon.trim().split(' ');
  const coords: [number, number][] = [];

  for (const pt of points) {
    const parts = pt.split(',').map(Number);
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      // Input from Sachet is [latitude, longitude].
      // Standard GeoJSON requires [longitude, latitude] coordinates!
      coords.push([parts[1], parts[0]]);
    }
  }

  if (coords.length < 3) return null;

  // GeoJSON Polygon must be explicitly closed (first coordinate equals last)
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    coords.push([first[0], first[1]]);
  }

  const geoJsonFeature = {
    type: "Feature" as const,
    properties: {
      id: alert.id,
      headline: alert.headline || alert.event,
      event: alert.event,
      description: alert.description,
      instruction: alert.instruction,
      severity: alert.severity,
      urgency: alert.urgency,
      inServiceArea: alert.inServiceArea,
      identifier: alert.identifier
    },
    geometry: {
      type: "Polygon" as const,
      coordinates: [coords]
    }
  };

  console.log("Raw GeoJSON Object passed to leaflet-GeoJSON layer:", geoJsonFeature);
  return geoJsonFeature;
};

const getAlertCenter = (alert: OfficialAlert): [number, number] | null => {
  if (!alert.polygon) return null;
  const points = alert.polygon.trim().split(' ');
  if (points.length === 0) return null;

  let totalLat = 0;
  let totalLng = 0;
  let count = 0;

  for (const pt of points) {
    const parts = pt.split(',').map(Number);
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      totalLat += parts[0];
      totalLng += parts[1];
      count++;
    }
  }

  if (count > 0) {
    return [totalLat / count, totalLng / count];
  }
  return null;
};

// Weather Event Icon helper (strictly using Lucide components)
const getEventIcon = (alert: OfficialAlert) => {
  const evt = (alert.event || '').toLowerCase();
  const head = (alert.headline || '').toLowerCase();
  
  if (evt.includes('flood') || head.includes('flood')) {
    return <Waves className="w-4 h-4 shrink-0" />;
  }
  if (evt.includes('thunderstorm') || head.includes('thunderstorm') || evt.includes('lightning') || head.includes('lightning')) {
    return <CloudLightning className="w-4 h-4 shrink-0" />;
  }
  if (evt.includes('rain') || head.includes('rain')) {
    return <CloudRain className="w-4 h-4 shrink-0" />;
  }
  if (evt.includes('cyclone') || head.includes('cyclone') || evt.includes('wind')) {
    return <Wind className="w-4 h-4 shrink-0" />;
  }
  if (evt.includes('heatwave') || head.includes('heatwave') || evt.includes('temp') || evt.includes('fire') || head.includes('fire')) {
    return <Flame className="w-4 h-4 shrink-0" />;
  }
  return <AlertTriangle className="w-4 h-4 shrink-0" />;
};

// Custom solid background color styling based on IMD / Sachet warning levels
const getAlertCardStyles = (alert: OfficialAlert) => {
  const sev = (alert.severity || '').toLowerCase();
  const evt = (alert.event || '').toLowerCase();
  const head = (alert.headline || '').toLowerCase();
  const desc = (alert.description || '').toLowerCase();

  // Red Warning: Extreme
  if (
    sev === 'extreme' || 
    evt.includes('very heavy') || 
    head.includes('very heavy') || 
    desc.includes('very heavy') ||
    evt.includes('extremely heavy')
  ) {
    return {
      bg: 'bg-[#990000]', // Dark Red / Crimson solid
      text: 'text-white font-sans',
      titleClass: 'text-xs font-black tracking-wider text-center uppercase border-b border-white/25 pb-1.5 mb-2',
      descClass: 'text-xs text-center font-bold text-white leading-snug',
      metaClass: 'text-[8px] text-white/70 font-mono flex justify-between border-t border-white/15 pt-1.5 mt-2'
    };
  }

  // Orange Warning: Severe / Alert
  if (
    sev === 'severe' || 
    evt.includes('heavy rain') ||
    head.includes('heavy rain')
  ) {
    return {
      bg: 'bg-[#ff9900]', // Solid Orange matching IMD
      text: 'text-white font-sans',
      titleClass: 'text-xs font-black tracking-wider text-center uppercase border-b border-white/25 pb-1.5 mb-2',
      descClass: 'text-xs text-center font-bold text-white leading-snug',
      metaClass: 'text-[8px] text-white/70 font-mono flex justify-between border-t border-white/15 pt-1.5 mt-2'
    };
  }

  // Yellow Warning: Watch / Moderate
  return {
    bg: 'bg-[#ffff00]', // Solid Yellow
    text: 'text-black font-sans',
    titleClass: 'text-xs font-black tracking-wider text-center uppercase border-b border-black/15 pb-1.5 mb-2',
    descClass: 'text-xs text-center font-extrabold text-black leading-snug',
    metaClass: 'text-[8px] text-black/75 font-mono flex justify-between border-t border-black/10 pt-1.5 mt-2'
  };
};

// High-contrast circular weather marker icon with dark border
const getWeatherMarkerIcon = (alert: OfficialAlert) => {
  const sev = (alert.severity || '').toLowerCase();
  const evt = (alert.event || '').toLowerCase();
  const head = (alert.headline || '').toLowerCase();
  const desc = (alert.description || '').toLowerCase();

  let bg = '#ffff00'; // Yellow default
  let symbol = '⛈';
  let textColor = '#000000';

  if (
    sev === 'extreme' || 
    evt.includes('very heavy') || 
    head.includes('very heavy') || 
    desc.includes('very heavy') ||
    evt.includes('extremely heavy')
  ) {
    bg = '#990000'; // Red
    textColor = '#ffffff';
  } else if (
    sev === 'severe' || 
    evt.includes('heavy rain') ||
    head.includes('heavy rain')
  ) {
    bg = '#ff9900'; // Orange
    textColor = '#ffffff';
  } else {
    bg = '#ffff00'; // Yellow
    textColor = '#000000';
  }

  if (evt.includes('flood') || head.includes('flood')) {
    symbol = '🌊';
  } else if (evt.includes('cyclone') || head.includes('cyclone')) {
    symbol = '🌀';
  } else if (evt.includes('fire') || head.includes('fire') || evt.includes('heatwave') || head.includes('heatwave')) {
    symbol = '🔥';
  } else if (evt.includes('thunderstorm') || head.includes('thunderstorm') || evt.includes('lightning') || head.includes('lightning')) {
    symbol = '⚡';
  } else {
    symbol = '🌧';
  }

  return L.divIcon({
    className: 'custom-weather-marker',
    html: `<div style="
      background-color: ${bg};
      color: ${textColor};
      width: 32px;
      height: 32px;
      border-radius: 50%;
      border: 2px solid #000000;
      box-shadow: 0 2px 6px rgba(0,0,0,0.5);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 18px;
      font-weight: bold;
    ">
      <span>${symbol}</span>
    </div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    popupAnchor: [0, -16],
  });
};

interface LocationGroup {
  id: string;
  lat: number;
  lng: number;
  requests: Request[];
  responders: Responder[];
}

const getGroupPinIcon = (requests: Request[], responders: Responder[]) => {
  const totalCount = requests.length + responders.length;
  
  // Find highest priority item
  let color = '#2563eb'; // default blue (responder)
  let label = '✔';
  let isCritical = false;
  
  if (requests.length > 0) {
    const hasCriticalPending = requests.some(r => r.status === 'pending' && r.urgency === 'critical');
    const hasHighMediumPending = requests.some(r => r.status === 'pending' && (r.urgency === 'high' || r.urgency === 'medium'));
    const hasActive = requests.some(r => r.status !== 'pending' && r.status !== 'delivered');
    const hasDelivered = requests.some(r => r.status === 'delivered');
    
    if (hasCriticalPending) {
      color = '#dc2626'; // Red
      label = '!';
      isCritical = true;
    } else if (hasHighMediumPending || hasActive) {
      color = '#f59e0b'; // Amber
      label = 'R';
    } else if (hasDelivered) {
      color = '#10b981'; // Green
      label = 'R';
    } else {
      color = '#3b82f6'; // Light blue
      label = 'R';
    }
  } else if (responders.length > 0) {
    color = '#2563eb'; // blue
    label = '✔';
  }

  const badgeHtml = totalCount > 1 ? `
    <div style="
      position: absolute;
      top: -8px;
      right: -8px;
      background-color: #0f172a;
      color: #38bdf8;
      border: 1.5px solid #38bdf8;
      border-radius: 9999px;
      width: 18px;
      height: 18px;
      font-size: 10px;
      font-weight: 900;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 2px 4px rgba(0,0,0,0.5);
      z-index: 10;
    ">
      ${totalCount}
    </div>
  ` : '';

  return L.divIcon({
    className: `custom-map-pin-container ${isCritical ? 'critical-pulse' : ''}`,
    html: `
      <div style="position: relative; width: 28px; height: 28px;">
        <div style="
          background-color: ${color};
          width: 28px;
          height: 28px;
          border-radius: 50% 50% 50% 0;
          transform: rotate(-45deg);
          border: 2px solid white;
          box-shadow: 0 2px 5px rgba(0,0,0,0.3);
          display: flex;
          align-items: center;
          justify-content: center;
        ">
          <span style="transform: rotate(45deg); color: white; font-weight: bold; font-size: 11px;">${label}</span>
        </div>
        ${badgeHtml}
      </div>
    `,
    iconSize: [28, 28],
    iconAnchor: [14, 28],
    popupAnchor: [0, -28],
  });
};

function LocationGroupPopup({ 
  group, 
  user, 
  role,
  currentResponderProfile,
  claimingRequestId,
  handleClaimRequest,
  claimError,
  claimSuccess,
  setClaimError,
  setClaimSuccess
}: { 
  group: LocationGroup;
  user: any;
  role: string | null;
  currentResponderProfile: Responder | undefined;
  claimingRequestId: string | null;
  handleClaimRequest: (id: string, customPersonnelCount?: number) => Promise<void>;
  claimError: string | null;
  claimSuccess: string | null;
  setClaimError: (err: string | null) => void;
  setClaimSuccess: (suc: string | null) => void;
}) {
  const [activeItem, setActiveItem] = useState<Request | Responder | null>(null);
  const [customPersonnel, setCustomPersonnel] = useState<number>(1);

  const isSingle = (group.requests.length + group.responders.length) === 1;
  const singleItem = isSingle ? (group.requests[0] || group.responders[0]) : null;

  const currentItem = activeItem || singleItem;

  useEffect(() => {
    if (currentItem && isRequest(currentItem)) {
      setCustomPersonnel(currentItem.personnelRequired || 1);
    }
  }, [currentItem?.id]);

  const getCategoryIcon = (category: string) => {
    const cat = (category || '').toLowerCase();
    if (cat.includes('food')) return <Utensils className="w-3.5 h-3.5 text-orange-500 shrink-0" />;
    if (cat.includes('medical') || cat.includes('health') || cat.includes('medicine')) return <Pill className="w-3.5 h-3.5 text-red-500 shrink-0" />;
    if (cat.includes('shelter') || cat.includes('home')) return <Home className="w-3.5 h-3.5 text-blue-500 shrink-0" />;
    if (cat.includes('water')) return <LifeBuoy className="w-3.5 h-3.5 text-cyan-500 shrink-0" />;
    return <Package className="w-3.5 h-3.5 text-slate-500 shrink-0" />;
  };

  const isRequest = (item: any): item is Request => {
    return 'category' in item;
  };

  const availableCount = currentResponderProfile?.availableManpower ?? 0;
  const hasEnoughCapacity = currentResponderProfile?.responderType === 'organization' 
    ? (availableCount >= customPersonnel) 
    : (currentResponderProfile?.available !== false);

  if (currentItem) {
    if (isRequest(currentItem)) {
      const req = currentItem;
      return (
        <div className="text-slate-800 p-1 min-w-[220px]">
          {!isSingle && (
            <button 
              onClick={() => {
                setActiveItem(null);
                setClaimError(null);
                setClaimSuccess(null);
              }}
              className="text-[10px] text-blue-600 hover:text-blue-850 font-semibold mb-2 flex items-center gap-1 border-none bg-none p-0 cursor-pointer"
            >
              ← Back to list ({group.requests.length + group.responders.length} items)
            </button>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-sm capitalize flex items-center gap-1.5">
              {getCategoryIcon(req.category)}
              {req.category || 'Relief Request'}
            </span>
            <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded border leading-none ${
               req.urgency === 'critical'
                ? 'bg-red-50 text-red-700 border-red-300 animate-pulse'
                : req.urgency === 'high'
                ? 'bg-orange-50 text-orange-700 border-orange-200'
                : req.urgency === 'medium'
                ? 'bg-amber-50 text-amber-700 border-amber-200'
                : 'bg-slate-50 text-slate-700 border-slate-200'
            }`}>
              {req.urgency}
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{req.description || 'No details provided'}</p>
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-col gap-1 text-[11px]">
            <div><strong>Requester:</strong> {req.requesterName || 'Anonymous'}</div>
            <div><strong>Contact:</strong> {req.requesterPhone || 'Not provided'}</div>
            <div className="flex items-center gap-1.5 mt-0.5">
              <strong>Status:</strong> 
              <span className={`px-1.5 py-0.5 rounded-[4px] text-[10px] font-black uppercase leading-none ${
                req.status === 'pending'
                  ? 'bg-red-100 text-red-800'
                  : req.status === 'matched' || req.status === 'accepted' || req.status === 'en_route' || req.status === 'in_progress'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}>
                {req.status}
              </span>
            </div>

            {req.status === 'delivered' && (
              <div className="mt-2 pt-2 border-t border-slate-200 bg-emerald-50 rounded p-2 text-slate-800 space-y-1">
                <div className="flex items-center gap-1 text-[10px] font-black text-emerald-800 uppercase tracking-wide">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Verified Delivery Proof</span>
                </div>
                <div className="text-[11px] text-slate-700 font-medium italic pl-1 leading-snug">
                  "{req.deliveryNote || 'Relief items delivered and verified on site.'}"
                </div>
                {req.deliveryPhotoUrl && (
                  <img 
                    src={req.deliveryPhotoUrl} 
                    alt="Delivery Proof" 
                    className="mt-1 w-full h-24 object-cover rounded border border-emerald-300 shadow-sm"
                  />
                )}
              </div>
            )}
          </div>

          {user && (role === 'responder' || role === 'ops') && req.status === 'pending' && (
            <div className="mt-3 pt-2.5 border-t border-slate-100">
              {claimError && (
                <div className="text-[10px] text-red-600 bg-red-50 border border-red-200 rounded p-1.5 mb-2 font-medium leading-normal">
                  {claimError}
                </div>
              )}
              {claimSuccess && (
                <div className="text-[10px] text-emerald-600 bg-emerald-50 border border-emerald-200 rounded p-1.5 mb-2 font-medium leading-normal">
                  {claimSuccess}
                </div>
              )}

              {currentResponderProfile?.responderType === 'organization' && (
                <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded px-2 py-1 mb-2">
                  <div className="flex flex-col">
                    <span className="text-[8px] font-bold text-slate-400 uppercase tracking-wide font-medium">Assign Personnel</span>
                    <span className="text-[9px] font-mono text-emerald-600 font-semibold">Capacity: {availableCount} available</span>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={availableCount || 1}
                    value={customPersonnel}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(Number(e.target.value) || 1, availableCount));
                      setCustomPersonnel(val);
                    }}
                    className="w-12 p-0.5 text-xs border border-slate-200 rounded bg-white font-bold text-slate-800 text-center focus:outline-none focus:border-slate-800"
                  />
                </div>
              )}

              {!hasEnoughCapacity && (
                <div className="text-[10px] text-amber-600 font-bold mb-2 leading-snug">
                  {currentResponderProfile?.responderType === 'organization'
                    ? "Insufficient personnel capacity!"
                    : "You are currently on active duty and unavailable."}
                </div>
              )}

              <button
                onClick={() => handleClaimRequest(req.id, currentResponderProfile?.responderType === 'organization' ? customPersonnel : undefined)}
                disabled={claimingRequestId === req.id || !hasEnoughCapacity}
                className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-250 disabled:text-slate-400 text-white font-black py-2 px-3 rounded text-[10px] uppercase tracking-wider transition duration-150 flex items-center justify-center gap-1.5 cursor-pointer shadow-sm hover:shadow"
              >
                {claimingRequestId === req.id ? (
                  <>
                    <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                    Claiming...
                  </>
                ) : (
                  currentResponderProfile?.responderType === 'organization' ? 'Deploy & Claim' : 'Claim Emergency'
                )}
              </button>
            </div>
          )}
        </div>
      );
    } else {
      const resp = currentItem;
      return (
        <div className="text-slate-800 p-1 min-w-[200px]">
          {!isSingle && (
            <button 
              onClick={() => {
                setActiveItem(null);
                setClaimError(null);
                setClaimSuccess(null);
              }}
              className="text-[10px] text-blue-600 hover:text-blue-850 font-semibold mb-2 flex items-center gap-1 border-none bg-none p-0 cursor-pointer"
            >
              ← Back to list ({group.requests.length + group.responders.length} items)
            </button>
          )}
          <div className="flex items-center gap-1.5">
            <UserCheck className="w-4 h-4 text-blue-600 shrink-0" />
            <div className="font-bold text-sm leading-tight">{resp.name || 'Responder'}</div>
          </div>
          <div className="text-xs text-slate-500 mt-1 capitalize">Type: {resp.responderType}</div>
          <div className="text-[11px] text-slate-600 mt-1.5">
            <strong>Skills:</strong> {resp.skills ? resp.skills.join(', ') : 'None'}
          </div>
          <div className="mt-3 pt-2 border-t border-slate-100 flex justify-between items-center text-[10px]">
            <span className="text-slate-500">Trust Score: <strong>{resp.trustScore}%</strong></span>
            <span className={`font-bold px-1.5 py-0.5 rounded leading-none ${
              resp.available 
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                : 'bg-slate-100 text-slate-500 border border-slate-200'
            }`}>
              {resp.available ? 'Available' : 'On Mission'}
            </span>
          </div>
        </div>
      );
    }
  }

  return (
    <div className="text-slate-800 p-1 min-w-[260px] max-w-[320px]">
      <div className="font-bold text-xs text-slate-500 uppercase tracking-wider mb-2 border-b border-slate-100 pb-1">
        Overlapping Records ({group.requests.length + group.responders.length})
      </div>
      <div className="max-h-[220px] overflow-y-auto space-y-1.5 pr-1 scrollbar-thin scrollbar-thumb-slate-200">
        {group.requests.map((req) => (
          <button
            key={req.id}
            onClick={() => {
              setActiveItem(req);
              setClaimError(null);
              setClaimSuccess(null);
            }}
            className="w-full text-left p-2 rounded border border-slate-100 hover:bg-slate-50 transition-colors flex items-center justify-between gap-2 group cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              {getCategoryIcon(req.category)}
              <div className="min-w-0">
                <div className="font-bold text-xs text-slate-800 truncate leading-tight capitalize">
                  {req.category || 'Relief Request'}
                </div>
                <div className="text-[10px] text-slate-500 truncate leading-tight mt-0.5">
                  {req.requesterName || 'Anonymous'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <span className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded border leading-none ${
                req.status === 'pending'
                  ? req.urgency === 'critical'
                    ? 'bg-red-50 text-red-700 border-red-200 animate-pulse'
                    : 'bg-red-50 text-red-700 border-red-100'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-100'
              }`}>
                {req.urgency}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 transition-colors" />
            </div>
          </button>
        ))}

        {group.responders.map((resp) => (
          <button
            key={resp.id}
            onClick={() => {
              setActiveItem(resp);
              setClaimError(null);
              setClaimSuccess(null);
            }}
            className="w-full text-left p-2 rounded border border-slate-100 hover:bg-slate-50 transition-colors flex items-center justify-between gap-2 group cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <div className="min-w-0">
                <div className="font-bold text-xs text-slate-800 truncate leading-tight">
                  {resp.name || 'Responder'}
                </div>
                <div className="text-[10px] text-slate-500 truncate leading-tight mt-0.5 capitalize">
                  {resp.responderType}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <span className={`text-[8px] font-bold uppercase px-1.5 py-0.5 rounded border leading-none ${
                resp.available 
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-100' 
                  : 'bg-slate-50 text-slate-500 border-slate-100'
              }`}>
                {resp.available ? 'Available' : 'Active'}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 transition-colors" />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function CommandCenterMap() {
  const { user, role } = useAuth();
  const isOps = role === 'ops';
  const [rawAlerts, setRawAlerts] = useState<OfficialAlert[]>([]);
  const [alerts, setAlerts] = useState<OfficialAlert[]>([]);
  const [requests, setRequests] = useState<Request[]>([]);
  const [responders, setResponders] = useState<Responder[]>([]);
  const currentResponderProfile = responders.find(r => r.id === user?.uid);
  const [isDisasterMode, setIsDisasterMode] = useState<boolean>(false);
  const [simulating, setSimulating] = useState(false);
  const [mapCenter, setMapCenter] = useState<[number, number]>([22.9734, 78.6568]); // Default center of India
  const [mapZoom, setMapZoom] = useState<number>(5);
  const [lastSachetSync, setLastSachetSync] = useState<number | null>(null);
  const [nextSyncSec, setNextSyncSec] = useState<number>(600);
  const pollingIntervalSecRef = React.useRef<number>(600);
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);
  const [selectedAlert, setSelectedAlert] = useState<OfficialAlert | null>(null);
  const [viewScope, setViewScope] = useState<'local' | 'national'>('national');
  const [isSachetLive, setIsSachetLive] = useState<boolean>(false);

  // Optimizer & Predictive Heatmap states
  const [showOptimizerModal, setShowOptimizerModal] = useState<boolean>(false);
  const [showPredictiveHeatmap, setShowPredictiveHeatmap] = useState<boolean>(false);
  const [predictiveHotspots, setPredictiveHotspots] = useState<PredictiveHotspot[]>([]);
  const [loadingHeatmap, setLoadingHeatmap] = useState<boolean>(false);

  const fetchPredictiveHeatmap = async () => {
    setLoadingHeatmap(true);
    try {
      const res = await fetch('/api/predictive-heatmap');
      const data = await res.json();
      if (data.success && data.hotspots) {
        setPredictiveHotspots(data.hotspots);
      }
    } catch (err) {
      console.error('Failed to load predictive heatmap:', err);
    } finally {
      setLoadingHeatmap(false);
    }
  };

  useEffect(() => {
    if (showPredictiveHeatmap) {
      fetchPredictiveHeatmap();
    }
  }, [showPredictiveHeatmap]);

  // Sachet Portal top tab navigation states
  const [activeTab, setActiveTab] = useState<'current' | 'all_india' | 'state_wise' | 'forecast'>('all_india');
  const [selectedState, setSelectedState] = useState<string>('All States');
  const [showForecastModal, setShowForecastModal] = useState<boolean>(false);

  const reevaluateAlerts = (rawList: OfficialAlert[]) => {
    let active = getActiveAlerts(rawList, viewScope);
    
    // State wise filter when selected
    if (activeTab === 'state_wise' && selectedState !== 'All States') {
      const stateFiltered = active.filter(a => {
        const text = `${a.headline || ''} ${a.description || ''} ${a.event || ''} ${a.identifier || ''}`.toLowerCase();
        return text.includes(selectedState.toLowerCase());
      });
      if (stateFiltered.length > 0) {
        active = stateFiltered;
      }
    }

    // Sort by sent timestamp descending so latest alerts are at the top
    active.sort((a, b) => {
      const timeA = a.sent ? new Date(a.sent).getTime() : 0;
      const timeB = b.sent ? new Date(b.sent).getTime() : 0;
      return timeB - timeA;
    });

    setAlerts(active);

    // Auto-trigger disaster mode if any alert is inServiceArea
    const activeServiceAlert = active.find((a) => a.inServiceArea);
    if (activeServiceAlert) {
      setIsDisasterMode(true);
      if (activeTab === 'current' && activeServiceAlert.polygon) {
        const coords = activeServiceAlert.polygon.split(' ').map((p) => {
          const [lat, lng] = p.split(',').map(Number);
          return [lat, lng] as [number, number];
        });
        if (coords.length > 0 && !isNaN(coords[0][0])) {
          const firstPt = coords[0];
          // Validate if coordinate is in or near Telangana bounding box (approx lat 15-21, lng 76-82)
          if (firstPt[0] >= 15.0 && firstPt[0] <= 21.0 && firstPt[1] >= 76.0 && firstPt[1] <= 82.5) {
            setMapCenter(firstPt);
            setMapZoom(11);
          } else {
            setMapCenter([17.8596, 80.8441]); // Dummagudem, Telangana
            setMapZoom(10);
          }
        }
      }
    } else {
      setIsDisasterMode(false);
    }
  };

  useEffect(() => {
    reevaluateAlerts(rawAlerts);
  }, [viewScope, activeTab, selectedState, rawAlerts]);

  useEffect(() => {
    if (viewScope === 'national') {
      setMapCenter([22.9734, 78.6568]); // Center of India
      setMapZoom(5);
    } else {
      // Find active local alert if any
      const activeLocalAlert = rawAlerts.find(a => a.inServiceArea && a.status === 'active');
      if (activeLocalAlert) {
        const centerCoord = getAlertCenter(activeLocalAlert);
        if (centerCoord) {
          setMapCenter(centerCoord);
          setMapZoom(10);
          return;
        }
      }
      setMapCenter([17.8596, 80.8441]); // Telangana default
      setMapZoom(9);
    }
  }, [viewScope]);

  useEffect(() => {
    // 1. Fetch alerts from REST API
    const fetchAlerts = async () => {
      try {
        const res = await fetch('/api/admin/list-alerts');
        const data = await res.json();
        if (data.success && data.alerts) {
          setRawAlerts(data.alerts);
          reevaluateAlerts(data.alerts);
          if (typeof data.isSachetLive === 'boolean') {
            setIsSachetLive(data.isSachetLive);
          }
          if (data.lastSachetSync) {
            setLastSachetSync(data.lastSachetSync);
          }
        }
      } catch (err) {
        console.error("Failed to fetch alerts", err);
      }
    };
    
    fetchAlerts();
    const alertInterval = setInterval(fetchAlerts, 30000); // refresh every 30s

    let unsubRequests: () => void = () => {};
    let unsubResponders: () => void = () => {};

    if (user) {
      unsubRequests = onSnapshot(collection(db, 'requests'), (snapshot) => {
        const list: Request[] = [];
        snapshot.forEach((doc) => {
          list.push({ id: doc.id, ...doc.data() } as Request);
        });
        setRequests(list);
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, 'requests');
      });

      unsubResponders = onSnapshot(collection(db, 'responders'), (snapshot) => {
        const list: Responder[] = [];
        snapshot.forEach((doc) => {
          const data = doc.data();
          list.push({ 
            id: doc.id, 
            ...data,
            // Fallbacks for existing data
            responderType: data.responderType || (data.type === 'ngo' ? 'organization' : 'individual'),
            orgName: data.orgName || data.org
          } as Responder);
        });
        setResponders(list);
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, 'responders');
      });
    } else {
      setRequests([]);
      setResponders([]);
    }

    // Check server disaster & Sachet sync status
    const checkStatus = () => {
      fetch('/api/disaster-status')
        .then((res) => res.json())
        .then((data) => {
          if (data) {
            if (typeof data.isDisasterMode === 'boolean') {
              setIsDisasterMode(data.isDisasterMode);
            }
            if (data.lastSachetSync) {
              setLastSachetSync(data.lastSachetSync);
            }
            if (typeof data.pollingIntervalMs === 'number') {
              pollingIntervalSecRef.current = Math.ceil(data.pollingIntervalMs / 1000);
            }
            if (typeof data.remainingMs === 'number') {
              setNextSyncSec(Math.ceil(data.remainingMs / 1000));
            }
            if (typeof data.isSachetLive === 'boolean') {
              setIsSachetLive(data.isSachetLive);
            }
          }
        })
        .catch((err) => console.log('Status check offline fallback:', err));
    };

    checkStatus();
    const statusInterval = setInterval(checkStatus, 15000);

    const countdownInterval = setInterval(() => {
      setNextSyncSec((prev) => (prev > 0 ? prev - 1 : pollingIntervalSecRef.current));
    }, 1000);

    return () => {
      clearInterval(alertInterval);
      unsubRequests();
      unsubResponders();
      clearInterval(statusInterval);
      clearInterval(countdownInterval);
    };
  }, [user]);

  useEffect(() => {
    if (rawAlerts.length === 0) return;

    // Run scheduled interval safety net (every 30 seconds)
    const intervalId = setInterval(() => {
      console.log("[CommandCenterMap] Running scheduled 30s alert expiration re-check.");
      reevaluateAlerts(rawAlerts);
    }, 30000);

    // Schedule precise timeouts for each alert set to fire at its exact expires timestamp
    const timeoutIds: NodeJS.Timeout[] = [];
    const now = Date.now();

    rawAlerts.forEach((alert) => {
      if (alert.inServiceArea && alert.expires && alert.status !== "archived") {
        const expiresTime = new Date(alert.expires).getTime();
        const delay = expiresTime - now;
        if (delay > 0) {
          console.log(`[CommandCenterMap] Scheduling precise expiration timeout for alert ${alert.identifier} in ${Math.round(delay / 1000)}s.`);
          const tId = setTimeout(() => {
            console.log(`[CommandCenterMap] Precise timeout fired for alert ${alert.identifier}. Re-evaluating active alerts.`);
            reevaluateAlerts(rawAlerts);
          }, delay);
          timeoutIds.push(tId);
        }
      }
    });

    return () => {
      clearInterval(intervalId);
      timeoutIds.forEach(clearTimeout);
    };
  }, [rawAlerts]);

  const [claimingRequestId, setClaimingRequestId] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimSuccess, setClaimSuccess] = useState<string | null>(null);

  const handleClaimRequest = async (requestId: string, customPersonnelCount?: number) => {
    if (!user) return;
    setClaimingRequestId(requestId);
    setClaimError(null);
    setClaimSuccess(null);
    try {
      await claimRequest(requestId, user.uid, customPersonnelCount);
      setClaimSuccess("Request claimed successfully!");
    } catch (err: any) {
      console.error("Error claiming request from map:", err);
      setClaimError(err.message || "Failed to claim request.");
    } finally {
      setClaimingRequestId(null);
    }
  };

  // Group requests and responders by rounded coordinates (~3 decimal places, ~100m tolerance)
  const locationGroups = React.useMemo(() => {
    const groups: Record<string, LocationGroup> = {};

    const getCoordKey = (lat: number, lng: number) => {
      return `${lat.toFixed(3)},${lng.toFixed(3)}`;
    };

    requests.forEach((req) => {
      if (typeof req.lat === 'number' && typeof req.lng === 'number') {
        const key = getCoordKey(req.lat, req.lng);
        if (!groups[key]) {
          groups[key] = {
            id: key,
            lat: req.lat,
            lng: req.lng,
            requests: [],
            responders: []
          };
        }
        groups[key].requests.push(req);
      }
    });

    responders.forEach((resp) => {
      if (typeof resp.lat === 'number' && typeof resp.lng === 'number') {
        const key = getCoordKey(resp.lat, resp.lng);
        if (!groups[key]) {
          groups[key] = {
            id: key,
            lat: resp.lat,
            lng: resp.lng,
            requests: [],
            responders: []
          };
        }
        groups[key].responders.push(resp);
      }
    });

    return Object.values(groups);
  }, [requests, responders]);

  const handleSimulateAlert = async () => {
    setSimulating(true);
    try {
      const res = await fetch('/api/simulate-alert', { method: 'POST' });
      const data = await res.json();
      console.log('Simulate CAP Alert Result:', data);
      setIsDisasterMode(true);
    } catch (err) {
      console.error('Error simulating alert:', err);
    } finally {
      setSimulating(false);
    }
  };

  return (
    <div className="w-full flex-grow bg-slate-900 rounded-lg relative overflow-hidden border border-slate-800 flex flex-col shadow-lg min-h-[500px]">
      {/* Styles for pulsing pin effect */}
      <style>{`
        @keyframes critical-pulse-anim {
          0% { transform: scale(1); opacity: 1; filter: drop-shadow(0 2px 5px rgba(0,0,0,0.3)); }
          50% { transform: scale(1.15); opacity: 0.8; filter: drop-shadow(0 0 10px rgba(220, 38, 38, 0.9)); }
          100% { transform: scale(1); opacity: 1; filter: drop-shadow(0 2px 5px rgba(0,0,0,0.3)); }
        }
        .critical-pulse {
          animation: critical-pulse-anim 1.2s infinite ease-in-out;
        }
      `}</style>

      {/* Sleek, Non-Floating Top Header */}
      <div className="bg-slate-950 border-b border-slate-800 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-3">
          {/* Status Indicator with increased contrast for safety critical alerts - Tier 1 (dominant when active) */}
          {isDisasterMode ? (
            <div className="bg-red-950 border border-red-500/50 text-white px-2.5 py-1.5 rounded-md flex items-center gap-2 shadow-inner">
              <span className="w-2 h-2 rounded-full bg-red-400 animate-ping shrink-0" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-red-200">DISASTER ACTIVE</span>
            </div>
          ) : (
            <div className="bg-slate-900 text-slate-300 px-2.5 py-1.5 rounded-md border border-slate-800 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Sachet Nominal</span>
            </div>
          )}

          {/* Feed Info / Sync Monitor */}
          <div className="flex items-center gap-2 bg-slate-900/60 border border-slate-800 rounded-md py-1 px-2.5">
            <Radio className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <div className="text-[10px] leading-tight">
              <span className="text-slate-400 font-semibold block">Sachet Feed Sync</span>
              <span className="text-[9px] text-slate-500 font-mono">
                Last: {lastSachetSync ? new Date(lastSachetSync).toLocaleTimeString() : 'loading...'} • Next in: {Math.floor(nextSyncSec / 60)}m {nextSyncSec % 60}s
              </span>
            </div>
          </div>

          {/* Sachet Connectivity Status Badge */}
          {isSachetLive ? (
            <div className="bg-emerald-950/80 border border-emerald-500/30 text-emerald-400 px-2.5 py-1 rounded-md text-[10px] font-bold flex items-center gap-1.5 font-mono shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <span>[LIVE] Sachet Feed Connected</span>
            </div>
          ) : (
            <div className="bg-amber-950/80 border border-amber-500/30 text-amber-400 px-2.5 py-1 rounded-md text-[10px] font-bold flex items-center gap-1.5 font-mono shadow-sm" title="NDMA CAP RSS feed offline or unreachable. Using offline baseline alert dataset.">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
              <span>[FALLBACK] Offline Baseline Alerts</span>
            </div>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto">
          {/* Predictive Heatmap Toggle Button */}
          <button
            onClick={() => setShowPredictiveHeatmap(!showPredictiveHeatmap)}
            className={`text-[11px] font-extrabold px-2.5 py-1.5 rounded-md shadow-sm transition-all flex items-center gap-1.5 border ${
              showPredictiveHeatmap
                ? 'bg-red-950 text-red-300 border-red-500 animate-pulse'
                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
            }`}
            title="Toggle Predictive Disaster Heatmap layer"
          >
            <span>🔥</span>
            <span>{showPredictiveHeatmap ? 'Heatmap: ACTIVE' : 'Predictive Heatmap'}</span>
          </button>

          {/* AI Resource Optimizer Button */}
          <button
            onClick={() => setShowOptimizerModal(true)}
            className="bg-gradient-to-r from-amber-600 to-yellow-600 hover:from-amber-500 hover:to-yellow-500 text-white text-[11px] font-black px-3 py-1.5 rounded-md shadow-md transition-all flex items-center gap-1.5 border border-amber-400 cursor-pointer"
            title="Open AI Resource Allocation Optimizer Engine"
          >
            <Sparkles className="w-3.5 h-3.5 text-yellow-200 animate-spin" />
            <span>AI Resource Optimizer</span>
          </button>

          {/* Collapsible Alerts Sidebar Toggle - Tier 3: Low visual weight ghost button */}
          <button
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="text-slate-400 hover:text-slate-200 text-[11px] font-medium py-1.5 px-2 transition-all duration-150 flex items-center gap-1 cursor-pointer"
            title={isSidebarOpen ? "Hide Alerts Sidebar" : "Show Alerts Sidebar"}
          >
            {isSidebarOpen ? (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                <span>Hide Alerts Feed</span>
              </>
            ) : (
              <>
                <ChevronLeft className="w-3.5 h-3.5 text-slate-500" />
                <span>Show Alerts Feed ({alerts.length})</span>
              </>
            )}
          </button>

          {/* Simulate Action - Tier 2: Solid structural button, not red! */}
          <button
            onClick={handleSimulateAlert}
            disabled={simulating || !isOps}
            className="bg-slate-800 hover:bg-slate-700 disabled:bg-slate-900 disabled:text-slate-600 text-white text-[11px] font-semibold px-3 py-1.5 rounded-md shadow-sm transition-all duration-150 flex items-center gap-1.5 border border-slate-700 cursor-pointer"
            title={isOps ? "Injects a mock Telangana flood CAP 1.2 alert and triggers disaster mode" : "Requires Ops Role to simulate. Switch role in top header."}
          >
            <Zap className={`w-3.5 h-3.5 text-amber-500 ${simulating ? 'animate-spin' : ''}`} />
            <span>{simulating ? 'Broadcasting...' : 'Simulate CAP Alert'}</span>
          </button>
        </div>
      </div>

      {/* Official Sachet Portal Top Filter Toolbar */}
      <div className="bg-slate-950 border-b border-slate-800 p-2 grid grid-cols-2 md:grid-cols-4 gap-2 shrink-0 shadow-sm">
        <button
          onClick={() => {
            setActiveTab('current');
            setViewScope('local');
            setMapCenter([17.8596, 80.8441]);
            setMapZoom(10);
          }}
          className={`p-2 rounded border transition-all duration-150 flex flex-col sm:flex-row items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'current'
              ? 'bg-blue-600 text-white border-blue-500 shadow-md font-bold'
              : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800 hover:text-white font-semibold'
          }`}
        >
          <MapPin className="w-4 h-4 shrink-0 text-red-400 animate-pulse" />
          <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-center">CURRENT LOCATION CAP ALERT</span>
        </button>

        <button
          onClick={() => {
            setActiveTab('all_india');
            setViewScope('national');
            setSelectedState('All States');
            setMapCenter([22.9734, 78.6568]);
            setMapZoom(5);
          }}
          className={`p-2 rounded border transition-all duration-150 flex flex-col sm:flex-row items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'all_india'
              ? 'bg-blue-600 text-white border-blue-500 shadow-md font-bold'
              : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800 hover:text-white font-semibold'
          }`}
        >
          <Globe className="w-4 h-4 shrink-0 text-blue-400" />
          <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-center">ALL INDIA CAP ALERT</span>
        </button>

        <button
          onClick={() => {
            setActiveTab('state_wise');
            setViewScope('national');
          }}
          className={`p-2 rounded border transition-all duration-150 flex flex-col sm:flex-row items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'state_wise'
              ? 'bg-blue-600 text-white border-blue-500 shadow-md font-bold'
              : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800 hover:text-white font-semibold'
          }`}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
          <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-center">STATE WISE CAP ALERT</span>
        </button>

        <button
          onClick={() => {
            setActiveTab('forecast');
            setShowForecastModal(true);
          }}
          className={`p-2 rounded border transition-all duration-150 flex flex-col sm:flex-row items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'forecast' || showForecastModal
              ? 'bg-blue-600 text-white border-blue-500 shadow-md font-bold'
              : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800 hover:text-white font-semibold'
          }`}
        >
          <CloudRain className="w-4 h-4 shrink-0 text-emerald-400" />
          <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-center">FORECAST</span>
        </button>
      </div>

      {/* Interactive State Selector Bar when STATE WISE is selected */}
      {activeTab === 'state_wise' && (
        <div className="bg-slate-900/90 border-b border-slate-800 px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex items-center gap-2 text-slate-300 font-semibold">
            <Filter className="w-3.5 h-3.5 text-amber-400" />
            <span>Select State / UT:</span>
            <select
              value={selectedState}
              onChange={(e) => {
                const st = e.target.value;
                setSelectedState(st);
                if (INDIAN_STATES[st]) {
                  setMapCenter([INDIAN_STATES[st].lat, INDIAN_STATES[st].lng]);
                  setMapZoom(INDIAN_STATES[st].zoom);
                }
              }}
              className="bg-slate-950 border border-slate-700 text-white text-xs rounded px-3 py-1 font-bold focus:outline-none focus:border-blue-500 cursor-pointer shadow-inner"
            >
              {Object.keys(INDIAN_STATES).map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          <span className="text-[10px] text-slate-400 font-mono bg-slate-950 px-2 py-1 rounded border border-slate-800">
            {selectedState === 'All States' ? 'Showing All India Alerts' : `Showing Alerts for ${selectedState}`} ({alerts.length} active)
          </span>
        </div>
      )}

      {/* Official IMD Forecast Outlook Modal */}
      {showForecastModal && (
        <div className="fixed inset-0 z-[2000] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-lg max-w-2xl w-full p-5 shadow-2xl flex flex-col gap-4 text-white">
            <div className="flex items-start justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <CloudSun className="w-5 h-5 text-emerald-400" />
                <div>
                  <h2 className="text-sm font-black uppercase tracking-wider text-slate-100">NDMA SACHET / IMD Official Weather Forecast</h2>
                  <p className="text-[10px] text-slate-400 font-mono">Real-time alert distribution & 24-48h hazard outlook</p>
                </div>
              </div>
              <button 
                onClick={() => setShowForecastModal(false)}
                className="text-slate-400 hover:text-white p-1 hover:bg-slate-800 rounded transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-red-950/40 border border-red-500/30 p-3 rounded text-center">
                <div className="text-lg font-black text-red-400">
                  {rawAlerts.filter(a => (a.severity || '').toLowerCase() === 'extreme').length}
                </div>
                <div className="text-[10px] font-bold text-red-300 uppercase tracking-wider mt-0.5">Red Warnings (Extreme)</div>
              </div>
              <div className="bg-amber-950/40 border border-amber-500/30 p-3 rounded text-center">
                <div className="text-lg font-black text-amber-400">
                  {rawAlerts.filter(a => (a.severity || '').toLowerCase() === 'severe').length}
                </div>
                <div className="text-[10px] font-bold text-amber-300 uppercase tracking-wider mt-0.5">Orange Warnings (Alert)</div>
              </div>
              <div className="bg-yellow-950/40 border border-yellow-500/30 p-3 rounded text-center">
                <div className="text-lg font-black text-yellow-400">
                  {rawAlerts.filter(a => {
                    const sev = (a.severity || '').toLowerCase();
                    return sev === 'moderate' || sev === 'minor';
                  }).length}
                </div>
                <div className="text-[10px] font-bold text-yellow-300 uppercase tracking-wider mt-0.5">Yellow Warnings (Watch)</div>
              </div>
            </div>

            <div className="space-y-2 bg-slate-950 p-3.5 rounded border border-slate-800 text-xs">
              <div className="font-bold text-slate-200 border-b border-slate-800 pb-1.5 flex items-center justify-between">
                <span>NDMA Sachet Active Bulletin Synopsis ({rawAlerts.length} alerts)</span>
                <span className={`text-[9px] font-mono ${isSachetLive ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {isSachetLive ? 'Live Sachet Feed Active' : 'Offline Baseline Fallback'}
                </span>
              </div>
              <div className="text-slate-300 space-y-1.5 text-[11px] leading-relaxed pt-1 max-h-44 overflow-y-auto">
                {rawAlerts.length === 0 ? (
                  <p className="text-slate-400 italic">No active disaster bulletins reported by NDMA Sachet at this time.</p>
                ) : (
                  rawAlerts.map((a) => (
                    <p key={a.id}>
                      • <strong>{a.event}:</strong> {a.areaDesc || a.headline} ({a.severity} / {a.urgency})
                    </p>
                  ))
                )}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                onClick={() => setShowForecastModal(false)}
                className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-4 py-2 rounded shadow transition"
              >
                Close Forecast Overview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Container holding Map and Sachet Alert List Side-by-Side */}
      <div className="w-full flex-grow flex flex-col md:flex-row min-h-[500px]">
        {/* Left Side: Map */}
        <div className="w-full min-h-[400px] flex-grow md:flex-1 relative">
          
          {/* Map Legend: Persistently Visible Small Fixed Corner Widget */}
          <div className="absolute bottom-3 left-3 z-[1000] flex flex-col items-start gap-1 pointer-events-none">
            <div className="bg-slate-950/95 backdrop-blur border border-slate-800 rounded-md p-2.5 text-[10px] text-slate-300 space-y-1 shadow-md pointer-events-auto max-w-[200px]">
              <div className="font-semibold text-slate-400 pb-1 border-b border-slate-800 uppercase tracking-wider text-[9px]">Map Symbols</div>
              <div className="flex items-center gap-1.5 pt-0.5">
                <span className="w-3 h-3 bg-red-600/20 border border-red-600 rounded-sm inline-block shrink-0" />
                <span>Active CAP Hazard Zone</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-red-600 inline-block shrink-0 animate-pulse" />
                <span>Pending (Critical)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500 inline-block shrink-0" />
                <span>Matched / In-Progress</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block shrink-0" />
                <span>Delivered / Resolved</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-500 inline-block shrink-0" />
                <span>Verified Responder</span>
              </div>
            </div>
          </div>

          {/* Actionable Alert Details Panel / Modal */}
          {selectedAlert && (
            <AlertDetailsModal
              alert={selectedAlert}
              onClose={() => setSelectedAlert(null)}
              requests={requests}
              responders={responders}
              predictiveHotspots={predictiveHotspots}
              role={role}
              onRespondToAlert={(alert) => {
                setSelectedAlert(alert);
                setShowOptimizerModal(true);
              }}
            />
          )}

          <MapContainer
            center={mapCenter}
            zoom={mapZoom}
            style={{ height: '100%', width: '100%', background: '#0f172a' }}
          >
            <MapController center={mapCenter} zoom={mapZoom} />
            <MapEventsHandler onZoomChange={setMapZoom} />
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />

            {/* LAYER 1: Hazard polygons from official_alerts (Bottom-most custom overlay) */}
            {alerts.map((alert) => {
              const geoJsonData = getGeoJSONFeature(alert);
              if (!geoJsonData) return null;

              return (
                <GeoJSON
                  key={`${alert.id}-${JSON.stringify(geoJsonData)}-${selectedAlert?.id === alert.id ? 'selected' : 'normal'}`}
                  data={geoJsonData}
                  eventHandlers={{
                    click: () => {
                      setSelectedAlert(alert);
                      const centerCoord = getAlertCenter(alert);
                      if (centerCoord) {
                        const inTelangana = centerCoord[0] >= 15.0 && centerCoord[0] <= 21.0 && centerCoord[1] >= 76.0 && centerCoord[1] <= 82.5;
                        if (inTelangana || viewScope === 'national') {
                          setMapCenter(centerCoord);
                        }
                      }
                    }
                  }}
                  style={() => ({
                    color: '#dc2626',
                    fillColor: '#dc2626',
                    fillOpacity: alert.id === selectedAlert?.id ? 0.45 : 0.25,
                    weight: alert.id === selectedAlert?.id ? 3 : 1.5
                  })}
                />
              );
            })}

            {/* LAYER 1.5: Weather Symbol Markers for active official_alerts matching meteorological signs */}
            {alerts.map((alert) => {
              const centerCoord = getAlertCenter(alert);
              if (!centerCoord) return null;

              const icon = getWeatherMarkerIcon(alert);

              return (
                <Marker
                  key={`weather-marker-${alert.id}`}
                  position={centerCoord}
                  icon={icon}
                  zIndexOffset={900}
                  eventHandlers={{
                    click: () => {
                      setSelectedAlert(alert);
                      if (centerCoord) {
                        const inTelangana = centerCoord[0] >= 15.0 && centerCoord[0] <= 21.0 && centerCoord[1] >= 76.0 && centerCoord[1] <= 82.5;
                        if (inTelangana) {
                          setMapCenter(centerCoord);
                          setMapZoom(11);
                        } else if (viewScope === 'national') {
                          setMapCenter(centerCoord);
                          setMapZoom(6);
                        }
                      }
                    }
                  }}
                >
                  <Popup>
                    <div className="text-slate-900 p-1.5 font-sans max-w-[220px]">
                      <div className="font-extrabold text-xs uppercase text-slate-800 border-b border-slate-100 pb-1 mb-1.5 flex items-center gap-1.5">
                        {getEventIcon(alert)}
                        <span>{alert.event}</span>
                      </div>
                      <p className="text-[11px] font-bold text-slate-700 leading-snug">{alert.headline || alert.description}</p>
                      <p className="text-[10px] text-slate-500 mt-2"><strong>Region:</strong> {alert.areaDesc}</p>
                    </div>
                  </Popup>
                </Marker>
              );
            })}

            {/* LAYER 1.8: Predictive Hotspots (Disaster Heatmap Layer) */}
            {showPredictiveHeatmap && predictiveHotspots.map((hotspot) => (
              <Marker
                key={hotspot.id}
                position={[hotspot.lat, hotspot.lng]}
                icon={hotspotPinIcon}
                zIndexOffset={950}
              >
                <Popup>
                  <div className="text-slate-900 p-2 font-sans max-w-[240px] space-y-1.5">
                    <div className="flex items-center justify-between border-b pb-1">
                      <span className="font-extrabold text-xs text-red-600 uppercase flex items-center gap-1">
                        🔥 {hotspot.zoneName}
                      </span>
                      <span className="bg-red-100 text-red-800 text-[9px] font-black px-1.5 py-0.5 rounded">
                        CONFIDENCE {hotspot.confidenceScore}%
                      </span>
                    </div>

                    <div className="text-[11px] font-bold text-slate-800">
                      Predictive Hotspot Risk: <span className="text-red-600 font-extrabold">{(hotspot.resourceShortageRisk || 'UNKNOWN').toUpperCase()}</span>
                    </div>

                    <p className="text-[10px] text-slate-600 italic">
                      "{hotspot.primaryDriver}"
                    </p>

                    <div className="bg-slate-50 p-1.5 rounded border border-slate-200 text-[10px] space-y-0.5">
                      <div className="font-semibold text-slate-700">Projected Surge (2h):</div>
                      <div className="text-red-700 font-bold">
                        +{hotspot.predictedEmergencies2hMin}-{hotspot.predictedEmergencies2hMax} new emergency requests
                      </div>
                    </div>

                    <div className="pt-1">
                      <button
                        onClick={() => setShowOptimizerModal(true)}
                        className="w-full bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-[10px] py-1 rounded shadow-sm flex items-center justify-center gap-1"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Pre-Position Resources</span>
                      </button>
                    </div>
                  </div>
                </Popup>
              </Marker>
            ))}

            {/* LAYER 2 & 3: Grouped Location Pins */}
            {locationGroups.map((group) => {
              const totalCount = group.requests.length + group.responders.length;
              if (totalCount === 0) return null;

              const icon = getGroupPinIcon(group.requests, group.responders);

              // Determine highest priority z-index for the group
              let zIndex = 500;
              if (group.requests.some(r => r.status === 'pending' && r.urgency === 'critical')) {
                zIndex = 800;
              } else if (group.requests.some(r => r.status === 'pending' && r.urgency === 'high')) {
                zIndex = 700;
              } else if (group.requests.some(r => r.status === 'pending')) {
                zIndex = 600;
              } else if (group.responders.length > 0) {
                zIndex = 1000;
              } else if (group.requests.some(r => r.status === 'delivered')) {
                zIndex = 300;
              } else {
                zIndex = 400;
              }

              return (
                <Marker 
                  key={group.id} 
                  position={[group.lat, group.lng]} 
                  icon={icon}
                  zIndexOffset={zIndex}
                >
                  <Popup eventHandlers={{ remove: () => { setClaimError(null); setClaimSuccess(null); } }}>
                    <LocationGroupPopup
                      group={group}
                      user={user}
                      role={role}
                      currentResponderProfile={currentResponderProfile}
                      claimingRequestId={claimingRequestId}
                      handleClaimRequest={handleClaimRequest}
                      claimError={claimError}
                      claimSuccess={claimSuccess}
                      setClaimError={setClaimError}
                      setClaimSuccess={setClaimSuccess}
                    />
                  </Popup>
                </Marker>
              );
            })}
          </MapContainer>
        </div>

        {/* Right Side: Sachet Alert List Feed Sidebar */}
        <div className={`border-t md:border-t-0 md:border-l border-slate-800 flex flex-col bg-slate-950 shrink-0 transition-all duration-300 ${
          isSidebarOpen 
            ? 'w-full md:w-80 h-[280px] md:h-full opacity-100' 
            : 'w-0 h-0 md:h-full opacity-0 overflow-hidden border-t-0 md:border-l-0'
        }`}>
          {/* Dashboard ALERT LIST Header styled as solid blue banner with white text */}
          <div className="bg-[#1e40af] text-white font-extrabold py-3 text-center text-xs tracking-widest uppercase shrink-0 border-b border-blue-900 flex items-center justify-center gap-2">
            <Bell className="w-3.5 h-3.5 text-white animate-pulse" />
            <span>ALERT LIST</span>
          </div>
          
          <div className="flex-grow overflow-y-auto p-3 space-y-3.5 scrollbar-thin scrollbar-thumb-slate-800">
            {alerts.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-500 text-[11px] font-medium italic opacity-60">
                <span>[ NO ACTIVE ALERTS ]</span>
              </div>
            ) : (
              alerts.map((alert) => {
                const centerCoord = getAlertCenter(alert);
                const { bg, text, titleClass, descClass, metaClass } = getAlertCardStyles(alert);

                return (
                  <button
                    key={alert.id}
                    onClick={() => {
                      setSelectedAlert(alert);
                      if (centerCoord) {
                        const inTelangana = centerCoord[0] >= 15.0 && centerCoord[0] <= 21.0 && centerCoord[1] >= 76.0 && centerCoord[1] <= 82.5;
                        if (inTelangana) {
                          setMapCenter(centerCoord);
                          setMapZoom(12);
                        } else if (viewScope === 'national') {
                          setMapCenter(centerCoord);
                          setMapZoom(7);
                        } else {
                          // Fallback to Dummagudem zoom focus
                          setMapCenter([17.8596, 80.8441]);
                          setMapZoom(11);
                        }
                      }
                    }}
                    className={`w-full text-left p-3.5 rounded-md border shadow-md flex flex-col ${bg} ${text} transition-all duration-150 hover:scale-[1.02] active:scale-[0.98] border-black/15 cursor-pointer`}
                  >
                    {/* Centered Bold title containing Event name & matching weather icon */}
                    <div className={`${titleClass} flex items-center justify-center gap-1.5 w-full`}>
                      {getEventIcon(alert)}
                      <span>{alert.event}</span>
                    </div>

                    {/* Centered districts or alert description text block */}
                    <p className={`${descClass} w-full`}>
                      {alert.headline || alert.description}
                    </p>

                    {/* Meta labels block with fine border */}
                    <div className={`${metaClass} w-full`}>
                      <span>Severity: {alert.severity}</span>
                      <span>Urgency: {alert.urgency}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* AI Resource Allocation Optimizer Modal */}
      <ResourceOptimizerModal
        isOpen={showOptimizerModal}
        onClose={() => setShowOptimizerModal(false)}
        selectedAlert={selectedAlert}
      />
    </div>
  );
}


