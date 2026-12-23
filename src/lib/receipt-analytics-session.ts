import { safeAcquisition } from "@/lib/receipt-acquisition";
type Store = Pick<Storage, "getItem" | "setItem">;
function read(store: Store, key: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(store.getItem(key) || "null");
    return value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
function sanitizedSaved(value: unknown) {
  if (!value || typeof value !== "object") return safeAcquisition("", "");
  const saved = value as Record<string, string>;
  const query = new URLSearchParams();
  for (const [key, field] of [
    ["utm_source", "campaignSource"],
    ["utm_medium", "campaignMedium"],
    ["utm_campaign", "campaignName"],
    ["utm_content", "campaignContent"],
  ])
    if (typeof saved[field] === "string") query.set(key, saved[field]);
  return safeAcquisition(
    typeof saved.pageReferrer === "string" ? saved.pageReferrer : "",
    query.toString(),
  );
}
// Call only after consent. Stored values are treated as untrusted and revalidated.
export function receiptAnalyticsSession(
  local: Store,
  session: Store,
  now: number,
  referrer: string,
  search: string,
  createId: () => string = () => crypto.randomUUID(),
) {
  const client = read(local, "bopa-anonymous-analytics-client");
  const clientId =
    client &&
    typeof client.id === "string" &&
    /^[a-f0-9-]{36}$/.test(client.id) &&
    Number(client.expires) > now
      ? client.id
      : createId();
  local.setItem(
    "bopa-anonymous-analytics-client",
    JSON.stringify({ id: clientId, expires: now + 90 * 86400000 }),
  );
  const previous = read(session, "bopa-anonymous-analytics-session");
  const active =
    previous &&
    typeof previous.id === "string" &&
    /^[0-9]{10}$/.test(previous.id) &&
    now >= Number(previous.last) &&
    now - Number(previous.last) < 1800000;
  const sessionId = active
    ? String(previous.id)
    : String(Math.floor(now / 1000));
  const acquisition = active
    ? sanitizedSaved(previous.acquisition)
    : safeAcquisition(referrer, search);
  session.setItem(
    "bopa-anonymous-analytics-session",
    JSON.stringify({ id: sessionId, last: now, acquisition }),
  );
  return { clientId, sessionId, acquisition };
}
