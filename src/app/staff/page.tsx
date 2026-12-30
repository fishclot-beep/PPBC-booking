"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { LineLoginGate } from "@/components/line-login-gate";
import styles from "../admin/page.module.css";

type Shift = { id: string; staff_id: string; name: string; starts_at: string; ends_at: string; note: string | null };
const local = (value: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value)).replace(" ", "T").slice(0, 16);
const stamp = (value: string) => new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
const moveMonth = (month: string, offset: number) => { const [year, m] = month.split("-").map(Number); const d = new Date(Date.UTC(year, m - 1 + offset, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };
const dayLabel = (date: string) => new Intl.DateTimeFormat("zh-TW", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric", weekday: "long" }).format(new Date(`${date}T00:00:00Z`));
const onDay = (shift: Shift, date: string) => local(shift.starts_at) < `${date}T24:00` && local(shift.ends_at) > `${date}T00:00`;

export default function Page() { return <LineLoginGate><Schedule /></LineLoginGate>; }

function Schedule() {
  const [month, setMonth] = useState(() => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit" }).format(new Date()));
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [staffId, setStaffId] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [code, setCode] = useState("");
  const [needsBinding, setNeedsBinding] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [notificationLinked, setNotificationLinked] = useState<boolean | null>(null);
  const [notificationCode, setNotificationCode] = useState("");
  const [notificationMessage, setNotificationMessage] = useState("");
  const [notificationBusy, setNotificationBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      setLoading(true); setError("");
      try {
        const responses = await Promise.all([month, moveMonth(month, -1)].map(m => fetch(`/api/staff?month=${m}`, { signal: controller.signal })));
        const [current, previous] = await Promise.all(responses.map(r => r.json()));
        if (!responses[0].ok) { if (current.needsBinding) { setNeedsBinding(true); return; } throw new Error(current.error || "讀取失敗"); }
        if (!responses[1].ok) throw new Error(previous.error || "讀取失敗");
        if (!current.staff && !current.isAdmin) throw new Error("無法確認員工身分，請重新登入。");
        setNeedsBinding(false);
        setStaffId(current.staff?.id ? String(current.staff.id) : "");
        const seen = new Set<string>();
        const nextMonth = moveMonth(month, 1);
        const items = ([...previous.shifts, ...current.shifts] as Shift[]).filter(s => {
          if (seen.has(s.id)) return false;
          seen.add(s.id);
          return local(s.starts_at) < `${nextMonth}-01T00:00` && local(s.ends_at) > `${month}-01T00:00`;
        }).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
        setShifts(items);
      } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "讀取失敗"); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    };
    void load();
    return () => controller.abort();
  }, [month, refresh]);

  const checkNotification = async () => {
    try {
      const response = await fetch("/api/staff/notification-link", { cache: "no-store" });
      if (!response.ok) throw new Error();
      const data = await response.json();
      setNotificationLinked(data.linked);
      if (data.linked) setNotificationCode("");
      setNotificationMessage("");
    } catch { setNotificationMessage("無法確認通知綁定狀態，請稍後再試。"); }
  };
  useEffect(() => { if (staffId) void checkNotification(); }, [staffId]);
  const makeNotificationCode = async () => {
    setNotificationBusy(true); setNotificationMessage("");
    try {
      const response = await fetch("/api/staff/notification-link", { method: "POST" });
      if (!response.ok) throw new Error();
      const data = await response.json();
      setNotificationCode(data.code);
    } catch { setNotificationMessage("無法產生通知綁定碼，請稍後再試。"); }
    finally { setNotificationBusy(false); }
  };

  const bind = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/staff", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code.trim() }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "綁定失敗");
      setCode(""); setRefresh(n => n + 1);
    } catch (e) { setError(e instanceof Error ? e.message : "綁定失敗"); }
    finally { setBusy(false); }
  };
  const changeMonth = (value: string) => { if (value) { setSelectedDate(""); setMonth(value); } };
  const [year, monthNumber] = month.split("-").map(Number);
  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const selectedShifts = selectedDate ? shifts.filter(s => onDay(s, selectedDate)) : [];

  return <main className={styles.page}>
    <header className={styles.header}><Link href="/?view=member">PPBC 預約系統</Link><span>員工班表</span></header>
    <section className={styles.panel}>
      <h1>員工班表</h1>
      {error && <p className={styles.error}>{error}</p>}
      {loading ? <p>正在載入…</p> : needsBinding ? <form onSubmit={bind}>
        <p>請向管理員索取綁定碼，並使用自己的 LINE 帳號綁定。</p>
        <label className={styles.field}>員工綁定碼<input required value={code} onChange={e => setCode(e.target.value)} autoComplete="off" /></label>
        <button className={styles.primaryButton} disabled={busy}>綁定 LINE</button>
      </form> : !error && <>
        <p className={styles.help}>顯示所有員工的班次；自己的班次會標示「我」。</p>
        <div className={styles.calendarNav}>
          <button type="button" onClick={() => changeMonth(moveMonth(month, -1))} aria-label="上一個月">‹</button>
          <label className={styles.field}>選擇月份<input type="month" value={month} onChange={e => changeMonth(e.target.value)} /></label>
          <button type="button" onClick={() => changeMonth(moveMonth(month, 1))} aria-label="下一個月">›</button>
        </div>
        <p className={styles.help}>有圓點的日期表示有班次，點選日期可查看詳細時間。</p>
        <div className={styles.staffCalendar}>
          <div className={styles.weekdays}>{["日", "一", "二", "三", "四", "五", "六"].map(d => <span key={d}>{d}</span>)}</div>
          <div className={styles.calendarGrid}>
            {Array.from({ length: firstWeekday }, (_, i) => <span key={`empty-${i}`} />)}
            {Array.from({ length: days }, (_, i) => {
              const date = `${month}-${String(i + 1).padStart(2, "0")}`;
              const hasShift = shifts.some(s => onDay(s, date));
              return <button type="button" key={date} className={styles.calendarDay} onClick={() => setSelectedDate(date)} aria-label={`${dayLabel(date)}，${hasShift ? "有班次" : "沒有班次"}`}><span>{i + 1}</span>{hasShift && <span className={styles.calendarDots} aria-hidden="true"><span className={styles.calendarAllDot} /></span>}</button>;
            })}
          </div>
        </div>
        <h2>本月班次</h2>
        <div className={styles.ruleList}>{shifts.length === 0 ? <p>本月尚無班次。</p> : shifts.map(s => <div className={styles.ruleRow} key={s.id}><div><strong>{s.name}{staffId && String(s.staff_id) === staffId ? "（我）" : ""}・{stamp(s.starts_at)}～{stamp(s.ends_at)}</strong>{s.note && <small>{s.note}</small>}</div></div>)}</div>
        {staffId && <section className={styles.closureForm}>
          <h2>LINE 班表通知</h2>
          <p>{notificationLinked === null ? "正在確認通知綁定狀態…" : notificationLinked ? "已綁定 LINE 通知。" : "尚未綁定 LINE 通知。"}</p>
          <p className={styles.help}>完成通知綁定後，可在官方 LINE 一對一聊天傳送「班表」，取得自己當月的最新班次。</p>
          <p className={styles.help}>請先加入「PPBC 爸爸籃球俱樂部」LINE 官方帳號（搜尋 ID：@569mvmbw），再產生綁定碼並傳送至該官方帳號。綁定碼 15 分鐘內有效，請勿轉傳。</p>
          <button type="button" className={styles.primaryButton} disabled={notificationBusy} onClick={() => void makeNotificationCode()}>{notificationLinked ? "重新綁定通知" : "產生通知綁定碼"}</button>{" "}
          <button type="button" onClick={() => void checkNotification()}>確認綁定狀態</button>
          {notificationCode && <p>請傳送此綁定碼給官方帳號：<strong>{notificationCode}</strong>{" "}<button type="button" onClick={() => void navigator.clipboard.writeText(notificationCode).then(() => setNotificationMessage("已複製綁定碼。")).catch(() => setNotificationMessage("無法自動複製，請手動複製綁定碼。"))}>複製</button></p>}
          {notificationMessage && <p role="status">{notificationMessage}</p>}
        </section>}
      </>}
    </section>
    {selectedDate && !loading && !error && <div className={styles.screenshotOverlay} onClick={() => setSelectedDate("")}><div className={styles.staffDayDialog} role="dialog" aria-modal="true" aria-label={`${dayLabel(selectedDate)}班次`} onClick={e => e.stopPropagation()}>
      <h2>{dayLabel(selectedDate)}</h2>
      {selectedShifts.length ? <div className={styles.ruleList}>{selectedShifts.map(s => <div className={styles.ruleRow} key={s.id}><div><strong>{s.name}{staffId && String(s.staff_id) === staffId ? "（我）" : ""}・{stamp(s.starts_at)}～{stamp(s.ends_at)}</strong>{s.note && <small>{s.note}</small>}</div></div>)}</div> : <p>當天沒有排班。</p>}
      <button type="button" className={styles.primaryButton} onClick={() => setSelectedDate("")}>關閉</button>
    </div></div>}
  </main>;
}
