import { db } from "@/lib/db";

export const payrollManagerId = "397b95e5-d7d2-4780-9210-f1971d74a293";

export async function notifyPayrollQuestion(name: string, month: string, question: string) {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  const [admin] = await db()<{ messaging_line_user_id: string }[]>`SELECT messaging_line_user_id FROM members WHERE id=${payrollManagerId}::uuid AND role='admin' AND is_blacklisted=false AND messaging_line_user_id IS NOT NULL AND messaging_line_user_id <> ''`;
  if (!token || !admin) return false;
  const text = `【PPBC 員工薪資疑問】\n員工：${name}\n查詢月份：${month}\n問題：${question}`;
  try {
    const response = await fetch("https://api.line.me/v2/bot/message/push", { method:"POST", headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`}, body:JSON.stringify({to:admin.messaging_line_user_id,messages:[{type:"text",text}]}), cache:"no-store", signal:AbortSignal.timeout(5000) });
    return response.ok;
  } catch { return false; }
}
