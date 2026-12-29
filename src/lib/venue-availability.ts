import type { TransactionSql } from "postgres";
import { venueConflict, type VenueInterval, type VenueSpace } from "./venue-conflicts.ts";

export async function findVenueConflicts(tx: TransactionSql, current: VenueInterval, excludeActivityId: string | null = null, excludeAccountId: string | null = null) {
  const conflicts: { description: string; needsReview: boolean }[] = [];
  const activities = await tx<{title:string;space:VenueSpace;starts_at:Date;ends_at:Date}[]>`SELECT title,space,starts_at,ends_at FROM unified_activities WHERE (${excludeActivityId}::uuid IS NULL OR id <> ${excludeActivityId}::uuid) AND starts_at < ${current.endsAt}::timestamptz AND ends_at > ${current.startsAt}::timestamptz`;
  for (const a of activities) if (venueConflict(current,{space:a.space,startsAt:new Date(a.starts_at).toISOString(),endsAt:new Date(a.ends_at).toISOString()}) !== "none") conflicts.push({description:`已有場次：${a.title}`,needsReview:false});
  const legacy = await tx<{sport:string;court:string|null;starts_at:Date;ends_at:Date}[]>`SELECT sport,court,(entry_date + start_time) AT TIME ZONE 'Asia/Taipei' AS starts_at,(entry_date + end_time + CASE WHEN end_time < start_time THEN interval '1 day' ELSE interval '0' END) AT TIME ZONE 'Asia/Taipei' AS ends_at FROM account_entries WHERE activity_id IS NULL AND (${excludeAccountId}::uuid IS NULL OR id <> ${excludeAccountId}::uuid) AND (entry_date + start_time) AT TIME ZONE 'Asia/Taipei' < ${current.endsAt}::timestamptz AND (entry_date + end_time + CASE WHEN end_time < start_time THEN interval '1 day' ELSE interval '0' END) AT TIME ZONE 'Asia/Taipei' > ${current.startsAt}::timestamptz`;
  for (const a of legacy) {
    if (+new Date(a.starts_at) >= +new Date(a.ends_at)) { conflicts.push({description:"舊記帳紀錄的時間無法判斷，請人工確認。",needsReview:true}); continue; }
    const space: VenueSpace = a.sport === "badminton" ? "badminton" : a.court === "full" ? "basketball_full" : "basketball_half_legacy";
    const kind = venueConflict(current,{space,startsAt:new Date(a.starts_at).toISOString(),endsAt:new Date(a.ends_at).toISOString()});
    if (kind !== "none") conflicts.push({description:kind === "needs_review" ? "舊記帳半場未區分 A／B，請人工確認。" : "舊記帳紀錄有相同場地與重疊時段。",needsReview:kind === "needs_review"});
  }
  const [unknown] = await tx<{count:number}[]>`SELECT count(*)::int AS count FROM booking_sessions WHERE activity_id IS NULL AND starts_at < ${current.endsAt}::timestamptz AND ends_at > ${current.startsAt}::timestamptz`;
  if (unknown.count) conflicts.push({description:`另有 ${unknown.count} 筆舊預約場次未記錄場地，請人工確認。`,needsReview:true});
  return conflicts;
}
