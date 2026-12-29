import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { db } from "@/lib/db";
import { ensureStaffSchema } from "@/lib/staff";
import { notifyShiftChanges, type ShiftNotice } from "@/lib/shift-notify";

const fail = (e: unknown) => e instanceof Response ? new NextResponse(e.body, { status: e.status }) : NextResponse.json({ error: e instanceof Error ? e.message : "操作失敗" }, { status: 500 });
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
      const [row] = edit
        ? await sql`WITH updated AS (UPDATE staff_shifts SET staff_id=${b.staffId},starts_at=${start.toISOString()},ends_at=${end.toISOString()},hourly_rate=${rate},note=${b.note.trim()} WHERE id=${b.id} AND EXISTS (SELECT 1 FROM staff_employees WHERE id=${b.staffId}) RETURNING id,staff_id,starts_at,ends_at,note,hourly_rate,created_by) SELECT updated.*,e.name,creator.display_name AS creator_name FROM updated JOIN staff_employees e ON e.id=updated.staff_id LEFT JOIN members creator ON creator.id=updated.created_by`
        : await sql`WITH inserted AS (INSERT INTO staff_shifts (staff_id,starts_at,ends_at,note,created_by,hourly_rate) SELECT e.id,${start.toISOString()},${end.toISOString()},${b.note.trim()},${admin.id},${rate} FROM staff_employees e WHERE e.id=${b.staffId} RETURNING id,staff_id,starts_at,ends_at,note,hourly_rate,created_by) SELECT inserted.*,e.name,creator.display_name AS creator_name FROM inserted JOIN staff_employees e ON e.id=inserted.staff_id LEFT JOIN members creator ON creator.id=inserted.created_by`;
      return row ? { row, previous } : null;
    });
    if (!result) return NextResponse.json({ error: edit ? "找不到班次或員工。" : "找不到員工。" }, { status: 404 });
    const shift = result.row as unknown as ShiftNotice;
    const deliveries = result.previous && result.previous.staff_id !== shift.staff_id
      ? [{ shift: result.previous, action: "刪除" as const }, { shift, action: "新增" as const }]
      : [{ shift, action: edit ? "修改" as const : "新增" as const, previous: result.previous }];
    const notificationWarning = await notifyShiftChanges(deliveries);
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
    const [row] = await db()<ShiftNotice[]>`DELETE FROM staff_shifts WHERE id=${id} RETURNING staff_id,starts_at,ends_at,note`;
    if (!row) return NextResponse.json({ error: "找不到班次。" }, { status: 404 });
    const notificationWarning = await notifyShiftChanges([{ shift: row, action: "刪除" }]);
    return NextResponse.json({ ok: true, notificationWarning });
  } catch (e) { return fail(e); }
}
