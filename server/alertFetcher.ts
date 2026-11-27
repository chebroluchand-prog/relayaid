import axios from 'axios';
import https from 'https';
import { XMLParser } from 'fast-xml-parser';

// Use removeNSPrefix to strip prefixes like ns2: or cap: so we don't have namespace issues
const parser = new XMLParser({ 
  ignoreAttributes: false, 
  attributeNamePrefix: '@_',
  removeNSPrefix: true 
});

interface CachedAlert {
  xmlData: string;
  etag: string;
}

const etagCache = new Map<string, CachedAlert>();

// Service area region names to check against (case-insensitive)
const SERVICE_REGIONS = ['telangana', 'hyderabad', 'ranga reddy', 'secunderabad'];

const SACHET_API_URL = 'https://sachet.ndma.gov.in/cap_public_website/FetchAllAlertDetails';

// Sachet intermittently serves an eMudhra intermediate cert missing from Linux trust stores.
// Only used as a targeted fallback when standard TLS verification throws a chain error.
const sachetInsecureAgent = new https.Agent({ rejectUnauthorized: false });

const MOCK_ALERTS: Record<string, any> = {
  'NDMA-CAP-TLG-2026-FLOOD-001': {
    id: 'NDMA-CAP-TLG-2026-FLOOD-001',
    identifier: 'NDMA-CAP-TLG-2026-FLOOD-001',
    sent: '2026-08-01T00:00:00.000Z',
    status: 'Past',
    msgType: 'Alert',
    event: 'Severe Flood & Heavy Rainfall Warning',
    urgency: 'Immediate',
    severity: 'Severe',
    certainty: 'Observed',
    headline: 'Severe Flood Warning for Hyderabad & Ranga Reddy Districts (Ended)',
    description: 'Extremely heavy rainfall causing flash floods in Musi river catchment area and low-lying urban sectors of Telangana.',
    instruction: 'Move to higher ground immediately. Avoid waterlogged roadways and follow emergency responder instructions.',
    areaDesc: 'Hyderabad, Ranga Reddy, Telangana',
    polygon: '17.50,78.35 17.50,78.55 17.30,78.55 17.30,78.35 17.50,78.35',
    inServiceArea: true,
    expires: '2026-08-02T00:00:00.000Z'
  },
  'NDMA-CAP-ODI-2026-CYCLONE-001': {
    id: 'NDMA-CAP-ODI-2026-CYCLONE-001',
    identifier: 'NDMA-CAP-ODI-2026-CYCLONE-001',
    sent: new Date().toISOString(),
    status: 'Actual',
    msgType: 'Alert',
    event: 'Cyclone Alert',
    urgency: 'Expected',
    severity: 'Extreme',
    certainty: 'Likely',
    headline: 'Cyclone Warning for Odisha Coastal Districts (Puri, Ganjam, Jagatsinghpur)',
    description: 'Very Severe Cyclonic Storm (VSCS) with sustained winds of 130-140 km/h expected to make landfall along Odisha coast.',
    instruction: 'Fishermen are advised not to venture into sea. Evacuate vulnerable structures to relief shelters.',
    areaDesc: 'Odisha Coastal Districts',
    polygon: '20.50,85.50 20.50,86.50 19.80,86.50 19.80,85.50 20.50,85.50',
    inServiceArea: false,
    expires: new Date(Date.now() + 24 * 3600 * 1000).toISOString()
  },
  'NDMA-CAP-KER-2026-LANDSLIDE-001': {
    id: 'NDMA-CAP-KER-2026-LANDSLIDE-001',
    identifier: 'NDMA-CAP-KER-2026-LANDSLIDE-001',
    sent: new Date().toISOString(),
    status: 'Actual',
    msgType: 'Alert',
    event: 'Landslide Warning',
    urgency: 'Immediate',
    severity: 'Severe',
    certainty: 'Observed',
    headline: 'Heavy Rain & Landslide Warning for Wayanad, Kerala',
    description: 'Incessant heavy torrential rainfall over hilly terrains has saturated soil, creating extremely high risk of debris flows.',
    instruction: 'Avoid travel on hilly roads during night. Residents in high-risk slope areas must relocate to designated camps.',
    areaDesc: 'Wayanad, Kerala',
    polygon: '11.90,75.90 11.90,76.30 11.40,76.30 11.40,75.90 11.90,75.90',
    inServiceArea: false,
    expires: new Date(Date.now() + 24 * 3600 * 1000).toISOString()
  },
  'NDMA-CAP-RAJ-2026-HEATWAVE-001': {
    id: 'NDMA-CAP-RAJ-2026-HEATWAVE-001',
    identifier: 'NDMA-CAP-RAJ-2026-HEATWAVE-001',
    sent: new Date().toISOString(),
    status: 'Actual',
    msgType: 'Alert',
    event: 'Heatwave Warning',
    urgency: 'Expected',
    severity: 'Moderate',
    certainty: 'Observed',
    headline: 'Severe Heatwave Conditions over West Rajasthan',
    description: 'Severe heatwave conditions with maximum temperatures hovering between 45-48°C.',
    instruction: 'Avoid direct exposure to sunlight during peak hours (11:00 AM to 4:00 PM). Maintain high fluid intake.',
    areaDesc: 'Jaipur, Bikaner, Jodhpur, Rajasthan',
    polygon: '27.50,74.50 27.50,76.50 26.00,76.50 26.00,74.50 27.50,74.50',
    inServiceArea: false,
    expires: new Date(Date.now() + 24 * 3600 * 1000).toISOString()
  }
};

let isLastSyncLive = false;
let lastLiveSyncTimestamp: number | null = null;

function parseSachetDate(dateStr: string | null | undefined, isExpiry = false): string {
  if (!dateStr) {
    return isExpiry 
      ? new Date(Date.now() + 24 * 3600 * 1000).toISOString() 
      : new Date().toISOString();
  }
  try {
    // Replace IST with standard +05:30 offset
    const cleaned = dateStr.replace(/\bIST\b/g, '+05:30');
    const d = new Date(cleaned);
    if (!isNaN(d.getTime())) {
      return d.toISOString();
    }
  } catch {
    // ignore
  }
  return isExpiry 
    ? new Date(Date.now() + 24 * 3600 * 1000).toISOString() 
    : new Date().toISOString();
}

export function getSachetLiveStatus(): boolean {
  return isLastSyncLive;
}

export function getSachetLastLiveTimestamp(): number | null {
  return lastLiveSyncTimestamp;
}

const liveAlertsCache = new Map<string, any>();

function isTlsChainError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
    code === 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY' ||
    msg.includes('unable to verify the first certificate') ||
    msg.includes('unable to get local issuer certificate')
  );
}

async function fetchSachetJsonWithRetry(): Promise<any[]> {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (compatible; RelayAid/1.0; +https://sachet.ndma.gov.in)',
    'Accept': 'application/json, text/plain, */*'
  };

  let lastError: any = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await axios.get(SACHET_API_URL, {
        timeout: 15000,
        headers,
        responseType: 'json'
      });
      if (!Array.isArray(response.data)) {
        throw new Error(`Unexpected Sachet response format (${typeof response.data})`);
      }
      return response.data;
    } catch (err: any) {
      lastError = err;
      if (isTlsChainError(err)) {
        console.warn(`[Sachet] Standard TLS verification failed (${err.code || err.message}); retrying with Sachet TLS fallback agent.`);
        const fallbackResp = await axios.get(SACHET_API_URL, {
          timeout: 15000,
          headers,
          responseType: 'json',
          httpsAgent: sachetInsecureAgent
        });
        if (!Array.isArray(fallbackResp.data)) {
          throw new Error(`Unexpected Sachet fallback response format (${typeof fallbackResp.data})`);
        }
        return fallbackResp.data;
      }
      if (attempt < 3) {
        await new Promise(resolve => setTimeout(resolve, attempt * 1000));
      }
    }
  }
  throw lastError || new Error('Failed to fetch Sachet alerts');
}

export async function discoverAlertIdentifiers(): Promise<string[]> {
  try {
    const alerts = await fetchSachetJsonWithRetry();
    const nextCache = new Map<string, any>();

    for (const item of alerts) {
      if (!item || !item.identifier) continue;
      const id = String(item.identifier);

      let polygon = '';
      if (item.centroid) {
        const parts = String(item.centroid).split(',');
        if (parts.length === 2) {
          const lng = parseFloat(parts[0]);
          const lat = parseFloat(parts[1]);
          if (!isNaN(lng) && !isNaN(lat)) {
            // Create a 0.2 degree bounding box around centroid (~22km)
            const d = 0.2;
            polygon = `${lat + d},${lng - d} ${lat + d},${lng + d} ${lat - d},${lng + d} ${lat - d},${lng - d} ${lat + d},${lng - d}`;
          }
        }
      }

      const combinedText = `${item.area_description || ''} ${item.warning_message || ''}`.toLowerCase();
      const inServiceArea = SERVICE_REGIONS.some(region => combinedText.includes(region));

      // Color-based and Sachet value mapping for CAP severity / urgency standards
      let severity = 'Moderate';
      let urgency = 'Expected';

      const sColor = String(item.severity_color || '').toLowerCase();
      const sVal = String(item.severity || '').toUpperCase();

      if (sColor === 'red' || sVal === 'EXTREME' || sVal === 'SEVERE_WARNING') {
        severity = 'Extreme';
        urgency = 'Immediate';
      } else if (sColor === 'orange' || sVal === 'ALERT' || sVal === 'WARNING') {
        severity = 'Severe';
        urgency = 'Immediate';
      } else if (sColor === 'yellow' || sVal === 'WATCH') {
        severity = 'Moderate';
        urgency = 'Expected';
      } else if (sColor === 'green' || sVal === 'MINIMAL' || sVal === 'MINOR' || sVal === 'INFO') {
        severity = 'Minor';
        urgency = 'Expected';
      } else {
        const sLevel = String(item.severity_level || '').toUpperCase();
        if (sLevel.includes('EXTREME') || sLevel.includes('SEVERE')) {
          severity = 'Severe';
        }
      }

      const sourceInstruction = item.alert_source
        ? `Issued by ${item.alert_source}${item.severity_level ? ` (${item.severity_level})` : ''}.`
        : '';

      nextCache.set(id, {
        id,
        identifier: id,
        sent: parseSachetDate(item.effective_start_time, false),
        status: 'Actual',
        msgType: 'Alert',
        event: item.disaster_type || 'Weather Alert',
        urgency,
        severity,
        certainty: item.severity_level || 'Observed',
        headline: (item.disaster_type || 'Alert') + (item.area_description ? ` for ${String(item.area_description).trim()}` : ''),
        description: item.warning_message || '',
        instruction: sourceInstruction,
        areaDesc: String(item.area_description || '').trim(),
        polygon,
        inServiceArea,
        expires: parseSachetDate(item.effective_end_time, true)
      });
    }

    // Atomically swap live cache only after full validation & parse
    liveAlertsCache.clear();
    nextCache.forEach((value, key) => liveAlertsCache.set(key, value));

    isLastSyncLive = true;
    lastLiveSyncTimestamp = Date.now();

    return Array.from(liveAlertsCache.keys());
  } catch (error) {
    isLastSyncLive = false;
    console.error('[FALLBACK] Sachet JSON API unreachable or invalid:', error instanceof Error ? error.message : error);
    // Keep any unexpired live alerts if available, otherwise expose fallback mock IDs
    const unexpiredLiveIds = Array.from(liveAlertsCache.values())
      .filter(a => !a.expires || new Date(a.expires).getTime() >= Date.now())
      .map(a => a.id);
    if (unexpiredLiveIds.length > 0) {
      return unexpiredLiveIds;
    }
    return Object.keys(MOCK_ALERTS);
  }
}

export async function fetchCAPAlert(identifier: string): Promise<any | null> {
  if (liveAlertsCache.has(identifier)) {
    return liveAlertsCache.get(identifier);
  }
  if (!isLastSyncLive && MOCK_ALERTS[identifier]) {
    return MOCK_ALERTS[identifier];
  }
  return null;
}

function isAlertActive(alert: any): boolean {
  const isExpired = alert.expires ? new Date(alert.expires).getTime() < Date.now() : false;
  const statusStr = String(alert.status || '').toLowerCase();
  return !(
    isExpired ||
    statusStr === 'past' ||
    statusStr === 'cancelled' ||
    statusStr === 'ended' ||
    statusStr === 'archived'
  );
}

export function getActiveAlerts(): any[] {
  const unexpiredLiveAlerts = Array.from(liveAlertsCache.values()).filter(isAlertActive);

  // When connected to live Sachet feed, strictly serve live Sachet alerts (never inject mock alerts)
  if (isLastSyncLive) {
    return unexpiredLiveAlerts;
  }

  // If live sync failed transiently but we still have valid unexpired live alerts in cache, serve them
  if (unexpiredLiveAlerts.length > 0) {
    return unexpiredLiveAlerts;
  }

  // True offline/unreachable fallback: serve configured baseline mock alerts
  return Object.values(MOCK_ALERTS).filter(isAlertActive);
}

