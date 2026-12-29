/** Court use for new activities; legacy half-court records have no assigned side. */
export type VenueSpace = "basketball_full" | "basketball_a" | "basketball_b" | "basketball_half_legacy" | "badminton";
export type VenueInterval = { space: VenueSpace; startsAt: string; endsAt: string };
export type ConflictKind = "none" | "conflict" | "needs_review";

const spaces = new Set<VenueSpace>(["basketball_full", "basketball_a", "basketball_b", "basketball_half_legacy", "badminton"]);

/** End times are exclusive: a booking may start exactly when another ends. */
export function venueConflict(a: VenueInterval, b: VenueInterval): ConflictKind {
  if (!spaces.has(a.space) || !spaces.has(b.space)) throw new Error("未知的場地範圍。");
  const aStart = Date.parse(a.startsAt), aEnd = Date.parse(a.endsAt);
  const bStart = Date.parse(b.startsAt), bEnd = Date.parse(b.endsAt);
  if (![aStart, aEnd, bStart, bEnd].every(Number.isFinite) || aStart >= aEnd || bStart >= bEnd) throw new Error("場地時段無效。");
  if (aStart >= bEnd || bStart >= aEnd) return "none";
  if (a.space === "badminton" || b.space === "badminton") return a.space === b.space ? "conflict" : "none";
  if (a.space === "basketball_full" || b.space === "basketball_full") return "conflict";
  if (a.space === "basketball_half_legacy" || b.space === "basketball_half_legacy") return "needs_review";
  return a.space === b.space ? "conflict" : "none";
}
