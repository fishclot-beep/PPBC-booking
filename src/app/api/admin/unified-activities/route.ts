import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { db } from "@/lib/db";
import { createUnifiedActivity, VenueConflictError } from "@/lib/unified-activity-create";

async function save(request: Request, edit: boolean) {
  try {
    const admin = await requireAdmin();
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || !("activity" in body)) return NextResponse.json({error:"場次資料無效。"},{status:400});
    const data = body as {activity:unknown; acknowledgeConflicts?:unknown; activityId?:unknown};
    if (data.acknowledgeConflicts !== undefined && typeof data.acknowledgeConflicts !== "boolean") return NextResponse.json({error:"衝突確認無效。"},{status:400});
    if (!data.activity || typeof data.activity !== "object" || !("openBooking" in data.activity) || data.activity.openBooking !== false) return NextResponse.json({error:"目前尚未開放會員預約。"},{status:400});
    if (edit && (typeof data.activityId !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.activityId))) return NextResponse.json({error:"場次資料無效。"},{status:400});
    return NextResponse.json(await createUnifiedActivity(db(),admin.id,data.activity,data.acknowledgeConflicts === true,edit ? data.activityId as string : undefined),{status:edit ? 200 : 201});
  } catch (error) {
    if (error instanceof Response) return new NextResponse(error.body,{status:error.status});
    if (error instanceof VenueConflictError) return NextResponse.json({error:error.message,conflicts:error.conflicts},{status:409});
    console.error("統一新增場次失敗",error instanceof Error ? error.name : "unknown");
    return NextResponse.json({error:error instanceof Error && !('code' in error) ? error.message : "無法新增場次，請稍後再試。"},{status:400});
  }
}
export async function POST(request: Request) { return save(request,false); }
export async function PATCH(request: Request) { return save(request,true); }
export async function DELETE(request: Request) {
  try {
    await requireAdmin();
    const { activityId } = await request.json();
    if (typeof activityId !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(activityId)) return NextResponse.json({error:"場次資料無效。"},{status:400});
    const removed = await db().begin(async tx => {
      await tx`SELECT pg_advisory_xact_lock(hashtext('ppbc_unified_activity_venue'))`;
      const [row] = await tx<{public_booking:boolean;booking_count:number}[]>`SELECT u.public_booking,(SELECT count(*)::int FROM booking_sessions WHERE activity_id=u.id) AS booking_count FROM unified_activities u WHERE u.id=${activityId} FOR UPDATE`;
      if (!row) return false;
      if (row.public_booking || row.booking_count) throw new Error("此場次已連結會員預約，不能從記帳管理刪除。");
      await tx`DELETE FROM account_entries WHERE activity_id=${activityId}`;
      await tx`DELETE FROM unified_activities WHERE id=${activityId}`;
      return true;
    });
    return removed ? new NextResponse(null,{status:204}) : NextResponse.json({error:"找不到場次。"},{status:404});
  } catch (error) {
    if (error instanceof Response) return new NextResponse(error.body,{status:error.status});
    return NextResponse.json({error:error instanceof Error && !('code' in error) ? error.message : "刪除失敗，請稍後再試。"},{status:400});
  }
}
