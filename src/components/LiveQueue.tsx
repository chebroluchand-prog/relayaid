import React, { useEffect, useState } from 'react';
import { collection, onSnapshot, query, orderBy } from 'firebase/firestore';
import { db, handleFirestoreError } from '../lib/firebase';
import { useAuth } from '../lib/authContext';
import { Request, Responder } from '../types';
import { 
  Clock, 
  Phone, 
  User, 
  MapPin, 
  Utensils, 
  Pill, 
  LifeBuoy,  
  Home, 
  Package,
  AlertTriangle,
  Brain,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShieldCheck,
  ShieldAlert,
  Flame,
  Activity
} from 'lucide-react';
import { claimRequest } from '../lib/claimService';

export default function LiveQueue() {
  const { user, role } = useAuth();
  const [requests, setRequests] = useState<Request[]>([]);
  const [responders, setResponders] = useState<Responder[]>([]);
  const [expandedRequests, setExpandedRequests] = useState<Record<string, boolean>>({});
  const [queueTab, setQueueTab] = useState<'active' | 'delivered'>('active');

  useEffect(() => {
    if (!user) {
      setRequests([]);
      return;
    }
    const q = query(collection(db, 'requests'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(q, (snap) => {
      const list: Request[] = [];
      snap.forEach((doc) => {
        list.push({ id: doc.id, ...doc.data() } as Request);
      });
      setRequests(list);
    }, (err) => {
      console.error('Error fetching requests for LiveQueue:', err);
      handleFirestoreError(err, 'requests', 'read');
    });
    return () => unsub();
  }, [user]);

  useEffect(() => {
    if (!user) {
      setResponders([]);
      return;
    }
    const unsub = onSnapshot(collection(db, 'responders'), (snap) => {
      const list: Responder[] = [];
      snap.forEach((doc) => {
        const data = doc.data();
        list.push({ 
          id: doc.id, 
          ...data,
          responderType: data.responderType || (data.type === 'ngo' ? 'organization' : 'individual'),
          orgName: data.orgName || data.org
        } as Responder);
      });
      setResponders(list);
    }, (err) => {
      console.error('Error fetching responders for LiveQueue:', err);
    });
    return () => unsub();
  }, [user]);

  const respondersMap = React.useMemo(() => {
    const map: Record<string, Responder> = {};
    responders.forEach(r => {
      map[r.id] = r;
    });
    return map;
  }, [responders]);

  const activeRequests = requests.filter(r => r.status !== 'delivered');
  const deliveredRequests = requests.filter(r => r.status === 'delivered');

  // Group active requests by severity
  const criticalRequests = activeRequests.filter(r => r.urgency === 'critical' || r.triage?.suggested_urgency === 'critical');
  const highRequests = activeRequests.filter(r => (r.urgency === 'high' || r.triage?.suggested_urgency === 'high') && !criticalRequests.includes(r));
  const monitoringRequests = activeRequests.filter(r => !criticalRequests.includes(r) && !highRequests.includes(r));

  const count = activeRequests.length;

  const toggleExpand = (id: string) => {
    setExpandedRequests(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const isExpanded = (id: string) => {
    return !!expandedRequests[id];
  };

  const getIcon = (cat: string) => {
    switch (cat) {
      case 'food': return <Utensils className="w-3.5 h-3.5 text-slate-400" />;
      case 'medicine': return <Pill className="w-3.5 h-3.5 text-slate-400" />;
      case 'rescue': return <LifeBuoy className="w-3.5 h-3.5 text-slate-400" />;
      case 'shelter': return <Home className="w-3.5 h-3.5 text-slate-400" />;
      default: return <Package className="w-3.5 h-3.5 text-slate-400" />;
    }
  };

  const getUrgencyBadge = (urgency: string) => {
    switch (urgency) {
      case 'critical':
        return <span className="bg-red-950 text-red-400 border border-red-900/40 text-[8px] font-bold uppercase px-1.5 py-0.5 rounded tracking-wider">CRITICAL</span>;
      case 'high':
        return <span className="bg-orange-950 text-orange-400 border border-orange-900/40 text-[8px] font-bold uppercase px-1.5 py-0.5 rounded tracking-wider">HIGH</span>;
      case 'medium':
        return <span className="bg-amber-950 text-amber-400 border border-amber-900/40 text-[8px] font-bold uppercase px-1.5 py-0.5 rounded tracking-wider">MEDIUM</span>;
      default:
        return <span className="bg-slate-800 text-slate-400 border border-slate-700 text-[8px] font-bold uppercase px-1.5 py-0.5 rounded tracking-wider">LOW</span>;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return <span className="bg-rose-950/80 text-rose-300 border border-rose-800/40 text-[9px] font-semibold px-2 py-0.5 rounded-full">Pending</span>;
      case 'matched':
        return <span className="bg-amber-950/80 text-amber-300 border border-amber-800/40 text-[9px] font-semibold px-2 py-0.5 rounded-full">Matched</span>;
      case 'accepted':
        return <span className="bg-emerald-950/80 text-emerald-300 border border-emerald-800/40 text-[9px] font-semibold px-2 py-0.5 rounded-full">Accepted</span>;
      case 'en_route':
        return <span className="bg-emerald-950/80 text-emerald-300 border border-emerald-800/40 text-[9px] font-semibold px-2 py-0.5 rounded-full">En Route</span>;
      case 'in_progress':
        return <span className="bg-blue-950/80 text-blue-300 border border-blue-800/40 text-[9px] font-semibold px-2 py-0.5 rounded-full">Dispatched</span>;
      default:
        return <span className="bg-slate-800 text-slate-300 text-[9px] font-semibold px-2 py-0.5 rounded-full">Delivered</span>;
    }
  };

  const getOrComputeMatchReasoning = (req: Request, responder?: Responder) => {
    if (req.matchReasoning) return req.matchReasoning;
    if (!responder) return null;

    const calculateDistance = (lat1: number, lng1: number, lat2: number, lng2: number) => {
      return Math.sqrt(Math.pow(lat1 - lat2, 2) + Math.pow(lng1 - lng2, 2)) * 111;
    };

    const dist = calculateDistance(req.lat, req.lng, responder.lat, responder.lng);
    const urgencyWeight = { critical: 100, high: 70, medium: 40, low: 10 };
    const uWeight = urgencyWeight[req.urgency] || 0;
    const score = uWeight - (dist * 5) + (responder.trustScore * 0.1);

    const roundedDist = Math.round(dist * 100) / 100;
    const roundedScore = Math.round(score * 100) / 100;

    return {
      matched_responder_name: responder.name,
      distance_km: roundedDist,
      trust_score: responder.trustScore,
      urgency_weight: uWeight,
      priority_score: roundedScore,
      match_reason_summary: `Matched ${responder.name} — ${roundedDist}km away, trust score ${responder.trustScore}, prioritized due to ${req.urgency} urgency.`
    };
  };

  const currentResponderProfile = responders.find(r => r.id === user?.uid);

  return (
    <div id="live-queue" className="bg-slate-900 rounded-lg border border-slate-800 flex flex-col overflow-hidden shadow-lg text-white h-full">
      {/* Header Panel */}
      <div className="p-3 border-b border-slate-800 bg-slate-950 flex flex-col gap-2 shrink-0">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-500 animate-pulse" />
            <h2 className="font-bold text-xs uppercase tracking-wider text-slate-100">Disaster Dispatch Queue</h2>
          </div>
          <span className="text-[10px] bg-red-950 text-red-400 border border-red-900/50 px-2.5 py-0.5 rounded-full font-bold animate-pulse">
            {count} ACTIVE
          </span>
        </div>

        {/* Queue Filter Toggle */}
        <div className="flex items-center gap-1 bg-slate-900 p-1 rounded border border-slate-800 text-[10px] font-bold">
          <button
            onClick={() => setQueueTab('active')}
            className={`flex-1 py-1 rounded transition cursor-pointer text-center ${
              queueTab === 'active' 
                ? 'bg-amber-600 text-white font-extrabold shadow-sm' 
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Active Dispatches ({activeRequests.length})
          </button>
          <button
            onClick={() => setQueueTab('delivered')}
            className={`flex-1 py-1 rounded transition cursor-pointer text-center ${
              queueTab === 'delivered' 
                ? 'bg-emerald-600 text-white font-extrabold shadow-sm' 
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Verified History ({deliveredRequests.length})
          </button>
        </div>
      </div>

       {/* Queue Body List grouped by severity */}
      <div className="flex-grow overflow-y-auto p-3 space-y-3.5 scrollbar-thin scrollbar-thumb-slate-800">
        {queueTab === 'delivered' ? (
          deliveredRequests.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-500 text-[11px] font-medium italic opacity-60 py-12">
              <span>[ NO DELIVERED RECORDS ]</span>
            </div>
          ) : (
            deliveredRequests.map((req) => (
              <LiveQueueItem
                key={req.id}
                req={req}
                role={role}
                user={user}
                currentResponderProfile={currentResponderProfile}
                respondersMap={respondersMap}
                isExpanded={isExpanded(req.id)}
                toggleExpand={toggleExpand}
                getIcon={getIcon}
                getUrgencyBadge={getUrgencyBadge}
                getStatusBadge={getStatusBadge}
                getOrComputeMatchReasoning={getOrComputeMatchReasoning}
              />
            ))
          )
        ) : (
          /* Active Dispatches Grouped by Severity */
          activeRequests.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-500 text-[11px] font-medium italic opacity-60 py-12">
              <span>[ NO ACTIVE DISPATCHES ]</span>
            </div>
          ) : (
            <>
              {/* Critical Group */}
              {criticalRequests.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 pb-1 border-b border-red-900/50 text-red-400 text-[10px] font-extrabold uppercase tracking-wider">
                    <ShieldAlert className="w-3.5 h-3.5 text-red-500 animate-pulse" />
                    <span>CRITICAL SEVERITY ({criticalRequests.length})</span>
                  </div>
                  {criticalRequests.map((req) => (
                    <LiveQueueItem
                      key={req.id}
                      req={req}
                      role={role}
                      user={user}
                      currentResponderProfile={currentResponderProfile}
                      respondersMap={respondersMap}
                      isExpanded={isExpanded(req.id)}
                      toggleExpand={toggleExpand}
                      getIcon={getIcon}
                      getUrgencyBadge={getUrgencyBadge}
                      getStatusBadge={getStatusBadge}
                      getOrComputeMatchReasoning={getOrComputeMatchReasoning}
                    />
                  ))}
                </div>
              )}

              {/* High Group */}
              {highRequests.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 pb-1 border-b border-orange-900/50 text-orange-400 text-[10px] font-extrabold uppercase tracking-wider">
                    <AlertTriangle className="w-3.5 h-3.5 text-orange-500" />
                    <span>HIGH SEVERITY ({highRequests.length})</span>
                  </div>
                  {highRequests.map((req) => (
                    <LiveQueueItem
                      key={req.id}
                      req={req}
                      role={role}
                      user={user}
                      currentResponderProfile={currentResponderProfile}
                      respondersMap={respondersMap}
                      isExpanded={isExpanded(req.id)}
                      toggleExpand={toggleExpand}
                      getIcon={getIcon}
                      getUrgencyBadge={getUrgencyBadge}
                      getStatusBadge={getStatusBadge}
                      getOrComputeMatchReasoning={getOrComputeMatchReasoning}
                    />
                  ))}
                </div>
              )}

              {/* Monitoring / Normal Group */}
              {monitoringRequests.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 pb-1 border-b border-slate-800 text-slate-400 text-[10px] font-extrabold uppercase tracking-wider">
                    <Activity className="w-3.5 h-3.5 text-slate-500" />
                    <span>MONITORING & NORMAL ({monitoringRequests.length})</span>
                  </div>
                  {monitoringRequests.map((req) => (
                    <LiveQueueItem
                      key={req.id}
                      req={req}
                      role={role}
                      user={user}
                      currentResponderProfile={currentResponderProfile}
                      respondersMap={respondersMap}
                      isExpanded={isExpanded(req.id)}
                      toggleExpand={toggleExpand}
                      getIcon={getIcon}
                      getUrgencyBadge={getUrgencyBadge}
                      getStatusBadge={getStatusBadge}
                      getOrComputeMatchReasoning={getOrComputeMatchReasoning}
                    />
                  ))}
                </div>
              )}
            </>
          )
        )}
      </div>
    </div>
  );
}

interface LiveQueueItemProps {
  key?: any;
  req: Request;
  role: string | null;
  user: any;
  currentResponderProfile: Responder | undefined;
  respondersMap: Record<string, Responder>;
  toggleExpand: (id: string) => void;
  isExpanded: boolean;
  getIcon: (cat: string) => React.ReactNode;
  getUrgencyBadge: (urgency: string) => React.ReactNode;
  getStatusBadge: (status: string) => React.ReactNode;
  getOrComputeMatchReasoning: (req: Request, responder?: Responder) => any;
}

function LiveQueueItem({
  req,
  role,
  user,
  currentResponderProfile,
  respondersMap,
  toggleExpand,
  isExpanded,
  getIcon,
  getUrgencyBadge,
  getStatusBadge,
  getOrComputeMatchReasoning,
}: LiveQueueItemProps) {
  const [customPersonnel, setCustomPersonnel] = useState<number>(req.personnelRequired || 1);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimSuccess, setClaimSuccess] = useState<string | null>(null);

  const responder = req.matchedResponderId ? respondersMap[req.matchedResponderId] : undefined;
  const reasoning = (req.status === 'matched' || req.status === 'accepted' || req.status === 'en_route' || req.status === 'in_progress') ? getOrComputeMatchReasoning(req, responder) : null;

  const isEligibleToClaim = user && (role === 'responder' || role === 'ops') && req.status === 'pending';

  const availableCount = currentResponderProfile?.availableManpower ?? 0;
  const hasEnoughCapacity = currentResponderProfile?.responderType === 'organization' 
    ? (availableCount >= customPersonnel) 
    : (currentResponderProfile?.available !== false);

  // Redact phone number for public privacy unless logged in as responder or ops
  const isPrivilegedRole = role === 'responder' || role === 'ops';
  const displayPhone = isPrivilegedRole 
    ? (req.requesterPhone || '+91 98480 00000') 
    : (req.requesterPhone ? `${req.requesterPhone.slice(0, 4)}****${req.requesterPhone.slice(-2)}` : '**** ****');

  const displayName = isPrivilegedRole 
    ? req.requesterName 
    : (req.requesterName ? `${req.requesterName.split(' ')[0]} ${req.requesterName.split(' ')[1]?.[0] || ''}.` : 'Citizen');

  const handleClaimClick = async () => {
    if (!user) return;
    setClaiming(true);
    setClaimError(null);
    setClaimSuccess(null);
    try {
      const countToSend = currentResponderProfile?.responderType === 'organization' ? customPersonnel : undefined;
      await claimRequest(req.id, user.uid, countToSend);
      setClaimSuccess("Request claimed successfully!");
    } catch (err: any) {
      console.error("Error claiming request from LiveQueue:", err);
      setClaimError(err.message || "Failed to claim request.");
    } finally {
      setClaiming(false);
    }
  };

  useEffect(() => {
    setCustomPersonnel(req.personnelRequired || 1);
  }, [req.personnelRequired]);

  return (
    <div 
      className="bg-slate-950/40 hover:bg-slate-950/80 border border-slate-800 hover:border-slate-700 p-3 rounded-md transition duration-150 flex flex-col gap-2 relative overflow-hidden group shadow-sm text-white"
    >
      {/* Top row categories/badges */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="shrink-0">{getIcon(req.category)}</span>
          <span className="font-bold text-xs capitalize text-slate-200">{req.category} Aid</span>
        </div>
        <div className="flex items-center gap-1.5">
          {getUrgencyBadge(req.urgency)}
          {getStatusBadge(req.status)}
        </div>
      </div>

      {/* Request detail text */}
      <p className="text-xs text-slate-300 leading-tight">
        {req.description || 'Requesting urgent assistance.'}
      </p>

      {/* Advanced Triage details (People Affected, Hazards & Access Constraints) */}
      {(req.peopleAffected || req.currentSituation || (req.hazards && req.hazards.length > 0) || req.bestAccess || req.startedTime) && (
        <div className="bg-slate-950/60 p-2.5 rounded-md border border-slate-800/80 text-[10px] space-y-2 leading-normal mt-0.5 text-slate-300">
          {/* People Affected Row */}
          {req.peopleAffected && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-slate-400">👤 Affected:</span>
              <span className="bg-slate-900 border border-slate-800 text-[9px] px-1.5 py-0.5 rounded font-mono font-bold text-slate-200">
                Total: {req.peopleAffected.total || 1}
              </span>
              {req.peopleAffected.children > 0 && (
                <span className="bg-blue-950/60 border border-blue-900/40 text-[9px] text-blue-300 px-1.5 py-0.5 rounded font-bold">
                  👶 Children: {req.peopleAffected.children}
                </span>
              )}
              {req.peopleAffected.elderly > 0 && (
                <span className="bg-amber-950/60 border border-amber-900/40 text-[9px] text-amber-300 px-1.5 py-0.5 rounded font-bold">
                  👴 Elderly: {req.peopleAffected.elderly}
                </span>
              )}
              {req.peopleAffected.disabled > 0 && (
                <span className="bg-red-950/60 border border-red-900/40 text-[9px] text-red-300 px-1.5 py-0.5 rounded font-bold">
                  ♿ Disabled: {req.peopleAffected.disabled}
                </span>
              )}
            </div>
          )}

          {/* Current Situation and Best Access */}
          {(req.currentSituation || req.bestAccess || req.startedTime) && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-400 pt-1.5 border-t border-slate-900/40">
              {req.currentSituation && (
                <div className="flex items-center gap-1">
                  <span className="text-slate-500">Situation:</span>
                  <span className="font-bold text-slate-200 capitalize">
                    {req.currentSituation.replace(/_/g, ' ')}
                  </span>
                </div>
              )}
              {req.bestAccess && (
                <div className="flex items-center gap-1">
                  <span className="text-slate-500">|</span>
                  <span className="text-slate-500">Access:</span>
                  <span className="font-bold text-slate-200 capitalize">
                    {req.bestAccess.replace(/_/g, ' ')}
                  </span>
                </div>
              )}
              {req.startedTime && (
                <div className="flex items-center gap-1">
                  <span className="text-slate-500">|</span>
                  <span className="text-slate-500">Started:</span>
                  <span className="font-bold text-slate-200">
                    {req.startedTime === 'under_1h' ? '<1h ago' : req.startedTime === '1_3h' ? '1-3h ago' : req.startedTime === '3_6h' ? '3-6h ago' : '6h+ ago'}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Hazards */}
          {req.hazards && req.hazards.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-900/40">
              <span className="font-bold text-slate-400 shrink-0">⚠️ Hazards:</span>
              {req.hazards.map((h, i) => {
                const labelMap: Record<string, string> = {
                  rising_water: '🌊 Rising water',
                  electrical_wires: '⚡ Electrical wires',
                  structural_damage: '🚧 Structural damage',
                  fire: '🔥 Fire',
                  blocked_road: '🛑 Blocked road',
                  unknown: '❓ Unknown'
                };
                return (
                  <span key={i} className="bg-red-950/40 border border-red-900/30 text-red-300 px-1.5 py-0.5 rounded text-[9px] font-bold">
                    {labelMap[h] || h.replace(/_/g, ' ')}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Coordinates & Contacts footer */}
      <div className="flex flex-col gap-1 text-[10px] text-slate-400 font-mono border-t border-slate-950 pt-2 mt-1">
        <div className="flex items-center gap-1">
          <MapPin className="w-3 h-3 text-slate-500" />
          <span className="text-slate-500">GPS:</span>
          <span className="text-slate-300">{req.lat.toFixed(5)}, {req.lng.toFixed(5)}</span>
        </div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1">
            <User className="w-3 h-3 text-slate-500" />
            <span className="text-slate-300 truncate max-w-[110px]">{displayName}</span>
            <span className="text-slate-500">|</span>
            <Phone className="w-2.5 h-2.5 text-slate-500" />
            <span className="text-slate-300">{displayPhone}</span>
          </div>
          <span className="text-slate-500 text-[9px] shrink-0">
            {new Date(req.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>
      </div>

      {/* Delivered Proof Block */}
      {req.status === 'delivered' && (
        <div className="mt-2 pt-2 border-t border-slate-800/80 bg-emerald-950/30 rounded p-2.5 border border-emerald-800/40 space-y-1.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[10px] font-extrabold text-emerald-400 uppercase tracking-wider">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Verified Delivery Proof</span>
            </div>
            {req.deliveryTimestamp && (
              <span className="text-[9px] font-mono text-emerald-500">
                {new Date(req.deliveryTimestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-200 italic leading-relaxed pl-1 font-medium">
            "{req.deliveryNote || 'Relief items delivered and verified on site.'}"
          </p>
          {req.deliveryPhotoUrl && (
            <div className="pt-1">
              <img 
                src={req.deliveryPhotoUrl} 
                alt="Delivery Proof" 
                className="w-full h-28 object-cover rounded border border-emerald-800/60 shadow-sm"
              />
            </div>
          )}
        </div>
      )}

      {/* Claim Section */}
      {isEligibleToClaim && (
        <div className="mt-2 border-t border-slate-950 pt-2.5 flex flex-col gap-2">
          {claimError && (
            <div className="text-[10px] text-red-400 font-bold bg-red-950/40 border border-red-900/40 rounded p-2 leading-tight">
              {claimError}
            </div>
          )}
          {claimSuccess && (
            <div className="text-[10px] text-emerald-400 font-bold bg-emerald-950/40 border border-emerald-900/40 rounded p-2">
              {claimSuccess}
            </div>
          )}

          {currentResponderProfile?.responderType === 'organization' && !claimSuccess && (
            <div className="flex items-center justify-between bg-slate-900/60 border border-slate-800 rounded px-2.5 py-1.5">
              <div className="flex flex-col">
                <span className="text-[8px] font-extrabold text-slate-400 uppercase tracking-wide">Assign Personnel</span>
                <span className="text-[9px] font-mono text-emerald-400 font-semibold">Capacity: {availableCount} available</span>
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
                disabled={claiming}
                className="w-12 p-1 text-xs border border-slate-800 rounded bg-slate-950 font-bold text-slate-200 text-center focus:outline-none focus:border-slate-700"
              />
            </div>
          )}

          {!hasEnoughCapacity && !claimSuccess && (
            <div className="text-[10px] text-amber-400 font-bold leading-snug">
              {currentResponderProfile?.responderType === 'organization'
                ? "Insufficient personnel capacity!"
                : "You are currently on active duty and unavailable."}
            </div>
          )}

          {!claimSuccess && (
            <button
              onClick={handleClaimClick}
              disabled={claiming || !hasEnoughCapacity}
              className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-black py-2 px-3 rounded text-[10px] uppercase tracking-wider transition duration-150 flex items-center justify-center gap-1.5 cursor-pointer shadow-sm hover:shadow"
            >
              {claiming ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Claiming...
                </>
              ) : (
                currentResponderProfile?.responderType === 'organization' ? 'Deploy & Claim' : 'Claim Emergency'
              )}
            </button>
          )}
        </div>
      )}

      {/* Match Reasoning Section */}
      {reasoning && (
        <div className="border-t border-slate-800/80 pt-2.5 mt-1.5 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-amber-500 text-[10px] font-bold tracking-wider">
              <Brain className="w-3.5 h-3.5 text-amber-500 animate-pulse" />
              <span>MATCHING DATA</span>
            </div>
            <button 
              onClick={() => toggleExpand(req.id)}
              className="px-2 py-0.5 text-[9px] font-extrabold bg-amber-950/40 hover:bg-amber-950/70 text-amber-400 border border-amber-800/40 hover:border-amber-700/50 rounded transition duration-150 cursor-pointer flex items-center gap-1"
            >
              <span>{isExpanded ? 'Hide' : 'Why this match?'}</span>
              {isExpanded ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />}
            </button>
          </div>

          {isExpanded && (
            <div className="space-y-3.5 bg-slate-950/60 p-3 rounded border border-slate-800/50">
              <div className="flex flex-col gap-1 text-[11px] pb-2 border-b border-slate-900">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Assigned Responder:</span>
                  <span className="font-extrabold text-emerald-400">{responder?.name || reasoning.matched_responder_name}</span>
                </div>
                <div className="flex items-center justify-between text-[9px] text-slate-400 font-mono">
                  <span>Contact detail:</span>
                  <span className="text-slate-300">
                    {isPrivilegedRole ? (responder?.phone || '+91 98480 22338') : '******'} {responder?.email && isPrivilegedRole ? ` | ${responder.email}` : ''}
                  </span>
                </div>
              </div>

              <div className="bg-slate-900/40 p-2 border-l-2 border-amber-500/80 rounded-r">
                <p className="text-[10px] text-slate-300 font-medium leading-relaxed">
                  Matched because this responder was closest with sufficient trust score for a <span className="font-bold text-amber-400 capitalize">{req.urgency}</span> urgency request.
                </p>
              </div>

              <p className="text-[10px] text-slate-400 italic leading-snug">
                "{reasoning.match_reason_summary}"
              </p>

              <div className="text-[10px] space-y-1.5 p-2.5 rounded bg-slate-900/90 border border-slate-800 font-mono text-slate-300">
                <div className="flex justify-between items-center text-[9px] text-slate-400 font-sans font-bold border-b border-slate-800 pb-1 mb-1.5">
                  <span>DECISION METRIC</span>
                  <span>WEIGHT CONTRIBUTION</span>
                </div>
                
                <div className="flex justify-between">
                  <span className="text-slate-400">Urgency Weight ({req.urgency.toUpperCase()})</span>
                  <span className="font-bold text-slate-100">+{reasoning.urgency_weight}</span>
                </div>
                
                <div className="flex justify-between">
                  <span className="text-slate-400">Distance Penalty ({(reasoning.distance_km).toFixed(1)}km away)</span>
                  <span className="font-bold text-red-400">-${(reasoning.distance_km * 5).toFixed(1)}</span>
                </div>
                
                <div className="flex justify-between">
                  <span className="text-slate-400">Trust Score ({(reasoning.trust_score).toFixed(0)}% reliability)</span>
                  <span className="font-bold text-emerald-400">+{(reasoning.trust_score * 0.1).toFixed(1)}</span>
                </div>
                
                <div className="flex justify-between border-t border-slate-800/60 pt-1">
                  <span className="text-slate-400">Disaster Zone Bonus</span>
                  <span className="font-bold text-purple-400">+15.0</span>
                </div>
                
                <div className="border-t border-slate-700/80 my-2 pt-2 flex justify-between text-[11px] font-black font-sans text-slate-200">
                  <span className="uppercase tracking-wider">Total Priority Score</span>
                  <span className="text-amber-400 font-mono font-bold">
                    {(reasoning.urgency_weight - (reasoning.distance_km * 5) + (reasoning.trust_score * 0.1) + 15).toFixed(1)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
