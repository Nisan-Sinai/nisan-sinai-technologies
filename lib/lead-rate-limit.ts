const WINDOW_MS = 10 * 60 * 1000;
const MAX_LEADS_PER_WINDOW = 5;
const MAX_TRACKED_ADDRESSES = 1_000;

const recentLeads = new Map<string, number[]>();

function clientAddress(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0].trim();
  return headers.get("x-real-ip")?.trim() || forwarded || null;
}

/**
 * Counts a lead against its sender and says whether it may continue.
 *
 * Addresses stay in this server instance's memory only: nothing is stored, and
 * another instance counts separately. The limit that covers every route into
 * the table is the trigger in the limit_contact_lead_rate migration.
 */
export function allowLead(headers: Headers, now = Date.now()): boolean {
  const address = clientAddress(headers);
  if (!address) return true;

  const recent = (recentLeads.get(address) ?? []).filter(
    (time) => now - time < WINDOW_MS,
  );
  // Re-inserting keeps the map ordered by last use, so the oldest is dropped first.
  recentLeads.delete(address);
  const allowed = recent.length < MAX_LEADS_PER_WINDOW;
  recentLeads.set(address, allowed ? [...recent, now] : recent);

  if (recentLeads.size > MAX_TRACKED_ADDRESSES) {
    recentLeads.delete(recentLeads.keys().next().value as string);
  }
  return allowed;
}
