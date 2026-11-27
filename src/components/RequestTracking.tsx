import React, { useState, useEffect } from 'react';
import { db } from '../lib/firebase';
import { doc, onSnapshot, getDoc } from 'firebase/firestore';
import { Clock, MapPin, Truck, AlertTriangle, CheckCircle2, ShieldCheck, Check } from 'lucide-react';

interface RequestTrackingProps {
  requestId: string;
  onNewRequest: () => void;
  actionText?: string;
}

export default function RequestTracking({ requestId, onNewRequest, actionText = 'Submit Another Request' }: RequestTrackingProps) {
  const [requestData, setRequestData] = useState<any>(null);
  const [responderData, setResponderData] = useState<any>(null);
  const [etaDetails, setEtaDetails] = useState<any>(null);

  useEffect(() => {
    if (!requestId) return;

    const unsub = onSnapshot(doc(db, 'requests', requestId), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setRequestData(data);
        
        // If matched, fetch responder
        if (data.matchedResponderId) {
          getDoc(doc(db, 'responders', data.matchedResponderId)).then(resSnap => {
            if (resSnap.exists()) {
              setResponderData(resSnap.data());
            }
          });
        } else {
          setResponderData(null);
        }
      }
    });

    return () => unsub();
  }, [requestId]);

  // Calculate ETA based on request & responder data
  useEffect(() => {
    if (requestData && responderData && responderData.lat && responderData.lng && requestData.lat && requestData.lng) {
      // Haversine distance
      const R = 6371; // km
      const dLat = (responderData.lat - requestData.lat) * Math.PI / 180;
      const dLon = (responderData.lng - requestData.lng) * Math.PI / 180;
      const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                Math.cos(requestData.lat * Math.PI / 180) * Math.cos(responderData.lat * Math.PI / 180) *
                Math.sin(dLon/2) * Math.sin(dLon/2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
      const distance = R * c;
      
      const hazards = requestData.hazards || [];
      const isFlooded = hazards.some((h: string) => h.toLowerCase().includes('flood') || h.toLowerCase().includes('water'));
      const isBlocked = hazards.some((h: string) => h.toLowerCase().includes('landslide') || h.toLowerCase().includes('block'));
      
      let baseSpeed = 40; // km/h
      let riskLevel = 'Low';
      let riskMsg = '';
      let confidence = 92;
      
      if (isFlooded) {
        baseSpeed = 20;
        riskLevel = 'Moderate';
        riskMsg = 'Flooding may increase arrival time by 5–10 min.';
        confidence = 82;
      } else if (isBlocked) {
        baseSpeed = 15;
        riskLevel = 'High';
        riskMsg = 'Current route is severely affected. Alternative routes being assessed.';
        confidence = 65;
      }
      
      let timeHrs = distance / baseSpeed;
      let timeMins = Math.round(timeHrs * 60);
      
      if (timeMins < 2) timeMins = 2; // Min time
      
      const minEta = Math.max(1, Math.round(timeMins * 0.8));
      const maxEta = Math.round(timeMins * 1.2) + (isFlooded ? 5 : 0);
      
      setEtaDetails({
        distance: distance.toFixed(1),
        minEta,
        maxEta,
        riskLevel,
        riskMsg,
        confidence,
        routeCondition: isBlocked ? 'Severely Affected' : (isFlooded ? 'Partially affected by flooding' : 'Clear')
      });
    } else {
      setEtaDetails(null);
    }
  }, [requestData, responderData]);

  if (!requestData) {
    return (
      <div className="max-w-4xl mx-auto bg-white border border-slate-200 rounded-lg shadow-sm p-8 text-center my-2">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin mx-auto mb-4"></div>
        <p className="text-slate-500 font-semibold text-sm">Loading tracking details...</p>
      </div>
    );
  }

  const status = requestData.status || 'pending';
  
  const getProgressStep = () => {
    switch (status) {
      case 'pending': return 1;
      case 'accepted': 
      case 'matched': return 2;
      case 'en_route': return 3;
      case 'delivered': 
      case 'resolved': return 4;
      default: return 1;
    }
  };
  
  const step = getProgressStep();

  return (
    <div className="max-w-4xl mx-auto bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden my-2">
      <div className="bg-slate-900 text-white p-5 border-b border-slate-800 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold tracking-wider text-slate-300 uppercase flex items-center gap-2">
            <Truck className="w-4 h-4 text-slate-400" />
            <span>Help Arrival Tracking</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Real-time status and estimated arrival time for your emergency request.
          </p>
        </div>
        <span className="text-[10px] bg-slate-800 text-slate-300 border border-slate-700 px-2.5 py-1 rounded-full font-bold uppercase tracking-wider">
          {status.replace('_', ' ')}
        </span>
      </div>

      <div className="p-6 md:p-8">
        {/* Main ETA Display */}
        <div className="flex flex-col md:flex-row gap-8 items-start">
          
          <div className="flex-1 w-full space-y-6">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-6 shadow-inner text-center">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Estimated Arrival</h3>
              {step >= 4 ? (
                <div className="text-3xl font-black text-emerald-600 flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-8 h-8" />
                  ARRIVED
                </div>
              ) : step >= 2 && etaDetails ? (
                <div className="text-4xl md:text-5xl font-black text-slate-900 tracking-tight">
                  {etaDetails.minEta}–{etaDetails.maxEta} <span className="text-2xl text-slate-500">MIN</span>
                </div>
              ) : (
                <div className="text-3xl font-black text-slate-400 tracking-tight flex items-center justify-center gap-2">
                  <div className="w-6 h-6 border-4 border-slate-200 border-t-slate-400 rounded-full animate-spin"></div>
                  Calculating...
                </div>
              )}
              
              {responderData && (
                <div className="mt-4 pt-4 border-t border-slate-200 text-sm font-semibold text-slate-700 flex flex-col items-center gap-1">
                  <div className="flex items-center gap-1.5 text-blue-700">
                    <ShieldCheck className="w-4 h-4" />
                    {responderData.name || 'Emergency Responder'}
                  </div>
                  {etaDetails && (
                    <div className="text-slate-500 text-xs flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {etaDetails.distance} km away
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Risk Warnings */}
            {etaDetails && etaDetails.riskMsg && step < 4 && (
              <div className={`p-4 rounded-md border text-sm flex gap-3 ${
                etaDetails.riskLevel === 'High' ? 'bg-rose-50 text-rose-800 border-rose-200' : 
                'bg-amber-50 text-amber-800 border-amber-200'
              }`}>
                <AlertTriangle className={`w-5 h-5 shrink-0 ${etaDetails.riskLevel === 'High' ? 'text-rose-600' : 'text-amber-600'}`} />
                <div>
                  <strong className="font-bold block mb-0.5">ETA Risk: {etaDetails.riskLevel}</strong>
                  {etaDetails.riskMsg}
                </div>
              </div>
            )}
          </div>

          {/* Progress Tracker Tracker */}
          <div className="flex-1 w-full bg-white border border-slate-100 rounded-lg p-6 shadow-sm">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-6 border-b border-slate-100 pb-2">Status Timeline</h3>
            
            <div className="relative pl-6 space-y-6">
              {/* Vertical line connecting steps */}
              <div className="absolute left-2.5 top-2 bottom-2 w-0.5 bg-slate-100"></div>
              
              {/* Step 1: Received */}
              <div className="relative">
                <div className={`absolute -left-6 w-5 h-5 rounded-full border-2 flex items-center justify-center bg-white ${
                  step >= 1 ? 'border-emerald-500' : 'border-slate-300'
                }`}>
                  {step >= 1 && <Check className="w-3 h-3 text-emerald-500 stroke-[3px]" />}
                </div>
                <div className={`text-sm font-bold ${step >= 1 ? 'text-slate-900' : 'text-slate-400'}`}>Request Received</div>
              </div>
              
              {/* Step 2: Assigned */}
              <div className="relative">
                <div className={`absolute -left-6 w-5 h-5 rounded-full border-2 flex items-center justify-center bg-white ${
                  step >= 2 ? 'border-emerald-500' : (step === 1 ? 'border-blue-500 shadow-[0_0_0_4px_rgba(59,130,246,0.1)]' : 'border-slate-300')
                }`}>
                  {step >= 2 && <Check className="w-3 h-3 text-emerald-500 stroke-[3px]" />}
                  {step === 1 && <div className="w-2 h-2 rounded-full bg-blue-500"></div>}
                </div>
                <div className={`text-sm font-bold ${step >= 2 ? 'text-slate-900' : (step === 1 ? 'text-blue-700' : 'text-slate-400')}`}>Responder Assigned</div>
                {step >= 2 && etaDetails && (
                  <div className="text-xs text-slate-500 mt-0.5">Confidence: {etaDetails.confidence}%</div>
                )}
              </div>
              
              {/* Step 3: En Route */}
              <div className="relative">
                <div className={`absolute -left-6 w-5 h-5 rounded-full border-2 flex items-center justify-center bg-white ${
                  step >= 3 ? 'border-emerald-500' : (step === 2 ? 'border-blue-500 shadow-[0_0_0_4px_rgba(59,130,246,0.1)]' : 'border-slate-300')
                }`}>
                  {step >= 3 && <Check className="w-3 h-3 text-emerald-500 stroke-[3px]" />}
                  {step === 2 && <div className="w-2 h-2 rounded-full bg-blue-500"></div>}
                </div>
                <div className={`text-sm font-bold ${step >= 3 ? 'text-slate-900' : (step === 2 ? 'text-blue-700' : 'text-slate-400')}`}>Team En Route</div>
                {step >= 2 && etaDetails && (
                  <div className="text-xs text-slate-500 mt-0.5">Route: {etaDetails.routeCondition}</div>
                )}
              </div>
              
              {/* Step 4: Arrived */}
              <div className="relative">
                <div className={`absolute -left-6 w-5 h-5 rounded-full border-2 flex items-center justify-center bg-white ${
                  step >= 4 ? 'border-emerald-500' : (step === 3 ? 'border-blue-500 shadow-[0_0_0_4px_rgba(59,130,246,0.1)]' : 'border-slate-300')
                }`}>
                  {step >= 4 && <Check className="w-3 h-3 text-emerald-500 stroke-[3px]" />}
                  {step === 3 && <div className="w-2 h-2 rounded-full bg-blue-500"></div>}
                </div>
                <div className={`text-sm font-bold ${step >= 4 ? 'text-slate-900' : (step === 3 ? 'text-blue-700' : 'text-slate-400')}`}>Arrival Pending</div>
              </div>
            </div>
            
            <div className="mt-8 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
              <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> Last updated: Just now</span>
            </div>
          </div>
        </div>
        
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            onClick={onNewRequest}
            className="px-6 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-sm rounded-md shadow-sm transition cursor-pointer"
          >
            {actionText}
          </button>
        </div>
      </div>
    </div>
  );
}
