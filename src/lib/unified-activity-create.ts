import type { Sql } from "postgres";
import { validateUnifiedInput } from "./unified-activity-input.ts";
import { findVenueConflicts } from "./venue-availability.ts";

export class VenueConflictError extends Error {
  readonly conflicts: { description: string; needsReview: boolean }[];
  constructor(conflicts: { description: string; needsReview: boolean }[]) { super("場地時間可能重疊，請確認。"); this.conflicts = conflicts; }
}

/** Create the activity, accounting entry and optional booking atomically. */
export async function createUnifiedActivity(sql: Sql, adminId: string, payload: unknown, acknowledgeConflicts: boolean, editActivityId?: string) {
  const { input: b, sport, court, expected, startsAt, endsAt } = validateUnifiedInput(payload);
  if (editActivityId && b.openBooking) throw new Error("目前不能從記帳管理開放會員預約。");
  return sql.begin(async tx => {
    // All integrated writers must take this lock before checking availability.
    await tx`SELECT pg_advisory_xact_lock(hashtext('ppbc_unified_activity_venue'))`;
    let scheduleChanged = true;
    if (editActivityId) {
      const [existing] = await tx<{public_booking:boolean;booking_count:number;space:string;starts_at:Date;ends_at:Date}[]>`SELECT u.public_booking,u.space,u.starts_at,u.ends_at,(SELECT count(*)::int FROM booking_sessions WHERE activity_id=u.id) AS booking_count FROM unified_activities u WHERE u.id=${editActivityId} FOR UPDATE`;
      if (!existing) throw new Error("找不到統一場次。");
      if (existing.public_booking || existing.booking_count) throw new Error("此場次已連結會員預約，目前不能從記帳管理修改。");
      scheduleChanged = existing.space !== b.space || +new Date(existing.starts_at) !== +new Date(startsAt) || +new Date(existing.ends_at) !== +new Date(endsAt);
    }
    const conflicts = scheduleChanged ? await findVenueConflicts(tx,{space:b.space,startsAt,endsAt},editActivityId ?? null) : [];
    if (conflicts.length && !acknowledgeConflicts) throw new VenueConflictError(conflicts);
    const collector = b.kind === "group" ? b.collectorId || adminId : null;
    const linepay = b.kind === "group" ? b.linepayId : null;
    for (const id of [collector,linepay]) if (id) { const [manager] = await tx`SELECT id FROM members WHERE id=${id} AND role='admin' AND is_blacklisted=false`; if (!manager) throw new Error("請選擇有效的收款管理人員。"); }
    const [activity] = editActivityId
      ? await tx<{id:string}[]>`UPDATE unified_activities SET title=${b.title},space=${b.space},starts_at=${startsAt},ends_at=${endsAt},kind=${b.kind},updated_at=now() WHERE id=${editActivityId} RETURNING id`
      : await tx<{id:string}[]>`INSERT INTO unified_activities (title,space,starts_at,ends_at,kind,public_booking,created_by) VALUES (${b.title},${b.space},${startsAt},${endsAt},${b.kind},${b.openBooking},${adminId}) RETURNING id`;
    const [account] = editActivityId
      ? await tx<{id:string}[]>`UPDATE account_entries SET entry_date=${b.date},sport=${sport},court=${court},start_time=${b.start},end_time=${b.end},amount=${b.amount},unit_fee=${b.unitFee},player_count=${b.playerCount},seasonal_count=${b.seasonalCount},seasonal_fee=${b.seasonalFee},charge_mode=${b.kind},rental_kind=${b.kind === "rental" ? b.rentalKind : null},expected_amount=${expected},course_count=${b.kind === "course" ? b.courseCount : null},course_fee=${b.kind === "course" ? b.courseFee : null},cash_collector_id=${collector},bank_transfer=${b.kind === "group" ? b.bankTransfer : 0},linepay_collector_id=${linepay},linepay_amount=${b.kind === "group" ? b.linepayAmount : 0},transfer_screenshot=COALESCE(${b.transferScreenshot},transfer_screenshot),screenshot_uploaded_at=CASE WHEN ${b.transferScreenshot}::text IS NULL THEN screenshot_uploaded_at ELSE now() END,note=${b.note} WHERE activity_id=${activity.id} RETURNING id`
      : await tx<{id:string}[]>`INSERT INTO account_entries (entry_date,sport,court,start_time,end_time,amount,unit_fee,player_count,seasonal_count,seasonal_fee,charge_mode,rental_kind,expected_amount,course_count,course_fee,cash_collector_id,bank_transfer,linepay_collector_id,linepay_amount,transfer_screenshot,screenshot_uploaded_at,note,created_by,activity_id) VALUES (${b.date},${sport},${court},${b.start},${b.end},${b.amount},${b.unitFee},${b.playerCount},${b.seasonalCount},${b.seasonalFee},${b.kind},${b.kind === "rental" ? b.rentalKind : null},${expected},${b.kind === "course" ? b.courseCount : null},${b.kind === "course" ? b.courseFee : null},${collector},${b.kind === "group" ? b.bankTransfer : 0},${linepay},${b.kind === "group" ? b.linepayAmount : 0},${b.transferScreenshot},CASE WHEN ${b.transferScreenshot}::text IS NULL THEN NULL ELSE now() END,${b.note},${adminId},${activity.id}) RETURNING id`;
    if (!account) throw new Error("找不到場次對應的記帳紀錄。");
    let bookingId: string | null = null;
    if (b.openBooking) {
      const [booking] = await tx<{id:string}[]>`INSERT INTO booking_sessions (title,note,starts_at,ends_at,capacity,price_type,price_amount,created_by,activity_id) VALUES (${b.title},${b.note || null},${startsAt},${endsAt},${b.capacity},${b.priceType},${b.priceAmount},${adminId},${activity.id}) RETURNING id`;
      bookingId = booking.id;
    }
    return { activityId:activity.id,accountId:account.id,bookingId,conflicts };
  });
}

