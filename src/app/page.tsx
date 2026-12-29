"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { LineLoginGate } from "@/components/line-login-gate";

type Session = { id: string; title: string; note?: string | null; starts_at: string; ends_at: string; capacity: number; price_type: "private" | "per_person"; price_amount: number; booked_seats: number; own_seats: number };
const money = (value: number) => new Intl.NumberFormat("zh-TW", { style: "currency", currency: "TWD", maximumFractionDigits: 0 }).format(value);

export default function Page() { return <LineLoginGate><Home /></LineLoginGate>; }

function Home() {
  const dates = useMemo(() => Array.from({ length: 7 }, (_, index) => { const date = new Date(); date.setDate(date.getDate() + index); return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(date); }), []);
  const [items, setItems] = useState<Session[]>([]);
  const [seats, setSeats] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState("");
  const [bookingEnabled, setBookingEnabled] = useState(false);
  const load = () => fetch(`/api/sessions?from=${dates[0]}&to=${dates[dates.length - 1]}`).then((response) => { setBookingEnabled(response.headers.get("X-Booking-Enabled") === "true"); return response.json(); }).then(setItems);
  useEffect(() => { void load(); }, []);
  const book = async (id: string) => { const count = seats[id] ?? 1; const response = await fetch(`/api/sessions/${id}/reserve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seats: count }) }); const payload = await response.json(); if (!response.ok) { alert(payload.error); return; } setNotice(`已成功保留 ${count} 個名額。`); void load(); };
  const stamp = (value: string) => new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
  return <>
    <main className="app-shell">
      <header className="topbar"><Link className="brand" href="/?view=member"><img src="/ppbc-logo.png" width={36} height={36} alt="" style={{borderRadius:6,verticalAlign:"middle",marginRight:8}} />PPBC 籃球俱樂部</Link><nav><Link className="active" href="/?view=member">預約場次</Link><Link href="/my-bookings">我的預約</Link><Link href="/admin">管理後台</Link></nav></header>
      <section className="hero"><p className="eyebrow">ONLINE BOOKING</p><h1>{bookingEnabled ? <>選擇場次，<em>立即報名。</em></> : <>會員預約，<em>暫停開放。</em></>}</h1><p>{bookingEnabled ? "顯示未來 7 天、由管理員開放的預約場次。" : "目前不接受新增預約，既有預約仍可管理。"}</p></section>
      <section className="booking-card"><h2>{bookingEnabled ? "近期可預約場次" : "近期場次"}</h2>{!bookingEnabled && <p className="notice">目前暫停新增會員預約。已預約的會員仍可調整人數或前往「我的預約」取消。</p>}<div className="session-list">
        {items.length === 0 ? <div className="empty-selection">未來 7 天尚未開放任何預約場次。</div> : items.map((session) => {
          const remaining = session.capacity === 0 ? 5 : Math.max(0, session.capacity - session.booked_seats);
          const allowed = Math.max(session.own_seats, session.capacity === 0 ? 5 : Math.min(5, remaining + session.own_seats));
          const count = seats[session.id] ?? (session.own_seats || 1);
          return <article className="session-card" key={session.id}><div><p className="eyebrow">{stamp(session.starts_at)}</p><h2>{session.title}</h2>{session.note && <p className="session-note">備註：{session.note}</p>}<span>{session.capacity === 0 ? "不限人數" : `剩餘 ${remaining}/${session.capacity} 名`}・{session.price_type === "private" ? "包場" : "單人"}費用 {money(Number(session.price_amount))}</span></div><div className="session-actions"><label>預約人數<select value={count} onChange={(event) => setSeats({ ...seats, [session.id]: Number(event.target.value) })}>{Array.from({ length: allowed }, (_, index) => <option key={index} value={index + 1}>{index + 1} 人</option>)}</select></label><button className="confirm" disabled={!allowed || (!bookingEnabled && !session.own_seats)} onClick={() => void book(session.id)}>{!bookingEnabled && !session.own_seats ? "暫停新增預約" : !allowed ? "名額已滿" : session.own_seats ? "修改預約" : "立即預約"}</button></div></article>;
        })}
      </div></section>
    </main>
    {notice && <div className="success-modal"><section><p>預約成功</p><h2>已為您保留名額</h2><span>{notice}</span><button className="confirm" onClick={() => setNotice("")}>知道了</button></section></div>}
  </>;
}
