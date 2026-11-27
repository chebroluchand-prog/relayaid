import React, { useState, useEffect } from 'react';
import { Sparkles, Activity, ShieldAlert, Volume2, VolumeX, RefreshCw, Layers, ArrowUpRight } from 'lucide-react';

export default function SituationBriefingBanner() {
  const [briefing, setBriefing] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const fetchBriefing = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/ai-situation-brief');
      const data = await res.json();
      if (data.success && data.briefing) {
        setBriefing(data.briefing);
      }
    } catch (err) {
      console.error('Failed to fetch AI situation briefing:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBriefing();
  }, []);

  const toggleSpeech = () => {
    if (!('speechSynthesis' in window) || !briefing) return;

    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    } else {
      const textToSpeak = `RelayAid Situation Briefing. Threat level: ${briefing.threatLevel}. ${briefing.executiveSummary}. Immediate actions: ${briefing.immediateActions ? briefing.immediateActions.join('. ') : ''}`;
      const utterance = new SpeechSynthesisUtterance(textToSpeak);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      setIsSpeaking(true);
      window.speechSynthesis.speak(utterance);
    }
  };

  if (loading && !briefing) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 text-slate-400 flex items-center justify-between text-xs animate-pulse my-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-400 animate-spin" />
          <span>Generating AI Situation Briefing with Gemini...</span>
        </div>
      </div>
    );
  }

  if (!briefing) return null;

  const threatColor = {
    LOW: 'bg-emerald-950 text-emerald-400 border-emerald-800',
    MEDIUM: 'bg-amber-950 text-amber-400 border-amber-800',
    HIGH: 'bg-orange-950 text-orange-400 border-orange-800',
    CRITICAL: 'bg-red-950 text-red-400 border-red-800 animate-pulse'
  }[briefing.threatLevel as 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'] || 'bg-amber-950 text-amber-400 border-amber-800';

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-white shadow-lg my-2 space-y-3">
      {/* Header Line */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-400">
            <Sparkles className="w-4 h-4 text-amber-400" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-100 flex items-center gap-2">
              <span>AI Situation Briefing</span>
              <span className={`text-[9px] px-2 py-0.5 rounded font-black border ${threatColor}`}>
                THREAT: {briefing.threatLevel}
              </span>
            </h3>
            <span className="text-[9px] text-slate-400 font-mono">Live command synthesis</span>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          {/* TTS Speech Button */}
          <button
            onClick={toggleSpeech}
            className={`px-2.5 py-1 rounded text-[10px] font-bold flex items-center gap-1.5 border transition ${
              isSpeaking
                ? 'bg-amber-500 text-slate-950 border-amber-400 font-extrabold animate-pulse'
                : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
            }`}
            title="Multilingual Voice Briefing (Speech Synthesis)"
          >
            {isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span>{isSpeaking ? 'Stop Audio' : 'Read Aloud'}</span>
          </button>

          <button
            onClick={fetchBriefing}
            disabled={loading}
            className="p-1 rounded bg-slate-800 text-slate-400 hover:text-white border border-slate-700 transition"
            title="Re-synthesize Situation Briefing"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Summary Content */}
      <p className="text-xs text-slate-200 font-medium leading-relaxed italic bg-slate-950 p-3 rounded border border-slate-800/80">
        "{briefing.executiveSummary}"
      </p>

      {/* Bottlenecks and Action Items Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        {/* Critical Bottlenecks */}
        {briefing.criticalBottlenecks && briefing.criticalBottlenecks.length > 0 && (
          <div className="bg-slate-950/80 p-3 rounded border border-slate-800/80 space-y-1.5">
            <span className="text-[10px] font-extrabold uppercase text-red-400 tracking-wider block flex items-center gap-1">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Operational Bottlenecks ({briefing.criticalBottlenecks.length})</span>
            </span>
            <ul className="space-y-1 text-[11px] text-slate-300">
              {briefing.criticalBottlenecks.map((item: string, idx: number) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <span className="text-red-400 font-bold">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Immediate Strategic Actions */}
        {briefing.immediateActions && briefing.immediateActions.length > 0 && (
          <div className="bg-slate-950/80 p-3 rounded border border-slate-800/80 space-y-1.5">
            <span className="text-[10px] font-extrabold uppercase text-amber-400 tracking-wider block flex items-center gap-1">
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Immediate Directives</span>
            </span>
            <ul className="space-y-1 text-[11px] text-slate-300">
              {briefing.immediateActions.map((item: string, idx: number) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <span className="text-amber-400 font-bold">✓</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
