import { db } from './firebase';
import { doc, runTransaction } from 'firebase/firestore';
import { Request } from '../types';

export async function claimRequest(
  first: any,
  second: string,
  third?: any,
  fourth?: number
) {
  let requestId: string;
  let userId: string;
  let customPersonnelCount: number | undefined;

  if (typeof first === 'string') {
    // Signature: claimRequest(requestId, userId, customPersonnelCount)
    requestId = first;
    userId = second;
    customPersonnelCount = third;
  } else {
    // Signature: claimRequest(db, requestId, userId, customPersonnelCount)
    requestId = second;
    userId = third;
    customPersonnelCount = fourth;
  }

  return runTransaction(db, async (transaction) => {
    const reqRef = doc(db, 'requests', requestId);
    const reqDoc = await transaction.get(reqRef);
    if (!reqDoc.exists()) throw new Error("Request does not exist!");
    
    const requestData = reqDoc.data() as Request;
    if (requestData.status !== 'pending') {
      throw new Error("This request has already been claimed or is no longer pending.");
    }

    const respRef = doc(db, 'responders', userId);
    const respDoc = await transaction.get(respRef);
    if (!respDoc.exists()) {
      throw new Error("Responder profile not found! Please ensure you have created a responder profile before claiming.");
    }
    
    const respData = respDoc.data();
    const rType = respData.responderType || (respData.type === 'ngo' ? 'organization' : 'individual');

    if (rType === 'organization') {
      const available = respData.availableManpower || 0;
      // Retrieve specified personnel count, defaulting to request's requested amount
      const customPersonnel = customPersonnelCount ?? requestData.personnelRequired ?? 1;
      
      if (customPersonnel <= 0) {
        throw new Error("You must deploy at least 1 personnel.");
      }
      if (available < customPersonnel) {
        throw new Error(`Insufficient personnel! Attempted to deploy ${customPersonnel} but only have ${available} available.`);
      }
      
      // Deduct from NGO available manpower
      transaction.update(respRef, {
        availableManpower: available - customPersonnel
      });
      
      // Claim the request: mark accepted and save the assigned personnel
      transaction.update(reqRef, {
        status: 'accepted',
        matchedResponderId: userId,
        personnelRequired: customPersonnel,
        acceptedAt: Date.now(),
        matchReasoning: {
          match_reason_summary: `Manually claimed by Organization "${respData.orgName || respData.name}" with ${customPersonnel} personnel assigned.`,
          urgency_weight: 0,
          distance_km: 0,
          trust_score: respData.trustScore || 100
        }
      });
    } else {
      // Individual volunteer
      if (respData.available === false) {
        throw new Error("You are currently on active duty and unavailable to claim new tasks.");
      }
      
      // Mark volunteer as unavailable
      transaction.update(respRef, {
        available: false
      });
      
      // Claim the request
      transaction.update(reqRef, {
        status: 'accepted',
        matchedResponderId: userId,
        acceptedAt: Date.now(),
        matchReasoning: {
          match_reason_summary: `Manually claimed by Volunteer "${respData.name}".`,
          urgency_weight: 0,
          distance_km: 0,
          trust_score: respData.trustScore || 100
        }
      });
    }
  });
}
