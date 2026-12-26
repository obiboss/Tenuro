export type DemoAppointment = {
  startsAt: string; representative: string; mode: "online" | "office_visit";
  meetingLink: string | null; location: string | null;
};
export function readDemoMeetingPreference(metadata: unknown) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const value = (metadata as Record<string, unknown>).meeting_preference;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const p = value as Record<string, unknown>;
  if (p.mode !== "online" && p.mode !== "office_visit") return null;
  return {mode: p.mode, cityArea: p.mode === "office_visit" && typeof p.city_area === "string" ? p.city_area : null};
}
export function readDemoAppointment(metadata: unknown): DemoAppointment | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const v = (metadata as Record<string, unknown>).appointment;
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const a = v as Record<string, unknown>;
  if (typeof a.startsAt !== "string" || !Number.isFinite(Date.parse(a.startsAt)) ||
      typeof a.representative !== "string" || !a.representative.trim() || (a.mode !== "online" && a.mode !== "office_visit")) return null;
  if (a.mode === "online") {
    try { const u = new URL(String(a.meetingLink)); if (u.protocol !== "https:" || u.username || u.password) return null; } catch { return null; }
  } else if (typeof a.location !== "string" || !a.location.trim()) return null;
  return {startsAt: a.startsAt, representative: a.representative, mode: a.mode,
    meetingLink: a.mode === "online" ? String(a.meetingLink) : null,
    location: a.mode === "office_visit" ? String(a.location) : null};
}
