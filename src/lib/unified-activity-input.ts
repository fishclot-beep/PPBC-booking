import { rentalPrice } from "./rental-price.ts";
import type { VenueSpace } from "./venue-conflicts";

export type UnifiedInput = {
  title: string; date: string; start: string; end: string; space: Exclude<VenueSpace, "basketball_half_legacy">;
  kind: "group" | "rental" | "course"; openBooking: boolean; capacity: number; priceType: "private" | "per_person"; priceAmount: number;
  amount: number; unitFee: number; playerCount: number; seasonalCount: number; seasonalFee: number;
  courseCount: number | null; courseFee: number | null; rentalKind: "seasonal" | "single" | null; manualExpected: number | null;
  collectorId: string | null; bankTransfer: number; linepayId: string | null; linepayAmount: number; transferScreenshot: string | null; note: string;
};
const money = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 9999999999 && Math.abs(n * 100 - Math.round(n * 100)) < 0.00001;
const integer = (n: unknown, max: number): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= max;
const uuid = (v: unknown) => v === null || (typeof v === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v));

/** Validate and calculate on the server; client-supplied totals are never trusted. */
export function validateUnifiedInput(value: unknown) {
  if (!value || typeof value !== "object") throw new Error("場次資料無效。");
  const b = value as UnifiedInput;
  const spaces = ["basketball_full", "basketball_a", "basketball_b", "badminton"];
  if (typeof b.title !== "string" || !b.title.trim() || b.title.trim().length > 80 || !spaces.includes(b.space) || !["group", "rental", "course"].includes(b.kind) || typeof b.openBooking !== "boolean") throw new Error("請確認場次名稱、場地及收費方式。");
  if (typeof b.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) || typeof b.start !== "string" || typeof b.end !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.start) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.end) || b.start === b.end) throw new Error("請確認日期和時段。");
  const date = new Date(`${b.date}T00:00:00Z`);
  if (Number.isNaN(+date) || date.toISOString().slice(0,10) !== b.date) throw new Error("日期無效。");
  if (!integer(b.capacity, 30) || !["private", "per_person"].includes(b.priceType) || !money(b.priceAmount) || !money(b.amount) || !integer(b.unitFee, 100000) || !integer(b.playerCount, 100000) || !integer(b.seasonalCount, 100000) || !money(b.seasonalFee)) throw new Error("請確認人數和金額。");
  if (typeof b.note !== "string" || b.note.length > 500 || !uuid(b.collectorId) || !uuid(b.linepayId) || !money(b.bankTransfer) || !money(b.linepayAmount)) throw new Error("收款資料或備註無效。");
  if (b.transferScreenshot !== null && (typeof b.transferScreenshot !== "string" || b.transferScreenshot.length > 2800000 || !/^data:image\/(png|jpeg|webp);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(b.transferScreenshot))) throw new Error("截圖格式無效或超過 2 MB。");
  const sport = b.space === "badminton" ? "badminton" : "basketball";
  const court = b.space === "basketball_full" ? "full" : sport === "basketball" ? "half" : null;
  let expected: number;
  if (b.kind === "group") expected = b.unitFee * b.playerCount + b.seasonalFee * b.seasonalCount;
  else if (b.kind === "course") {
    if (!integer(b.courseCount, 100000) || !money(b.courseFee)) throw new Error("課程人數或費用無效。");
    expected = b.courseCount * b.courseFee;
  } else {
    if (b.rentalKind !== "seasonal" && b.rentalKind !== "single") throw new Error("請選擇租借方式。");
    const calculated = rentalPrice(b.date, b.start, b.end, sport, court ?? "", b.rentalKind);
    if (calculated === null && !money(b.manualExpected)) throw new Error("請輸入應收金額。");
    expected = calculated ?? b.manualExpected!;
  }
  expected = Math.round(expected * 100) / 100;
  if (!money(expected)) throw new Error("應收金額超出範圍。");
  const start = new Date(`${b.date}T${b.start}:00+08:00`);
  let end = new Date(`${b.date}T${b.end}:00+08:00`);
  if (b.end < b.start) end = new Date(end.getTime() + 86400000);
  return { input: { ...b, title: b.title.trim(), note: b.note.trim() }, sport, court, expected, startsAt: start.toISOString(), endsAt: end.toISOString() };
}
