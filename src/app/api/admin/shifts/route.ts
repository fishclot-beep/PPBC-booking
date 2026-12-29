import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { db } from "@/lib/db";
import { ensureStaffSchema } from "@/lib/staff";
import { notifyShiftChanges, shiftMonth, type Delivery, type ShiftNotice } from "@/lib/shift-notify";

const fail = (e: unknown) => e instanceof Response ? e.status === 409 ? NextResponse.json({error:"班表正在發布中，請稍後再修改。"},{status:409}) : new NextResponse(e.body, { status: e.status }) : NextResponse.json({ error: e instanceof Error ? e.message : "操作失敗" }, { status: 500 });
const uuid = (v: unknown) => typeof v === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);

async function save(request: Request, edit: boolean) {
  try {
    const admin = await requireAdmin();
    const b = await request.json();
    const start = new Date(b.startsAt), end = new Date(b.endsAt);
    if (!uuid(b.staffId) || (edit && !uuid(b.id)) || typeof b.startsAt !== "string" || typeof b.endsAt !== "string" || !Number.isFinite(+start) || !Number.isFinite(+end) || end <= start || +end - +start > 24 * 3600000 || typeof b.note !== "string" || b.note.length > 500) return NextResponse.json({ error: "請確認員工、班次時間及備註。班次最長 24 小時。" }, { status: 400 });
    const rate = b.hourlyRate === null || b.hourlyRate === undefined ? null : b.hourlyRate;
    if (rate !== null && (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0 || rate > 99999999 || Math.abs(rate * 100 - Math.round(rate * 100)) > 0.00001)) return NextResponse.json({ error: "請輸入有效的時薪。" }, { status: 400 });
    await ensureStaffSchema();
    const result = await db().begin(async sql => {
      let previous: ShiftNotice | undefined;
      if (edit) {
        [previous] = await sql<ShiftNotice[]>`SELECT staff_id,starts_at,ends_at,note FROM staff_shifts WHERE id=${b.id} FOR UPDATE`;
        if (!previous) return null;
      }
      const months = [...new Set([shiftMonth(start), ...(previous ? [shiftMonth(previous.starts_at)] : [])])].sort();
      for (const month of months) await sql`SELECT pg_advisory_xact_lock(hashtext('ppbc_shift_month:' || ${month}))`;
      await sql`UPDATE staff_schedule_publications SET publishing_started_at=NULL WHERE month=ANY(${months}) AND publishing_started_at < now() - interval '10 minutes'`;
      const states = await sql<{month:string;paused:boolean;publishing:boolean}[]>`SELECT month,paused,publishing_started_at IS NOT NULL AS publishing FROM staff_schedule_publications WHERE month=ANY(${months})`;
      if (states.some(state => state.publishing)) throw new Response("班表正在發布中，請稍後再修改。", {status:409});
      const [row] = edit
        ? await sql`WITH updated AS (UPDATE staff_shifts SET staff_id=${b.staffId},starts_at=${start.toISOString()},ends_at=${end.toISOString()},hourly_rate=${rate},note=${b.note.trim()} WHERE id=${b.id} AND EXISTS (SELECT 1 FROM staff_employees WHERE id=${b.staffId}) RETURNING id,staff_id,starts_at,ends_at,note,hourly_rate,created_by) SELECT updated.*,e.name,creator.display_name AS creator_name FROM updated JOIN staff_employees e ON e.id=updated.staff_id LEFT JOIN members creator ON creator.id=updated.created_by`
        : await sql`WITH inserted AS (INSERT INTO staff_shifts (staff_id,starts_at,ends_at,note,created_by,hourly_rate) SELECT e.id,${start.toISOString()},${end.toISOString()},${b.note.trim()},${admin.id},${rate} FROM staff_employees e WHERE e.id=${b.staffId} RETURNING id,staff_id,starts_at,ends_at,note,hourly_rate,created_by) SELECT inserted.*,e.name,creator.display_name AS creator_name FROM inserted JOIN staff_employees e ON e.id=inserted.staff_id LEFT JOIN members creator ON creator.id=inserted.created_by`;
      if (!row) return null;
      const shift = row as unknown as ShiftNotice;
      const split = previous && (previous.staff_id !== shift.staff_id || shiftMonth(previous.starts_at) !== shiftMonth(shift.starts_at));
      const deliveries: Delivery[] = split && previous
        ? [{shift:previous,action:"刪除"},{shift,action:"新增"}]
        : [{shift,action:edit ? "修改" : "新增",previous}];
      const immediate: Delivery[] = [];
      for (const delivery of deliveries) {
        const month = shiftMonth(delivery.shift.starts_at);
        if (states.some(state => state.month === month && state.paused)) await sql`INSERT INTO staff_schedule_pending (month,staff_id) VALUES (${month},${delivery.shift.staff_id}) ON CONFLICT DO NOTHING`;
        else immediate.push(delivery);
      }
      return { row, immediate };
    });
    if (!result) return NextResponse.json({ error: edit ? "找不到班次或員工。" : "找不到員工。" }, { status: 404 });
    const notificationWarning = result.immediate.length ? await notifyShiftChanges(result.immediate) : null;
    return NextResponse.json({ ok: true, shift: result.row, notificationWarning });
  } catch (e) { return fail(e); }
}
export async function POST(request: Request) { return save(request, false); }
export async function PATCH(request: Request) { return save(request, true); }
export async function DELETE(request: Request) {
  try {
    await requireAdmin();
    const { id } = await request.json();
    if (!uuid(id)) return NextResponse.json({ error: "班次無效。" }, { status: 400 });
    await ensureStaffSchema();
    const result = await db().begin(async sql => {
      const [row] = await sql<ShiftNotice[]>`SELECT staff_id,starts_at,ends_at,note FROM staff_shifts WHERE id=${id} FOR UPDATE`;
      if (!row) return null;
      const month = shiftMonth(row.starts_at);
      await sql`SELECT pg_advisory_xact_lock(hashtext('ppbc_shift_month:' || ${month}))`;
      await sql`UPDATE staff_schedule_publications SET publishing_started_at=NULL WHERE month=${month} AND publishing_started_at < now() - interval '10 minutes'`;
      const [state] = await sql<{paused:boolean;publishing:boolean}[]>`SELECT paused,publishing_started_at IS NOT NULL AS publishing FROM staff_schedule_publications WHERE month=${month}`;
      if (state?.publishing) throw new Response("班表正在發布中，請稍後再修改。", {status:409});
      await sql`DELETE FROM staff_shifts WHERE id=${id}`;
      if (state?.paused) await sql`INSERT INTO staff_schedule_pending (month,staff_id) VALUES (${month},${row.staff_id}) ON CONFLICT DO NOTHING`;
      return {row,paused:state?.paused ?? false};
    });
    if (!result) return NextResponse.json({ error: "找不到班次。" }, { status: 404 });
    const notificationWarning = result.paused ? null : await notifyShiftChanges([{ shift: result.row, action: "刪除" }]);
    return NextResponse.json({ ok: true, notificationWarning });
  } catch (e) { return fail(e); }
}
