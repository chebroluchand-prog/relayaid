export interface MatchReasoning {
  matched_responder_name: string;
  distance_km: number;
  trust_score: number;
  urgency_weight: number;
  priority_score: number;
  match_reason_summary: string;
}

export interface MissionSubTask {
  id: string;
  title: string;
  category: 'rescue' | 'medicine' | 'relief' | 'shelter' | 'other';
  personnelRequired: number;
  itemsRequired?: string;
  status: 'pending' | 'dispatched' | 'completed';
}

export interface Request {
  id: string;
  category: 'food' | 'medicine' | 'rescue' | 'shelter' | 'other';
  description: string;
  urgency: 'low' | 'medium' | 'high' | 'critical';
  lat: number;
  lng: number;
  status: 'pending' | 'matched' | 'accepted' | 'en_route' | 'in_progress' | 'delivered';
  declinedBy?: string[];
  requesterName: string;
  requesterPhone: string;
  createdAt: number;
  matchedResponderId?: string;
  personnelRequired: number; // Headcount needed for the task
  matchReasoning?: MatchReasoning;
  deliveryPhotoUrl?: string;
  deliveryNote?: string;
  deliveryTimestamp?: number;
  incidentPhotoUrl?: string; // Multimodal photo upload
  photoAnalysis?: {
    detected_situation?: string;
    danger_level?: string;
    extracted_entities?: string[];
  };
  missions?: MissionSubTask[]; // Mission Decomposition
  duplicateOf?: string; // Duplicate detection ID
  duplicateScore?: number;
  duplicateReason?: string;
  triage?: {
    suggested_category: 'food_aid' | 'medicine' | 'rescue' | 'shelter' | 'other';
    suggested_urgency: 'low' | 'medium' | 'high' | 'critical';
    extracted_entities: string[];
    vulnerability_flags: string[];
    reasoning: string;
  };
  peopleAffected?: {
    total: number;
    children: number;
    elderly: number;
    disabled: number;
  };
  currentSituation?: string;
  hazards?: string[];
  bestAccess?: string;
  startedTime?: string;
}

export type ResponderType = 'individual' | 'organization';

export interface ResponderInventory {
  ambulances?: number;
  foodKits?: number;
  waterLiters?: number;
  medicalKits?: number;
  trucks?: number;
  foodRations?: number;
  shelterKits?: number;
  boats?: number;
  customItems?: Record<string, number>;
}

export interface Responder {
  id: string;
  name: string;
  responderType: ResponderType; // Renamed from 'type' to match request
  skills: string[];
  lat: number;
  lng: number;
  available: boolean;
  trustScore: number;
  completedTasks: number;
  orgName?: string; // Standardized to orgName
  totalManpower?: number;
  availableManpower?: number;
  contactPerson?: string;
  phone?: string;
  email?: string;
  inventory?: ResponderInventory; // Resource + NGO Inventory
}

export interface ZoneMetrics {
  zoneName: string;
  activeEmergencies: number;
  volunteersAvailable: number;
  ambulancesAvailable: number;
  waterLitersAvailable: number;
  foodKitsAvailable: number;
  demands: {
    volunteers: number;
    ambulances: number;
    waterLiters: number;
    foodKits: number;
  };
}

export interface RecommendedAction {
  id: string;
  title: string;
  fromZone: string;
  toZone: string;
  resourceType: 'volunteers' | 'ambulance' | 'water' | 'food';
  quantity: number;
  reasoning: string;
  impactMetric: string;
}

export interface ResourceAllocationPlan {
  generatedAt: number;
  summary: string;
  zones: ZoneMetrics[];
  recommendedActions: RecommendedAction[];
  overallDeficitPct: number;
  primaryRiskZone: string;
}

export interface PredictiveHotspot {
  id: string;
  zoneName: string;
  lat: number;
  lng: number;
  currentEmergencies: number;
  predictedEmergencies2hMin: number;
  predictedEmergencies2hMax: number;
  confidenceScore: number;
  primaryDriver: string;
  recommendation: string;
  resourceShortageRisk: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
}

export interface Match {
  id: string;
  requestId: string;
  responderId: string;
  distanceKm: number;
  matchedAt: number;
  status: 'active' | 'cancelled';
  personnelAllocated: number; // Headcount dispatched for this match
}

export interface OfficialAlert {
  id: string; // CAP identifier
  identifier: string;
  sent: string;
  status: string;
  msgType: string;
  event: string;
  urgency: string;
  severity: string;
  certainty: string;
  headline: string;
  description: string;
  instruction: string;
  areaDesc: string;
  polygon?: string;
  inServiceArea: boolean;
  expires: string;
}
