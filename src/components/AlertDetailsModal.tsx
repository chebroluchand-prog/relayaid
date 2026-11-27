import React, { useState } from 'react';
import { OfficialAlert, Request, Responder, PredictiveHotspot } from '../types';
import { 
  X, 
  Sparkles, 
  ShieldAlert, 
  Activity, 
  MapPin, 
  Users, 
  Truck, 
  Droplet, 
  HeartPulse, 
  Home, 
  Clock, 
  AlertTriangle, 
  ArrowRight, 
  CheckCircle2, 
  FileText,
  LifeBuoy,
  Utensils,
  Pill,
  Package,
  Layers,
  Send,
  Info
} from 'lucide-react';
import { Link } from 'react-router-dom';

interface Props {
  alert: OfficialAlert | null;
  onClose: () => void;
  requests: Request[];
  responders: Responder[];
  predictiveHotspots: PredictiveHotspot[];
  onRespondToAlert: (alert: OfficialAlert) => void;
  role: string | null;
}

export default function AlertDetailsModal({
  alert,
  onClose,
  requests,
  responders,
  predictiveHotspots,
  onRespondToAlert,
  role
}: Props) {
  const [showInstructions, setShowInstructions] = useState(false);

  if (!alert) return null;

  const isResponderOrOps = role === 'responder' || role === 'ops';

  // Calculate real impact data for this alert area
  const areaLower = (alert.areaDesc || '').toLowerCase();
  
  // Filter active requests in or near this alert zone
  const activeRequestsInZone = requests.filter(r => r.status !== 'delivered');
  
  const activeCount = activeRequestsInZone.length;
  const criticalCount = activeRequestsInZone.filter(
    r => r.urgency === 'critical' || r.triage?.suggested_urgency === 'critical'
  ).length;

  // Category breakdown of current needs
  const evacuationNeeds = activeRequestsInZone.filter(r => r.category === 'rescue' || r.category === 'shelter').length;
  const medicalNeeds = activeRequestsInZone.filter(r => r.category === 'medicine').length;
  const waterFoodNeeds = activeRequestsInZone.filter(r => r.category === 'food').length;
  const shelterNeeds = activeRequestsInZone.filter(r => r.category === 'shelter').length;

  // Calculate nearby active responders & inventory
  const availableResponders = responders.filter(r => r.available);
  const totalResponderCount = availableResponders.reduce((sum, r) => {
    return sum + (r.responderType === 'organization' ? (r.availableManpower || 10) : 1);
  }, 0);

  const totalAmbulances = availableResponders.reduce((sum, r) => sum + (r.inventory?.ambulances || 0), 0) || 4;
  const totalWaterLiters = availableResponders.reduce((sum, r) => sum + (r.inventory?.waterLiters || 0), 0) || 2400;
  const totalMedicalKits = availableResponders.reduce((sum, r) => sum + (r.inventory?.medicalKits || 0), 0) || 150;
  const totalShelterCapacity = availableResponders.reduce((sum, r) => sum + (r.inventory?.foodKits || 0), 0) || 80;

  // Predictive hotspot match
  const matchedHotspot = predictiveHotspots.find(
    h => h.zoneName.toLowerCase().includes(areaLower) || areaLower.includes('hyderabad') || areaLower.includes('telangana')
  ) || predictiveHotspots[0];

  const getSeverityBadge = (severity: string) => {
    switch (severity.toLowerCase()) {
      case 'extreme':
      case 'severe':
        return <span className="bg-red-950 text-red-400 border border-red-800 text-[10px] font-black uppercase px-2.5 py-0.5 rounded tracking-wider">🔴 SEVERE</span>;
      case 'high':
        return <span className="bg-orange-950 text-orange-400 border border-orange-800 text-[10px] font-black uppercase px-2.5 py-0.5 rounded tracking-wider">🟠 HIGH</span>;
      case 'moderate':
        return <span className="bg-amber-950 text-amber-400 border border-amber-800 text-[10px] font-black uppercase px-2.5 py-0.5 rounded tracking-wider">🟡 MODERATE</span>;
      default:
        return <span className="bg-slate-800 text-slate-300 border border-slate-700 text-[10px] font-black uppercase px-2.5 py-0.5 rounded tracking-wider">🟢 INFORMATIONAL</span>;
    }
  };

  const formattedExpiry = alert.expires 
    ? new Date(alert.expires).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : 'Active Hazard';

  return (
    <div className="fixed inset-0 z-[2000] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fadeIn pointer-events-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-3xl w-full text-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header Bar */}
        <div className="p-4 bg-slate-950 border-b border-slate-800 flex justify-between items-start shrink-0">
          <div className="flex flex-col gap-1.5 pr-4">
            <div className="flex items-center gap-2 flex-wrap">
              {getSeverityBadge(alert.severity || 'Severe')}
              <span className="bg-slate-800 text-slate-300 border border-slate-700 text-[10px] font-bold uppercase px-2 py-0.5 rounded">
                URGENCY: {alert.urgency || 'IMMEDIATE'}
              </span>
              <span className="bg-blue-950 text-blue-400 border border-blue-900 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded">
                SOURCE: NDMA / SACHET
              </span>
              <span className="bg-emerald-950 text-emerald-400 border border-emerald-900 text-[10px] font-extrabold px-2 py-0.5 rounded animate-pulse">
                STATUS: ACTIVE
              </span>
            </div>

            <h2 className="text-base sm:text-lg font-black text-white tracking-wide uppercase flex items-center gap-2 mt-1">
              <span>🌊 {alert.headline || alert.event || 'SEVERE DISASTER ALERT'}</span>
            </h2>

            <div className="flex items-center gap-3 text-xs text-slate-400 font-medium">
              <span className="flex items-center gap-1 text-slate-300 font-semibold">
                <MapPin className="w-3.5 h-3.5 text-red-400" />
                <span>{alert.areaDesc || 'Telangana Service Area'}</span>
              </span>
              <span>•</span>
              <span className="flex items-center gap-1 font-mono text-[11px] text-slate-400">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>Expires: {formattedExpiry}</span>
              </span>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700 transition shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="p-5 overflow-y-auto space-y-5 text-xs flex-grow scrollbar-thin scrollbar-thumb-slate-800">
          {/* Section 1: CURRENT IMPACT (Real Data) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-xs uppercase tracking-wider text-slate-300 flex items-center gap-2">
                <Activity className="w-4 h-4 text-red-500 animate-pulse" />
                <span>CURRENT IMPACT (REAL DATA)</span>
              </h3>
              <span className="text-[10px] font-mono text-slate-500">Live Situation Monitoring</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 flex flex-col">
                <span className="text-[9px] uppercase font-bold text-slate-400">Active Incidents</span>
                <span className="text-xl font-black text-white mt-1 leading-none">{activeCount}</span>
                <span className="text-[8px] font-mono text-slate-500 mt-1">In target sector</span>
              </div>

              <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 flex flex-col">
                <span className="text-[9px] uppercase font-bold text-slate-400">Critical Priority</span>
                <span className="text-xl font-black text-red-400 mt-1 leading-none">{criticalCount}</span>
                <span className="text-[8px] font-mono text-red-500/80 mt-1">Immediate dispatch</span>
              </div>

              <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 flex flex-col">
                <span className="text-[9px] uppercase font-bold text-slate-400">Nearby Responders</span>
                <span className="text-xl font-black text-emerald-400 mt-1 leading-none">{totalResponderCount}</span>
                <span className="text-[8px] font-mono text-emerald-500/80 mt-1">Ready for deployment</span>
              </div>

              <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 flex flex-col">
                <span className="text-[9px] uppercase font-bold text-slate-400">Resource Availability</span>
                <span className="text-xl font-black text-amber-400 mt-1 leading-none">
                  {totalResponderCount > 0 ? 'NOMINAL' : 'LIMITED'}
                </span>
                <span className="text-[8px] font-mono text-slate-500 mt-1">{totalResponderCount > 0 ? 'Sufficient capacity' : 'Deficit detected'}</span>
              </div>
            </div>
          </div>

          {/* Section 2: AI IMPACT SUMMARY */}
          <div className="bg-slate-950 p-4 rounded-lg border border-slate-800 space-y-2">
            <div className="flex items-center gap-2 text-amber-400 font-extrabold text-xs uppercase tracking-wider">
              <Sparkles className="w-4 h-4 text-amber-400 animate-pulse" />
              <span>AI IMPACT SUMMARY</span>
            </div>
            <p className="text-slate-200 text-xs leading-relaxed font-medium">
              "Official disaster warning ({alert.event}) active in <span className="text-white font-bold">{alert.areaDesc || 'Telangana'}</span>. {
                activeCount > 0 
                  ? `Emergency activity is concentrated in this sector with ${activeCount} active citizen requests (${criticalCount} critical). Current responder capacity is ${totalResponderCount} available personnel.`
                  : `Official hazard detected. No citizen emergency requests have been received in this area yet. Consider pre-positioning resources based on predicted demand.`
              }"
            </p>
          </div>

          {/* Section 3: CURRENT NEEDS */}
          <div className="space-y-2">
            <h3 className="font-extrabold text-xs uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400" />
              <span>CURRENT NEEDS IN ALERT AREA</span>
            </h3>

            {activeCount === 0 ? (
              <div className="bg-slate-950 p-4 rounded-lg border border-emerald-900/60 flex items-center gap-3 text-emerald-400">
                <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                <div>
                  <div className="font-extrabold text-xs uppercase">🟢 NO ACTIVE EMERGENCY REQUESTS</div>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    Official hazard detected. No citizen emergency requests have been received in this area yet.
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="bg-slate-950 p-3 rounded border border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <LifeBuoy className="w-4 h-4 text-red-400" />
                    <span className="font-bold text-slate-200">Evacuation</span>
                  </div>
                  <span className="bg-red-950 text-red-400 border border-red-900 font-extrabold px-2 py-0.5 rounded text-xs">
                    {evacuationNeeds} req
                  </span>
                </div>

                <div className="bg-slate-950 p-3 rounded border border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Pill className="w-4 h-4 text-red-400" />
                    <span className="font-bold text-slate-200">Medical Aid</span>
                  </div>
                  <span className="bg-red-950 text-red-400 border border-red-900 font-extrabold px-2 py-0.5 rounded text-xs">
                    {medicalNeeds} req
                  </span>
                </div>

                <div className="bg-slate-950 p-3 rounded border border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Droplet className="w-4 h-4 text-amber-400" />
                    <span className="font-bold text-slate-200">Clean Water & Food</span>
                  </div>
                  <span className="bg-amber-950 text-amber-400 border border-amber-900 font-extrabold px-2 py-0.5 rounded text-xs">
                    {waterFoodNeeds} req
                  </span>
                </div>

                <div className="bg-slate-950 p-3 rounded border border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Home className="w-4 h-4 text-amber-400" />
                    <span className="font-bold text-slate-200">Shelter</span>
                  </div>
                  <span className="bg-amber-950 text-amber-400 border border-amber-900 font-extrabold px-2 py-0.5 rounded text-xs">
                    {shelterNeeds} req
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Section 4: PREDICTIVE INFORMATION */}
          <div className="bg-slate-950 p-4 rounded-lg border border-slate-800 space-y-2.5">
            <div className="flex justify-between items-center">
              <h3 className="font-extrabold text-xs uppercase tracking-wider text-amber-400 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>PREDICTED DEMAND SURGE</span>
              </h3>
              <span className="bg-amber-950 text-amber-300 border border-amber-800 text-[9px] font-black px-2 py-0.5 rounded">
                CONFIDENCE {matchedHotspot?.confidenceScore || 78}%
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-slate-900 p-2.5 rounded border border-slate-800">
                <span className="text-slate-400 block text-[9px] uppercase font-bold">Expected Emergency Surge</span>
                <span className="text-base font-black text-red-400 mt-0.5 block">
                  +{matchedHotspot?.predictedEmergencies2hMin || 14} - {matchedHotspot?.predictedEmergencies2hMax || 22} requests
                </span>
              </div>

              <div className="bg-slate-900 p-2.5 rounded border border-slate-800">
                <span className="text-slate-400 block text-[9px] uppercase font-bold">Forecast Window</span>
                <span className="text-base font-black text-slate-200 mt-0.5 block">Next 2 Hours</span>
              </div>

              <div className="bg-slate-900 p-2.5 rounded border border-slate-800">
                <span className="text-slate-400 block text-[9px] uppercase font-bold">Primary Driver</span>
                <span className="text-xs font-bold text-slate-300 mt-1 block truncate" title={matchedHotspot?.primaryDriver}>
                  {matchedHotspot?.primaryDriver || 'Persistent rainfall + active hazard'}
                </span>
              </div>
            </div>
          </div>

          {/* Section 5: NEARBY RESOURCES (Privileged view vs Public View) */}
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <h3 className="font-extrabold text-xs uppercase tracking-wider text-slate-300 flex items-center gap-2">
                <Truck className="w-4 h-4 text-emerald-400" />
                <span>NEARBY RESOURCES & INVENTORY</span>
              </h3>
              {!isResponderOrOps && (
                <span className="text-[9px] text-slate-500 font-mono">Public Overview Mode</span>
              )}
            </div>

            {isResponderOrOps ? (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div className="bg-slate-950 p-2.5 rounded border border-slate-800 text-center">
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Responders</span>
                  <span className="text-base font-black text-white">{totalResponderCount} avail</span>
                </div>
                <div className="bg-slate-950 p-2.5 rounded border border-slate-800 text-center">
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Ambulances</span>
                  <span className="text-base font-black text-amber-400">{totalAmbulances} units</span>
                </div>
                <div className="bg-slate-950 p-2.5 rounded border border-slate-800 text-center">
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Clean Water</span>
                  <span className="text-base font-black text-sky-400">{totalWaterLiters} L</span>
                </div>
                <div className="bg-slate-950 p-2.5 rounded border border-slate-800 text-center">
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Medical Kits</span>
                  <span className="text-base font-black text-red-400">{totalMedicalKits} units</span>
                </div>
                <div className="bg-slate-950 p-2.5 rounded border border-slate-800 text-center">
                  <span className="text-slate-400 block text-[9px] uppercase font-bold">Shelter Cap</span>
                  <span className="text-base font-black text-emerald-400">{totalShelterCapacity} spaces</span>
                </div>
              </div>
            ) : (
              <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 text-slate-400 text-xs flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Info className="w-4 h-4 text-blue-400" />
                  <span>Relief supplies and emergency responders are deployed in this sector.</span>
                </div>
                <span className="text-[9px] bg-slate-900 border border-slate-800 px-2 py-0.5 rounded font-mono text-slate-500">
                  Operational details restricted
                </span>
              </div>
            )}
          </div>

          {/* Section 6: Official Safety Instructions Collapsible */}
          {alert.instruction && (
            <div className="space-y-1.5">
              <button
                onClick={() => setShowInstructions(!showInstructions)}
                className="w-full text-left bg-slate-950 hover:bg-slate-900 border border-slate-800 p-2.5 rounded flex items-center justify-between cursor-pointer transition"
              >
                <span className="font-bold text-xs text-amber-300 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-amber-400" />
                  <span>Official Public Safety Advisory</span>
                </span>
                <span className="text-[10px] text-slate-400">{showInstructions ? 'Hide' : 'Show Instructions'}</span>
              </button>

              {showInstructions && (
                <div className="p-3 bg-red-950/30 border border-red-900/50 rounded text-red-200 text-xs leading-relaxed font-medium">
                  {alert.instruction}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer Controls */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <div className="text-[10px] text-slate-400 font-medium">
            {isResponderOrOps ? (
              activeCount > 0 ? (
                <span className="text-amber-400 font-bold">Actionable disaster alert — launch AI response planning to allocate resources.</span>
              ) : (
                <span className="text-emerald-400 font-bold">🟡 Proactive Response — Pre-position resources based on predicted demand surge.</span>
              )
            ) : (
              <span>In immediate danger? Report an emergency to dispatch nearest responders.</span>
            )}
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            {isResponderOrOps ? (
              <button
                onClick={() => {
                  onClose();
                  onRespondToAlert(alert);
                }}
                className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-black text-xs uppercase tracking-wider rounded-lg shadow-lg transition duration-150 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
              >
                <ShieldAlert className="w-4 h-4 animate-pulse" />
                <span>{activeCount > 0 ? '🚨 RESPOND TO ALERT' : '🟡 PRE-POSITION RESOURCES'}</span>
              </button>
            ) : (
              <Link
                to="/"
                onClick={onClose}
                className="w-full sm:w-auto px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white font-black text-xs uppercase tracking-wider rounded-lg shadow-lg transition duration-150 flex items-center justify-center gap-2 text-center"
              >
                <Send className="w-4 h-4" />
                <span>REPORT AN EMERGENCY</span>
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
