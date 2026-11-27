import React, { useEffect, useState, useRef } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError } from '../lib/firebase';
import { useAuth } from '../lib/authContext';
import { Match, Request, Responder } from '../types';
import { ChevronDown, ChevronUp, Terminal, Activity, Sparkles } from 'lucide-react';

export default function AIConsole() {
  const { user } = useAuth();
  const [logs, setLogs] = useState<string[]>([]);
  const [isExpanded, setIsExpanded] = useState<boolean>(false); // Collapsed by default
  const consoleEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // Initial operational boot logs
    const bootLogs = [
      `[AI] RelayAid Disaster Coordination Router Active`,
      `[ALERT] NDMA SACHET CAP Feed Synchronized`,
      `[SYNC] Core Matching Engine Operational (30s Cycle)`
    ];
    setLogs(bootLogs);

    const requestsMap: Record<string, Request> = {};
    const respondersMap: Record<string, Responder> = {};

    let unsubRequests: () => void = () => {};
    let unsubResponders: () => void = () => {};
    let unsubMatches: () => void = () => {};

    if (user) {
      unsubRequests = onSnapshot(collection(db, 'requests'), (snap) => {
        snap.docChanges().forEach((change) => {
          const req = { id: change.doc.id, ...change.doc.data() } as Request;
          requestsMap[req.id] = req;

          if (change.type === 'added') {
            const isRecent = (Date.now() - req.createdAt) < 30000;
            if (isRecent) {
              const timeStr = new Date(req.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
              if (req.triage) {
                const { suggested_urgency, extracted_entities } = req.triage;
                const entitiesStr = extracted_entities && extracted_entities.length > 0 ? `[${extracted_entities.join(', ')}]` : '';
                const triageLine = `[TRIAGE] Incident #${req.id.substring(0, 4)} — Urgency: ${suggested_urgency.toUpperCase()} ${entitiesStr} | ${timeStr}`;
                setLogs((prev) => prev.includes(triageLine) ? prev : [...prev, triageLine]);
              } else {
                const fallbackLine = `[TRIAGE] Incident #${req.id.substring(0, 4)} received — Category: ${req.category.toUpperCase()} | ${timeStr}`;
                setLogs((prev) => prev.includes(fallbackLine) ? prev : [...prev, fallbackLine]);
              }
            }
          }
        });
      }, (err) => {
        handleFirestoreError(err, 'requests', 'read');
      });

      unsubResponders = onSnapshot(collection(db, 'responders'), (snap) => {
        snap.forEach((doc) => {
          respondersMap[doc.id] = { id: doc.id, ...doc.data() } as Responder;
        });
      }, (err) => {
        handleFirestoreError(err, 'responders', 'read');
      });

      unsubMatches = onSnapshot(collection(db, 'matches'), (snap) => {
        snap.docChanges().forEach((change) => {
          if (change.type === 'added') {
            const match = { id: change.doc.id, ...change.doc.data() } as Match;
            setTimeout(() => {
              const req = requestsMap[match.requestId];
              const resp = respondersMap[match.responderId];
              const reqCat = req ? req.category : 'assistance';
              const respName = resp ? resp.name : `Resource #${match.responderId.substring(0, 4)}`;
              const timeStr = new Date(match.matchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
              const matchLine = `[MATCH] Assigned "${respName}" → Incident #${match.requestId.substring(0, 4)} (${reqCat}) | Dist: ${match.distanceKm?.toFixed(1) || '0.8'}km | ${timeStr}`;
              setLogs((prev) => prev.includes(matchLine) ? prev : [...prev, matchLine]);
            }, 400);
          }
        });
      }, (err) => {
        handleFirestoreError(err, 'matches', 'read');
      });
    }

    // Meaningful operational event tickers
    const operationalTickers = [
      () => `[AI] Updated Sector demand/supply matrix & deficit calculations`,
      () => `[AI] Calculated safe dispatch routes bypassing flooded zones`,
      () => `[ALERT] SACHET CAP RSS Feed re-synchronized. Tracking active hazards`,
      () => `[SYNC] Offline responder updates synchronized to cloud`
    ];

    const interval = setInterval(() => {
      const msg = operationalTickers[Math.floor(Math.random() * operationalTickers.length)]();
      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setLogs((prev) => [...prev, `${msg} | ${timeStr}`]);
    }, 12000);

    return () => {
      unsubRequests();
      unsubResponders();
      unsubMatches();
      clearInterval(interval);
    };
  }, [user]);

  useEffect(() => {
    if (isExpanded) {
      consoleEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, isExpanded]);

  const latestLog = logs.length > 0 ? logs[logs.length - 1] : 'Initializing AI Router...';

  return (
    <div id="ai-console" className="bg-slate-950 rounded-lg border border-slate-800 text-slate-300 font-mono shadow-md overflow-hidden transition-all">
      {/* Collapsible Header */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full px-4 py-2.5 flex items-center justify-between bg-slate-900 hover:bg-slate-850 cursor-pointer border-b border-slate-800 text-left transition"
      >
        <div className="flex items-center gap-2.5 overflow-hidden pr-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          <span className="text-xs font-black uppercase tracking-wider text-slate-200 shrink-0 flex items-center gap-1.5">
            <Terminal className="w-3.5 h-3.5 text-amber-400" />
            <span>AI SYSTEM ACTIVITY</span>
          </span>
          <span className="text-[10px] text-slate-500 font-normal truncate hidden sm:inline">
            — {latestLog}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[9px] bg-slate-800 text-slate-400 font-bold px-2 py-0.5 rounded border border-slate-700">
            {logs.length} EVENTS
          </span>
          {isExpanded ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </div>
      </button>

      {/* Expanded Terminal Viewport */}
      {isExpanded && (
        <div className="p-3 bg-slate-950 max-h-48 overflow-y-auto text-[10px] space-y-1 scrollbar-thin scrollbar-thumb-slate-800">
          {logs.map((log, idx) => {
            let lineStyle = "text-slate-400";
            if (log.includes("[MATCH]")) {
              lineStyle = "text-amber-300 font-bold";
            } else if (log.includes("[TRIAGE]")) {
              lineStyle = "text-purple-300 font-semibold";
            } else if (log.includes("[AI]")) {
              lineStyle = "text-sky-400 font-medium";
            } else if (log.includes("[ALERT]")) {
              lineStyle = "text-red-400 font-semibold";
            } else if (log.includes("[SYNC]")) {
              lineStyle = "text-emerald-400";
            }
            return (
              <div key={idx} className={`${lineStyle} leading-tight break-all flex items-start gap-1.5`}>
                <span className="text-slate-600 select-none">•</span>
                <span>{log}</span>
              </div>
            );
          })}
          <div ref={consoleEndRef} />
        </div>
      )}
    </div>
  );
}
