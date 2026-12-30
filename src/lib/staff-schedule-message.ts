import { formatShiftNoticeTime } from "./shift-notice-time.ts";

type Shift = { starts_at: string | Date; ends_at: string | Date };
/** Keep the reply within LINE's text-message limit; never silently omit shifts. */
export function staffScheduleMessage(month: string, shifts: Shift[]) {
  const header = `【PPBC ${month.replace("-", " 年 ")} 月班表】\n`;
  const footer = "\n查看完整班表：https://ppbc-booking.vercel.app/staff";
  if (!shifts.length) return `${header}本月目前沒有班次。${footer}`;
  let body = "";
  for (const shift of shifts) {
    const line = `${formatShiftNoticeTime(shift.starts_at,shift.ends_at)}\n`;
    const overflow = `…共 ${shifts.length} 個班次，請至班表頁查看完整內容。\n`;
    if (header.length + body.length + line.length + overflow.length + footer.length > 4700) return header + body + overflow + footer;
    body += line;
  }
  return header + body + footer;
}
