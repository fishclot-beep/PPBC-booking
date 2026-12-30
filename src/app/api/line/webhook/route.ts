import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { db, ensureSessionSchema } from "@/lib/db";
import { ensureStaffSchema } from "@/lib/staff";
import { staffScheduleMessage } from "@/lib/staff-schedule-message";
import { payrollPeriod, staffPayrollMessage } from "@/lib/staff-payroll-message";

type LineEvent = { type: string; webhookEventId?: string; replyToken?: string; source?: { type?: string; userId?: string }; message?: { id?: string; type?: string; text?: string } };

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
    await reply(event.replyToken, staffPayrollMessage(period.month, shifts) + "\n如有疑問，請點選下方按鈕或輸入「薪資有疑問」。", true);
    return;
  }
  if (code === "薪資有疑問" && userId && event.replyToken) {
    const period = payrollPeriod(new Date());
    if (!period.allowed) {
      await reply(event.replyToken, "薪資查詢及問題回報開放於每月 1 日至 4 日；其他時間請直接聯絡管理員。");
      return;
    }
    await ensureStaffSchema();
    const staff = await db()<{ id: string }[]>`SELECT e.id FROM staff_employees e JOIN members m ON m.id=e.member_id WHERE m.messaging_line_user_id=${userId} AND m.is_blacklisted=false LIMIT 2`;
    if (staff.length !== 1) {
      await reply(event.replyToken, "尚未確認您的員工通知綁定，請先至員工班表頁完成 LINE 通知綁定，或請管理員協助。\nhttps://ppbc-booking.vercel.app/staff");
      return;
    }
    await db()`INSERT INTO staff_payroll_questions_pending (staff_id,month,expires_at) VALUES (${staff[0].id},${period.month},now() + interval '15 minutes') ON CONFLICT (staff_id) DO UPDATE SET month=excluded.month,expires_at=excluded.expires_at`;
    await reply(event.replyToken, `請輸入您對 ${period.month} 薪資試算的疑問（限 500 字），送出後將通知管理員。請勿輸入身分證字號或帳戶資料。\n15 分鐘內有效；輸入「取消回報」可取消。`);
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
  if (userId && event.replyToken && code && !code.startsWith("PPBC-")) {
    await ensureStaffSchema();
    const staff = await db()<{ id: string; name: string }[]>`SELECT e.id,e.name FROM staff_employees e JOIN members m ON m.id=e.member_id WHERE m.messaging_line_user_id=${userId} AND m.is_blacklisted=false LIMIT 2`;
    if (staff.length === 1) {
      const [pending] = await db()<{month:string}[]>`SELECT month FROM staff_payroll_questions_pending WHERE staff_id=${staff[0].id} AND expires_at > now()`;
      if (pending) {
        if (code === "取消回報") {
          await db()`DELETE FROM staff_payroll_questions_pending WHERE staff_id=${staff[0].id}`;
          await reply(event.replyToken, "已取消薪資問題回報。");
          return;
        }
        const question = event.message?.text?.trim() ?? "";
        if (question.length > 500) { await reply(event.replyToken, "問題內容請勿超過 500 字，請重新輸入，或輸入「取消回報」。"); return; }
        const eventId = event.webhookEventId ?? event.message?.id;
        if (!eventId) { await reply(event.replyToken, "無法確認這則訊息，請重新輸入問題或直接聯絡管理員。"); return; }
        const claimed = await db().begin(async sql => {
          const [seen] = await sql`INSERT INTO staff_payroll_question_events (event_id) VALUES (${eventId}) ON CONFLICT DO NOTHING RETURNING event_id`;
          if (!seen) return null;
          const [request] = await sql<{month:string}[]>`DELETE FROM staff_payroll_questions_pending WHERE staff_id=${staff[0].id} AND expires_at > now() RETURNING month`;
          return request ?? null;
        });
        if (!claimed) return;
        let result: string;
        try { result = await notifyPayrollQuestion(staff[0].name, claimed.month, question); }
        catch { result = "管理員通知未能送出，請直接聯絡管理員反映，並重新提供您的問題。"; }
        await reply(event.replyToken, result);
        return;
      }
      const expired = await db()`DELETE FROM staff_payroll_questions_pending WHERE staff_id=${staff[0].id} AND expires_at <= now() RETURNING staff_id`;
      if (expired.length) {
        await reply(event.replyToken, "薪資問題回報已逾時，這則訊息未送給管理員。請重新輸入「薪資有疑問」，或直接聯絡管理員。");
        return;
      }
    }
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

async function notifyPayrollQuestion(name: string, month: string, question: string) {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  // Payroll questions are private: deliver only to the designated manager's member account.
  const payrollManagerId = "397b95e5-d7d2-4780-9210-f1971d74a293";
  const admins = await db()<{ messaging_line_user_id: string }[]>`SELECT messaging_line_user_id FROM members WHERE id=${payrollManagerId}::uuid AND role='admin' AND is_blacklisted=false AND messaging_line_user_id IS NOT NULL AND messaging_line_user_id <> ''`;
  if (!token || !admins.length) return "目前無法送出管理員通知，請直接聯絡管理員反映，並重新提供您的問題。";
  const text = `【PPBC 員工薪資疑問】\n員工：${name}\n查詢月份：${month}\n問題：${question}`;
  const results = await Promise.allSettled(admins.map(admin => fetch("https://api.line.me/v2/bot/message/push", { method:"POST", headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`}, body:JSON.stringify({to:admin.messaging_line_user_id,messages:[{type:"text",text}]}), cache:"no-store", signal:AbortSignal.timeout(5000) })));
  const sent = results.filter(result => result.status === "fulfilled" && result.value.ok).length;
  if (!sent) return "管理員通知未能送出，請直接聯絡管理員反映，並重新提供您的問題。";
  if (sent < admins.length) return "您的問題已送出給部分管理員，但部分通知失敗；如未收到回覆，請直接聯絡管理員。";
  return "您的問題已送出給管理員；如未收到回覆，請直接聯絡管理員。";
}

async function reply(replyToken:string,text:string,payrollQuestionButton = false) {
  const token=process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) { console.error("LINE 回覆尚未設定 Channel access token。"); return; }
  const message = { type:"text", text, ...(payrollQuestionButton ? { quickReply: { items: [{ type:"action", action:{ type:"message", label:"薪資有疑問", text:"薪資有疑問" } }] } } : {}) };
  const response=await fetch("https://api.line.me/v2/bot/message/reply",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({replyToken,messages:[message]}),cache:"no-store",signal:AbortSignal.timeout(5000)});
  if (!response.ok) console.error(`LINE 回覆發送失敗：HTTP ${response.status}`);
}
