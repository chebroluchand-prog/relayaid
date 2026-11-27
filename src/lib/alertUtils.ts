import { OfficialAlert } from "../types";

/**
 * Standardizes timestamp comparison in UTC and filters alerts
 * to only include active, unexpired alerts. Filters to service area if scope is 'local'.
 */
export function getActiveAlerts(alerts: OfficialAlert[], scope: 'local' | 'national' = 'local'): OfficialAlert[] {
  const now = Date.now();
  return alerts.filter((alert) => {
    const isExpired = alert.expires ? new Date(alert.expires).getTime() < now : false;
    const isArchived = alert.status === "archived";
    
    if (alert.inServiceArea && (isExpired || isArchived)) {
      console.log(`[Alert Filter] Excluding alert "${alert.identifier}" - expired: ${isExpired}, archived: ${isArchived}`);
    }
    
    const matchesScope = scope === 'national' ? true : alert.inServiceArea;
    return matchesScope && !isExpired && !isArchived;
  });
}
