import React, { useEffect, useState } from 'react';
import { collection, onSnapshot, doc, updateDoc, arrayUnion, runTransaction, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../lib/authContext';
import { Request, Responder } from '../types';
import { claimRequest } from '../lib/claimService';
import ResponderInventoryModal from './ResponderInventoryModal';
import { 
  Utensils, 
  Pill, 
  LifeBuoy, 
  Home, 
  Package, 
  MapPin, 
  User, 
  Phone, 
  Brain, 
  Check, 
  X, 
  Navigation, 
  Lock, 
  AlertTriangle,
  Loader2,
  Map,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Camera,
  Upload,
  FileText,
  Image as ImageIcon,
  Trash2,
  ShieldCheck,
  Clock
} from 'lucide-react';

export default function ResponderView() {
  const { user, role, signIn, changeRole, loading } = useAuth();
  const [requests, setRequests] = useState<Request[]>([]);
  const [responders, setResponders] = useState<Responder[]>([]);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'assigned' | 'active' | 'open' | 'completed'>('assigned');
  const [expandedReasoning, setExpandedReasoning] = useState<Record<string, boolean>>({});
  const [claimPersonnel, setClaimPersonnel] = useState<Record<string, number>>({});
  const [errorNotification, setErrorNotification] = useState<string | null>(null);
  const [successNotification, setSuccessNotification] = useState<string | null>(null);

  // Delivery proof modal states
  const [deliveringRequest, setDeliveringRequest] = useState<Request | null>(null);
  const [deliveryNote, setDeliveryNote] = useState('');
  const [deliveryPhoto, setDeliveryPhoto] = useState<string | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);
  const [previewImageModal, setPreviewImageModal] = useState<string | null>(null);

  // Inventory modal state
  const [showInventoryModal, setShowInventoryModal] = useState(false);

  // Onboarding & Profile Editing states
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [onboardType, setOnboardType] = useState<'individual' | 'organization'>('individual');
  const [onboardOrgName, setOnboardOrgName] = useState('');
  const [onboardContactPerson, setOnboardContactPerson] = useState('');
  const [onboardPhone, setOnboardPhone] = useState('');
  const [onboardTotalManpower, setOnboardTotalManpower] = useState(10);
  const [onboardSkills, setOnboardSkills] = useState<string[]>(['food', 'medicine', 'rescue', 'shelter', 'other']);
  const [onboardingLoading, setOnboardingLoading] = useState(false);

  const toggleExpand = (id: string) => {
    setExpandedReasoning(prev => ({ ...prev, [id]: !prev[id] }));
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    if (tabParam === 'active' || tabParam === 'assigned' || tabParam === 'open' || tabParam === 'completed') {
      setActiveTab(tabParam as any);
    }
  }, []);

  const isExpanded = (id: string) => {
    return !!expandedReasoning[id];
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'food':
      case 'food_aid':
        return <Utensils className="w-4 h-4 text-amber-500" />;
      case 'medicine':
        return <Pill className="w-4 h-4 text-red-500" />;
      case 'rescue':
        return <LifeBuoy className="w-4 h-4 text-red-600" />;
      case 'shelter':
        return <Home className="w-4 h-4 text-blue-500" />;
      default:
        return <Package className="w-4 h-4 text-slate-500" />;
    }
  };

  useEffect(() => {
    if (!user) {
      setRequests([]);
      return;
    }
    // Subscribe to requests in real time
    const unsub = onSnapshot(collection(db, 'requests'), (snapshot) => {
      const list: Request[] = [];
      snapshot.forEach((doc) => {
        list.push({ id: doc.id, ...doc.data() } as Request);
      });
      setRequests(list);
    }, (error) => {
      console.error('Error fetching requests for ResponderView:', error);
    });

    return () => unsub();
  }, [user]);

  useEffect(() => {
    if (!user) {
      setResponders([]);
      return;
    }
    // Subscribe to the logged-in responder's single document
    const docRef = doc(db, 'responders', user.uid);
    const unsub = onSnapshot(docRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        const profile: Responder = {
          id: docSnap.id,
          ...data,
          responderType: data.responderType || (data.type === 'ngo' ? 'organization' : 'individual'),
          orgName: data.orgName || data.org
        } as Responder;
        setResponders([profile]);
      } else {
        setResponders([]);
      }
    }, (error) => {
      console.error('Error fetching responder profile:', error);
    });

    return () => unsub();
  }, [user]);

  const currentResponderProfile = responders.find(r => r.id === user?.uid);

  useEffect(() => {
    if (currentResponderProfile) {
      const type = currentResponderProfile.responderType || 'individual';
      setOnboardType(type);
      setOnboardOrgName(type === 'organization' ? (currentResponderProfile.orgName || '') : (currentResponderProfile.name || ''));
      setOnboardContactPerson(currentResponderProfile.contactPerson || '');
      setOnboardPhone(currentResponderProfile.phone || '');
      setOnboardTotalManpower(currentResponderProfile.totalManpower || 10);
      setOnboardSkills(currentResponderProfile.skills || ['food', 'medicine', 'rescue', 'shelter', 'other']);
    }
  }, [currentResponderProfile]);

  // Filter requests assigned to this responder
  const assignedRequests = requests.filter(r => 
    r.matchedResponderId === user?.uid && r.status === 'matched'
  );

  const activeTasks = requests.filter(r => 
    r.matchedResponderId === user?.uid && 
    (r.status === 'accepted' || r.status === 'en_route' || r.status === 'in_progress')
  );

  // Filter requests for the self-service Open Pool matching registered skills
  const openPoolRequests = requests.filter(r => {
    if (r.status !== 'pending') return false;
    
    // Do not show if this specific responder has already declined this request
    if (r.declinedBy && Array.isArray(r.declinedBy) && r.declinedBy.includes(user?.uid)) {
      return false;
    }

    const responderSkills = currentResponderProfile?.skills || [];
    const requestCategory = r.category;

    const hasSkill = responderSkills.some(skill => {
      if (skill === requestCategory) return true;
      if ((skill === 'food' || skill === 'food_aid') && (requestCategory === 'food' || (requestCategory as string) === 'food_aid')) return true;
      return false;
    });

    return hasSkill;
  });

  // Category icon helper
  const getIcon = (cat: string) => {
    switch (cat) {
      case 'food': return <Utensils className="w-5 h-5 text-amber-500" />;
      case 'medicine': return <Pill className="w-5 h-5 text-emerald-500" />;
      case 'rescue': return <LifeBuoy className="w-5 h-5 text-rose-500" />;
      case 'shelter': return <Home className="w-5 h-5 text-blue-500" />;
      default: return <Package className="w-5 h-5 text-slate-500" />;
    }
  };

  // Urgency tag helper
  const getUrgencyBadge = (urgency: string) => {
    switch (urgency) {
      case 'critical':
        return <span className="bg-red-950 text-red-400 border border-red-900/40 text-[10px] font-bold uppercase px-2.5 py-1 rounded tracking-wider">CRITICAL</span>;
      case 'high':
        return <span className="bg-orange-950 text-orange-400 border border-orange-900/40 text-[10px] font-bold uppercase px-2.5 py-1 rounded tracking-wider">HIGH</span>;
      case 'medium':
        return <span className="bg-amber-950 text-amber-400 border border-amber-900/40 text-[10px] font-bold uppercase px-2.5 py-1 rounded tracking-wider">MEDIUM</span>;
      default:
        return <span className="bg-slate-800 text-slate-400 border border-slate-700 text-[10px] font-bold uppercase px-2.5 py-1 rounded tracking-wider">LOW</span>;
    }
  };

  // Status tag helper
  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return <span className="bg-rose-950/80 text-rose-300 border border-rose-800/40 text-[10px] font-semibold px-2.5 py-0.5 rounded-full">Pending</span>;
      case 'matched':
        return <span className="bg-amber-950/80 text-amber-300 border border-amber-800/40 text-[10px] font-semibold px-2.5 py-0.5 rounded-full">Awaiting Confirmation</span>;
      case 'accepted':
        return <span className="bg-emerald-950/80 text-emerald-300 border border-emerald-800/40 text-[10px] font-semibold px-2.5 py-0.5 rounded-full">Accepted</span>;
      case 'en_route':
        return <span className="bg-emerald-950/80 text-emerald-300 border border-emerald-800/40 text-[10px] font-semibold px-2.5 py-0.5 rounded-full">En Route</span>;
      case 'in_progress':
        return <span className="bg-blue-950/80 text-blue-300 border border-blue-800/40 text-[10px] font-semibold px-2.5 py-0.5 rounded-full">Dispatched</span>;
      default:
        return <span className="bg-slate-800 text-slate-300 text-[10px] font-semibold px-2.5 py-0.5 rounded-full">Delivered</span>;
    }
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setOnboardingLoading(true);
    try {
      const responderDocRef = doc(db, 'responders', user.uid);
      const updateData: any = {
        responderType: onboardType,
        skills: onboardSkills,
        onboarded: true,
        name: onboardOrgName.trim() || user.displayName || 'Verified Responder',
        phone: onboardPhone.trim(),
      };

      if (onboardType === 'organization') {
        updateData.orgName = onboardOrgName.trim();
        updateData.contactPerson = onboardContactPerson.trim();
        updateData.totalManpower = Number(onboardTotalManpower) || 10;
        // If they are newly onboarding, set availableManpower equal to totalManpower
        // If they are editing, keep availableManpower proportionally or reset it if requested
        if (currentResponderProfile && typeof currentResponderProfile.availableManpower === 'number') {
          // Proportionally scale or keep it within bound
          const currentUsed = (currentResponderProfile.totalManpower || 10) - currentResponderProfile.availableManpower;
          updateData.availableManpower = Math.max(0, (Number(onboardTotalManpower) || 10) - currentUsed);
        } else {
          updateData.availableManpower = Number(onboardTotalManpower) || 10;
        }
      } else {
        updateData.available = true;
      }

      await setDoc(responderDocRef, updateData, { merge: true });
      setIsEditingProfile(false);
    } catch (err: any) {
      console.error("Onboarding failed:", err);
      alert("Setup failed: " + (err.message || err));
    } finally {
      setOnboardingLoading(false);
    }
  };

  // Trigger matching engine run
  const triggerMatchingEngine = async () => {
    try {
      await fetch('/api/run-matching', { method: 'POST' });
    } catch (err) {
      console.error('Failed to trigger matching engine:', err);
    }
  };

  // Accept Flow
  const handleAccept = async (requestId: string) => {
    setActionLoading(requestId);
    setErrorNotification(null);
    setSuccessNotification(null);
    try {
      await runTransaction(db, async (transaction) => {
        const reqRef = doc(db, 'requests', requestId);
        const reqDoc = await transaction.get(reqRef);
        if (!reqDoc.exists()) throw new Error("Request does not exist!");
        
        const requestData = reqDoc.data() as Request;
        const personnelNeeded = requestData.personnelRequired || 1;
        const respId = user?.uid;
        if (!respId) throw new Error("No user ID!");

        const respRef = doc(db, 'responders', respId);
        const respDoc = await transaction.get(respRef);
        if (!respDoc.exists()) throw new Error("Responder profile not found!");
        
        const respData = respDoc.data();
        const rType = respData.responderType || (respData.type === 'ngo' ? 'organization' : 'individual');

        // Logic check for capacity
        if (rType === 'organization') {
          const available = respData.availableManpower || 0;
          if (available < personnelNeeded) {
            throw new Error(`Insufficient personnel! Need ${personnelNeeded}, have ${available}.`);
          }
          // Update NGO capacity
          transaction.update(respRef, {
            availableManpower: available - personnelNeeded
          });
        } else {
          // Individual volunteer
          transaction.update(respRef, {
            available: false
          });
        }

        // Update request status
        transaction.update(reqRef, {
          status: 'accepted',
          acceptedAt: Date.now()
        });
      });
      setSuccessNotification("Dispatch accepted successfully!");
    } catch (error: any) {
      console.error('Error accepting request:', error);
      const msg = error.message || 'Failed to accept dispatch.';
      setErrorNotification(msg);
      alert(msg);
    } finally {
      setActionLoading(null);
    }
  };

  // Decline Flow
  const handleDecline = async (requestId: string) => {
    setActionLoading(requestId);
    setErrorNotification(null);
    setSuccessNotification(null);
    try {
      const reqRef = doc(db, 'requests', requestId);
      const respId = user?.uid;

      // 1. Reset request back to pending & log decline
      await updateDoc(reqRef, {
        status: 'pending',
        matchedResponderId: null,
        matchReasoning: null,
        declinedBy: arrayUnion(respId)
      });

      // 2. Make responder available again
      if (respId) {
        const respRef = doc(db, 'responders', respId);
        await updateDoc(respRef, {
          available: true
        });
      }

      // 3. Trigger matching engine to re-run
      await triggerMatchingEngine();
      setSuccessNotification("Dispatch declined. Request returned to the pool.");
    } catch (error: any) {
      console.error('Error declining request:', error);
      const msg = error.message || 'Failed to decline dispatch.';
      setErrorNotification(msg);
      alert(msg);
    } finally {
      setActionLoading(null);
    }
  };

  const completedTasks = requests.filter(r => 
    r.matchedResponderId === user?.uid && r.status === 'delivered'
  );

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 8 * 1024 * 1024) {
      setProofError("Image file size exceeds 8MB limit. Please select a smaller photo.");
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      const img = new Image();
      img.src = reader.result as string;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 800;
        let width = img.width;
        let height = img.height;

        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', 0.75);
          setDeliveryPhoto(compressed);
          setProofError(null);
        } else {
          setDeliveryPhoto(reader.result as string);
          setProofError(null);
        }
      };
    };
    reader.readAsDataURL(file);
  };

  // Transition status further (e.g. Accept -> En Route, or En Route -> Completed with Delivery Proof)
  const handleUpdateStatus = async (
    requestId: string, 
    nextStatus: 'en_route' | 'delivered',
    proof?: { note: string; photoUrl?: string | null }
  ) => {
    setActionLoading(requestId);
    setErrorNotification(null);
    setSuccessNotification(null);
    try {
      if (nextStatus === 'delivered') {
        if (!proof || !proof.note || proof.note.trim().length < 3) {
          throw new Error("A valid delivery confirmation note is required to mark as delivered.");
        }

        await runTransaction(db, async (transaction) => {
          const reqRef = doc(db, 'requests', requestId);
          const reqDoc = await transaction.get(reqRef);
          if (!reqDoc.exists()) throw new Error("Request does not exist!");
          
          const requestData = reqDoc.data() as Request;
          const personnelReturned = requestData.personnelRequired || 1;
          const respId = user?.uid;
          if (!respId) throw new Error("No user ID!");

          const respRef = doc(db, 'responders', respId);
          const respDoc = await transaction.get(respRef);
          
          if (respDoc.exists()) {
            const respData = respDoc.data();
            const rType = respData.responderType || (respData.type === 'ngo' ? 'organization' : 'individual');

            if (rType === 'organization') {
              const available = respData.availableManpower || 0;
              transaction.update(respRef, {
                availableManpower: available + personnelReturned
              });
            } else {
              transaction.update(respRef, {
                available: true
              });
            }
          }

          const updatePayload: any = {
            status: 'delivered',
            deliveryTimestamp: Date.now(),
            deliveryNote: proof.note.trim()
          };
          if (proof.photoUrl) {
            updatePayload.deliveryPhotoUrl = proof.photoUrl;
          }

          transaction.update(reqRef, updatePayload);
        });
        
        await triggerMatchingEngine();
        setDeliveringRequest(null);
        setDeliveryNote('');
        setDeliveryPhoto(null);
        setSuccessNotification("Delivery proof verified & logged successfully! Relief task marked as Completed.");
      } else {
        const reqRef = doc(db, 'requests', requestId);
        await updateDoc(reqRef, { status: nextStatus });
        setSuccessNotification(`Request status updated to ${nextStatus.replace('_', ' ')}.`);
      }
    } catch (error: any) {
      console.error('Error updating status:', error);
      const msg = error.message || 'Failed to update status.';
      setErrorNotification(msg);
      alert(msg);
    } finally {
      setActionLoading(null);
    }
  };

  // Claim Flow from Open Emergencies Pool (Self-Service)
  const handleClaim = async (requestId: string) => {
    if (!user) return;
    setActionLoading(requestId);
    setErrorNotification(null);
    setSuccessNotification(null);
    try {
      const customPersonnel = claimPersonnel[requestId];
      await claimRequest(requestId, user.uid, customPersonnel);
      setSuccessNotification("Emergency request claimed successfully! Added to your Active Duty List.");
    } catch (error: any) {
      console.error('Error claiming request:', error);
      const msg = error.message || 'Failed to claim request.';
      setErrorNotification(msg);
      alert(msg);
    } finally {
      setActionLoading(null);
    }
  };

  // Sync Capacity tool to resolve any data inconsistencies
  const handleSyncCapacity = async () => {
    if (!user) return;
    setActionLoading("sync_capacity");
    setErrorNotification(null);
    setSuccessNotification(null);
    try {
      // 1. Filter our real-time active requests array to avoid dynamic CollectionQueries in transaction
      const activeUserTasks = requests.filter(r => 
        r.matchedResponderId === user.uid && 
        (r.status === 'accepted' || r.status === 'en_route' || r.status === 'in_progress')
      );

      await runTransaction(db, async (transaction) => {
        const respRef = doc(db, 'responders', user.uid);
        const respDoc = await transaction.get(respRef);
        if (!respDoc.exists()) throw new Error("Responder profile not found!");

        const respData = respDoc.data();
        const rType = respData.responderType || (respData.type === 'ngo' ? 'organization' : 'individual');

        if (rType === 'organization') {
          const total = respData.totalManpower || 10;
          // Calculate used personnel across all active tasks
          const totalUsed = activeUserTasks.reduce((sum, r) => sum + (r.personnelRequired || 1), 0);
          const computedAvailable = Math.max(0, total - totalUsed);

          transaction.update(respRef, {
            availableManpower: computedAvailable
          });
          setSuccessNotification(`Capacity successfully synchronized! Total: ${total}, Active Dispatches: ${activeUserTasks.length}, Assigned Personnel: ${totalUsed}, New Available Capacity: ${computedAvailable}/${total}.`);
        } else {
          // Individual volunteer
          const hasActiveTask = activeUserTasks.length > 0;
          transaction.update(respRef, {
            available: !hasActiveTask
          });
          setSuccessNotification(`Status successfully synchronized! Active Dispatches: ${activeUserTasks.length}, Availability set to ${!hasActiveTask ? 'Available' : 'On Active Duty'}.`);
        }
      });
    } catch (error: any) {
      console.error('Error syncing capacity:', error);
      const msg = error.message || 'Failed to sync capacity.';
      setErrorNotification(msg);
      alert(msg);
    } finally {
      setActionLoading(null);
    }
  };

  // 1. Auth check: Not logged in
  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[80vh] px-4">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-lg p-6 shadow-xl text-center text-white">
          <div className="w-12 h-12 bg-slate-800 rounded-full flex items-center justify-center mx-auto mb-4">
            <Lock className="w-6 h-6 text-slate-400" />
          </div>
          <h2 className="text-xl font-bold mb-2">Responder Access Required</h2>
          <p className="text-slate-400 text-sm mb-6 leading-relaxed">
            Please sign in to access your dispatch dashboard and view emergency requests matched to your profile.
          </p>
          <button
            onClick={signIn}
            className="w-full py-2.5 rounded-md bg-blue-600 hover:bg-blue-500 font-semibold text-sm transition duration-150 flex items-center justify-center gap-2"
          >
            Sign In with Google
          </button>
        </div>
      </div>
    );
  }

  // 2. Role check: Not responder
  if (role !== 'responder') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[80vh] px-4">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-lg p-6 shadow-xl text-center text-white">
          <div className="w-12 h-12 bg-amber-950 border border-amber-900 rounded-full flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-6 h-6 text-amber-500" />
          </div>
          <h2 className="text-xl font-bold mb-2">Unauthorized Role</h2>
          <p className="text-slate-400 text-sm mb-6 leading-relaxed">
            Your current account role is <span className="font-bold text-slate-200 uppercase">{role}</span>. You must switch your role to <span className="font-bold text-emerald-400">Responder</span> to access the active dispatch lists.
          </p>
          <button
            onClick={() => changeRole('responder')}
            className="w-full py-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 font-bold text-sm transition duration-150"
          >
            Switch to Responder Role
          </button>
        </div>
      </div>
    );
  }

  // 3. Profile loading check
  if (!currentResponderProfile) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[80vh] px-4">
        <Loader2 className="w-8 h-8 text-indigo-500 animate-spin mb-2" />
        <span className="text-sm text-slate-400">Loading responder credentials...</span>
      </div>
    );
  }

  // 4. Onboarding check & form render
  if (currentResponderProfile.onboarded === false || isEditingProfile) {
    return (
      <div className="max-w-xl mx-auto w-full px-4 py-12 text-slate-800">
        <div className="bg-white border border-slate-200 rounded-xl p-8 shadow-xl">
          <div className="mb-6 text-center">
            <h2 className="text-2xl font-black text-slate-900 tracking-tight">Responder Configuration</h2>
            <p className="text-sm text-slate-500 mt-1 leading-relaxed">
              Complete your profile setup to start receiving optimized dispatches.
            </p>
          </div>

          <form onSubmit={handleCompleteOnboarding} className="space-y-6">
            {/* Type Selector Cards */}
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">Responder Type</label>
              <div className="grid grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => setOnboardType('individual')}
                  className={`p-4 rounded-lg border-2 text-left transition ${
                    onboardType === 'individual'
                      ? 'border-emerald-500 bg-emerald-50/50'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="font-bold text-slate-900 text-sm">Individual Volunteer</div>
                  <div className="text-[11px] text-slate-500 mt-1 leading-normal">
                    Single responder deployed with custom skills.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setOnboardType('organization')}
                  className={`p-4 rounded-lg border-2 text-left transition ${
                    onboardType === 'organization'
                      ? 'border-emerald-500 bg-emerald-50/50'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="font-bold text-slate-900 text-sm">Disaster Response NGO</div>
                  <div className="text-[11px] text-slate-500 mt-1 leading-normal">
                    Coordinate dynamic dispatching across multiple personnel teams.
                  </div>
                </button>
              </div>
            </div>

            {/* Dynamic Fields */}
            {onboardType === 'organization' ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Organization Name</label>
                  <input
                    type="text"
                    required
                    value={onboardOrgName}
                    onChange={(e) => setOnboardOrgName(e.target.value)}
                    placeholder="e.g. Red Cross Hyderabad, SEEDS India"
                    className="w-full text-sm p-3 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 transition"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Contact Person Name</label>
                    <input
                      type="text"
                      required
                      value={onboardContactPerson}
                      onChange={(e) => setOnboardContactPerson(e.target.value)}
                      placeholder="e.g. Dr. Satish"
                      className="w-full text-sm p-3 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 transition"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Total Active Manpower</label>
                    <input
                      type="number"
                      required
                      min="1"
                      max="1000"
                      value={onboardTotalManpower}
                      onChange={(e) => setOnboardTotalManpower(Number(e.target.value) || 1)}
                      className="w-full text-sm p-3 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 transition"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={onboardOrgName}
                  onChange={(e) => setOnboardOrgName(e.target.value)}
                  placeholder={user.displayName || 'Emergency Responder'}
                  className="w-full text-sm p-3 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 transition"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Emergency Contact Number</label>
              <input
                type="tel"
                required
                value={onboardPhone}
                onChange={(e) => setOnboardPhone(e.target.value)}
                placeholder="e.g. +91 98480 22338"
                className="w-full text-sm p-3 border border-slate-200 rounded-md focus:outline-none focus:border-slate-800 transition"
              />
            </div>

            {/* Skills selection */}
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">Disaster Capabilities</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {['food', 'medicine', 'rescue', 'shelter', 'other'].map((skill) => {
                  const isChecked = onboardSkills.includes(skill);
                  return (
                    <button
                      type="button"
                      key={skill}
                      onClick={() => {
                        if (isChecked) {
                          setOnboardSkills(onboardSkills.filter(s => s !== skill));
                        } else {
                          setOnboardSkills([...onboardSkills, skill]);
                        }
                      }}
                      className={`px-3 py-2 rounded border text-xs font-semibold capitalize transition flex items-center justify-between ${
                        isChecked
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <span>{skill}</span>
                      {isChecked && <span className="text-emerald-500 font-bold">✓</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-3 pt-4">
              {isEditingProfile && (
                <button
                  type="button"
                  onClick={() => setIsEditingProfile(false)}
                  disabled={onboardingLoading}
                  className="flex-1 py-3 px-4 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 font-semibold text-sm transition"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={onboardingLoading}
                className="flex-[2] py-3 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-300 text-white rounded-md font-bold text-sm transition flex items-center justify-center gap-2"
              >
                {onboardingLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Saving Changes...
                  </>
                ) : (
                  'Complete Setup'
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto w-full px-4 py-6 text-slate-900">
      {/* Notifications */}
      {errorNotification && (
        <div className="bg-rose-50 border-l-4 border-rose-600 p-4 mb-4 rounded-md shadow-sm flex items-start justify-between">
          <div className="flex gap-2">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-rose-800 text-sm">Action Failed</h4>
              <p className="text-xs text-rose-700 mt-1 leading-relaxed">{errorNotification}</p>
            </div>
          </div>
          <button 
            onClick={() => setErrorNotification(null)}
            className="text-rose-400 hover:text-rose-600 font-bold text-xs px-2 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {successNotification && (
        <div className="bg-emerald-50 border-l-4 border-emerald-600 p-4 mb-4 rounded-md shadow-sm flex items-start justify-between">
          <div className="flex gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-emerald-800 text-sm">Success</h4>
              <p className="text-xs text-emerald-700 mt-1 leading-relaxed">{successNotification}</p>
            </div>
          </div>
          <button 
            onClick={() => setSuccessNotification(null)}
            className="text-emerald-400 hover:text-emerald-600 font-bold text-xs px-2 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Profile Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-lg p-4 mb-6 text-white flex flex-col md:flex-row items-center justify-between gap-4 shadow-md">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-emerald-950 border border-emerald-800 flex items-center justify-center font-bold text-emerald-400">
            {currentResponderProfile?.name ? currentResponderProfile.name[0].toUpperCase() : 'R'}
          </div>
          <div className="text-left">
            <h2 className="font-bold text-sm text-slate-100">{currentResponderProfile?.name || user.displayName || 'Emergency Responder'}</h2>
            <p className="text-xs text-slate-400">
              Verified Unit: <span className="text-emerald-400 font-mono font-bold">{currentResponderProfile?.responderType === 'organization' ? 'ORGANIZATION' : 'INDIVIDUAL'}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs font-mono flex-wrap justify-end">
          {currentResponderProfile?.responderType === 'organization' && (
            <div className="flex flex-col items-end gap-1 min-w-[120px]">
              <div className="flex justify-between w-full text-[10px] uppercase font-bold text-slate-500">
                <span>Personnel Capacity</span>
                <span>{currentResponderProfile.availableManpower}/{currentResponderProfile.totalManpower}</span>
              </div>
              <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-emerald-500 transition-all duration-500" 
                  style={{ width: `${((currentResponderProfile.availableManpower || 0) / (currentResponderProfile.totalManpower || 1)) * 100}%` }}
                />
              </div>
            </div>
          )}
          
          <div className="flex items-center gap-1.5 bg-slate-950 px-3 py-1.5 rounded border border-slate-800">
            <span className="text-slate-500">Trust Score:</span>
            <span className="text-amber-400 font-bold">{currentResponderProfile?.trustScore || 98}%</span>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-950 px-3 py-1.5 rounded border border-slate-800">
            <span className="text-slate-500">Status:</span>
            {currentResponderProfile?.responderType === 'organization' ? (
              <span className="text-emerald-400 font-bold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                Capacity Available
              </span>
            ) : currentResponderProfile?.available ? (
              <span className="text-emerald-400 font-bold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                Available for Dispatch
              </span>
            ) : (
              <span className="text-orange-400 font-bold">On Active Duty</span>
            )}
          </div>
          <button
            onClick={() => setShowInventoryModal(true)}
            className="px-3 py-1.5 rounded bg-blue-700 hover:bg-blue-600 font-bold text-slate-100 transition duration-150 cursor-pointer text-[11px] leading-none uppercase tracking-wide shadow-sm flex items-center gap-1 shrink-0"
            title="Open live stock inventory manager"
          >
            <Package className="w-3.5 h-3.5 text-amber-300" />
            <span>Stock Inventory</span>
          </button>
          <button
            onClick={handleSyncCapacity}
            disabled={actionLoading !== null}
            className="px-3 py-1.5 rounded bg-amber-700 hover:bg-amber-600 disabled:bg-slate-800 font-bold text-slate-100 transition duration-150 cursor-pointer text-[11px] leading-none uppercase tracking-wide shadow-sm flex items-center gap-1 shrink-0"
            title="Recalculate available capacity based on active dispatches to fix any state inconsistencies."
          >
            {actionLoading === 'sync_capacity' ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              'Sync Capacity'
            )}
          </button>
          <button
            onClick={() => setIsEditingProfile(true)}
            className="px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-600 font-bold text-slate-100 transition duration-150 cursor-pointer text-[11px] leading-none uppercase tracking-wide shadow-sm"
          >
            Manage Profile
          </button>
        </div>
      </div>

      {/* Navigation tabs */}
      <div className="flex border-b border-slate-200 mb-6">
        <button
          onClick={() => setActiveTab('assigned')}
          className={`px-5 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition duration-150 flex items-center gap-2 cursor-pointer ${
            activeTab === 'assigned'
              ? 'border-slate-900 text-slate-900 font-black'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <span>Pending Dispatches</span>
          {assignedRequests.length > 0 && (
            <span className="bg-red-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full animate-pulse">
              {assignedRequests.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('open')}
          className={`px-5 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition duration-150 flex items-center gap-2 cursor-pointer ${
            activeTab === 'open'
              ? 'border-slate-900 text-slate-900 font-black'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <span>Open Emergencies Pool</span>
          {openPoolRequests.length > 0 && (
            <span className="bg-amber-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
              {openPoolRequests.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('active')}
          className={`px-5 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition duration-150 flex items-center gap-2 cursor-pointer ${
            activeTab === 'active'
              ? 'border-slate-900 text-slate-900 font-black'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <span>Active Duty List</span>
          {activeTasks.length > 0 && (
            <span className="bg-blue-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
              {activeTasks.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('completed')}
          className={`px-5 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition duration-150 flex items-center gap-2 cursor-pointer ${
            activeTab === 'completed'
              ? 'border-emerald-600 text-emerald-700 font-black'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <span>Completed Dispatches</span>
          {completedTasks.length > 0 && (
            <span className="bg-emerald-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
              {completedTasks.length}
            </span>
          )}
        </button>
      </div>

      {/* Tab contents */}
      {activeTab === 'assigned' && (
        <div className="space-y-4">
          {assignedRequests.length === 0 ? (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-12 text-center text-slate-500 flex flex-col items-center justify-center gap-3">
              <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                <Navigation className="w-6 h-6 text-slate-400" />
              </div>
              <div>
                <p className="font-bold text-slate-700 text-sm">No Pending Dispatches</p>
                <p className="text-xs text-slate-400 mt-1 max-w-sm">
                  You have no pending rescue or relief matches. When an incident matches your skill set and location, it will appear here instantly.
                </p>
              </div>
            </div>
          ) : (
            assignedRequests.map((req) => (
              <div 
                key={req.id}
                className="bg-white border border-slate-200 rounded-lg shadow-sm hover:shadow-md transition duration-150 overflow-hidden flex flex-col"
              >
                {/* Header row */}
                <div className="bg-slate-900 px-4 py-3 flex items-center justify-between text-white border-b border-slate-800">
                  <div className="flex items-center gap-2">
                    {getIcon(req.category)}
                    <span className="font-black text-xs uppercase tracking-wider">{req.category} Relief Request</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {getUrgencyBadge(req.urgency)}
                    {getStatusBadge(req.status)}
                  </div>
                </div>

                {/* Content body */}
                <div className="p-4 space-y-4 flex-grow">
                  <div className="flex justify-between items-start">
                    <div className="flex-grow">
                      <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Request Description</h3>
                      <p className="text-sm text-slate-800 leading-relaxed font-medium">
                        {req.description || 'Requesting emergency relief.'}
                      </p>
                    </div>
                    <div className="bg-slate-100 rounded p-2 text-center min-w-[80px]">
                      <div className="text-[9px] font-bold text-slate-500 uppercase">Personnel</div>
                      <div className="text-lg font-black text-slate-800 leading-none mt-1">{req.personnelRequired || 1}</div>
                    </div>
                  </div>

                  {/* Advanced Triage details (People Affected, Hazards & Access Constraints) */}
                  {(req.peopleAffected || req.currentSituation || (req.hazards && req.hazards.length > 0) || req.bestAccess || req.startedTime) && (
                    <div className="bg-slate-50 border border-slate-200/60 p-3 rounded-lg text-xs space-y-2.5 leading-normal text-slate-700 shadow-inner">
                      {/* People Affected Row */}
                      {req.peopleAffected && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-500 text-[10px] uppercase tracking-wider">👤 Affected:</span>
                          <span className="bg-slate-200 text-slate-800 text-[10px] px-2 py-0.5 rounded font-bold">
                            Total: {req.peopleAffected.total || 1}
                          </span>
                          {req.peopleAffected.children > 0 && (
                            <span className="bg-blue-50 border border-blue-200 text-[10px] text-blue-800 px-2 py-0.5 rounded font-bold">
                              👶 Children: {req.peopleAffected.children}
                            </span>
                          )}
                          {req.peopleAffected.elderly > 0 && (
                            <span className="bg-amber-50 border border-amber-200 text-[10px] text-amber-800 px-2 py-0.5 rounded font-bold">
                              👵 Elderly: {req.peopleAffected.elderly}
                            </span>
                          )}
                          {req.peopleAffected.disabled > 0 && (
                            <span className="bg-red-50 border border-red-200 text-[10px] text-red-800 px-2 py-0.5 rounded font-bold">
                              ♿ Disabled: {req.peopleAffected.disabled}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Current Situation and Best Access */}
                      {(req.currentSituation || req.bestAccess || req.startedTime) && (
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-500 pt-2 border-t border-slate-100">
                          {req.currentSituation && (
                            <div className="flex items-center gap-1 text-[11px]">
                              <span className="text-slate-400">Situation:</span>
                              <span className="font-bold text-slate-800 capitalize">
                                {req.currentSituation.replace(/_/g, ' ')}
                              </span>
                            </div>
                          )}
                          {req.bestAccess && (
                            <div className="flex items-center gap-1 text-[11px]">
                              <span className="text-slate-300">|</span>
                              <span className="text-slate-400">Access:</span>
                              <span className="font-bold text-slate-800 capitalize">
                                {req.bestAccess.replace(/_/g, ' ')}
                              </span>
                            </div>
                          )}
                          {req.startedTime && (
                            <div className="flex items-center gap-1 text-[11px]">
                              <span className="text-slate-300">|</span>
                              <span className="text-slate-400">Started:</span>
                              <span className="font-bold text-slate-800">
                                {req.startedTime === 'under_1h' ? '<1h ago' : req.startedTime === '1_3h' ? '1-3h ago' : req.startedTime === '3_6h' ? '3-6h ago' : '6h+ ago'}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Hazards */}
                      {req.hazards && req.hazards.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                          <span className="font-bold text-slate-500 text-[10px] uppercase tracking-wider shrink-0">⚠️ Hazards:</span>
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
                              <span key={i} className="bg-orange-50 border border-orange-200 text-orange-800 px-2 py-0.5 rounded text-[10px] font-bold">
                                {labelMap[h] || h.replace(/_/g, ' ')}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Dispatch Location and Map Link */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Requester & Contact</h3>
                      <div className="flex flex-col gap-1 text-xs text-slate-700 font-medium">
                        <div className="flex items-center gap-2">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          <span>{req.requesterName}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          <a href={`tel:${req.requesterPhone}`} className="text-blue-600 hover:underline">{req.requesterPhone}</a>
                        </div>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Incident Location</h3>
                      <div className="flex flex-col gap-1 text-xs text-slate-700 font-medium">
                        <div className="flex items-center gap-2">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          <span className="font-mono">Lat: {req.lat.toFixed(5)}, Lng: {req.lng.toFixed(5)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Map className="w-3.5 h-3.5 text-slate-400" />
                          <a 
                            href={`https://www.google.com/maps/search/?api=1&query=${req.lat},${req.lng}`}
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="text-blue-600 hover:underline flex items-center gap-1 font-semibold"
                          >
                            Open in Google Maps
                          </a>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* AI Match Reasoning Block */}
                  {req.matchReasoning && (
                    <div className="bg-amber-50/50 border border-amber-200/80 rounded p-3 text-slate-800 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-black text-amber-800">
                          <Brain className="w-4 h-4 text-amber-600 animate-pulse" />
                          <span>AI MATCHING ENGINE</span>
                        </div>
                        <button
                          onClick={() => toggleExpand(req.id)}
                          className="px-2 py-1 text-[10px] font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded transition duration-150 cursor-pointer flex items-center gap-1"
                        >
                          <span>{isExpanded(req.id) ? 'Hide' : 'Why this match?'}</span>
                          {isExpanded(req.id) ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        </button>
                      </div>

                      {isExpanded(req.id) && (
                        <div className="space-y-3.5 mt-2">
                          {/* Plain English Summary Explanation */}
                          <div className="bg-white p-2.5 border-l-2 border-amber-500 rounded-r shadow-xs">
                            <p className="text-xs text-slate-800 font-medium leading-relaxed">
                              Matched because this responder was closest with sufficient trust score for a <span className="font-bold text-amber-700 capitalize">{req.urgency}</span> urgency request.
                            </p>
                          </div>

                          <p className="text-xs italic text-slate-600 leading-normal">
                            "{req.matchReasoning.match_reason_summary}"
                          </p>

                          {/* Score Breakdown list */}
                          <div className="text-xs space-y-2 p-3 rounded bg-white border border-amber-100 font-mono text-slate-700">
                            <div className="flex justify-between items-center text-[10px] text-slate-400 font-sans font-bold border-b border-slate-100 pb-1 mb-2">
                              <span>DECISION METRIC</span>
                              <span>WEIGHT CONTRIBUTION</span>
                            </div>
                            
                            <div className="flex justify-between">
                              <span className="text-slate-500">Urgency Weight ({req.urgency.toUpperCase()})</span>
                              <span className="font-bold text-slate-900">+{req.matchReasoning.urgency_weight}</span>
                            </div>
                            
                            <div className="flex justify-between">
                              <span className="text-slate-500">Distance Penalty ({(req.matchReasoning.distance_km).toFixed(1)}km away)</span>
                              <span className="font-bold text-red-600">-${(req.matchReasoning.distance_km * 5).toFixed(1)}</span>
                            </div>
                            
                            <div className="flex justify-between">
                              <span className="text-slate-500">Trust Score ({(req.matchReasoning.trust_score).toFixed(0)}% reliability)</span>
                              <span className="font-bold text-emerald-600">+{(req.matchReasoning.trust_score * 0.1).toFixed(1)}</span>
                            </div>
                            
                            <div className="flex justify-between border-t border-slate-100 pt-1.5">
                              <span className="text-slate-500">Disaster Zone Bonus</span>
                              <span className="font-bold text-purple-600">+15.0</span>
                            </div>
                            
                            <div className="border-t border-slate-200 my-2 pt-2 flex justify-between text-xs font-black font-sans text-slate-800">
                              <span className="uppercase tracking-wider">Total Priority Score</span>
                              <span className="text-amber-700 font-mono font-bold">
                                {(req.matchReasoning.urgency_weight - (req.matchReasoning.distance_km * 5) + (req.matchReasoning.trust_score * 0.1) + 15).toFixed(1)}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Footer Buttons */}
                <div className="bg-slate-50 px-4 py-3 border-t border-slate-100 flex items-center justify-end gap-3 shrink-0">
                  <button
                    onClick={() => handleDecline(req.id)}
                    disabled={actionLoading !== null}
                    className="px-4 py-2 border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50 text-xs font-bold rounded transition duration-150 flex items-center gap-1.5 cursor-pointer"
                  >
                    {actionLoading === req.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <X className="w-3.5 h-3.5" />
                    )}
                    Decline Match
                  </button>

                  <button
                    onClick={() => handleAccept(req.id)}
                    disabled={actionLoading !== null}
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 text-xs font-bold rounded shadow-sm hover:shadow transition duration-150 flex items-center gap-1.5 cursor-pointer"
                  >
                    {actionLoading === req.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    Accept & Dispatch
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'open' && (
        <div className="space-y-4">
          {openPoolRequests.length === 0 ? (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-12 text-center text-slate-500 flex flex-col items-center justify-center gap-3">
              <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                <AlertTriangle className="w-6 h-6 text-slate-400" />
              </div>
              <div>
                <p className="font-bold text-slate-700 text-sm">No Open Emergencies Match Your Skills</p>
                <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                  There are currently no pending emergency requests in the open pool that match your registered disaster capabilities: <span className="font-bold text-emerald-600">[{currentResponderProfile?.skills?.join(', ')}]</span>.
                </p>
              </div>
            </div>
          ) : (
            openPoolRequests.map((req) => {
              const selectedCount = claimPersonnel[req.id] ?? req.personnelRequired ?? 1;
              const availableCount = currentResponderProfile?.availableManpower ?? 0;
              const hasEnoughCapacity = currentResponderProfile?.responderType === 'organization' ? (availableCount >= selectedCount) : (currentResponderProfile?.available !== false);

              return (
                <div 
                  key={req.id}
                  className="bg-white border border-slate-200 rounded-lg shadow-sm hover:shadow-md transition duration-150 overflow-hidden flex flex-col"
                >
                  {/* Header row */}
                  <div className="bg-slate-900 px-4 py-3 flex items-center justify-between text-white border-b border-slate-800">
                    <div className="flex items-center gap-2">
                      {getIcon(req.category)}
                      <span className="font-black text-xs uppercase tracking-wider">{req.category} Relief Request (Open Pool)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {getUrgencyBadge(req.urgency)}
                      <span className="bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-semibold px-2.5 py-0.5 rounded-full">Open Pool</span>
                    </div>
                  </div>

                  {/* Content body */}
                  <div className="p-4 space-y-4 flex-grow">
                    <div className="flex justify-between items-start">
                      <div className="flex-grow">
                        <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Request Description</h3>
                        <p className="text-sm text-slate-800 leading-relaxed font-medium">
                          {req.description || 'Requesting emergency relief.'}
                        </p>
                      </div>
                      <div className="bg-slate-100 rounded p-2 text-center min-w-[80px]">
                        <div className="text-[9px] font-bold text-slate-500 uppercase">Personnel</div>
                        <div className="text-lg font-black text-slate-800 leading-none mt-1">{req.personnelRequired || 1}</div>
                      </div>
                    </div>

                    {/* Advanced Triage details (People Affected, Hazards & Access Constraints) */}
                    {(req.peopleAffected || req.currentSituation || (req.hazards && req.hazards.length > 0) || req.bestAccess || req.startedTime) && (
                      <div className="bg-slate-50 border border-slate-200/60 p-3 rounded-lg text-xs space-y-2.5 leading-normal text-slate-700 shadow-inner">
                        {/* People Affected Row */}
                        {req.peopleAffected && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-slate-500 text-[10px] uppercase tracking-wider">👤 Affected:</span>
                            <span className="bg-slate-200 text-slate-800 text-[10px] px-2 py-0.5 rounded font-bold">
                              Total: {req.peopleAffected.total || 1}
                            </span>
                            {req.peopleAffected.children > 0 && (
                              <span className="bg-blue-50 border border-blue-200 text-[10px] text-blue-800 px-2 py-0.5 rounded font-bold">
                                👶 Children: {req.peopleAffected.children}
                              </span>
                            )}
                            {req.peopleAffected.elderly > 0 && (
                              <span className="bg-amber-50 border border-amber-200 text-[10px] text-amber-800 px-2 py-0.5 rounded font-bold">
                                👵 Elderly: {req.peopleAffected.elderly}
                              </span>
                            )}
                            {req.peopleAffected.disabled > 0 && (
                              <span className="bg-red-50 border border-red-200 text-[10px] text-red-800 px-2 py-0.5 rounded font-bold">
                                ♿ Disabled: {req.peopleAffected.disabled}
                              </span>
                            )}
                          </div>
                        )}

                        {/* Current Situation and Best Access */}
                        {(req.currentSituation || req.bestAccess || req.startedTime) && (
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-500 pt-2 border-t border-slate-100">
                            {req.currentSituation && (
                              <div className="flex items-center gap-1 text-[11px]">
                                <span className="text-slate-400">Situation:</span>
                                <span className="font-bold text-slate-800 capitalize">
                                  {req.currentSituation.replace(/_/g, ' ')}
                                </span>
                              </div>
                            )}
                            {req.bestAccess && (
                              <div className="flex items-center gap-1 text-[11px]">
                                <span className="text-slate-300">|</span>
                                <span className="text-slate-400">Access:</span>
                                <span className="font-bold text-slate-800 capitalize">
                                  {req.bestAccess.replace(/_/g, ' ')}
                                </span>
                              </div>
                            )}
                            {req.startedTime && (
                              <div className="flex items-center gap-1 text-[11px]">
                                <span className="text-slate-300">|</span>
                                <span className="text-slate-400">Started:</span>
                                <span className="font-bold text-slate-800">
                                  {req.startedTime === 'under_1h' ? '<1h ago' : req.startedTime === '1_3h' ? '1-3h ago' : req.startedTime === '3_6h' ? '3-6h ago' : '6h+ ago'}
                                </span>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Hazards */}
                        {req.hazards && req.hazards.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                            <span className="font-bold text-slate-500 text-[10px] uppercase tracking-wider shrink-0">⚠️ Hazards:</span>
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
                                <span key={i} className="bg-orange-50 border border-orange-200 text-orange-800 px-2 py-0.5 rounded text-[10px] font-bold">
                                  {labelMap[h] || h.replace(/_/g, ' ')}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Dispatch Location and Map Link */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
                      <div>
                        <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Requester & Contact</h3>
                        <div className="flex flex-col gap-1 text-xs text-slate-700 font-medium">
                          <div className="flex items-center gap-2">
                            <User className="w-3.5 h-3.5 text-slate-400" />
                            <span>{req.requesterName}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Phone className="w-3.5 h-3.5 text-slate-400" />
                            <a href={`tel:${req.requesterPhone}`} className="text-blue-600 hover:underline">{req.requesterPhone}</a>
                          </div>
                        </div>
                      </div>

                      <div>
                        <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Incident Location</h3>
                        <div className="flex flex-col gap-1 text-xs text-slate-700 font-medium">
                          <div className="flex items-center gap-2">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            <span className="font-mono">Lat: {req.lat.toFixed(5)}, Lng: {req.lng.toFixed(5)}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Map className="w-3.5 h-3.5 text-slate-400" />
                            <a 
                              href={`https://www.google.com/maps/search/?api=1&query=${req.lat},${req.lng}`}
                              target="_blank" 
                              rel="noopener noreferrer"
                              className="text-blue-600 hover:underline flex items-center gap-1 font-semibold"
                            >
                              Open in Google Maps
                            </a>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Footer Claim Actions */}
                  <div className="bg-slate-50 px-4 py-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4 shrink-0">
                    {currentResponderProfile?.responderType === 'organization' ? (
                      <div className="flex items-center gap-3 bg-white border border-slate-200 rounded px-3 py-1.5 w-full sm:w-auto shadow-xs">
                        <div className="flex flex-col">
                          <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wide">Assign Personnel</span>
                          <span className="text-[11px] font-mono text-emerald-600 font-bold">Capacity: {availableCount} available</span>
                        </div>
                        <input
                          type="number"
                          min={1}
                          max={availableCount || 1}
                          value={selectedCount}
                          onChange={(e) => {
                            const val = Math.max(1, Math.min(Number(e.target.value) || 1, availableCount));
                            setClaimPersonnel(prev => ({ ...prev, [req.id]: val }));
                          }}
                          className="w-16 p-1 text-xs border border-slate-200 rounded bg-white font-bold text-slate-800 text-center focus:outline-none focus:border-slate-800 transition"
                        />
                      </div>
                    ) : (
                      <div className="text-xs text-slate-500 font-medium">
                        {currentResponderProfile?.available ? (
                          <span className="text-emerald-600 font-semibold flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Ready to claim immediately
                          </span>
                        ) : (
                          <span className="text-amber-600 font-semibold">Currently on another mission</span>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                      <button
                        onClick={() => handleClaim(req.id)}
                        disabled={actionLoading !== null || !hasEnoughCapacity}
                        className="w-full sm:w-auto px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-black uppercase tracking-wider rounded shadow-sm hover:shadow transition duration-150 flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {actionLoading === req.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        {currentResponderProfile?.responderType === 'organization' ? 'Deploy & Claim' : 'Claim Emergency'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {activeTab === 'active' && (
        <div className="space-y-4">
          {activeTasks.length === 0 ? (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-12 text-center text-slate-500 flex flex-col items-center justify-center gap-3">
              <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                <CheckCircle2 className="w-6 h-6 text-slate-400" />
              </div>
              <div>
                <p className="font-bold text-slate-700 text-sm">No Active Tasks</p>
                <p className="text-xs text-slate-400 mt-1 max-w-sm">
                  You are currently not deployed to any accepted tasks. Select "Accept" on any pending matches to get started.
                </p>
              </div>
            </div>
          ) : (
            activeTasks.map((req) => (
              <div 
                key={req.id}
                className="bg-white border border-slate-200 rounded-lg shadow-sm hover:shadow-md transition duration-150 overflow-hidden flex flex-col"
              >
                {/* Header row */}
                <div className="bg-slate-900 px-4 py-3 flex items-center justify-between text-white border-b border-slate-800">
                  <div className="flex items-center gap-2">
                    {getIcon(req.category)}
                    <span className="font-black text-xs uppercase tracking-wider">{req.category} Relief Request</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {getUrgencyBadge(req.urgency)}
                    {getStatusBadge(req.status)}
                  </div>
                </div>

                {/* Content body */}
                <div className="p-4 space-y-4 flex-grow">
                  <div className="flex justify-between items-start">
                    <div className="flex-grow">
                      <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Request Description</h3>
                      <p className="text-sm text-slate-800 leading-relaxed font-medium">
                        {req.description || 'Requesting emergency relief.'}
                      </p>
                    </div>
                    <div className="bg-slate-100 rounded p-2 text-center min-w-[80px]">
                      <div className="text-[9px] font-bold text-slate-500 uppercase">Personnel</div>
                      <div className="text-lg font-black text-slate-800 leading-none mt-1">{req.personnelRequired || 1}</div>
                    </div>
                  </div>

                  {/* Advanced Triage details (People Affected, Hazards & Access Constraints) */}
                  {(req.peopleAffected || req.currentSituation || (req.hazards && req.hazards.length > 0) || req.bestAccess || req.startedTime) && (
                    <div className="bg-slate-50 border border-slate-200/60 p-3 rounded-lg text-xs space-y-2.5 leading-normal text-slate-700 shadow-inner">
                      {/* People Affected Row */}
                      {req.peopleAffected && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-500 text-[10px] uppercase tracking-wider">👤 Affected:</span>
                          <span className="bg-slate-200 text-slate-800 text-[10px] px-2 py-0.5 rounded font-bold">
                            Total: {req.peopleAffected.total || 1}
                          </span>
                          {req.peopleAffected.children > 0 && (
                            <span className="bg-blue-50 border border-blue-200 text-[10px] text-blue-800 px-2 py-0.5 rounded font-bold">
                              👶 Children: {req.peopleAffected.children}
                            </span>
                          )}
                          {req.peopleAffected.elderly > 0 && (
                            <span className="bg-amber-50 border border-amber-200 text-[10px] text-amber-800 px-2 py-0.5 rounded font-bold">
                              👵 Elderly: {req.peopleAffected.elderly}
                            </span>
                          )}
                          {req.peopleAffected.disabled > 0 && (
                            <span className="bg-red-50 border border-red-200 text-[10px] text-red-800 px-2 py-0.5 rounded font-bold">
                              ♿ Disabled: {req.peopleAffected.disabled}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Current Situation and Best Access */}
                      {(req.currentSituation || req.bestAccess || req.startedTime) && (
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-500 pt-2 border-t border-slate-100">
                          {req.currentSituation && (
                            <div className="flex items-center gap-1 text-[11px]">
                              <span className="text-slate-400">Situation:</span>
                              <span className="font-bold text-slate-800 capitalize">
                                {req.currentSituation.replace(/_/g, ' ')}
                              </span>
                            </div>
                          )}
                          {req.bestAccess && (
                            <div className="flex items-center gap-1 text-[11px]">
                              <span className="text-slate-300">|</span>
                              <span className="text-slate-400">Access:</span>
                              <span className="font-bold text-slate-800 capitalize">
                                {req.bestAccess.replace(/_/g, ' ')}
                              </span>
                            </div>
                          )}
                          {req.startedTime && (
                            <div className="flex items-center gap-1 text-[11px]">
                              <span className="text-slate-300">|</span>
                              <span className="text-slate-400">Started:</span>
                              <span className="font-bold text-slate-800">
                                {req.startedTime === 'under_1h' ? '<1h ago' : req.startedTime === '1_3h' ? '1-3h ago' : req.startedTime === '3_6h' ? '3-6h ago' : '6h+ ago'}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Hazards */}
                      {req.hazards && req.hazards.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                          <span className="font-bold text-slate-500 text-[10px] uppercase tracking-wider shrink-0">⚠️ Hazards:</span>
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
                              <span key={i} className="bg-orange-50 border border-orange-200 text-orange-800 px-2 py-0.5 rounded text-[10px] font-bold">
                                {labelMap[h] || h.replace(/_/g, ' ')}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Dispatch Location and Map Link */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Requester & Contact</h3>
                      <div className="flex flex-col gap-1 text-xs text-slate-700 font-medium">
                        <div className="flex items-center gap-2">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          <span>{req.requesterName}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          <a href={`tel:${req.requesterPhone}`} className="text-blue-600 hover:underline">{req.requesterPhone}</a>
                        </div>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Incident Location</h3>
                      <div className="flex flex-col gap-1 text-xs text-slate-700 font-medium">
                        <div className="flex items-center gap-2">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          <span className="font-mono">Lat: {req.lat.toFixed(5)}, Lng: {req.lng.toFixed(5)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Map className="w-3.5 h-3.5 text-slate-400" />
                          <a 
                            href={`https://www.google.com/maps/search/?api=1&query=${req.lat},${req.lng}`}
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="text-blue-600 hover:underline flex items-center gap-1 font-semibold"
                          >
                            Open in Google Maps
                          </a>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer Buttons for state transition */}
                <div className="bg-slate-50 px-4 py-3 border-t border-slate-100 flex items-center justify-end gap-3 shrink-0">
                  {req.status === 'accepted' ? (
                    <button
                      onClick={() => handleUpdateStatus(req.id, 'en_route')}
                      disabled={actionLoading !== null}
                      className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50 text-xs font-bold rounded shadow-sm hover:shadow transition duration-150 flex items-center gap-1.5 cursor-pointer"
                    >
                      {actionLoading === req.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Navigation className="w-3.5 h-3.5" />
                      )}
                      Confirm En Route
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        setDeliveringRequest(req);
                        setDeliveryNote('');
                        setDeliveryPhoto(null);
                        setProofError(null);
                      }}
                      disabled={actionLoading !== null}
                      className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 text-xs font-bold rounded shadow-sm hover:shadow transition duration-150 flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark as Delivered / Completed
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Completed Dispatches Tab */}
      {activeTab === 'completed' && (
        <div className="space-y-4">
          {completedTasks.length === 0 ? (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-12 text-center text-slate-500 flex flex-col items-center justify-center gap-3">
              <div className="w-12 h-12 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-600">
                <ShieldCheck className="w-6 h-6 text-emerald-600" />
              </div>
              <div>
                <p className="font-bold text-slate-700 text-sm">No Completed Deliveries Yet</p>
                <p className="text-xs text-slate-400 mt-1 max-w-sm">
                  When you complete active relief missions and submit delivery notes & photo proof, your verified delivery records will be logged here.
                </p>
              </div>
            </div>
          ) : (
            completedTasks.map((req) => (
              <div 
                key={req.id}
                className="bg-white border border-emerald-200/80 rounded-lg shadow-sm hover:shadow transition duration-150 overflow-hidden flex flex-col"
              >
                {/* Header Banner */}
                <div className="bg-emerald-50 px-4 py-2.5 border-b border-emerald-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span className="font-bold text-xs text-emerald-900 uppercase tracking-wider">
                      Verified Delivery Record
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold text-emerald-700">
                    <Clock className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{req.deliveryTimestamp ? new Date(req.deliveryTimestamp).toLocaleString() : 'Delivered'}</span>
                  </div>
                </div>

                <div className="p-4 space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        {getCategoryIcon(req.category)}
                        <h3 className="font-bold text-slate-900 text-sm capitalize">
                          {req.category || 'Relief Delivery'}
                        </h3>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">{req.description}</p>
                    </div>
                  </div>

                  {/* Delivery Note & Photo Proof Block */}
                  <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <FileText className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Delivery Confirmation Note:</span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed font-medium pl-5 italic">
                      "{req.deliveryNote || 'Relief items delivered and verified on site.'}"
                    </p>

                    {req.deliveryPhotoUrl && (
                      <div className="pt-2 border-t border-slate-200/60 mt-2">
                        <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                          <ImageIcon className="w-3 h-3 text-emerald-600" />
                          <span>Photo Proof Attached</span>
                        </div>
                        <button
                          onClick={() => setPreviewImageModal(req.deliveryPhotoUrl || null)}
                          className="relative group overflow-hidden rounded border border-slate-300 max-w-[200px] block cursor-pointer"
                        >
                          <img 
                            src={req.deliveryPhotoUrl} 
                            alt="Delivery Proof" 
                            className="w-full h-28 object-cover group-hover:scale-105 transition duration-200"
                          />
                          <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition duration-150 flex items-center justify-center text-white text-[10px] font-bold">
                            Click to Expand
                          </div>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Requester Details */}
                  <div className="flex items-center justify-between text-xs text-slate-500 border-t border-slate-100 pt-2.5">
                    <div><strong>Recipient:</strong> {req.requesterName || 'Citizen'} ({req.requesterPhone || 'N/A'})</div>
                    <div><strong>Headcount Fulfilled:</strong> {req.personnelRequired || 1}</div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Delivery Proof Verification Modal */}
      {deliveringRequest && (
        <div className="fixed inset-0 z-[2000] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh] animate-fadeIn">
            {/* Modal Header */}
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-white">Delivery Proof Verification</h3>
                  <p className="text-[11px] text-slate-400">Log handover details & optional photo for trust validation</p>
                </div>
              </div>
              <button 
                onClick={() => {
                  setDeliveringRequest(null);
                  setDeliveryNote('');
                  setDeliveryPhoto(null);
                  setProofError(null);
                }}
                className="text-slate-400 hover:text-white transition p-1 hover:bg-slate-800 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4">
              {/* Request Context Box */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-700 flex items-start gap-3">
                <div className="p-2 bg-emerald-100 text-emerald-800 rounded shrink-0">
                  {getCategoryIcon(deliveringRequest.category)}
                </div>
                <div>
                  <div className="font-bold text-slate-900 capitalize text-sm">
                    {deliveringRequest.category} Relief Mission
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    Recipient: <strong>{deliveringRequest.requesterName || 'Citizen'}</strong> ({deliveringRequest.requesterPhone})
                  </div>
                  <div className="text-slate-500 text-[11px]">
                    Location: {deliveringRequest.lat.toFixed(4)}, {deliveringRequest.lng.toFixed(4)}
                  </div>
                </div>
              </div>

              {proofError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-md text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{proofError}</span>
                </div>
              )}

              {/* Delivery Confirmation Note Input */}
              <div>
                <label className="block text-xs font-extrabold text-slate-800 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Delivery Confirmation Note *</span>
                </label>
                <textarea
                  value={deliveryNote}
                  onChange={(e) => setDeliveryNote(e.target.value)}
                  placeholder="Describe the handover (e.g. Handed 20 water boxes directly to requester at shelter entrance)..."
                  rows={3}
                  className="w-full text-xs p-3 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent leading-relaxed text-slate-800 font-medium"
                />

                {/* Quick Presets */}
                <div className="mt-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Quick Presets:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      "Direct handoff to requester / family",
                      "Left at designated emergency drop-point",
                      "Transferred to shelter coordinator",
                      "Delivered emergency medical kit to patient"
                    ].map((preset, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setDeliveryNote(preset)}
                        className="text-[10px] bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 border border-slate-200 hover:border-emerald-300 px-2.5 py-1 rounded-full transition cursor-pointer font-medium"
                      >
                        + {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Photo Upload Section */}
              <div>
                <label className="block text-xs font-extrabold text-slate-800 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-blue-600" />
                  <span>Photo Proof (Optional / Recommended)</span>
                </label>

                {deliveryPhoto ? (
                  <div className="relative border-2 border-emerald-500/50 rounded-lg p-2 bg-emerald-50/30 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img 
                        src={deliveryPhoto} 
                        alt="Delivery Proof" 
                        className="w-16 h-16 object-cover rounded border border-emerald-300 shrink-0" 
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-emerald-900 truncate">Photo Proof Ready</div>
                        <div className="text-[10px] text-emerald-700">Image captured & compressed</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeliveryPhoto(null)}
                      className="p-2 text-red-600 hover:bg-red-100 rounded-md transition cursor-pointer"
                      title="Remove Photo"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="border-2 border-dashed border-slate-300 hover:border-emerald-500 rounded-lg p-4 bg-slate-50 hover:bg-emerald-50/20 transition flex flex-col items-center justify-center gap-1.5 cursor-pointer text-center">
                    <Upload className="w-5 h-5 text-slate-400 group-hover:text-emerald-600" />
                    <span className="text-xs font-bold text-slate-700">Click to Upload or Take Photo</span>
                    <span className="text-[10px] text-slate-400">Supports Camera capture or Image upload (JPEG/PNG)</span>
                    <input 
                      type="file" 
                      accept="image/*" 
                      capture="environment" 
                      onChange={handlePhotoUpload} 
                      className="hidden" 
                    />
                  </label>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="bg-slate-50 px-5 py-3 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDeliveringRequest(null);
                  setDeliveryNote('');
                  setDeliveryPhoto(null);
                  setProofError(null);
                }}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!deliveryNote.trim()) {
                    setProofError("Please enter a delivery confirmation note before submitting.");
                    return;
                  }
                  handleUpdateStatus(deliveringRequest.id, 'delivered', {
                    note: deliveryNote,
                    photoUrl: deliveryPhoto
                  });
                }}
                disabled={actionLoading !== null}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-300 text-white font-extrabold text-xs rounded shadow-md hover:shadow-lg transition flex items-center gap-2 cursor-pointer"
              >
                {actionLoading === deliveringRequest.id ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying & Logging...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Verify & Mark Delivered</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Image Zoom Preview Modal */}
      {previewImageModal && (
        <div className="fixed inset-0 z-[3000] bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="relative max-w-3xl w-full max-h-[90vh] flex flex-col items-center justify-center">
            <button
              onClick={() => setPreviewImageModal(null)}
              className="absolute -top-10 right-0 text-white hover:text-slate-300 p-2 text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <X className="w-5 h-5" /> Close Preview
            </button>
            <img 
              src={previewImageModal} 
              alt="Full Delivery Proof" 
              className="max-w-full max-h-[80vh] object-contain rounded shadow-2xl border border-slate-700" 
            />
          </div>
        </div>
      )}

      {/* Responder Stock Inventory Modal */}
      <ResponderInventoryModal
        isOpen={showInventoryModal}
        onClose={() => setShowInventoryModal(false)}
        responderProfile={currentResponderProfile}
      />
    </div>
  );
}
