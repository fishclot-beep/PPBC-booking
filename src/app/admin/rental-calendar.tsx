"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import styles from "./page.module.css";

type Rental = { id: string; entry_date: string; sport: string; court: string | null; start_time: string; end_time: string; amount: string; expected_amount: string | null; rental_kind: string | null; note: string };
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const moveMonth = (value: string, offset: number) => { const [year, month] = value.split("-").map(Number); const date = new Date(Date.UTC(year, month - 1 + offset, 1)); return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`; };
const nextDay = (date: string) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const coversDay = (entry: Rental, date: string) => entry.entry_date === date || (entry.end_time < entry.start_time && entry.end_time.slice(0, 5) !== "00:00" && nextDay(entry.entry_date) === date);
const label = (date: string) => new Intl.DateTimeFormat("zh-TW", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric", weekday: "long" }).format(new Date(`${date}T00:00:00Z`));

export function RentalCalendar() {
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [entries, setEntries] = useState<Rental[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(""); setEntries([]);
    fetch(`/api/admin/accounts?calendar=rental&month=${encodeURIComponent(month)}`, { signal: controller.signal, cache: "no-store" })
      .then(async response => { if (!response.ok) throw new Error(); return response.json() as Promise<Rental[]>; })
      .then(data => { if (!controller.signal.aborted) setEntries(data); })
      .catch(() => { if (!controller.signal.aborted) setError("無法讀取場地租借紀錄，請稍後重新整理。"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [month]);
  const changeMonth = (value: string) => { setMonth(value); setSelected(value === today().slice(0, 7) ? today() : `${value}-01`); };
  const [year, number] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, number - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const selectedEntries = entries.filter(entry => coversDay(entry, selected));
  return <section className={styles.panel}>
    <div className={styles.panelTitle}><div><p>RENTAL CALENDAR</p><h2>場地租借月曆</h2></div><Link href="/admin/accounts">前往記帳管理</Link></div>
    <p className={styles.help}>顯示記帳管理中「場地租借」的紀錄；有圓點的日期代表有租借。點選日期查看內容。</p>
    <div className={styles.staffCalendar}>
      <div className={styles.calendarNav}><button type="button" onClick={() => changeMonth(moveMonth(month, -1))} aria-label="上個月">‹</button><strong>{year} 年 {number} 月</strong><button type="button" onClick={() => changeMonth(moveMonth(month, 1))} aria-label="下個月">›</button></div>
      <div className={styles.weekdays}>{["日", "一", "二", "三", "四", "五", "六"].map(day => <span key={day}>{day}</span>)}</div>
      <div className={styles.calendarGrid}>{Array.from({ length: first + count }, (_, index) => {
        if (index < first) return <span key={`empty-${index}`} />;
        const day = index - first + 1; const date = `${month}-${String(day).padStart(2, "0")}`; const hasRental = entries.some(entry => coversDay(entry, date));
        return <button type="button" key={date} className={`${styles.calendarDay} ${selected === date ? styles.selectedDay : ""}`} aria-label={`${label(date)}${hasRental ? "，有租借紀錄" : ""}`} aria-pressed={selected === date} onClick={() => setSelected(date)}>{day}{hasRental && <i aria-hidden="true" />}</button>;
      })}</div>
    </div>
    <h3>{label(selected)} 租借紀錄</h3>
    {loading ? <p className={styles.help}>正在載入租借紀錄…</p> : error ? <p className={styles.error}>{error}</p> : selectedEntries.length === 0 ? <p className={styles.help}>當日沒有場地租借紀錄。</p> : <div className={styles.ruleList}>{selectedEntries.map(entry => <div className={styles.ruleRow} key={entry.id}><div>
      <strong>{entry.sport === "basketball" ? `籃球${entry.court === "half" ? "半場" : "全場"}` : "羽球"}・{entry.start_time.slice(0, 5)}–{entry.end_time.slice(0, 5)}{entry.end_time < entry.start_time ? "（隔日結束）" : ""}{entry.entry_date !== selected ? "（前一日開始）" : ""}</strong>
      <small>{entry.rental_kind === "seasonal" ? "季租" : "單次租借"}・應收 {entry.expected_amount === null ? "未記錄" : `NT$ ${Number(entry.expected_amount).toLocaleString("zh-TW")}`}・實收 NT$ {Number(entry.amount).toLocaleString("zh-TW")}{entry.note ? `・備註：${entry.note}` : ""}</small>
    </div></div>)}</div>}
  </section>;
}
