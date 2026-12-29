import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { currentMember } from "@/lib/admin-auth";
import { db, ensureSessionSchema } from "@/lib/db";
import { ensureStaffSchema } from "@/lib/staff";

async function employee() {
  const member = await currentMember();
  await Promise.all([ensureStaffSchema(), ensureSessionSchema()]);
  const [staff] = await db()`SELECT id FROM staff_employees WHERE member_id=${member.id}`;
  if (!staff) throw new Response("尚未綁定員工帳號。", { status: 403 });
  return member;
}
function fail(error: unknown) {
  if (error instanceof Response) return new NextResponse(error.body, { status: error.status });
  console.error("員工通知綁定失敗", error);
  return NextResponse.json({ error: "無法設定通知，請稍後再試。" }, { status: 500 });
}
export async function GET() {
  try {
    const member = await employee();
    const [row] = await db()`SELECT messaging_line_user_id IS NOT NULL AND messaging_line_user_id <> '' AS linked FROM members WHERE id=${member.id}`;
    return NextResponse.json({ linked: row?.linked ?? false });
  } catch (error) { return fail(error); }
}
export async function POST() {
  try {
    const member = await employee();
    const code = `PPBC-${randomBytes(3).toString("hex").toUpperCase()}`;
    await db().begin(async sql => {
      await sql`DELETE FROM line_notification_links WHERE member_id=${member.id} AND consumed_at IS NULL`;
      await sql`INSERT INTO line_notification_links (code, member_id, expires_at) VALUES (${code}, ${member.id}, now() + interval '15 minutes')`;
    });
    return NextResponse.json({ code, expiresInMinutes: 15 });
  } catch (error) { return fail(error); }
}
