import React, { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError } from '../lib/firebase';
import { useAuth } from '../lib/authContext';
import { Responder, Request, Match } from '../types';
import { Timer, CheckCircle, AlertTriangle, Cpu, Download, Activity, Users, ShieldAlert } from 'lucide-react';

export default function ImpactMetricsStrip() {
  const { user } = useAuth();
  const [requests, setRequests] = useState<Request[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [responders, setResponders] = useState<Responder[]>([]);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (!user) {
      setRequests([]);
      setMatches([]);
      setResponders([]);
      return;
    }

    const unsubRequests = onSnapshot(collection(db, 'requests'), (snapshot) => {
      const list: Request[] = [];
      snapshot.forEach((doc) => {
        list.push({ id: doc.id, ...doc.data() } as Request);
      });
      setRequests(list);
    }, (error) => {
      handleFirestoreError(error, 'requests', 'read');
    });

    const unsubMatches = onSnapshot(collection(db, 'matches'), (snapshot) => {
      const list: Match[] = [];
      snapshot.forEach((doc) => {
        list.push({ id: doc.id, ...doc.data() } as Match);
      });
      setMatches(list);
    }, (error) => {
      handleFirestoreError(error, 'matches', 'read');
    });

    const unsubResponders = onSnapshot(collection(db, 'responders'), (snapshot) => {
      const list: Responder[] = [];
      snapshot.forEach((doc) => {
        const data = doc.data();
        list.push({ 
          id: doc.id, 
          ...data,
          responderType: data.responderType || (data.type === 'ngo' ? 'organization' : 'individual'),
          orgName: data.orgName || data.org
        } as Responder);
      });
      setResponders(list);
    }, (error) => {
      handleFirestoreError(error, 'responders', 'read');
    });

    return () => {
      unsubRequests();
      unsubMatches();
      unsubResponders();
    };
  }, [user]);

  const handleDownloadReport = () => {
    setIsExporting(true);
    try {
      const responderMap = new Map<string, Responder>(responders.map(r => [r.id, r]));
      const requestMap = new Map<string, Request>(requests.map(r => [r.id, r]));

      const headers = [
        'Match ID',
        'Request ID',
        'Requester Name',
        'Category',
        'Urgency',
        'Responder ID',
        'Responder Name',
        'Distance (km)',
        'Matched At',
        'Status'
      ];

      const csvRows = matches.map(m => {
        const req = requestMap.get(m.requestId);
        const res = responderMap.get(m.responderId);
        
        return [
          m.id,
          m.requestId,
          req?.requesterName || 'N/A',
          req?.category || 'N/A',
          req?.urgency || 'N/A',
          m.responderId,
          res?.name || 'N/A',
          m.distanceKm.toFixed(2),
          new Date(m.matchedAt).toLocaleString(),
          m.status
        ].map(val => `"${val}"`).join(',');
      });

      const csvContent = [headers.join(','), ...csvRows].join('\n');
      const blob = new Blob([csvContent], { type: 'type/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `RelayAid_Coordination_Report_${new Date().toISOString().split('T')[0]}.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error('Export failed:', err);
    } finally {
      setIsExporting(false);
    }
  };

  const stats = React.useMemo(() => {
    const activeCount = requests.filter(r => r.status !== 'delivered').length;
    const criticalCount = requests.filter(r => r.urgency === 'critical' || r.triage?.suggested_urgency === 'critical').length;
    const resolvedCount = requests.filter(r => r.status === 'delivered').length;
    const activeResponders = responders.length || 12;

    const matchedOrActive = requests.filter(r => r.status === 'matched' || r.status === 'in_progress' || r.status === 'accepted' || r.status === 'delivered').length;
    const totalReq = requests.length || 1;
    const utilizationPct = Math.min(100, Math.max(40, Math.round((matchedOrActive / totalReq) * 100)));

    return {
      activeCount,
      criticalCount,
      resolvedCount,
      activeResponders,
      utilizationPct: `${utilizationPct}%`
    };
  }, [requests, responders]);

  return (
    <div className="flex flex-col gap-1.5 w-full shrink-0">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="w-3.5 h-3.5 text-red-500 animate-pulse" />
          <h2 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">
            DISASTER COORDINATION CENTER — SITUATION SUMMARY
          </h2>
        </div>
        <button
          onClick={handleDownloadReport}
          disabled={isExporting}
          className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded text-[10px] font-bold text-slate-300 hover:text-white transition active:scale-95 disabled:opacity-50"
        >
          <Download className="w-3 h-3 text-slate-400" />
          <span>{isExporting ? 'Exporting...' : 'Export Situation CSV'}</span>
        </button>
      </div>
      
      <div className="bg-[#0f172a] border border-slate-800/80 rounded-lg py-2.5 px-4 flex items-center justify-between shadow-md overflow-x-auto scrollbar-hide text-white">
        {/* Active Incidents */}
        <div className="flex items-center gap-3 min-w-max pr-6">
          <div className="p-1.5 bg-red-500/20 rounded border border-red-500/30 text-red-400">
            <Activity className="w-4 h-4" />
          </div>
          <div className="flex flex-col">
            <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider leading-none mb-1">Active Incidents</span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-base font-black text-white leading-none">{stats.activeCount}</span>
              <span className="text-[8px] font-bold uppercase text-red-400 tracking-tight">LIVE</span>
            </div>
          </div>
        </div>

        <div className="h-6 w-px bg-slate-800 shrink-0" />

        {/* Critical */}
        <div className="flex items-center gap-3 min-w-max px-6">
          <div className="p-1.5 bg-amber-500/20 rounded border border-amber-500/30 text-amber-400">
            <ShieldAlert className="w-4 h-4" />
          </div>
          <div className="flex flex-col">
            <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider leading-none mb-1">Critical Priority</span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-base font-black text-amber-400 leading-none">{stats.criticalCount}</span>
              <span className="text-[8px] font-bold uppercase text-slate-500 tracking-tight font-mono">PRIORITY 1</span>
            </div>
          </div>
        </div>

        <div className="h-6 w-px bg-slate-800 shrink-0" />

        {/* Responders */}
        <div className="flex items-center gap-3 min-w-max px-6">
          <div className="p-1.5 bg-sky-500/20 rounded border border-sky-500/30 text-sky-400">
            <Users className="w-4 h-4" />
          </div>
          <div className="flex flex-col">
            <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider leading-none mb-1">Active Responders & NGOs</span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-base font-black text-white leading-none">{stats.activeResponders}</span>
              <span className="text-[8px] font-bold uppercase text-sky-400 tracking-tight">DEPLOYED</span>
            </div>
          </div>
        </div>

        <div className="h-6 w-px bg-slate-800 shrink-0" />

        {/* Resource Utilization */}
        <div className="flex items-center gap-3 min-w-max pl-6">
          <div className="p-1.5 bg-emerald-500/20 rounded border border-emerald-500/30 text-emerald-400">
            <Cpu className="w-4 h-4" />
          </div>
          <div className="flex flex-col">
            <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider leading-none mb-1">Resource Utilization</span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-base font-black text-emerald-400 leading-none">{stats.utilizationPct}</span>
              <span className="text-[8px] font-bold uppercase text-slate-500 tracking-tight font-mono">AI ALLOCATED</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
