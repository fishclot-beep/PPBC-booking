import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { db, ensureSessionSchema } from "@/lib/db";
import { ensureStaffSchema } from "@/lib/staff";

const validMonth = (m: unknown): m is string => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const fail = (e: unknown) => e instanceof Response ? e.status === 409 ? NextResponse.json({error:"班表正在發布中，請稍後再試。"},{status:409}) : new NextResponse(e.body, { status: e.status }) : NextResponse.json({ error: "操作失敗，請稍後再試。" }, { status: 500 });
const stamp = (value: string | Date) => new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));

export async function GET(request: Request) {
  try {
    await requireAdmin(); await ensureStaffSchema();
    const month = new URL(request.url).searchParams.get("month");
    if (!validMonth(month)) return NextResponse.json({ error: "月份無效。" }, { status: 400 });
    const [status] = await db()`SELECT paused,publishing_started_at IS NOT NULL AND publishing_started_at > now()-interval '10 minutes' AS publishing FROM staff_schedule_publications WHERE month=${month}`;
    const pending = await db()`SELECT e.name FROM staff_schedule_pending p JOIN staff_employees e ON e.id=p.staff_id WHERE p.month=${month} ORDER BY e.name`;
    return NextResponse.json({ paused: status?.paused ?? false, publishing: status?.publishing ?? false, pending: pending.map(p => p.name) });
  } catch (e) { return fail(e); }
}

export async function POST(request: Request) {
  let publishingMonth: string | null = null;
  try {
    await requireAdmin(); await ensureStaffSchema();
    const { month, action } = await request.json();
    if (!validMonth(month) || !["pause", "publish"].includes(action)) return NextResponse.json({ error: "操作或月份無效。" }, { status: 400 });
    if (action === "publish" && !process.env.LINE_CHANNEL_ACCESS_TOKEN) return NextResponse.json({ error: "LINE 通知尚未設定，請先檢查設定。" }, { status: 503 });
    await db().begin(async sql => {
      await sql`SELECT pg_advisory_xact_lock(hashtext('ppbc_shift_month:' || ${month}))`;
      await sql`INSERT INTO staff_schedule_publications (month) VALUES (${month}) ON CONFLICT DO NOTHING`;
      const [state] = await sql<{paused:boolean;active:boolean}[]>`SELECT paused, publishing_started_at IS NOT NULL AND publishing_started_at > now()-interval '10 minutes' AS active FROM staff_schedule_publications WHERE month=${month}`;
      if (state.active) throw new Response("班表正在發布中，請稍後再試。", { status: 409 });
      if (action === "pause") {
        if (!state.paused) {
          await sql`INSERT INTO staff_schedule_pending (month,staff_id) SELECT DISTINCT ${month},staff_id FROM staff_shifts WHERE starts_at >= (${month+'-01'}::date::timestamp AT TIME ZONE 'Asia/Taipei') AND starts_at < ((${month+'-01'}::date + interval '1 month') AT TIME ZONE 'Asia/Taipei') ON CONFLICT DO NOTHING`;
        }
        await sql`UPDATE staff_schedule_publications SET paused=true,publishing_started_at=NULL WHERE month=${month}`;
      } else {
        await sql`UPDATE staff_schedule_publications SET publishing_started_at=now() WHERE month=${month}`;
      }
    });
    if (action === "pause") return NextResponse.json({ ok: true });
    publishingMonth = month;
    await ensureSessionSchema();
    const staff = await db()<{id:string;name:string;messaging_line_user_id:string|null}[]>`SELECT e.id,e.name,m.messaging_line_user_id FROM staff_schedule_pending p JOIN staff_employees e ON e.id=p.staff_id LEFT JOIN members m ON m.id=e.member_id WHERE p.month=${month} ORDER BY e.name`;
    const shifts = await db()<{staff_id:string;starts_at:string;ends_at:string}[]>`SELECT staff_id,starts_at,ends_at FROM staff_shifts WHERE starts_at >= (${month+'-01'}::date::timestamp AT TIME ZONE 'Asia/Taipei') AND starts_at < ((${month+'-01'}::date + interval '1 month') AT TIME ZONE 'Asia/Taipei') ORDER BY starts_at`;
    const failed: string[] = [];
    let sent = 0;
    for (let i = 0; i < staff.length; i += 5) {
      await Promise.all(staff.slice(i,i+5).map(async person => {
        if (!person.messaging_line_user_id) { failed.push(`${person.name}（尚未綁定通知）`); return; }
        const own = shifts.filter(s => s.staff_id === person.id);
        const header = `【PPBC ${month.replace("-", " 年 ")} 月班表】\n`;
        const footer = "\n查看完整班表：https://ppbc-booking.vercel.app/staff";
        let text = header;
        for (const shift of own) {
          const line = `${stamp(shift.starts_at)}～${stamp(shift.ends_at)}\n`;
          if (text.length + line.length + footer.length > 4700) { text += `…共 ${own.length} 個班次，請至班表頁查看完整內容。\n`; break; }
          text += line;
        }
        if (!own.length) text += "本月目前沒有班次。\n";
        try {
          const response = await fetch("https://api.line.me/v2/bot/message/push", { method:"POST", headers:{"Content-Type":"application/json", Authorization:`Bearer ${process.env.LINE_CHANNEL_ACCESS_TOKEN}`}, body:JSON.stringify({to:person.messaging_line_user_id,messages:[{type:"text",text:text+footer}]}), cache:"no-store", signal:AbortSignal.timeout(5000) });
          if (!response.ok) { failed.push(`${person.name}（發送失敗）`); return; }
          await db()`DELETE FROM staff_schedule_pending WHERE month=${month} AND staff_id=${person.id}`;
          sent++;
        } catch { failed.push(`${person.name}（發送失敗或結果不明）`); }
      }));
    }
    await db()`UPDATE staff_schedule_publications SET paused=false,publishing_started_at=NULL WHERE month=${month}`;
    publishingMonth = null;
    return NextResponse.json({ ok:true,sent,failed });
  } catch (e) {
    if (publishingMonth) await db()`UPDATE staff_schedule_publications SET publishing_started_at=NULL WHERE month=${publishingMonth}`.catch(() => undefined);
    console.error("發布班表通知失敗", e);
    return fail(e);
  }
}
