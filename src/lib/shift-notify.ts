import { db, ensureSessionSchema } from "@/lib/db";

export type ShiftNotice = { staff_id: string; starts_at: string | Date; ends_at: string | Date; note: string };
export type Delivery = { shift: ShiftNotice; action: "新增" | "修改" | "刪除"; previous?: ShiftNotice };
export const shiftMonth = (value: string | Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit" }).format(new Date(value));
const stamp = (value: string | Date) => new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
const period = (shift: ShiftNotice) => `${stamp(shift.starts_at)}～${stamp(shift.ends_at)}`;

// A failure is reported separately; it must never undo an already saved shift.
export async function notifyShiftChanges(deliveries: Delivery[]): Promise<string | null> {
  try {
    const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
    if (!token) return "班表已儲存，但 LINE 通知尚未設定。";
    await ensureSessionSchema();
    const results = await Promise.all(deliveries.map(async ({ shift, action, previous }) => {
      const [employee] = await db()<{ name: string; messaging_line_user_id: string | null }[]>`SELECT e.name, m.messaging_line_user_id FROM staff_employees e LEFT JOIN members m ON m.id=e.member_id WHERE e.id=${shift.staff_id}`;
      if (!employee?.messaging_line_user_id) return `${employee?.name || "員工"}尚未綁定 LINE 通知`;
      const text = ["【PPBC 班表異動通知】", `類型：${action}班次`, ...(previous ? [`原班次：${period(previous)}`] : []), `${action === "刪除" ? "原班次" : "班次"}：${period(shift)}`, ...(action !== "刪除" && shift.note ? [`備註：${shift.note}`] : []), "查看班表：https://ppbc-booking.vercel.app/staff"].join("\n");
      try {
        const response = await fetch("https://api.line.me/v2/bot/message/push", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ to: employee.messaging_line_user_id, messages: [{ type: "text", text }] }), cache: "no-store", signal: AbortSignal.timeout(5000) });
        if (!response.ok) { console.error(`LINE 班表通知失敗：HTTP ${response.status}`); return `${employee.name}的 LINE 通知發送失敗`; }
        return null;
      } catch { return `${employee.name}的 LINE 通知發送失敗`; }
    }));
    const failures = results.filter(Boolean);
    return failures.length ? `班表已儲存，但${failures.join("；")}。` : null;
  } catch (error) { console.error("LINE 班表通知失敗", error); return "班表已儲存，但無法確認 LINE 通知狀態。"; }
}
