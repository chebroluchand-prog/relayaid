import React, { useState, useEffect } from 'react';
import { db, auth } from '../lib/firebase';
import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore';
import { useAuth } from '../lib/authContext';
import { ShieldAlert, Package, CheckCircle2, Navigation, AlertTriangle, Truck, Clock, Utensils, Pill, Home, LifeBuoy } from 'lucide-react';
import RequestTracking from './RequestTracking';

export default function TrackRequests() {
  const { user } = useAuth();
  const activeUser = user || auth.currentUser;
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);

  useEffect(() => {
    if (!activeUser) {
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, 'requests'),
      where('requesterId', '==', activeUser.uid),
      orderBy('createdAt', 'desc')
    );

    const unsub = onSnapshot(q, (snapshot) => {
      const reqs: any[] = [];
      snapshot.forEach((doc) => {
        reqs.push({ id: doc.id, ...doc.data() });
      });
      setRequests(reqs);
      setLoading(false);
    });

    return () => unsub();
  }, [activeUser]);

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'food': return <Utensils className="w-4 h-4" />;
      case 'medicine': return <Pill className="w-4 h-4" />;
      case 'rescue': return <LifeBuoy className="w-4 h-4" />;
      case 'shelter': return <Home className="w-4 h-4" />;
      default: return <Package className="w-4 h-4" />;
    }
  };

  if (selectedRequestId) {
    return (
      <div className="max-w-4xl mx-auto">
        <RequestTracking 
          requestId={selectedRequestId} 
          onNewRequest={() => setSelectedRequestId(null)} 
          actionText="&larr; Back to all requests" 
        />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden my-2">
      <div className="bg-slate-900 text-white p-5 border-b border-slate-800 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold tracking-wider text-slate-300 uppercase flex items-center gap-2">
            <Truck className="w-4 h-4 text-slate-400" />
            <span>My Emergency Requests</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Track the live status of all your submitted help requests.
          </p>
        </div>
      </div>

      <div className="p-6 md:p-8 bg-slate-50 min-h-[400px]">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-12 text-slate-500">
            <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin mb-4"></div>
            <p className="text-sm font-semibold uppercase tracking-wider">Loading your requests...</p>
          </div>
        ) : requests.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-400 text-center">
            <ShieldAlert className="w-16 h-16 mb-4 opacity-20" />
            <h3 className="text-lg font-bold text-slate-700 mb-2">No Active Requests</h3>
            <p className="text-sm max-w-sm">You haven't submitted any emergency requests in this session. Return to the Intake tab to submit a new request.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {requests.map(req => (
              <div 
                key={req.id} 
                onClick={() => setSelectedRequestId(req.id)}
                className="bg-white border border-slate-200 rounded-lg p-5 shadow-sm hover:shadow-md hover:border-slate-300 transition cursor-pointer flex flex-col gap-4 group"
              >
                <div className="flex justify-between items-start">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-700">
                      {getCategoryIcon(req.category)}
                    </div>
                    <div>
                      <div className="font-bold text-slate-900 capitalize text-sm">{req.category.replace('_', ' ')}</div>
                      <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3" />
                        {new Date(req.createdAt).toLocaleString(undefined, {
                          hour: 'numeric', minute: '2-digit', month: 'short', day: 'numeric'
                        })}
                      </div>
                    </div>
                  </div>
                  <span className={`text-[10px] px-2.5 py-1 rounded-full font-bold uppercase tracking-wider ${
                    req.status === 'pending' ? 'bg-amber-100 text-amber-800' :
                    req.status === 'accepted' || req.status === 'matched' || req.status === 'en_route' ? 'bg-blue-100 text-blue-800' :
                    req.status === 'resolved' || req.status === 'delivered' ? 'bg-emerald-100 text-emerald-800' :
                    'bg-slate-100 text-slate-800'
                  }`}>
                    {req.status.replace('_', ' ')}
                  </span>
                </div>
                
                {req.description && (
                  <p className="text-sm text-slate-600 line-clamp-2">
                    "{req.description}"
                  </p>
                )}
                
                <div className="mt-auto pt-4 border-t border-slate-100 flex items-center justify-between">
                  <span className={`text-xs font-semibold capitalize ${
                    req.urgency === 'critical' ? 'text-red-600' : 
                    req.urgency === 'high' ? 'text-orange-600' : 
                    'text-slate-500'
                  }`}>
                    {req.urgency} Urgency
                  </span>
                  
                  <span className="text-xs font-bold text-blue-600 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    View Tracker &rarr;
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
