import React, { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, useLocation } from 'react-router-dom';
import { collection, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError } from './lib/firebase';
import { AuthProvider, useAuth } from './lib/authContext';
import RequestIntake from './components/RequestIntake';
import TrackRequests from './components/TrackRequests';
import CommandCenterMap from './components/CommandCenterMap';
import LiveQueue from './components/LiveQueue';
import AIConsole from './components/AIConsole';
import ResponderView from './components/ResponderView';
import ImpactMetricsStrip from './components/ImpactMetricsStrip';
import SituationBriefingBanner from './components/SituationBriefingBanner';
import { OfficialAlert } from './types';
import { getActiveAlerts } from './lib/alertUtils';

function AppContent({ isDisasterMode, activeHeadline }: { isDisasterMode: boolean; activeHeadline: string | null }) {
  const location = useLocation();
  const isIntakeActive = location.pathname === '/';
  const isCommandActive = location.pathname === '/command';
  const { user, role, signIn, logout, changeRole, loading } = useAuth();

  return (
    <div className="bg-slate-50 text-slate-900 font-sans h-screen w-full flex flex-col overflow-hidden">
      <header className="h-16 bg-[#0f172a] border-b border-slate-800 px-6 flex items-center justify-between shrink-0 text-white">
        <Link to="/" className="flex items-center gap-3 hover:opacity-80 transition-opacity group">
          <div className="w-8 h-8 rounded bg-slate-800 text-slate-200 flex items-center justify-center shrink-0 group-hover:bg-slate-700 transition-colors">
            <svg className="w-5 h-5 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <div>
            <h1 className="font-black text-lg leading-none tracking-tight">
              RELAY<span className="text-red-500">AID</span>
            </h1>
            <p className="text-[9px] uppercase tracking-wider font-semibold text-slate-400 mt-0.5">
              Disaster Coordination Center
            </p>
          </div>
        </Link>

        {/* Disaster Mode Active Status Badge */}
        {isDisasterMode ? (
          <div className="flex items-center gap-2 bg-red-600 border border-red-500 px-3 py-1.5 rounded-md text-xs font-bold text-white shadow-sm animate-pulse">
            <span className="w-2 h-2 rounded-full bg-white shrink-0 animate-ping" />
            <span>DISASTER ACTIVE: {activeHeadline || 'Hazard Detected'}</span>
          </div>
        ) : (
          <div className="hidden md:flex items-center gap-2 bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-md text-xs font-semibold text-slate-400">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            <span>SYSTEM NOMINAL</span>
          </div>
        )}

        <div className="flex items-center gap-4">
          <nav className="flex gap-2">
            <Link
              to="/"
              className={`text-xs font-semibold px-3 py-1.5 rounded-md transition-colors duration-150 ${
                isIntakeActive
                  ? 'bg-slate-800 text-white border border-slate-700 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
              }`}
            >
              Intake
            </Link>
            <Link
              to="/command"
              className={`text-xs font-semibold px-3 py-1.5 rounded-md transition-colors duration-150 ${
                isCommandActive
                  ? 'bg-slate-800 text-white border border-slate-700 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
              }`}
            >
              Coordination Center
            </Link>
            <Link
              to="/responder"
              className={`text-xs font-semibold px-3 py-1.5 rounded-md transition-colors duration-150 ${
                location.pathname === '/responder'
                  ? 'bg-slate-800 text-white border border-slate-700 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
              }`}
            >
              Responder Portal
            </Link>
            <Link
              to="/track"
              className={`text-xs font-semibold px-3 py-1.5 rounded-md transition-colors duration-150 ${
                location.pathname === '/track'
                  ? 'bg-slate-800 text-white border border-slate-700 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
              }`}
            >
              Track My Requests
            </Link>
          </nav>

          {/* Authentication and Role Selector */}
          {!loading && (
            <div className="border-l border-slate-800 pl-4 h-8 flex items-center">
              {user ? (
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2 bg-slate-800 border border-slate-700 rounded-md px-2.5 py-1">
                    {user.photoURL ? (
                      <img src={user.photoURL} alt={user.displayName || ''} referrerPolicy="no-referrer" className="w-5 h-5 rounded-full" />
                    ) : (
                      <div className="w-5 h-5 rounded-full bg-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-300">
                        {(user.displayName || 'U')[0].toUpperCase()}
                      </div>
                    )}
                    <div className="hidden lg:flex flex-col text-left mr-1">
                      <span className="text-[10px] font-semibold text-slate-200 leading-none">{user.displayName}</span>
                      <span className="text-[8px] text-slate-400 mt-0.5 leading-none font-medium capitalize">{role}</span>
                    </div>
                    
                    <select
                      value={role || 'citizen'}
                      onChange={(e) => changeRole(e.target.value as any)}
                      className="bg-transparent text-[11px] font-bold text-slate-300 border-none outline-none pl-1 cursor-pointer hover:text-white"
                    >
                      <option value="citizen" className="bg-slate-900 text-slate-300">Citizen</option>
                      <option value="responder" className="bg-slate-900 text-slate-300">Responder</option>
                      <option value="ops" className="bg-slate-900 text-slate-300">Ops</option>
                    </select>
                  </div>

                  <button
                    onClick={logout}
                    className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 hover:text-slate-200 transition-colors duration-150"
                  >
                    Logout
                  </button>
                </div>
              ) : (
                <button
                  onClick={signIn}
                  className="text-xs font-bold px-3 py-1.5 rounded-md bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 hover:text-white transition-colors duration-150 flex items-center gap-1.5"
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
                    <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                    <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                  </svg>
                  Sign In
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      <Routes>
        <Route path="/" element={<div className="p-4 overflow-y-auto"><RequestIntake /></div>} />
        <Route path="/track" element={<div className="p-4 overflow-y-auto"><TrackRequests /></div>} />
        <Route path="/command" element={
          <main className="flex-grow flex flex-col gap-3 p-4 overflow-y-auto bg-slate-950">
            <ImpactMetricsStrip />
            <SituationBriefingBanner />
            
            {/* Main Content Layout: Map (~67-70% width) + Alert Panel (~30-33% width) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-[580px]">
              <div className="lg:col-span-8 flex flex-col min-h-[520px]">
                <CommandCenterMap />
              </div>
              <div className="lg:col-span-4 flex flex-col min-h-[520px]">
                <LiveQueue />
              </div>
            </div>

            {/* Collapsed System Activity Console at bottom */}
            <div className="shrink-0 pt-1">
              <AIConsole />
            </div>
          </main>
        } />
        <Route path="/responder" element={<div className="flex-grow overflow-y-auto"><ResponderView /></div>} />
      </Routes>
    </div>
  );
}

export default function App() {
  const [rawAlerts, setRawAlerts] = useState<OfficialAlert[]>([]);
  const [isDisasterMode, setIsDisasterMode] = useState(false);
  const [activeHeadline, setActiveHeadline] = useState<string | null>(null);

  const reevaluateAlerts = (alertsList: OfficialAlert[]) => {
    const active = getActiveAlerts(alertsList);
    if (active.length > 0) {
      setIsDisasterMode(true);
      const latest = [...active].sort((a, b) => {
        const timeA = a.sent ? new Date(a.sent).getTime() : 0;
        const timeB = b.sent ? new Date(b.sent).getTime() : 0;
        return timeB - timeA;
      })[0];
      setActiveHeadline(latest.headline || latest.event);
    } else {
      setIsDisasterMode(false);
      setActiveHeadline(null);
    }
  };

  useEffect(() => {
    const fetchAlerts = async () => {
      try {
        const res = await fetch('/api/admin/list-alerts');
        const data = await res.json();
        if (data.success && data.alerts) {
          setRawAlerts(data.alerts);
          reevaluateAlerts(data.alerts);
        }
      } catch (err) {
        console.error("Failed to fetch alerts", err);
      }
    };
    
    fetchAlerts();
    const intervalId = setInterval(fetchAlerts, 30000); // refresh every 30s

    return () => clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (rawAlerts.length === 0) return;

    const intervalId = setInterval(() => {
      reevaluateAlerts(rawAlerts);
    }, 30000);

    const timeoutIds: NodeJS.Timeout[] = [];
    const now = Date.now();

    rawAlerts.forEach((alert) => {
      if (alert.inServiceArea && alert.expires && alert.status !== "archived") {
        const expiresTime = new Date(alert.expires).getTime();
        const delay = expiresTime - now;
        if (delay > 0) {
          const tId = setTimeout(() => {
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

  return (
    <Router>
      <AuthProvider>
        <AppContent isDisasterMode={isDisasterMode} activeHeadline={activeHeadline} />
      </AuthProvider>
    </Router>
  );
}
