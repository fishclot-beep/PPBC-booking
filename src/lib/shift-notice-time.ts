const dateFormatter = new Intl.DateTimeFormat("zh-TW", { timeZone:"Asia/Taipei",year:"numeric",month:"numeric",day:"numeric",weekday:"short" });
const timeFormatter = new Intl.DateTimeFormat("zh-TW", { timeZone:"Asia/Taipei",hour:"2-digit",minute:"2-digit",hourCycle:"h23" });
function parts(value: string | Date) {
  const date = new Date(value);
  const fields = Object.fromEntries(dateFormatter.formatToParts(date).map(part => [part.type,part.value]));
  return { key:`${fields.year}-${fields.month}-${fields.day}`, date:`${fields.year}/${fields.month}/${fields.day}（${fields.weekday}）`, time:timeFormatter.format(date) };
}
/** Both timestamps are interpreted in the venue's Asia/Taipei time zone. */
export function formatShiftNoticeTime(startsAt: string | Date, endsAt: string | Date) {
  const start=parts(startsAt), end=parts(endsAt);
  return `${start.date} ${start.time}～${start.key === end.key ? "" : `${end.date} `}${end.time}`;
}
