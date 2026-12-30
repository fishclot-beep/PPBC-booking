import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { db, ensureSessionSchema } from "@/lib/db";
import { ensureStaffSchema } from "@/lib/staff";
import { staffScheduleMessage } from "@/lib/staff-schedule-message";
import { payrollPeriod, staffPayrollMessage } from "@/lib/staff-payroll-message";

type LineEvent = { type: string; replyToken?: string; source?: { type?: string; userId?: string }; message?: { type?: string; text?: string } };

export async function POST(request: Request) {
  const secret = process.env.LINE_MESSAGING_CHANNEL_SECRET;
  if (!secret) return NextResponse.json({ error: "LINE_MESSAGING_CHANNEL_SECRET 尚未設定。" }, { status: 500 });
  const body = await request.text();
  const received = request.headers.get("x-line-signature") ?? "";
  const expected = createHmac("sha256", secret).update(body).digest("base64");
  if (received.length !== expected.length || !timingSafeEqual(Buffer.from(received), Buffer.from(expected))) return new NextResponse("Invalid signature", { status: 401 });

  await ensureSessionSchema();
  const events = (JSON.parse(body) as { events?: LineEvent[] }).events ?? [];
  await Promise.all(events.map(handleEvent));
  return NextResponse.json({ ok: true });
}

async function handleEvent(event: LineEvent) {
  const code = event.type === "message" && event.message?.type === "text" && event.message.text ? event.message.text.trim().toUpperCase() : "";
  const userId = event.source?.type === "user" ? event.source.userId : undefined;
  if (code === "薪資" && userId && event.replyToken) {
    const period = payrollPeriod(new Date());
    if (!period.allowed) {
      await reply(event.replyToken, "薪資試算開放於每月 1 日至 4 日查詢，請於開放時間再次傳送「薪資」。");
      return;
    }
    await ensureStaffSchema();
    const staff = await db()<{ id: string }[]>`SELECT e.id FROM staff_employees e JOIN members m ON m.id=e.member_id WHERE m.messaging_line_user_id=${userId} AND m.is_blacklisted=false LIMIT 2`;
    if (staff.length !== 1) {
      await reply(event.replyToken, "尚未確認您的員工通知綁定，請先至員工班表頁完成 LINE 通知綁定，或請管理員協助。\nhttps://ppbc-booking.vercel.app/staff");
      return;
    }
    const shifts = await db()<{ starts_at: Date; ends_at: Date; hourly_rate: string | null }[]>`SELECT starts_at,ends_at,hourly_rate FROM staff_shifts WHERE staff_id=${staff[0].id} AND starts_at >= (${period.month+'-01'}::date::timestamp AT TIME ZONE 'Asia/Taipei') AND starts_at < ((${period.month+'-01'}::date + interval '1 month') AT TIME ZONE 'Asia/Taipei') ORDER BY starts_at,id`;
    await reply(event.replyToken, staffPayrollMessage(period.month, shifts));
    return;
  }
  if (code === "班表" && userId && event.replyToken) {
    await ensureStaffSchema();
    const staff = await db()<{id:string}[]>`SELECT e.id FROM staff_employees e JOIN members m ON m.id=e.member_id WHERE m.messaging_line_user_id=${userId} AND m.is_blacklisted=false LIMIT 2`;
    let message: string;
    if (staff.length !== 1) {
      message = "尚未確認您的員工通知綁定，請先至員工班表頁完成 LINE 通知綁定，或請管理員協助。\nhttps://ppbc-booking.vercel.app/staff";
    } else {
      const month = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit"}).format(new Date());
      const shifts = await db()<{starts_at:Date;ends_at:Date}[]>`SELECT starts_at,ends_at FROM staff_shifts WHERE staff_id=${staff[0].id} AND ends_at > (${month+'-01'}::date::timestamp AT TIME ZONE 'Asia/Taipei') AND starts_at < ((${month+'-01'}::date + interval '1 month') AT TIME ZONE 'Asia/Taipei') ORDER BY starts_at,id`;
      message = staffScheduleMessage(month,shifts);
    }
    await reply(event.replyToken,message);
    return;
  }
  if (!code.startsWith("PPBC-") || !userId) return;

  const linked = await db().begin(async (sql) => {
    const [link] = await sql<{ member_id: string }[]>`SELECT member_id FROM line_notification_links WHERE code=${code} AND consumed_at IS NULL AND expires_at > now() FOR UPDATE`;
    if (!link) return false;
    await sql`UPDATE members SET messaging_line_user_id=${userId}, updated_at=now() WHERE id=${link.member_id}`;
    await sql`UPDATE line_notification_links SET consumed_at=now() WHERE code=${code}`;
    return true;
  });
  if (linked && event.replyToken) await reply(event.replyToken,"PPBC LINE 通知已綁定完成。您可以回到系統繼續使用。");
}

async function reply(replyToken:string,text:string) {
  const token=process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) { console.error("LINE 回覆尚未設定 Channel access token。"); return; }
  const response=await fetch("https://api.line.me/v2/bot/message/reply",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({replyToken,messages:[{type:"text",text}]}),cache:"no-store",signal:AbortSignal.timeout(5000)});
  if (!response.ok) console.error(`LINE 回覆發送失敗：HTTP ${response.status}`);
}
