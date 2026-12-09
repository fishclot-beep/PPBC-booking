import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { db, ensureSessionSchema } from "@/lib/db";

const dateOk = (value: string | null) => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
const monthOk = (value: string | null) => Boolean(value && /^\d{4}-\d{2}$/.test(value));

export async function GET(request: Request) {
  try {
    await requireAdmin(); await ensureSessionSchema();
    const params = new URL(request.url).searchParams;
    const date = params.get("date"); const month = params.get("month"); const all = params.get("all") === "1";
    if (!all && !dateOk(date) && !monthOk(month)) return NextResponse.json({ error: "日期格式錯誤。" }, { status: 400 });
    const select = "SELECT s.*, closer.display_name AS closed_by_name, coalesce(sum(r.seats),0)::int AS booked_seats FROM booking_sessions s LEFT JOIN session_reservations r ON r.session_id=s.id LEFT JOIN members closer ON closer.id=s.closed_by";
    const sessions = all
      ? await db().unsafe(`${select} GROUP BY s.id, closer.display_name ORDER BY s.starts_at DESC`)
      : month
        ? await db()`SELECT s.*, closer.display_name AS closed_by_name, coalesce(sum(r.seats),0)::int AS booked_seats FROM booking_sessions s LEFT JOIN session_reservations r ON r.session_id=s.id LEFT JOIN members closer ON closer.id=s.closed_by WHERE s.starts_at >= (${month}::date) AND s.starts_at < (${month}::date + interval '1 month') GROUP BY s.id, closer.display_name ORDER BY s.starts_at`
        : await db()`SELECT s.*, closer.display_name AS closed_by_name, coalesce(sum(r.seats),0)::int AS booked_seats FROM booking_sessions s LEFT JOIN session_reservations r ON r.session_id=s.id LEFT JOIN members closer ON closer.id=s.closed_by WHERE s.starts_at < (${date}::date + interval '1 day') AND s.ends_at > ${date}::date GROUP BY s.id, closer.display_name ORDER BY s.starts_at`;
    return NextResponse.json(sessions);
  } catch (error) { return fail(error); }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin(); const { title, note, startsAt, endsAt, capacity, priceType, priceAmount } = await request.json();
    if (typeof title !== "string" || !title.trim() || title.trim().length > 80 || (typeof note !== "undefined" && (typeof note !== "string" || note.length > 500)) || typeof startsAt !== "string" || typeof endsAt !== "string" || !Number.isInteger(capacity) || capacity < 0 || capacity > 30 || !["private", "per_person"].includes(priceType) || typeof priceAmount !== "number" || priceAmount < 0) return NextResponse.json({ error: "場次資料無效。" }, { status: 400 });
    const start = new Date(startsAt); const end = new Date(endsAt); if (Number.isNaN(+start) || Number.isNaN(+end) || start >= end) return NextResponse.json({ error: "時間範圍無效。" }, { status: 400 });
    await db()`ALTER TABLE booking_sessions ADD COLUMN IF NOT EXISTS note text`;
    const [session] = await db()`INSERT INTO booking_sessions (title, note, starts_at, ends_at, capacity, price_type, price_amount, created_by) VALUES (${title.trim()}, ${typeof note === "string" ? note.trim() || null : null}, ${start.toISOString()}, ${end.toISOString()}, ${capacity}, ${priceType}, ${priceAmount}, ${admin.id}) RETURNING *`;
    return NextResponse.json(session, { status: 201 });
  } catch (error) { return fail(error); }
}

export async function PATCH(request: Request) {
  try {
    const admin = await requireAdmin(); await ensureSessionSchema(); const body = await request.json(); const { id, actualCollected, collectorId, reopen } = body;
    if (typeof id !== "string") return NextResponse.json({ error: "場次資料無效。" }, { status: 400 });
    if (typeof body.title === "string") {
      const { title, note, startsAt, endsAt, capacity, priceType, priceAmount } = body;
      if (!title.trim() || title.trim().length > 80 || (typeof note !== "undefined" && (typeof note !== "string" || note.length > 500)) || typeof startsAt !== "string" || typeof endsAt !== "string" || !Number.isInteger(capacity) || capacity < 0 || capacity > 30 || !["private", "per_person"].includes(priceType) || typeof priceAmount !== "number" || priceAmount < 0) return NextResponse.json({ error: "場次資料無效。" }, { status: 400 });
      const start = new Date(startsAt); const end = new Date(endsAt); if (Number.isNaN(+start) || Number.isNaN(+end) || start >= end) return NextResponse.json({ error: "時間範圍無效。" }, { status: 400 });
      const [current] = await db()<{ booked_seats: number; closed_at: string | null }[]>`SELECT s.closed_at, coalesce(sum(r.seats),0)::int AS booked_seats FROM booking_sessions s LEFT JOIN session_reservations r ON r.session_id=s.id WHERE s.id=${id} GROUP BY s.id`;
      if (!current) return NextResponse.json({ error: "找不到場次。" }, { status: 404 });
      if (current.closed_at) return NextResponse.json({ error: "已結案場次不可修改。" }, { status: 400 });
      if (capacity !== 0 && capacity < current.booked_seats) return NextResponse.json({ error: `人數上限不可低於目前已預約的 ${current.booked_seats} 人。` }, { status: 400 });
      await db()`ALTER TABLE booking_sessions ADD COLUMN IF NOT EXISTS note text`;
      const [updated] = await db()`UPDATE booking_sessions SET title=${title.trim()}, note=${typeof note === "string" ? note.trim() || null : null}, starts_at=${start.toISOString()}, ends_at=${end.toISOString()}, capacity=${capacity}, price_type=${priceType}, price_amount=${priceAmount} WHERE id=${id} RETURNING *`;
      return NextResponse.json({ ...updated, booked_seats: current.booked_seats });
    }
    if (reopen === true) { const [session] = await db()`UPDATE booking_sessions SET actual_collected=NULL, closed_at=NULL, closed_by=NULL WHERE id=${id} RETURNING *`; return NextResponse.json(session); }
    if (typeof actualCollected !== "number" || actualCollected < 0) return NextResponse.json({ error: "實收金額無效。" }, { status: 400 });
    const collector = typeof collectorId === "string" ? collectorId : admin.id;
    const [manager] = await db()`SELECT id FROM members WHERE id=${collector} AND role='admin'`;
    if (!manager) return NextResponse.json({ error: "請選擇有效的管理人員。" }, { status: 400 });
    const [session] = await db()`UPDATE booking_sessions SET actual_collected=${actualCollected}, closed_at=now(), closed_by=${collector} WHERE id=${id} RETURNING *`;
    if (!session) return NextResponse.json({ error: "找不到場次。" }, { status: 404 });
    return NextResponse.json(session);
  } catch (error) { return fail(error); }
}

export async function DELETE(request: Request) {
  try { await requireAdmin(); const { id } = await request.json(); if (typeof id !== "string") return NextResponse.json({ error: "場次 ID 無效。" }, { status: 400 }); const rows = await db()`DELETE FROM booking_sessions WHERE id=${id} AND closed_at IS NULL RETURNING id`; if (!rows.length) return NextResponse.json({ error: "場次不存在或已結案，無法刪除。" }, { status: 409 }); return new NextResponse(null, { status: 204 }); }
  catch (error) { return fail(error); }
}

function fail(error: unknown) { if (error instanceof Response) return new NextResponse(error.body, { status: error.status }); return NextResponse.json({ error: error instanceof Error ? error.message : "資料庫錯誤" }, { status: 500 }); }
