import type { TransactionSql } from "postgres";
import { findVenueConflicts } from "./venue-availability";
import { VenueConflictError } from "./unified-activity-create";
import type { VenueSpace } from "./venue-conflicts";

type LegacyChange = { id:string; date:string; start:string; end:string; sport:string; court:string; acknowledgeConflicts?:unknown };
/** Lock and check legacy schedule edits without trying to guess an old half-court side. */
export async function guardLegacyScheduleUpdate(tx: TransactionSql, b: LegacyChange) {
  if (b.acknowledgeConflicts !== undefined && typeof b.acknowledgeConflicts !== "boolean") throw new Error("衝突確認無效。");
  await tx`SELECT pg_advisory_xact_lock(hashtext('ppbc_unified_activity_venue'))`;
  const [prior] = await tx<{date:string;start:string;end:string;sport:string;court:string|null}[]>`SELECT to_char(entry_date,'YYYY-MM-DD') AS date,to_char(start_time,'HH24:MI') AS start,to_char(end_time,'HH24:MI') AS end,sport,court FROM account_entries WHERE id=${b.id} AND activity_id IS NULL FOR UPDATE`;
  if (!prior) return;
  const newCourt = b.sport === "basketball" ? b.court : null;
  if (prior.date===b.date && prior.start===b.start && prior.end===b.end && prior.sport===b.sport && prior.court===newCourt) return;
  const start = new Date(`${b.date}T${b.start}:00+08:00`);
  let end = new Date(`${b.date}T${b.end}:00+08:00`);
  if (!Number.isFinite(+start) || !Number.isFinite(+end)) throw new Error("日期或時間無效。");
  if (b.end < b.start) end = new Date(+end + 86400000);
  const space: VenueSpace = b.sport === "badminton" ? "badminton" : b.court === "full" ? "basketball_full" : "basketball_half_legacy";
  const conflicts = await findVenueConflicts(tx,{space,startsAt:start.toISOString(),endsAt:end.toISOString()},null,b.id);
  if (conflicts.length && b.acknowledgeConflicts !== true) throw new VenueConflictError(conflicts);
}
