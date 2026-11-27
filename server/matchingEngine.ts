import { Request, Responder } from '../src/types.js';

export async function runMatchingEngine(db: any, disasterModeBonus: number = 0) {
  const startTime = Date.now();
  
  // 1. Get pending requests
  const pendingRequestsSnap = await db.collection('requests').where('status', '==', 'pending').get();
  
  // 2. Get responders - fetching all to handle both individual availability and NGO capacity
  const respondersSnap = await db.collection('responders').get();
    
  let responders: Responder[] = respondersSnap.docs.map(doc => {
    const data = doc.data();
    const resolvedType = data.responderType || (data.type === 'ngo' ? 'organization' : 'individual');
    return { 
      id: doc.id, 
      ...data,
      responderType: resolvedType,
      skills: Array.isArray(data.skills) ? data.skills : ['food', 'medicine', 'rescue', 'shelter', 'other'],
      available: typeof data.available === 'boolean' ? data.available : true,
      availableManpower: typeof data.availableManpower === 'number' 
        ? data.availableManpower 
        : (typeof data.totalManpower === 'number' ? data.totalManpower : (resolvedType === 'organization' ? 10 : 1)),
      trustScore: typeof data.trustScore === 'number' ? data.trustScore : 95,
      lat: typeof data.lat === 'number' && !isNaN(data.lat) ? data.lat : 17.3850,
      lng: typeof data.lng === 'number' && !isNaN(data.lng) ? data.lng : 78.4867
    } as Responder;
  });

  console.log(`[MATCH ENGINE] Cycle started at ${new Date().toLocaleTimeString()}. Pending Requests: ${pendingRequestsSnap.size}, Responders Available: ${responders.filter(r => r.available || (r.responderType === 'organization' && (r.availableManpower || 0) > 0)).length}/${responders.length}`);
  
  // 3. Match
  for (const requestDoc of pendingRequestsSnap.docs) {
    const request = { id: requestDoc.id, ...requestDoc.data() } as Request;
    const reqPersonnel = request.personnelRequired || 1;
    
    console.log(`[MATCH ENGINE] Processing pending Request #${request.id.substring(0, 4)}: Category="${request.category}", Urgency="${request.urgency}", PersonnelReq=${reqPersonnel}, Lat/Lng=[${request.lat}, ${request.lng}]`);

    // Filter by skill, availability/capacity and ensure responder hasn't declined this request previously
    const candidates = responders.filter(r => {
      // Defensive skills check with 'food' vs 'food_aid' normalization
      const skillsArray = Array.isArray(r.skills) ? r.skills : [];
      const hasSkill = skillsArray.some(skill => {
        if (skill === request.category) return true;
        // Interchangeable food matching
        if ((skill === 'food' || skill === 'food_aid') && (request.category === 'food' || (request.category as string) === 'food_aid')) return true;
        return false;
      });

      const isDeclined = request.declinedBy && Array.isArray(request.declinedBy) && request.declinedBy.includes(r.id);
      
      let isAvailable = false;
      if (r.responderType === 'organization') {
        isAvailable = (r.availableManpower || 0) >= reqPersonnel;
      } else {
        isAvailable = r.available === true;
      }

      const matchOK = hasSkill && !isDeclined && isAvailable;
      if (!matchOK) {
        // Log reason for candidates exclusion to assist debugging
        const reason = !hasSkill ? 'Skill Mismatch' : (isDeclined ? 'Declined Previously' : 'Unavailable/No Capacity');
        // console.log(`  -> Excluded Responder "${r.name}" (${r.id.substring(0, 4)}): ${reason}`);
      }

      return matchOK;
    });
    
    console.log(`[MATCH ENGINE] Found ${candidates.length} candidate responder(s) for Request #${request.id.substring(0, 4)}.`);

    if (candidates.length === 0) continue;
    
    // Score
    let bestResponder: Responder | null = null;
    let highestScore = -Infinity;
    
    for (const responder of candidates) {
      const dist = calculateDistance(request.lat, request.lng, responder.lat, responder.lng);
      const score = calculateScore(request.urgency, dist, responder.trustScore) + disasterModeBonus;
      
      console.log(`  -> Evaluated Candidate "${responder.name}" (${responder.id.substring(0, 4)}): Distance=${dist.toFixed(2)}km, Score=${score.toFixed(2)}`);

      if (score > highestScore) {
        highestScore = score;
        bestResponder = responder;
      }
    }
    
    if (bestResponder) {
      // Create match
      const batch = db.batch();
      
      const dist = calculateDistance(request.lat, request.lng, bestResponder.lat, bestResponder.lng);
      const urgencyWeight = { critical: 100, high: 70, medium: 40, low: 10 };
      const uWeight = urgencyWeight[request.urgency] || 0;
      const score = uWeight - (dist * 5) + (bestResponder.trustScore * 0.1) + disasterModeBonus;

      const roundedDist = Math.round(dist * 100) / 100;
      const roundedScore = Math.round(score * 100) / 100;

      const matchReasoning = {
        matched_responder_name: bestResponder.name,
        distance_km: roundedDist,
        trust_score: bestResponder.trustScore,
        urgency_weight: uWeight,
        priority_score: roundedScore,
        match_reason_summary: `Matched ${bestResponder.name} (${bestResponder.responderType === 'organization' ? 'Organization' : 'Individual'}) — ${roundedDist}km away, trust score ${bestResponder.trustScore}. ${bestResponder.responderType === 'organization' ? `Allocating ${reqPersonnel} personnel.` : ''}`
      };

      const matchRef = db.collection('matches').doc();
      batch.set(matchRef, {
        requestId: request.id,
        responderId: bestResponder.id,
        distanceKm: roundedDist,
        matchedAt: Date.now(),
        status: 'active',
        personnelAllocated: reqPersonnel,
        matchReasoning
      });
      
      batch.update(db.collection('requests').doc(request.id), {
        status: 'matched',
        matchedResponderId: bestResponder.id,
        personnelRequired: reqPersonnel, // Ensure it's stored on request too
        matchReasoning
      });
      
      if (bestResponder.responderType === 'organization') {
        // For NGOs, we update local availableManpower to prevent over-matching in this same run
        bestResponder.availableManpower = (bestResponder.availableManpower || 0) - reqPersonnel;
        // Note: Actual DB update for manpower happens on ACCEPTANCE per user request
      } else {
        batch.update(db.collection('responders').doc(bestResponder.id), {
          available: false
        });
        // Remove from local candidates for subsequent requests in this run
        responders = responders.filter(r => r.id !== bestResponder.id);
      }
      
      await batch.commit();
      console.log(`[MATCH ENGINE] SUCCESS: Matched Request #${request.id.substring(0, 4)} (${reqPersonnel} pers.) to ${bestResponder.responderType} "${bestResponder.name}" (${bestResponder.id.substring(0, 4)}) with score ${highestScore.toFixed(2)}`);
    }
  }

  console.log(`[MATCH ENGINE] Cycle finished in ${Date.now() - startTime}ms`);
}

function calculateDistance(lat1: any, lng1: any, lat2: any, lng2: any) {
  const l1 = Number(lat1);
  const g1 = Number(lng1);
  const l2 = Number(lat2);
  const g2 = Number(lng2);
  
  // Guard against non-numeric coordinates
  if (isNaN(l1) || isNaN(g1) || isNaN(l2) || isNaN(g2)) {
    return 999; // safe fallback large distance so they aren't incorrectly prioritized
  }
  
  // Simple Euclidean for small distances, scaled for approx km
  return Math.sqrt(Math.pow(l1 - l2, 2) + Math.pow(g1 - g2, 2)) * 111; 
}

function calculateScore(urgency: Request['urgency'], distanceKm: number, trustScore: number) {
  const urgencyWeight = { critical: 100, high: 70, medium: 40, low: 10 };
  const uWeight = urgencyWeight[urgency] || 0;
  const tScore = typeof trustScore === 'number' ? trustScore : 95;
  return uWeight - (distanceKm * 5) + (tScore / 100 * 10);
}
