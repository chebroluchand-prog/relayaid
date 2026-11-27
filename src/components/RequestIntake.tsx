import React, { useState, useEffect, useRef } from 'react';
import { db, auth, handleFirestoreError } from '../lib/firebase';
import { useAuth } from '../lib/authContext';
import { signInAnonymously } from 'firebase/auth';
import { collection, addDoc, query, where, getDocs } from 'firebase/firestore';
import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet';
import RequestTracking from './RequestTracking';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Navigation, Send, AlertTriangle, Shield, Check, Utensils, Pill, LifeBuoy, Home, Package, Lock, Unlock, RefreshCw, WifiOff, Camera, Sparkles, Loader2, ShieldAlert, Layers, Mic, MicOff, CopyCheck, AlertCircle, Users, Clock, Flame, Compass } from 'lucide-react';

// Custom Pin Icon for Intake Map Selection
const intakePinIcon = L.divIcon({
  className: 'custom-intake-pin',
  html: `<div style="
    background-color: #0f172a;
    width: 28px;
    height: 28px;
    border-radius: 50% 50% 50% 0;
    transform: rotate(-45deg);
    border: 2px solid white;
    box-shadow: 0 3px 6px rgba(0,0,0,0.3);
    display: flex;
    align-items: center;
    justify-content: center;
  ">
    <div style="background-color: white; width: 8px; height: 8px; border-radius: 50%; transform: rotate(45deg);"></div>
  </div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 28],
});

// Helper component to programmatically pan/fly the map view
function MapController({ center }: { center: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, map.getZoom(), { animate: true });
  }, [center, map]);
  return null;
}

// Map Click Listener to update selected coordinates
function MapClickHandler({ onClick }: { onClick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onClick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}



export default function RequestIntake() {
  const { user, loading: authLoading } = useAuth();

  // Silent anonymous authentication for citizens/requesters
  useEffect(() => {
    if (authLoading) return; // Wait for initial auth check to complete

    const performSilentAuth = async () => {
      if (!user) {
        try {
          console.log('[Silent Auth] No active session found. Attempting silent anonymous sign-in...');
          await signInAnonymously(auth);
          console.log('[Silent Auth] Anonymous authentication successful.');
        } catch (error: any) {
          if (error.code === 'auth/admin-restricted-operation') {
            console.warn('[Silent Auth] Anonymous authentication is disabled in Firebase Console. Requests will be saved offline until a user signs in.');
          } else {
            console.error('[Silent Auth] Silent anonymous auth failed on mount:', error);
          }
        }
      }
    };

    performSilentAuth();
  }, [user, authLoading]);
  const [category, setCategory] = useState<'food' | 'medicine' | 'rescue' | 'shelter' | 'other' | null>(null);
  const [urgency, setUrgency] = useState<'low' | 'medium' | 'high' | 'critical' | null>(null);
  const [description, setDescription] = useState('');
  const [requesterName, setRequesterName] = useState('');
  const [requesterPhone, setRequesterPhone] = useState('');
  
  // Location States
  const [lat, setLat] = useState<number>(17.3850); // Default Hyderabad
  const [lng, setLng] = useState<number>(78.4867);
  const [landmark, setLandmark] = useState('');
  const [mapCenter, setMapCenter] = useState<[number, number]>([17.3850, 78.4867]);
  const [detecting, setDetecting] = useState(false);
  
  // Manual Coordinate Edit Toggle
  const [editCoordinatesManually, setEditCoordinatesManually] = useState(false);

  // Separate validation and status states
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [urgencyError, setUrgencyError] = useState<string | null>(null);
  
  const [locationStatus, setLocationStatus] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [formStatus, setFormStatus] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedRequestId, setSubmittedRequestId] = useState<string | null>(null);

  // Offline queue state
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);

  // Triage state
  const [showTriageConfirm, setShowTriageConfirm] = useState(false);
  const [triageData, setTriageData] = useState<{
    suggested_category: 'food_aid' | 'medicine' | 'rescue' | 'shelter' | 'other';
    suggested_urgency: 'low' | 'medium' | 'high' | 'critical';
    extracted_entities: string[];
    vulnerability_flags: string[];
    reasoning: string;
  } | null>(null);
  const [pendingPayload, setPendingPayload] = useState<any>(null);

  // Category sub-fields state
  const [subMedicineName, setSubMedicineName] = useState('');
  const [subMedicineDosage, setSubMedicineDosage] = useState('');
  const [subMedicineQty, setSubMedicineQty] = useState('');

  const [subFoodType, setSubFoodType] = useState('');
  const [subFoodPeople, setSubFoodPeople] = useState('');

  const [subRescuePeople, setSubRescuePeople] = useState('');
  const [subRescueConditions, setSubRescueConditions] = useState('');

  const [subShelterPeople, setSubShelterPeople] = useState('');
  const [subShelterDuration, setSubShelterDuration] = useState('');

  const [subOtherType, setSubOtherType] = useState('');
  const [personnelRequired, setPersonnelRequired] = useState(1);

  // Multimodal Image Intake state
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [isAnalyzingImage, setIsAnalyzingImage] = useState(false);
  const [imageAnalysis, setImageAnalysis] = useState<any>(null);

  // Multilingual Voice Intake state
  const [isListening, setIsListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState('hi-IN'); // Hindi default for NDMA/Sachet
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [interimTranscript, setInterimTranscript] = useState<string>('');
  const [isPolishing, setIsPolishing] = useState(false);
  const [polishSuccess, setPolishSuccess] = useState(false);
  const recognitionRef = useRef<any>(null);

  // Duplicate Incident state
  const [duplicateWarning, setDuplicateWarning] = useState<any>(null);
  const [checkingDuplicate, setCheckingDuplicate] = useState(false);

  // Advanced Triage States
  const [totalAffected, setTotalAffected] = useState<number>(1);
  const [childrenAffected, setChildrenAffected] = useState<number>(0);
  const [elderlyAffected, setElderlyAffected] = useState<number>(0);
  const [disabledAffected, setDisabledAffected] = useState<number>(0);

  const [currentSituation, setCurrentSituation] = useState<string>('safe_but_need_assistance');
  const [selectedHazards, setSelectedHazards] = useState<string[]>([]);
  const [bestAccess, setBestAccess] = useState<string>('road_accessible');
  const [situationStarted, setSituationStarted] = useState<string>('under_1h');

  const [isAnalyzingAdvanced, setIsAnalyzingAdvanced] = useState<boolean>(false);
  const [advancedTriageResult, setAdvancedTriageResult] = useState<any>(null);
  const [useAIPriority, setUseAIPriority] = useState<boolean>(true);

  const runAdvancedTriage = async (overrideImage?: string) => {
    setIsAnalyzingAdvanced(true);
    setFormStatus(null);
    try {
      const activeImage = overrideImage || selectedImage || undefined;
      const res = await fetch('/api/advanced-triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          details: description,
          category,
          urgency,
          peopleAffected: {
            total: totalAffected,
            children: childrenAffected,
            elderly: elderlyAffected,
            disabled: disabledAffected
          },
          currentSituation,
          hazards: selectedHazards,
          bestAccess,
          startedTime: situationStarted,
          imageBase64: activeImage
        })
      });

      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const data = await res.json();
      setAdvancedTriageResult(data);
      
      // If useAIPriority is true, auto-update the category/urgency selectors!
      if (useAIPriority) {
        if (data.suggested_urgency) {
          setUrgency(data.suggested_urgency);
        }
        if (data.suggested_category) {
          const mappedCat = data.suggested_category === 'food_aid' ? 'food' : data.suggested_category;
          setCategory(mappedCat);
        }
      }
    } catch (err: any) {
      console.error('Advanced triage error:', err);
      setFormStatus({ type: 'error', text: `Failed to generate AI recommendations: ${err.message}` });
    } finally {
      setIsAnalyzingAdvanced(false);
    }
  };

  const toggleVoiceRecording = () => {
    setVoiceError(null);
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceError('Web Speech API is not supported in this browser. You can type or use sample voice dictation chips below.');
      return;
    }

    if (isListening) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (e) {
          console.warn('Error stopping speech recognition:', e);
        }
      }
      setIsListening(false);
      setInterimTranscript('');
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognitionRef.current = recognition;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = voiceLang;

      recognition.onstart = () => {
        setIsListening(true);
        setVoiceError(null);
        setInterimTranscript('Listening for spoken disaster details...');
      };

      recognition.onresult = (event: any) => {
        let finalChunk = '';
        let interimChunk = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const trans = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalChunk += trans;
          } else {
            interimChunk += trans;
          }
        }

        if (finalChunk.trim()) {
          setDescription(prev => prev ? `${prev} ${finalChunk.trim()}` : finalChunk.trim());
          setInterimTranscript('');
        } else if (interimChunk) {
          setInterimTranscript(interimChunk);
        }
      };

      recognition.onerror = (err: any) => {
        console.error('Speech recognition error event:', err);
        let msg = 'Voice input error occurred.';
        if (err.error === 'not-allowed' || err.error === 'service-not-allowed') {
          msg = 'Microphone permission blocked or not permitted in this browser frame. Click lock icon in address bar to allow mic access, or click a dictation chip below.';
        } else if (err.error === 'no-speech') {
          msg = 'No speech detected. Please speak clearly into your microphone.';
        } else if (err.error === 'audio-capture') {
          msg = 'No working microphone device detected on this system.';
        } else if (err.error === 'network') {
          msg = 'Network connection issue connecting to speech recognition service.';
        }
        setVoiceError(msg);
        setIsListening(false);
        setInterimTranscript('');
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript('');
      };

      recognition.start();
    } catch (err: any) {
      console.error('Speech start error:', err);
      setVoiceError('Failed to initialize microphone. Please ensure microphone permissions are granted.');
      setIsListening(false);
      setInterimTranscript('');
    }
  };

  const handleSimulatedDictation = (presetText: string) => {
    setDescription(prev => prev ? `${prev} ${presetText}` : presetText);
    setVoiceError(null);
  };

  const polishVoiceTranscript = async () => {
    if (!description || !description.trim()) {
      setVoiceError('Please dictate or type some details first to polish with AI.');
      return;
    }
    setIsPolishing(true);
    setVoiceError(null);
    setPolishSuccess(false);

    try {
      const response = await fetch('/api/polish-voice', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          transcript: description,
          language: voiceLang
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const result = await response.json();
      if (result.polishedText) {
        setDescription(result.polishedText);
        setPolishSuccess(true);
        setTimeout(() => setPolishSuccess(false), 4000);
      } else {
        throw new Error('No polished text received from server');
      }
    } catch (err: any) {
      console.error('[AI VOICE POLISH FAILED]', err);
      setVoiceError('Failed to polish text with Gemini. Your raw transcript is preserved.');
    } finally {
      setIsPolishing(false);
    }
  };

  const checkDuplicateIncident = async () => {
    if (!description.trim() || checkingDuplicate) return;
    setCheckingDuplicate(true);
    try {
      const res = await fetch('/api/duplicate-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description, lat, lng })
      });
      const data = await res.json();
      if (data.isDuplicate) {
        setDuplicateWarning(data);
      } else {
        setDuplicateWarning(null);
      }
    } catch (err) {
      console.error('Duplicate check error:', err);
    } finally {
      setCheckingDuplicate(false);
    }
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64 = reader.result as string;
      setSelectedImage(base64);
      setIsAnalyzingImage(true);
      try {
        await runAdvancedTriage(base64);
      } catch (err) {
        console.error('Image analysis error:', err);
      } finally {
        setIsAnalyzingImage(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [isSyncing, setIsSyncing] = useState(false);

  // Update offline queue count
  const updateOfflineCount = () => {
    try {
      const queue = JSON.parse(localStorage.getItem('relayaid_offline_queue') || '[]');
      setOfflineQueueCount(queue.length);
    } catch (e) {
      console.error('Error reading offline queue:', e);
    }
  };

  useEffect(() => {
    updateOfflineCount();
    
    // Auto sync on mount if online
    if (navigator.onLine) {
      syncOfflineRequests();
    }

    const handleOnline = () => {
      setIsOnline(true);
      syncOfflineRequests();
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const queueOfflineRequest = (reqData: any) => {
    try {
      const queue = JSON.parse(localStorage.getItem('relayaid_offline_queue') || '[]');
      queue.push(reqData);
      localStorage.setItem('relayaid_offline_queue', JSON.stringify(queue));
      updateOfflineCount();
    } catch (e) {
      console.error('Error queuing request offline:', e);
    }
  };

  const syncOfflineRequests = async () => {
    if (isSyncing) return;
    try {
      setIsSyncing(true);
      const queue = JSON.parse(localStorage.getItem('relayaid_offline_queue') || '[]');
      if (queue.length === 0) return;
      
      console.log(`[OFFLINE] Attempting to sync ${queue.length} offline requests...`);
      
      // Ensure authenticated first (optional, rules allow anonymous)
      let currentUser = auth.currentUser;
      if (!currentUser) {
        try {
          const cred = await signInAnonymously(auth);
          currentUser = cred.user;
        } catch (authErr) {
          console.warn('[OFFLINE SYNC] Silent auth failed before sync, proceeding anonymously:', authErr);
        }
      }

      const successfulIndexes: number[] = [];
      
      for (let i = 0; i < queue.length; i++) {
        const req = { ...queue[i] };
        // Ensure the requesterId matches the current authenticated user's UID to pass security rules if user exists
        if (!req.requesterId || req.requesterId === 'anonymous') {
          req.requesterId = currentUser ? currentUser.uid : 'anonymous';
        }
        try {
          await addDoc(collection(db, 'requests'), req);
          successfulIndexes.push(i);
        } catch (err: any) {
          console.error('Error syncing offline request:', err);
          try {
            handleFirestoreError(err, 'requests', 'create');
          } catch (e) {
            console.error(e);
          }
          break; // Stop and retry later if network went down again
        }
      }
      
      const remaining = queue.filter((_: any, idx: number) => !successfulIndexes.includes(idx));
      localStorage.setItem('relayaid_offline_queue', JSON.stringify(remaining));
      updateOfflineCount();
      
      if (successfulIndexes.length > 0) {
        setFormStatus({
          type: 'success',
          text: `Successfully synced ${successfulIndexes.length} request(s) queued offline.`
        });
      }
    } catch (e) {
      console.error('Error in syncOfflineRequests:', e);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleAutoDetect = () => {
    if (!navigator.geolocation) {
      setLocationStatus({ type: 'error', text: 'Geolocation is not supported by your browser.' });
      return;
    }

    setDetecting(true);
    setLocationStatus({ type: 'info', text: 'Requesting device coordinates...' });

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setLat(Number(latitude.toFixed(6)));
        setLng(Number(longitude.toFixed(6)));
        setMapCenter([latitude, longitude]);
        setDetecting(false);
        setLocationStatus({ type: 'success', text: 'Location auto-detected successfully.' });
      },
      (err) => {
        console.warn('Geolocation error:', err);
        setDetecting(false);
        setLocationStatus({
          type: 'error',
          text: 'Auto-detection blocked or unavailable. Please click on the map to pin your location.',
        });
      },
      { timeout: 8000 }
    );
  };

  const handlePhoneChange = (val: string) => {
    setRequesterPhone(val);
    const cleaned = val.replace(/\D/g, '');
    if (!val.trim()) {
      setPhoneError('Contact Phone is required.');
    } else if (cleaned.length !== 10) {
      setPhoneError('Contact phone must be exactly 10 digits (e.g. 9848022338).');
    } else {
      setPhoneError(null);
    }
  };

  const handleConfirmTriage = async (useAIUrgency: boolean) => {
    if (!pendingPayload || !triageData) return;
    
    const chosenUrgency = useAIUrgency ? triageData.suggested_urgency : pendingPayload.urgency;
    const finalPayload = {
      ...pendingPayload,
      urgency: chosenUrgency
    };
    
    await commitRequest(finalPayload);
  };

  const commitRequest = async (finalPayload: any) => {
    setIsSubmitting(true);
    setFormStatus({ type: 'info', text: 'Validating and broadcasting emergency request...' });
    try {
      // Duplicate prevention checks pending requests in same category
      const q = query(collection(db, 'requests'), where('status', '==', 'pending'), where('category', '==', finalPayload.category));
      const snapshot = await getDocs(q);
      
      let isDuplicate = false;
      snapshot.forEach(doc => {
        const data = doc.data();
        const dist = Math.sqrt(Math.pow(data.lat - finalPayload.lat, 2) + Math.pow(data.lng - finalPayload.lng, 2)) * 111;
        if (dist < 0.15) isDuplicate = true; // 150 meters threshold
      });
      
      if (isDuplicate) {
        setFormStatus({
          type: 'error',
          text: 'A pending request of this category is already registered nearby. Responders are tracking this area.',
        });
        setIsSubmitting(false);
        return;
      }
      
      try {
        const preparedPayload = { ...finalPayload };
        const activeUser = user || auth.currentUser;
        if (activeUser && (!preparedPayload.requesterId || preparedPayload.requesterId === 'anonymous')) {
          preparedPayload.requesterId = activeUser.uid;
        }
        const docRef = await addDoc(collection(db, 'requests'), preparedPayload);
        setSubmittedRequestId(docRef.id);
      } catch (err: any) {
        setFormStatus({ type: 'error', text: `Failed to submit request: ${err.message || 'Unknown error'}` });
        try {
          handleFirestoreError(err, 'requests', 'create');
        } catch (e) {
          console.error(e);
        }
        return;
      }
      
      setFormStatus({ type: 'success', text: 'Emergency request registered on Sachet live feed. Responders notified!' });
      
      // Reset descriptive and subfields
      setDescription('');
      setLandmark('');
      setSubMedicineName('');
      setSubMedicineDosage('');
      setSubMedicineQty('');
      setSubFoodType('');
      setSubFoodPeople('');
      setSubRescuePeople('');
      setSubRescueConditions('');
      setSubShelterPeople('');
      setSubShelterDuration('');
      setSubOtherType('');
      setPersonnelRequired(1);
      setTriageData(null);
      setPendingPayload(null);
      setShowTriageConfirm(false);
    } catch (err: any) {
      console.error('Error submitting request:', err);
      // Determine if it's a genuine network error. Be careful about swallowing permission errors.
      const errMsg = err.message?.toLowerCase() || '';
      const isGenuineNetworkError = errMsg.includes('network') || errMsg.includes('offline') || errMsg.includes('failed to fetch');
      const isPermissionDenied = errMsg.includes('permission-denied') || errMsg.includes('missing or insufficient permissions');
      
      if (!isPermissionDenied && (isGenuineNetworkError || !isOnline)) {
        queueOfflineRequest(finalPayload);
        setFormStatus({
          type: 'warning',
          text: `Saved offline (Error: ${err.message || 'Network disconnected'}). Request queued and will broadcast when connection returns.`
        });
        setDescription('');
        setLandmark('');
        setSubMedicineName('');
        setSubMedicineDosage('');
        setSubMedicineQty('');
        setSubFoodType('');
        setSubFoodPeople('');
        setSubRescuePeople('');
        setSubRescueConditions('');
        setSubShelterPeople('');
        setSubShelterDuration('');
        setSubOtherType('');
        setPersonnelRequired(1);
        setTriageData(null);
        setPendingPayload(null);
        setShowTriageConfirm(false);
      } else {
        setFormStatus({ type: 'error', text: `Submission failed: ${err.message || err}` });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormStatus(null);
    setShowTriageConfirm(false);
    setTriageData(null);
    setPendingPayload(null);

    // Ensure silent auth is performed or retried inline
    let activeUser = user || auth.currentUser;
    if (!activeUser && navigator.onLine) {
      try {
        console.log('[Silent Auth Submission] No session during submit. Attempting quick anonymous sign-in...');
        const credentials = await signInAnonymously(auth);
        activeUser = credentials.user;
      } catch (authErr) {
        console.error('[Silent Auth Submission] Fallback anonymous sign-in failed:', authErr);
      }
    }
    
    let hasError = false;
    const missingFields: string[] = [];

    // Field-level validations
    if (!category) {
      setCategoryError('Please select an emergency assistance category.');
      hasError = true;
      missingFields.push('Category');
    } else {
      setCategoryError(null);
    }

    if (!urgency) {
      setUrgencyError('Please select urgency level.');
      hasError = true;
      missingFields.push('Urgency');
    } else {
      setUrgencyError(null);
    }

    if (!requesterName.trim()) {
      setNameError('Requester Name is required.');
      hasError = true;
      missingFields.push('Name');
    } else {
      setNameError(null);
    }

    const cleanedPhone = requesterPhone.replace(/\D/g, '');
    if (!requesterPhone.trim()) {
      setPhoneError('Contact Phone is required.');
      hasError = true;
      missingFields.push('Phone');
    } else if (cleanedPhone.length !== 10) {
      setPhoneError('Contact phone must be exactly 10 digits.');
      hasError = true;
      missingFields.push('Phone (10-digits)');
    } else {
      setPhoneError(null);
    }

    if (hasError) {
      setFormStatus({ type: 'error', text: `Please fill missing fields: ${missingFields.join(', ')}` });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // Build structured details if filled
    let compiledDescription = description.trim();
    if (category === 'medicine') {
      const parts = [];
      if (subMedicineName.trim()) parts.push(`Medicine: ${subMedicineName.trim()}`);
      if (subMedicineDosage.trim()) parts.push(`Dosage: ${subMedicineDosage.trim()}`);
      if (subMedicineQty.trim()) parts.push(`Qty: ${subMedicineQty.trim()}`);
      if (parts.length > 0) {
        const subStr = `[Medicine Details] ${parts.join(', ')}`;
        compiledDescription = compiledDescription ? `${subStr}\n${compiledDescription}` : subStr;
      }
    } else if (category === 'food') {
      const parts = [];
      if (subFoodType.trim()) parts.push(`Type: ${subFoodType.trim()}`);
      if (subFoodPeople.trim()) parts.push(`People Count: ${subFoodPeople.trim()}`);
      if (parts.length > 0) {
        const subStr = `[Food Details] ${parts.join(', ')}`;
        compiledDescription = compiledDescription ? `${subStr}\n${compiledDescription}` : subStr;
      }
    } else if (category === 'rescue') {
      const parts = [];
      if (subRescuePeople.trim()) parts.push(`People Trapped: ${subRescuePeople.trim()}`);
      if (subRescueConditions.trim()) parts.push(`Conditions: ${subRescueConditions.trim()}`);
      if (parts.length > 0) {
        const subStr = `[Rescue Details] ${parts.join(', ')}`;
        compiledDescription = compiledDescription ? `${subStr}\n${compiledDescription}` : subStr;
      }
    } else if (category === 'shelter') {
      const parts = [];
      if (subShelterPeople.trim()) parts.push(`People Count: ${subShelterPeople.trim()}`);
      if (subShelterDuration.trim()) parts.push(`Duration: ${subShelterDuration.trim()}`);
      if (parts.length > 0) {
        const subStr = `[Shelter Details] ${parts.join(', ')}`;
        compiledDescription = compiledDescription ? `${subStr}\n${compiledDescription}` : subStr;
      }
    } else if (category === 'other') {
      if (subOtherType.trim()) {
        const subStr = `[Other Need Category] ${subOtherType.trim()}`;
        compiledDescription = compiledDescription ? `${subStr}\n${compiledDescription}` : subStr;
      }
    }

    const payload = {
      category,
      urgency,
      description: landmark.trim() ? `${compiledDescription} (Landmark: ${landmark})` : compiledDescription,
      lat,
      lng,
      status: 'pending',
      requesterName: requesterName.trim(),
      requesterPhone: requesterPhone.trim(),
      requesterId: activeUser ? activeUser.uid : 'anonymous',
      personnelRequired: Number(personnelRequired) || 1,
      createdAt: Date.now(),
      ...(selectedImage ? { incidentPhotoUrl: selectedImage } : {}),
      
      // Advanced triage fields
      peopleAffected: {
        total: totalAffected,
        children: childrenAffected,
        elderly: elderlyAffected,
        disabled: disabledAffected
      },
      currentSituation,
      hazards: selectedHazards,
      bestAccess,
      startedTime: situationStarted
    };

    // Always try to submit first, fallback if it actually fails.

    setIsSubmitting(true);
    setFormStatus({ type: 'info', text: 'Analyzing request details with advanced AI triage...' });

    try {
      let finalTriage = advancedTriageResult;
      if (!finalTriage) {
        setFormStatus({ type: 'info', text: 'Running advanced AI scene and priority triage...' });
        const res = await fetch('/api/advanced-triage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            details: description,
            category,
            urgency,
            peopleAffected: {
              total: totalAffected,
              children: childrenAffected,
              elderly: elderlyAffected,
              disabled: disabledAffected
            },
            currentSituation,
            hazards: selectedHazards,
            bestAccess,
            startedTime: situationStarted,
            imageBase64: selectedImage || undefined
          })
        });
        if (res.ok) {
          finalTriage = await res.json();
          setAdvancedTriageResult(finalTriage);
          
          if (useAIPriority && finalTriage.suggested_urgency) {
            setUrgency(finalTriage.suggested_urgency);
          }
        }
      }

      const finalPayload = {
        ...payload,
        urgency: useAIPriority && finalTriage?.suggested_urgency ? finalTriage.suggested_urgency : urgency,
        triage: finalTriage ? {
          suggested_category: finalTriage.suggested_category,
          suggested_urgency: finalTriage.suggested_urgency,
          extracted_entities: finalTriage.extracted_entities || [],
          vulnerability_flags: finalTriage.vulnerability_flags || [],
          reasoning: finalTriage.urgency_reasoning || finalTriage.reasoning || 'Advanced triage successful.'
        } : {
          suggested_category: category === 'food' ? 'food_aid' : category,
          suggested_urgency: urgency,
          extracted_entities: [],
          vulnerability_flags: [],
          reasoning: 'AI Triage skipped (No analysis run).'
        },
        ...(finalTriage?.scene_assessment ? { scene_assessment: finalTriage.scene_assessment } : {}),
        ...(finalTriage?.recommended_response ? { recommended_response: finalTriage.recommended_response } : {})
      };

      await commitRequest(finalPayload);
    } catch (err: any) {
      console.error('Submission failed:', err);
      setFormStatus({ type: 'error', text: `Failed to broadcast: ${err.message}` });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submittedRequestId) {
    return <RequestTracking requestId={submittedRequestId} onNewRequest={() => setSubmittedRequestId(null)} />;
  }

  return (
    <div className="max-w-4xl mx-auto bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden my-2">
      {/* Banner / Header */}
      <div className="bg-slate-900 text-white p-5 border-b border-slate-800 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold tracking-wider text-slate-300 uppercase flex items-center gap-2">
            <Shield className="w-4 h-4 text-slate-400" />
            <span>EMERGENCY RELIEF INTAKE</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Register urgent requirements to the active response dashboard.
          </p>
        </div>
        <span className={`text-[10px] border px-2.5 py-1 rounded-full font-bold uppercase tracking-wider transition duration-150 ${
          !isOnline 
            ? 'bg-amber-950 text-amber-400 border-amber-500/30 animate-pulse'
            : 'bg-slate-800 text-slate-300 border-slate-700'
        }`}>
          {!isOnline ? 'Offline Mode Active' : 'Direct Dispatch'}
        </span>
      </div>

      <form onSubmit={submitRequest} noValidate className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Left Column: Requester Information & Relief Details */}
        <div className="space-y-4">
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">1. Assistance Request details</h3>
          
          {/* Requester Contact info */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Requester Name</label>
              <div className="relative">
                <input
                  type="text"
                  placeholder="e.g. Anand Rao"
                  value={requesterName}
                  onChange={e => {
                    setRequesterName(e.target.value);
                    if (e.target.value.trim()) setNameError(null);
                  }}
                  className={`w-full text-sm px-3 py-2 border rounded-md focus:outline-none transition ${
                    nameError ? 'border-red-500 focus:border-red-500 bg-red-50/10' : 'border-slate-200 focus:border-slate-800'
                  }`}
                />
              </div>
              {nameError && (
                <p className="text-red-500 text-[10px] mt-1 font-semibold">{nameError}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Contact Phone (10-Digit)</label>
              <div className="relative">
                <input
                  type="tel"
                  placeholder="e.g. 9848022338"
                  value={requesterPhone}
                  onChange={e => handlePhoneChange(e.target.value)}
                  className={`w-full text-sm px-3 py-2 border rounded-md focus:outline-none transition ${
                    phoneError ? 'border-red-500 focus:border-red-500 bg-red-50/10' : 'border-slate-200 focus:border-slate-800'
                  }`}
                />
              </div>
              {phoneError && (
                <p className="text-red-500 text-[10px] mt-1 font-semibold">{phoneError}</p>
              )}
            </div>
          </div>

          {/* People Affected (Section 1 Priority) */}
          <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-4 shadow-sm">
            <div className="flex items-center gap-2 text-slate-800 border-b border-slate-200 pb-2">
              <div className="p-1 bg-slate-200/60 rounded-md">
                <Users className="w-4 h-4 text-slate-700" />
              </div>
              <span className="text-xs font-black uppercase tracking-wider text-slate-700">Demographics & People Affected</span>
            </div>
            
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {/* Total People Card */}
              <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex flex-col justify-between space-y-2 shadow-sm transition hover:border-slate-300">
                <span className="text-[10px] font-bold text-slate-500 uppercase block tracking-wider">Total People</span>
                <div className="flex items-center justify-between gap-1 bg-slate-50 p-1 rounded-md border border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      const minTotal = Math.max(1, childrenAffected + elderlyAffected + disabledAffected);
                      setTotalAffected(Math.max(minTotal, totalAffected - 1));
                    }}
                    className="w-8 h-8 bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 hover:border-slate-300 text-xs font-black rounded-md flex items-center justify-center transition shadow-sm active:scale-95 cursor-pointer"
                  >
                    -
                  </button>
                  <span className="text-center text-sm font-black text-slate-800 min-w-[20px]">{totalAffected}</span>
                  <button
                    type="button"
                    onClick={() => setTotalAffected(totalAffected + 1)}
                    className="w-8 h-8 bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 hover:border-slate-300 text-xs font-black rounded-md flex items-center justify-center transition shadow-sm active:scale-95 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Children Card */}
              <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex flex-col justify-between space-y-2 shadow-sm transition hover:border-slate-300">
                <span className="text-[10px] font-bold text-slate-500 uppercase block tracking-wider">Children</span>
                <div className="flex items-center justify-between gap-1 bg-slate-50 p-1 rounded-md border border-slate-100">
                  <button
                    type="button"
                    onClick={() => setChildrenAffected(Math.max(0, childrenAffected - 1))}
                    className="w-8 h-8 bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 hover:border-slate-300 text-xs font-black rounded-md flex items-center justify-center transition shadow-sm active:scale-95 cursor-pointer"
                  >
                    -
                  </button>
                  <span className={`text-center text-sm font-black min-w-[20px] ${childrenAffected > 0 ? 'text-blue-600' : 'text-slate-800'}`}>{childrenAffected}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextChildren = childrenAffected + 1;
                      setChildrenAffected(nextChildren);
                      const minTotalNeeded = nextChildren + elderlyAffected + disabledAffected;
                      if (totalAffected < minTotalNeeded) {
                        setTotalAffected(minTotalNeeded);
                      }
                    }}
                    className="w-8 h-8 bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 hover:border-slate-300 text-xs font-black rounded-md flex items-center justify-center transition shadow-sm active:scale-95 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Elderly Card */}
              <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex flex-col justify-between space-y-2 shadow-sm transition hover:border-slate-300">
                <span className="text-[10px] font-bold text-slate-500 uppercase block tracking-wider">Elderly</span>
                <div className="flex items-center justify-between gap-1 bg-slate-50 p-1 rounded-md border border-slate-100">
                  <button
                    type="button"
                    onClick={() => setElderlyAffected(Math.max(0, elderlyAffected - 1))}
                    className="w-8 h-8 bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 hover:border-slate-300 text-xs font-black rounded-md flex items-center justify-center transition shadow-sm active:scale-95 cursor-pointer"
                  >
                    -
                  </button>
                  <span className={`text-center text-sm font-black min-w-[20px] ${elderlyAffected > 0 ? 'text-amber-600' : 'text-slate-800'}`}>{elderlyAffected}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextElderly = elderlyAffected + 1;
                      setElderlyAffected(nextElderly);
                      const minTotalNeeded = childrenAffected + nextElderly + disabledAffected;
                      if (totalAffected < minTotalNeeded) {
                        setTotalAffected(minTotalNeeded);
                      }
                    }}
                    className="w-8 h-8 bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 hover:border-slate-300 text-xs font-black rounded-md flex items-center justify-center transition shadow-sm active:scale-95 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Disabled Card */}
              <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex flex-col justify-between space-y-2 shadow-sm transition hover:border-slate-300">
                <span className="text-[10px] font-bold text-slate-500 uppercase block tracking-wider">Disabled</span>
                <div className="flex items-center justify-between gap-1 bg-slate-50 p-1 rounded-md border border-slate-100">
                  <button
                    type="button"
                    onClick={() => setDisabledAffected(Math.max(0, disabledAffected - 1))}
                    className="w-8 h-8 bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 hover:border-slate-300 text-xs font-black rounded-md flex items-center justify-center transition shadow-sm active:scale-95 cursor-pointer"
                  >
                    -
                  </button>
                  <span className={`text-center text-sm font-black min-w-[20px] ${disabledAffected > 0 ? 'text-red-600' : 'text-slate-800'}`}>{disabledAffected}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextDisabled = disabledAffected + 1;
                      setDisabledAffected(nextDisabled);
                      const minTotalNeeded = childrenAffected + elderlyAffected + nextDisabled;
                      if (totalAffected < minTotalNeeded) {
                        setTotalAffected(minTotalNeeded);
                      }
                    }}
                    className="w-8 h-8 bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 hover:border-slate-300 text-xs font-black rounded-md flex items-center justify-center transition shadow-sm active:scale-95 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* Explanatory notes with real examples */}
            <div className="flex flex-col sm:flex-row justify-between gap-2 text-[10px] text-slate-500 bg-white p-2.5 rounded-lg border border-slate-200/60 leading-normal">
              <span>💡 Accurate counts allow matching algorithms to dispatch the correct resource sizes.</span>
              <span className="font-bold text-slate-700 sm:text-right shrink-0">
                Registered: {totalAffected} {totalAffected === 1 ? 'person' : 'people'}{(childrenAffected > 0 || elderlyAffected > 0 || disabledAffected > 0) ? ` (${[childrenAffected > 0 ? `${childrenAffected} children` : '', elderlyAffected > 0 ? `${elderlyAffected} elderly` : '', disabledAffected > 0 ? `${disabledAffected} disabled` : ''].filter(Boolean).join(', ')})` : ''}
              </span>
            </div>
          </div>

          {/* Category Select */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Needed Category</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[
                { id: 'food', label: 'Food Aid', icon: Utensils },
                { id: 'medicine', label: 'Medicine', icon: Pill },
                { id: 'rescue', label: 'Rescue', icon: LifeBuoy },
                { id: 'shelter', label: 'Shelter', icon: Home },
                { id: 'other', label: 'Other Support', icon: Package }
              ].map(item => {
                const IconComponent = item.icon;
                return (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => {
                      setCategory(item.id as any);
                      setCategoryError(null);
                    }}
                    className={`py-2 px-3 text-xs font-semibold rounded-md border flex items-center justify-center gap-1.5 transition-all duration-150 ${
                      category === item.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300'
                    }`}
                  >
                    <IconComponent className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                    {category === item.id && <Check className="w-3.5 h-3.5 text-white stroke-[3px] shrink-0" />}
                  </button>
                );
              })}
            </div>
            {categoryError && (
              <p className="text-red-500 text-[10px] mt-1.5 font-semibold">{categoryError}</p>
            )}
          </div>

          {/* Optional Category Sub-Fields */}
          {category && (
            <div className="mt-2 space-y-2">
              {category === 'medicine' && (
                <div className="p-4 bg-slate-50 rounded-md space-y-2 animate-fadeIn">
                  <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">Medicine Details</span>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[9px] font-semibold text-slate-500 mb-0.5">Medicine Name</label>
                      <input
                        type="text"
                        placeholder="e.g. Insulin"
                        value={subMedicineName}
                        onChange={e => setSubMedicineName(e.target.value)}
                        className="w-full text-xs p-2 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-semibold text-slate-500 mb-0.5">Dosage / Strength</label>
                      <input
                        type="text"
                        placeholder="e.g. 100 IU"
                        value={subMedicineDosage}
                        onChange={e => setSubMedicineDosage(e.target.value)}
                        className="w-full text-xs p-2 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-semibold text-slate-500 mb-0.5">Quantity</label>
                      <input
                        type="text"
                        placeholder="e.g. 2 vials"
                        value={subMedicineQty}
                        onChange={e => setSubMedicineQty(e.target.value)}
                        className="w-full text-xs p-2 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              {category === 'food' && (
                <div className="p-4 bg-slate-50 rounded-md space-y-2 animate-fadeIn">
                  <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">Food Details</span>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[9px] font-semibold text-slate-500 mb-0.5">Preferred Food Type</label>
                      <input
                        type="text"
                        placeholder="e.g. Dry rations / Baby formula"
                        value={subFoodType}
                        onChange={e => setSubFoodType(e.target.value)}
                        className="w-full text-xs p-2 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-semibold text-slate-500 mb-0.5">Number of Persons</label>
                      <input
                        type="number"
                        placeholder="e.g. 4"
                        value={subFoodPeople}
                        onChange={e => setSubFoodPeople(e.target.value)}
                        className="w-full text-xs p-2 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              {category === 'rescue' && (
                <div className="p-4 bg-slate-50 rounded-md space-y-2 animate-fadeIn">
                  <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">Rescue Details</span>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[9px] font-semibold text-slate-500 mb-0.5">People Stranded</label>
                      <input
                        type="number"
                        placeholder="e.g. 3"
                        value={subRescuePeople}
                        onChange={e => setSubRescuePeople(e.target.value)}
                        className="w-full text-xs p-2 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-semibold text-slate-500 mb-0.5">Special Conditions</label>
                      <input
                        type="text"
                        placeholder="e.g. Pregnant woman / Elderly"
                        value={subRescueConditions}
                        onChange={e => setSubRescueConditions(e.target.value)}
                        className="w-full text-xs p-2 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              {category === 'shelter' && (
                <div className="p-4 bg-slate-50 rounded-md space-y-2 animate-fadeIn">
                  <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">Shelter Details</span>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[9px] font-semibold text-slate-500 mb-0.5">Number of Persons</label>
                      <input
                        type="number"
                        placeholder="e.g. 5"
                        value={subShelterPeople}
                        onChange={e => setSubShelterPeople(e.target.value)}
                        className="w-full text-xs p-2 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-semibold text-slate-500 mb-0.5">Estimated Duration</label>
                      <input
                        type="text"
                        placeholder="e.g. 2-3 nights"
                        value={subShelterDuration}
                        onChange={e => setSubShelterDuration(e.target.value)}
                        className="w-full text-xs p-2 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              {category === 'other' && (
                <div className="p-4 bg-slate-50 rounded-md space-y-2 animate-fadeIn">
                  <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">Other Support Needs</span>
                  <div>
                    <label className="block text-[9px] font-semibold text-slate-500 mb-0.5">Describe Needs</label>
                    <input
                      type="text"
                      placeholder="e.g. Blankets, flashlights, solar charger"
                      value={subOtherType}
                      onChange={e => setSubOtherType(e.target.value)}
                      className="w-full text-xs p-2 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 bg-white"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Situation Severity & Danger Context */}
          <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-4 shadow-sm">
            <h4 className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-2 border-b border-slate-200 pb-2">
              <div className="p-1 bg-slate-200/60 rounded-md">
                <Compass className="w-4 h-4 text-slate-700 animate-spin" style={{ animationDuration: '6s' }} />
              </div>
              <span>Danger Level & Access Constraints</span>
            </h4>

            {/* Current Situation / Danger Status */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-600">Current Situation & Danger Status</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[
                  { id: 'safe_but_need_assistance', label: '🟢 Safe but needs assistance', desc: 'Secure location but lacks supplies', border: 'border-emerald-200', text: 'text-emerald-800', activeBg: 'bg-emerald-600 text-white border-emerald-600' },
                  { id: 'stranded', label: '🟡 Stranded', desc: 'Cut off by water/debris, needs transport', border: 'border-amber-200', text: 'text-amber-800', activeBg: 'bg-amber-500 text-white border-amber-500' },
                  { id: 'trapped', label: '🟠 Trapped', desc: 'Inaccessible/locked inside building', border: 'border-orange-200', text: 'text-orange-800', activeBg: 'bg-orange-500 text-white border-orange-500' },
                  { id: 'immediate_danger', label: '🔴 Immediate danger', desc: 'Threat of injury, urgent rescue needed', border: 'border-red-200', text: 'text-red-800', activeBg: 'bg-red-600 text-white border-red-600' }
                ].map(item => (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => {
                      setCurrentSituation(item.id);
                      // Auto elevate urgency on stranded/trapped/immediate danger
                      if (item.id === 'immediate_danger') {
                        setUrgency('critical');
                        setUseAIPriority(false);
                      } else if (item.id === 'trapped') {
                        setUrgency('high');
                        setUseAIPriority(false);
                      }
                    }}
                    className={`py-2 px-3 text-left rounded-lg border transition duration-150 flex flex-col gap-0.5 min-h-[64px] cursor-pointer shadow-sm ${
                      currentSituation === item.id
                        ? `${item.activeBg} font-bold ring-2 ring-slate-800/20`
                        : `bg-white ${item.border} ${item.text} hover:bg-slate-50`
                    }`}
                  >
                    <span className="text-[11px] font-bold tracking-wide">{item.label}</span>
                    <span className={`text-[9px] leading-tight ${currentSituation === item.id ? 'text-white/90' : 'text-slate-500'}`}>{item.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Hazards Multi-Select */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-600">Hazards at Location (Select all that apply)</label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'rising_water', label: '🌊 Rising water', color: 'blue' },
                  { id: 'electrical_wires', label: '⚡ Electrical wires', color: 'amber' },
                  { id: 'structural_damage', label: '🚧 Structural damage', color: 'orange' },
                  { id: 'fire', label: '🔥 Fire', color: 'red' },
                  { id: 'blocked_road', label: '🛑 Blocked road', color: 'zinc' },
                  { id: 'unknown', label: '❓ Unknown', color: 'slate' }
                ].map(hazard => {
                  const isSelected = selectedHazards.includes(hazard.id);
                  let badgeStyle = '';
                  
                  if (isSelected) {
                    if (hazard.color === 'blue') badgeStyle = 'bg-blue-600 border-blue-600 text-white font-bold shadow-sm';
                    else if (hazard.color === 'amber') badgeStyle = 'bg-amber-500 border-amber-500 text-white font-bold shadow-sm';
                    else if (hazard.color === 'orange') badgeStyle = 'bg-orange-500 border-orange-500 text-white font-bold shadow-sm';
                    else if (hazard.color === 'red') badgeStyle = 'bg-red-600 border-red-600 text-white font-bold shadow-sm';
                    else if (hazard.color === 'zinc') badgeStyle = 'bg-zinc-700 border-zinc-700 text-white font-bold shadow-sm';
                    else badgeStyle = 'bg-slate-600 border-slate-600 text-white font-bold shadow-sm';
                  } else {
                    badgeStyle = 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300';
                  }

                  return (
                    <button
                      type="button"
                      key={hazard.id}
                      onClick={() => {
                        if (isSelected) {
                          setSelectedHazards(selectedHazards.filter(h => h !== hazard.id));
                        } else {
                          setSelectedHazards([...selectedHazards, hazard.id]);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-lg text-[10px] font-bold border flex items-center gap-1 transition-all duration-150 active:scale-95 cursor-pointer ${badgeStyle}`}
                    >
                      <span>{hazard.label}</span>
                      {isSelected && <Check className="w-3 h-3 stroke-[3px]" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Best Access / Entry Point */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-600">Best Access / Entry Point</label>
                <select
                  value={bestAccess}
                  onChange={e => setBestAccess(e.target.value)}
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-lg focus:outline-none focus:border-slate-800 bg-white font-semibold text-slate-700 shadow-sm transition"
                >
                  <option value="road_accessible">🚙 Road accessible</option>
                  <option value="walking_only">🚶 Only walking access</option>
                  <option value="boat_required">🚤 Boat required</option>
                  <option value="unknown">❓ Unknown / Restricted</option>
                </select>
              </div>

              {/* When Did This Start? */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-600">Situation Started</label>
                <select
                  value={situationStarted}
                  onChange={e => setSituationStarted(e.target.value)}
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-lg focus:outline-none focus:border-slate-800 bg-white font-semibold text-slate-700 shadow-sm transition"
                >
                  <option value="under_1h">Under 1 hour ago</option>
                  <option value="1_3h">1 – 3 hours ago</option>
                  <option value="3_6h">3 – 6 hours ago</option>
                  <option value="over_6h">6+ hours ago (Priority)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Urgency */}
          <div className="border-t border-slate-100 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-600">Urgency Level</label>
              
              {/* Toggle for AI Suggestion Priority */}
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-slate-500 font-semibold">Auto-apply AI Priority:</span>
                <button
                  type="button"
                  onClick={() => {
                    const nextVal = !useAIPriority;
                    setUseAIPriority(nextVal);
                    if (nextVal && advancedTriageResult?.suggested_urgency) {
                      setUrgency(advancedTriageResult.suggested_urgency);
                    }
                  }}
                  className={`text-[9px] font-bold px-2 py-0.5 rounded transition cursor-pointer ${
                    useAIPriority 
                      ? 'bg-amber-100 text-amber-800 border border-amber-300' 
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}
                >
                  {useAIPriority ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            {/* AI Suggested Priority Banner */}
            {advancedTriageResult?.suggested_urgency && (
              <div className="bg-amber-50/80 border border-amber-200 rounded-md p-2.5 text-xs animate-fadeIn space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500 animate-pulse" />
                    <span className="font-bold text-amber-800">
                      AI Suggested Priority: <span className="uppercase text-red-600 underline decoration-red-500 decoration-2 font-black">{advancedTriageResult.suggested_urgency}</span>
                    </span>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setUrgency(advancedTriageResult.suggested_urgency);
                        setUseAIPriority(true);
                      }}
                      className="bg-amber-600 hover:bg-amber-500 text-white font-bold text-[9px] px-2 py-0.5 rounded transition cursor-pointer"
                    >
                      Use AI Priority
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUseAIPriority(false);
                      }}
                      className="bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-[9px] px-2 py-0.5 rounded transition cursor-pointer"
                    >
                      Override
                    </button>
                  </div>
                </div>
                <p className="text-[10px] text-slate-600 italic">
                  <strong>Why?</strong> {advancedTriageResult.urgency_reasoning || advancedTriageResult.reasoning || "Based on urgency, people affected, location conditions & scene analysis."}
                </p>
              </div>
            )}

            <div className="grid grid-cols-4 gap-2">
              {(['low', 'medium', 'high', 'critical'] as const).map(level => {
                const colors = {
                  low: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100',
                  medium: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100',
                  high: 'bg-orange-50 text-orange-700 border-orange-200 hover:bg-orange-100',
                  critical: 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                };
                const activeColors = {
                  low: 'bg-emerald-600 text-white border-emerald-600 font-semibold shadow-sm',
                  medium: 'bg-amber-500 text-white border-amber-500 font-semibold shadow-sm',
                  high: 'bg-orange-500 text-white border-orange-500 font-semibold shadow-sm',
                  critical: 'bg-red-600 text-white border-red-600 font-semibold shadow-sm'
                };
                return (
                  <button
                    type="button"
                    key={level}
                    onClick={() => {
                      setUrgency(level);
                      setUrgencyError(null);
                      setUseAIPriority(false); // Manually clicking overrides AI recommendation state
                    }}
                    className={`py-2 text-xs rounded-md border text-center transition-all duration-150 capitalize cursor-pointer ${
                      urgency === level ? activeColors[level] : colors[level]
                    }`}
                  >
                    {level}
                  </button>
                );
              })}
            </div>
            {urgencyError && (
              <p className="text-red-500 text-[10px] mt-1.5 font-semibold">{urgencyError}</p>
            )}
          </div>

          {/* Details & Multimodal Photo Intake */}
          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label className="block text-xs font-bold text-slate-700 flex items-center gap-1">
                <span>Details & Specific Items Needed</span>
                <span className="text-[10px] text-slate-400 font-normal">(Optional)</span>
              </label>
              
              {/* Multilingual Voice Speech-to-Text Selector & Trigger */}
              <div className="flex items-center gap-2">
                <select
                  value={voiceLang}
                  onChange={e => setVoiceLang(e.target.value)}
                  className="text-[10px] bg-slate-50 border border-slate-300 rounded px-2 py-1 font-bold text-slate-700 focus:outline-none focus:ring-1 focus:ring-slate-400"
                >
                  <option value="hi-IN">Hindi (हिंदी)</option>
                  <option value="en-IN">English (India)</option>
                  <option value="te-IN">Telugu (తెలుగు)</option>
                  <option value="ta-IN">Tamil (தமிழ்)</option>
                  <option value="bn-IN">Bengali (বাংলা)</option>
                </select>

                <button
                  type="button"
                  onClick={toggleVoiceRecording}
                  className={`text-[11px] font-extrabold px-2.5 py-1 rounded transition flex items-center gap-1.5 shadow-sm ${
                    isListening
                      ? 'bg-red-600 text-white animate-pulse ring-2 ring-red-300'
                      : 'bg-slate-900 text-slate-100 hover:bg-slate-800'
                  }`}
                  title="Speak emergency details in local language"
                >
                  {isListening ? (
                    <>
                      <MicOff className="w-3.5 h-3.5 text-white animate-bounce" />
                      <span>Listening...</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5 text-amber-400" />
                      <span>Voice Input</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="relative">
              <textarea
                rows={3}
                placeholder="Optional — speak or type details (e.g. 'insulin, 2 vials, diabetic patient') or record via microphone."
                value={description}
                onChange={e => setDescription(e.target.value)}
                onBlur={checkDuplicateIncident}
                className={`w-full text-sm p-3 border rounded-md focus:outline-none transition-all placeholder-slate-400 ${
                  isListening 
                    ? 'border-red-500 ring-2 ring-red-300 bg-red-50/20' 
                    : 'border-slate-200 focus:border-slate-800 focus:ring-1 focus:ring-slate-800'
                }`}
              ></textarea>

              {/* Floating Gemini AI Polish Action Button */}
              {description.trim() && (
                <button
                  type="button"
                  onClick={polishVoiceTranscript}
                  disabled={isPolishing}
                  className={`absolute right-2 bottom-3 px-2.5 py-1 text-[10px] font-black rounded-full shadow-sm flex items-center gap-1 transition border ${
                    polishSuccess
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                      : isPolishing
                      ? 'bg-slate-100 border-slate-300 text-slate-400 cursor-not-allowed'
                      : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-700 hover:text-amber-800'
                  }`}
                  title="Correct grammatical speech typos and translate regional inputs using Gemini AI"
                >
                  {isPolishing ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin text-amber-600" />
                      <span>Structuring transcript...</span>
                    </>
                  ) : polishSuccess ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600 font-black" />
                      <span>AI Polished!</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3 h-3 text-amber-500" />
                      <span>✨ Polish with Gemini AI</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Live Voice Speech Recognition Feedback Banner with Soundwave Simulator */}
            {isListening && (
              <div className="mt-2 p-2.5 bg-red-950/95 border border-red-600 rounded-lg text-red-100 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md animate-fadeIn">
                <div className="flex items-center gap-2.5">
                  <div className="relative flex items-center justify-center">
                    <div className="w-3 h-3 rounded-full bg-red-500 animate-ping absolute" />
                    <div className="w-2.5 h-2.5 rounded-full bg-red-500 relative" />
                  </div>
                  
                  {/* Dynamic Soundwave Columns */}
                  <div className="flex items-center gap-0.5 h-5 px-1 bg-red-900/40 rounded border border-red-800">
                    {[6, 14, 8, 16, 12, 4, 15, 10, 18, 5, 12, 7].map((h, i) => (
                      <div
                        key={i}
                        className="w-[2px] bg-amber-400 rounded-full animate-pulse"
                        style={{
                          height: `${Math.floor(Math.random() * 12) + 4}px`,
                          animationDelay: `${i * 100}ms`,
                          animationDuration: `${400 + (i % 3) * 150}ms`
                        }}
                      />
                    ))}
                  </div>

                  <span className="font-semibold text-amber-300 tracking-wide">
                    {interimTranscript || 'Listening... Speak emergency details now.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={toggleVoiceRecording}
                  className="bg-red-800 hover:bg-red-700 text-white text-[10px] font-black px-2.5 py-1 rounded uppercase tracking-wider self-end sm:self-auto transition-colors"
                >
                  Stop Recording
                </button>
              </div>
            )}

            {/* Voice Error Banner */}
            {voiceError && (
              <div className="mt-2 p-2.5 bg-amber-950/95 border border-amber-700 rounded-lg text-amber-200 text-xs flex items-start justify-between gap-2.5 shadow-md">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-amber-300 block">Voice Input Notice</span>
                    <p className="text-[11px] text-amber-200">{voiceError}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setVoiceError(null)}
                  className="text-amber-400 font-bold text-[10px] hover:underline shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Quick Sample Voice Dictation Presets */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
              <span className="text-slate-500 font-bold flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-amber-500" /> Test with simulated voice transcripts:
              </span>
              <button
                type="button"
                onClick={() => handleSimulatedDictation('बाढ़ राहत पानी और भोजन सामग्री चाहिए, 5 सदस्य trapped')}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-2 py-1 rounded border border-slate-300 transition"
              >
                🎤 Hindi: बाढ़ राहत पानी
              </button>
              <button
                type="button"
                onClick={() => handleSimulatedDictation('Diabetic patient requiring insulin 2 vials urgently at sector 4 shelter')}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-2 py-1 rounded border border-slate-300 transition"
              >
                🎤 English: Insulin Supply
              </button>
              <button
                type="button"
                onClick={() => handleSimulatedDictation('వైద్య సహాయం మరియు మందులు కావాలి')}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-2 py-1 rounded border border-slate-300 transition"
              >
                🎤 Telugu: వైద్య సహాయం
              </button>
            </div>

            {/* Real-time Duplicate Incident Detection Warning */}
            {duplicateWarning && (
              <div className="mt-2 p-3 bg-amber-950/90 border border-amber-600 rounded-md text-amber-100 text-xs space-y-1.5 animate-fadeIn">
                <div className="flex items-center justify-between font-extrabold text-amber-300">
                  <div className="flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 text-amber-400" />
                    <span>Potential Duplicate Incident Detected ({duplicateWarning.confidencePct}% match)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDuplicateWarning(null)}
                    className="text-amber-400 hover:text-white font-bold text-[10px] underline"
                  >
                    Dismiss
                  </button>
                </div>

                <p className="text-[11px] text-amber-200">
                  An existing active emergency matching your description/location was recently reported:
                </p>

                {duplicateWarning.matchedRequest && (
                  <div className="bg-slate-900 p-2 rounded border border-amber-800/80 text-[11px]">
                    <span className="font-bold text-amber-300 block">{duplicateWarning.matchedRequest.category?.toUpperCase()} ({duplicateWarning.matchedRequest.urgency?.toUpperCase()})</span>
                    <p className="text-slate-300 italic">"{duplicateWarning.matchedRequest.description}"</p>
                  </div>
                )}

                <p className="text-[10px] text-amber-300 font-semibold italic">
                  Tip: Submitting will link your request to aid priority & avoid double dispatching personnel.
                </p>
              </div>
            )}

            {/* Multimodal Photo Attachment & AI Vision Analysis */}
            <div className="mt-2.5 p-3 bg-slate-900 text-white rounded-md border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
                  <Camera className="w-4 h-4" />
                  <span>Attach Emergency Scene Photo (Multimodal AI)</span>
                </div>
                {isAnalyzingImage && (
                  <div className="flex items-center gap-1 text-[10px] text-amber-400 font-bold animate-pulse">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Gemini Analyzing Scene...</span>
                  </div>
                )}
              </div>

              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleImageSelect}
                className="block w-full text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-amber-600 file:text-white hover:file:bg-amber-500 cursor-pointer"
              />

              {/* Image Preview & AI Scene Analysis Result */}
              {selectedImage && (
                <div className="mt-2.5 space-y-3 bg-slate-950 p-3 rounded-lg border border-slate-800 animate-fadeIn">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <img
                      src={selectedImage}
                      alt="Uploaded emergency scene"
                      className="w-full sm:w-32 h-24 object-cover rounded border border-slate-700 shrink-0"
                    />
                    
                    <div className="flex-grow space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-amber-400 uppercase tracking-wider flex items-center gap-1.5 text-xs">
                          <Sparkles className="w-3.5 h-3.5 text-amber-500 animate-pulse" />
                          🤖 AI Scene Assessment
                        </span>
                        <span className="bg-amber-950/80 text-amber-400 border border-amber-800 px-2 py-0.5 rounded text-[10px] font-bold">
                          Confidence: {advancedTriageResult?.scene_assessment?.confidence_score || 92}%
                        </span>
                      </div>

                      <div className="space-y-1 text-xs text-slate-200">
                        <div className="p-2 bg-slate-900/80 rounded border border-slate-800">
                          <span className="font-bold text-amber-400 block text-[10px] uppercase tracking-wide">Detected Situation</span>
                          <p className="italic leading-relaxed">
                            "{advancedTriageResult?.scene_assessment?.situation_detected || (isAnalyzingImage ? 'Gemini is evaluating the scene...' : 'No details detected yet.')}"
                          </p>
                        </div>
                        
                        {advancedTriageResult?.scene_assessment?.risk_factors && advancedTriageResult.scene_assessment.risk_factors.length > 0 && (
                          <div className="p-2 bg-slate-900/80 rounded border border-slate-800 space-y-1">
                            <span className="font-bold text-amber-400 block text-[10px] uppercase tracking-wide">Extracted Risks</span>
                            <div className="flex flex-wrap gap-1">
                              {advancedTriageResult.scene_assessment.risk_factors.map((risk: string, idx: number) => (
                                <span key={idx} className="bg-red-950 text-red-300 border border-red-800 px-1.5 py-0.5 rounded text-[9px] font-bold">
                                  ⚠️ {risk}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {advancedTriageResult?.recommended_response && (
                    <div className="p-3 bg-amber-950/40 border border-amber-900/40 rounded-md text-xs text-amber-200 space-y-1.5">
                      <span className="font-bold text-amber-400 text-[10px] uppercase tracking-wide block">Recommended Response</span>
                      <p className="font-medium">
                        {advancedTriageResult.recommended_response.action_plan}
                      </p>
                      <div className="flex flex-wrap gap-1 mt-1 text-[10px]">
                        <span className="bg-slate-900 text-slate-300 px-2 py-0.5 rounded border border-slate-800">
                          Team: {advancedTriageResult.recommended_response.required_team}
                        </span>
                        <span className="bg-slate-900 text-slate-300 px-2 py-0.5 rounded border border-slate-800 font-bold">
                          Headcount: {advancedTriageResult.scene_assessment?.headcount_estimate || 1}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Accept / Edit buttons */}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (advancedTriageResult?.suggested_urgency) {
                          setUrgency(advancedTriageResult.suggested_urgency);
                        }
                        if (advancedTriageResult?.suggested_category) {
                          const mapped = advancedTriageResult.suggested_category === 'food_aid' ? 'food' : advancedTriageResult.suggested_category;
                          setCategory(mapped);
                        }
                        if (advancedTriageResult?.scene_assessment?.risk_factors) {
                          const riskMap: Record<string, string> = {
                            'flood': 'rising_water',
                            'water': 'rising_water',
                            'electricity': 'electrical_wires',
                            'wire': 'electrical_wires',
                            'debris': 'structural_damage',
                            'collapse': 'structural_damage',
                            'structural': 'structural_damage',
                            'fire': 'fire',
                            'road': 'blocked_road',
                            'access': 'blocked_road'
                          };
                          const newHazards: string[] = [];
                          advancedTriageResult.scene_assessment.risk_factors.forEach((risk: string) => {
                            const normalized = risk.toLowerCase();
                            Object.keys(riskMap).forEach(key => {
                              if (normalized.includes(key) && !newHazards.includes(riskMap[key])) {
                                newHazards.push(riskMap[key]);
                              }
                            });
                          });
                          if (newHazards.length > 0) {
                            setSelectedHazards(newHazards);
                          }
                        }
                        if (advancedTriageResult?.scene_assessment?.headcount_estimate) {
                          setTotalAffected(advancedTriageResult.scene_assessment.headcount_estimate);
                          setPersonnelRequired(Math.ceil(advancedTriageResult.scene_assessment.headcount_estimate / 2) || 1);
                        }
                        setFormStatus({ type: 'success', text: 'AI scene assessment accepted and populated into form fields!' });
                      }}
                      className="flex-1 bg-amber-600 hover:bg-amber-500 text-white font-bold py-1.5 px-3 rounded text-xs transition shadow-sm cursor-pointer"
                    >
                      Accept Assessment
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormStatus({ type: 'info', text: 'You can adjust all details and hazards fields manually.' });
                      }}
                      className="border border-slate-700 hover:bg-slate-800 text-slate-300 font-semibold py-1.5 px-3 rounded text-xs transition cursor-pointer"
                    >
                      Edit Manually
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Personnel Required */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Responders Needed (Personnel Headcount)</label>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min="1"
                max="50"
                value={personnelRequired}
                onChange={e => setPersonnelRequired(parseInt(e.target.value) || 1)}
                className="w-24 text-sm px-3 py-2 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 transition"
              />
              <span className="text-xs text-slate-500 italic">
                Specify the minimum number of personnel required for this mission.
              </span>
            </div>
          </div>
        </div>

        {/* Right Column: Location Picker & Manual Coordinates */}
        <div className="flex flex-col space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">2. Emergency Location</h3>
            
            <button
              type="button"
              onClick={handleAutoDetect}
              disabled={detecting}
              className="text-[11px] font-semibold text-slate-700 hover:text-slate-900 flex items-center gap-1.5 transition disabled:text-slate-400"
            >
              <Navigation className={`w-3.5 h-3.5 ${detecting ? 'animate-spin' : ''}`} />
              <span>{detecting ? 'Detecting...' : 'Auto-Detect Position'}</span>
            </button>
          </div>

          {/* Interactive Map Selector */}
          <div className="h-44 w-full bg-slate-100 rounded-md overflow-hidden border border-slate-200 relative z-10">
            <MapContainer
              center={mapCenter}
              zoom={12}
              style={{ height: '100%', width: '100%' }}
              zoomControl={false}
            >
              <MapController center={mapCenter} />
              <MapClickHandler onClick={(clickedLat, clickedLng) => {
                setLat(Number(clickedLat.toFixed(6)));
                setLng(Number(clickedLng.toFixed(6)));
                setLocationStatus(null);
              }} />
              <TileLayer
                attribution='&copy; OpenStreetMap'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <Marker position={[lat, lng]} icon={intakePinIcon} />
            </MapContainer>
            <div className="absolute bottom-2 right-2 bg-slate-900/80 backdrop-blur text-[9px] text-white py-1 px-2 rounded font-semibold pointer-events-none z-[1000]">
              Click Map to Pin Location
            </div>
          </div>

          {/* Manual Coordinate Display / Edits Header & Toggle */}
          <div className="flex items-center justify-between border-b border-slate-100 pb-1">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Coordinates</span>
            <button
              type="button"
              onClick={() => setEditCoordinatesManually(!editCoordinatesManually)}
              className="text-[10px] font-semibold text-slate-600 hover:text-slate-900 hover:underline transition flex items-center gap-1"
            >
              {editCoordinatesManually ? (
                <>
                  <Lock className="w-3 h-3" />
                  <span>Lock coordinates</span>
                </>
              ) : (
                <>
                  <Unlock className="w-3 h-3" />
                  <span>Edit coordinates manually</span>
                </>
              )}
            </button>
          </div>

          {/* Manual Coordinate Display / Edits */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Latitude Coordinate</label>
              <input
                type="number"
                step="0.000001"
                required
                value={lat}
                readOnly={!editCoordinatesManually}
                onChange={e => {
                  const val = Number(e.target.value);
                  setLat(val);
                  setMapCenter([val, lng]);
                  setLocationStatus(null);
                }}
                className={`w-full text-xs font-mono p-2 border rounded-md focus:outline-none transition ${
                  editCoordinatesManually
                    ? 'bg-white text-slate-800 border-slate-200 focus:border-slate-800'
                    : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                }`}
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Longitude Coordinate</label>
              <input
                type="number"
                step="0.000001"
                required
                value={lng}
                readOnly={!editCoordinatesManually}
                onChange={e => {
                  const val = Number(e.target.value);
                  setLng(val);
                  setMapCenter([lat, val]);
                  setLocationStatus(null);
                }}
                className={`w-full text-xs font-mono p-2 border rounded-md focus:outline-none transition ${
                  editCoordinatesManually
                    ? 'bg-white text-slate-800 border-slate-200 focus:border-slate-800'
                    : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                }`}
              />
            </div>
          </div>

          {/* Location Status Message - displayed inside the location card to prevent overlap/conflict */}
          {locationStatus && (
            <div
              className={`text-xs p-2.5 rounded-md border transition duration-150 ${
                locationStatus.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : locationStatus.type === 'error'
                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                  : 'bg-blue-50 text-blue-800 border-blue-200'
              }`}
            >
              <div className="flex items-start gap-2">
                <span className="font-bold uppercase text-[8px] px-1.5 py-0.5 rounded bg-white/60 border border-current mt-0.5">
                  {locationStatus.type}
                </span>
                <span className="text-[11px] font-medium leading-tight">{locationStatus.text}</span>
              </div>
            </div>
          )}

          {/* Landmark / Address field */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Specific Address / Landmark Description</label>
            <div className="relative">
              <MapPin className="absolute left-2.5 top-2.5 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="e.g. Near Charminar Gate, opposite police station"
                value={landmark}
                onChange={e => setLandmark(e.target.value)}
                className="w-full text-sm pl-9 pr-3 py-2 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 transition"
              />
            </div>
          </div>
        </div>

        {/* AI Dispatch & Response Recommendation Card */}
        {advancedTriageResult?.recommended_response && (
          <div className="col-span-1 md:col-span-2 bg-slate-900 text-slate-100 rounded-lg p-5 border border-slate-800 space-y-4 animate-fadeIn">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <span className="font-extrabold text-amber-400 uppercase tracking-wider flex items-center gap-1.5 text-xs">
                <Sparkles className="w-3.5 h-3.5 text-amber-500 animate-pulse" />
                🤖 AI Dispatch & Response Recommendation
              </span>
              <span className="bg-slate-800 text-slate-300 px-2 py-0.5 rounded text-[10px] font-bold border border-slate-700">
                Authorized recommendation
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-slate-950 p-3 rounded border border-slate-800 space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Suggested Urgency</span>
                <span className={`text-xs font-black uppercase tracking-wider px-2.5 py-0.5 rounded inline-block ${
                  advancedTriageResult.suggested_urgency === 'critical' ? 'bg-red-950 text-red-400 border border-red-900' :
                  advancedTriageResult.suggested_urgency === 'high' ? 'bg-orange-950 text-orange-400 border border-orange-900' :
                  advancedTriageResult.suggested_urgency === 'medium' ? 'bg-amber-950 text-amber-400 border border-amber-900' :
                  'bg-emerald-950 text-emerald-400 border border-emerald-900'
                }`}>
                  {advancedTriageResult.suggested_urgency}
                </span>
              </div>

              <div className="bg-slate-950 p-3 rounded border border-slate-800 space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Recommended Responder Team</span>
                <span className="text-xs font-bold text-slate-200 block">
                  {advancedTriageResult.recommended_response.required_team}
                </span>
              </div>

              <div className="bg-slate-950 p-3 rounded border border-slate-800 space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Recommended Personnel</span>
                <span className="text-xs font-bold text-slate-200 block">
                  {advancedTriageResult.scene_assessment?.headcount_estimate || 1} responders
                </span>
              </div>
            </div>

            <div className="bg-slate-950 p-3.5 rounded border border-slate-800 space-y-2">
              <span className="text-[10px] font-bold text-amber-500 uppercase block">Action Plan</span>
              <p className="text-xs text-slate-300 leading-relaxed italic">
                "{advancedTriageResult.recommended_response.action_plan}"
              </p>
            </div>

            <div className="bg-slate-950 p-3 rounded border border-slate-800 space-y-1.5">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">Suggested Resources</span>
              <div className="flex flex-wrap gap-1.5">
                {advancedTriageResult.recommended_response.resources_suggested?.map((res: string, idx: number) => (
                  <span key={idx} className="bg-slate-900 border border-slate-800 text-slate-300 px-2 py-1 rounded text-[10px] font-semibold">
                    📦 {res}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setUseAIPriority(false);
                  setFormStatus({ type: 'info', text: 'AI Dispatch suggestion overridden. You may customize any fields before sending.' });
                }}
                className="px-4 py-2 border border-slate-700 hover:bg-slate-800 text-slate-300 font-semibold text-xs rounded uppercase tracking-wider transition cursor-pointer"
              >
                Override Dispatch
              </button>
              <button
                type="button"
                onClick={() => {
                  setUseAIPriority(true);
                  if (advancedTriageResult.suggested_urgency) {
                    setUrgency(advancedTriageResult.suggested_urgency);
                  }
                  if (advancedTriageResult.suggested_category) {
                    const mapped = advancedTriageResult.suggested_category === 'food_aid' ? 'food' : advancedTriageResult.suggested_category;
                    setCategory(mapped);
                  }
                  setFormStatus({ type: 'success', text: 'AI response recommendations fully locked in! Press Broadcast to deploy.' });
                }}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs rounded uppercase tracking-wider transition cursor-pointer shadow-md"
              >
                Accept & Apply Dispatch Plan
              </button>
            </div>
          </div>
        )}

        {/* Submit Section & Status messages */}
        <div className="col-span-1 md:col-span-2 pt-4 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex-grow max-w-lg space-y-2">
            {/* Form-level Success / Error / Progress Status */}
            {formStatus && (
              <div
                className={`text-xs p-3 rounded-md border transition duration-150 ${
                  formStatus.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : formStatus.type === 'error'
                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                    : 'bg-blue-50 text-blue-800 border-blue-200'
                }`}
              >
                <div className="flex items-start gap-2">
                  <span className="font-bold uppercase text-[9px] px-1.5 py-0.5 rounded bg-white/60 border border-current mt-0.5">
                    {formStatus.type}
                  </span>
                  <span className="font-semibold leading-relaxed">{formStatus.text}</span>
                </div>
              </div>
            )}

            {/* Offline Queued Request Warning Alert */}
            {offlineQueueCount > 0 && (
              <div className="bg-amber-50 border border-amber-200 p-3 rounded-md flex items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <WifiOff className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                  <p className="text-xs text-amber-800 font-medium leading-tight">
                    {offlineQueueCount} request(s) queued offline. They will sync automatically when your internet connection is restored.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => syncOfflineRequests()}
                  className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold rounded uppercase tracking-wider transition disabled:opacity-50 flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                  {isSyncing ? 'Syncing...' : 'Sync Now'}
                </button>
              </div>
            )}

          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className={`bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white font-semibold text-xs uppercase tracking-wider px-6 py-3 rounded-md shadow-sm transition flex items-center justify-center gap-2.5 shrink-0 ${
              isSubmitting ? 'cursor-not-allowed' : 'cursor-pointer'
            }`}
          >
            {isSubmitting ? (
              <>
                <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                <span>Broadcasting...</span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                <span>Broadcast Relief Request</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

