type Shift = { starts_at: Date | string; ends_at: Date | string; hourly_rate: string | number | null };

export function payrollPeriod(now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(now);
  const value = (type: string) => Number(parts.find(part => part.type === type)?.value);
  const year = value("year"), month = value("month"), day = value("day");
  const previousYear = month === 1 ? year - 1 : year;
  const previousMonth = month === 1 ? 12 : month - 1;
  return { allowed: day <= 4, month: `${previousYear}-${String(previousMonth).padStart(2, "0")}` };
}

const hours = (minutes: number) => `${Math.floor(minutes / 60)} 小時${minutes % 60 ? ` ${minutes % 60} 分` : ""}`;
const money = (amount: number) => new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 2 }).format(amount);

export function staffPayrollMessage(month: string, shifts: Shift[]) {
  const groups = new Map<number, number>();
  let totalMinutes = 0, missing = 0, wageCents = 0;
  for (const shift of shifts) {
    const minutes = Math.round((new Date(shift.ends_at).getTime() - new Date(shift.starts_at).getTime()) / 60000);
    totalMinutes += minutes;
    if (shift.hourly_rate === null) { missing++; continue; }
    const rateCents = Math.round(Number(shift.hourly_rate) * 100);
    groups.set(rateCents, (groups.get(rateCents) ?? 0) + minutes);
    wageCents += rateCents * minutes / 60;
  }
  const lines = [`【PPBC ${month.replace("-", " 年 ")} 月薪資試算】`, `排班總時數：${hours(totalMinutes)}`];
  if (!shifts.length) lines.push("當月沒有排班紀錄。");
  for (const [rate, minutes] of [...groups].sort((a, b) => a[0] - b[0])) {
    lines.push(`時薪 NT$${money(rate / 100)}：${hours(minutes)}，小計 NT$${money(Math.round(rate * minutes / 60) / 100)}`);
  }
  if (missing) lines.push(`已知部分試算：NT$${money(Math.round(wageCents) / 100)}`, `${missing} 筆班次未設定時薪，無法完整計算，請聯絡管理員。`);
  else lines.push(`預計薪資：NT$${money(Math.round(wageCents) / 100)}`);
  lines.push("依排班時間與各班時薪試算；跨月班次依上班日期歸屬。");
  return lines.join("\n");
}
