import { formatShiftNoticeTime } from "./shift-notice-time.ts";

type Shift = { starts_at: string | Date; ends_at: string | Date };
/** Keep the reply within LINE's text-message limit; never silently omit shifts. */
export function staffScheduleMessage(month: string, shifts: Shift[], now = new Date()) {
  const header = `【PPBC ${month.replace("-", " 年 ")} 月班表】\n`;
  const footer = "\n查看完整班表：https://ppbc-booking.vercel.app/staff";
  if (!shifts.length) return `${header}本月目前沒有班次。${footer}`;
  const currentTime = now.getTime();
  const upcoming = shifts.filter(shift => new Date(shift.ends_at).getTime() > currentTime).sort((a,b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
  const finished = shifts.filter(shift => new Date(shift.ends_at).getTime() <= currentTime).sort((a,b) => new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime());
  const sections = [
    { title:"【接下來的班次（含進行中）】\n", shifts:upcoming },
    { title:"【已結束班次】\n", shifts:finished },
  ].filter(section => section.shifts.length > 0);
  let body = "";
  const overflow = `…共 ${shifts.length} 個班次，請至班表頁查看完整內容。\n`;
  for (const section of sections) {
    if (header.length + body.length + section.title.length + overflow.length + footer.length > 4700) return header + body + overflow + footer;
    body += `${body ? "\n" : ""}${section.title}`;
    for (const shift of section.shifts) {
      const line = `${formatShiftNoticeTime(shift.starts_at,shift.ends_at)}\n`;
      if (header.length + body.length + line.length + overflow.length + footer.length > 4700) return header + body + overflow + footer;
      body += line;
    }
  }
  return header + body + footer;
}
