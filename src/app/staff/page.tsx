"use client";
import Link from "next/link";
import { useEffect,useState,type FormEvent } from "react";
import { LineLoginGate } from "@/components/line-login-gate";
import styles from "../admin/page.module.css";
type Shift={id:string;name:string;starts_at:string;ends_at:string;note:string};
const stamp=(v:string)=>new Intl.DateTimeFormat("zh-TW",{timeZone:"Asia/Taipei",month:"numeric",day:"numeric",weekday:"short",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(v));
export default function Page(){return <LineLoginGate><Schedule/></LineLoginGate>}
function Schedule(){
 const [month,setMonth]=useState(()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit"}).format(new Date()));const [shifts,setShifts]=useState<Shift[]>([]),[code,setCode]=useState(""),[needsBinding,setNeedsBinding]=useState(false),[error,setError]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const load=async()=>{setLoading(true);setError("");try{const r=await fetch(`/api/staff?month=${month}`);const data=await r.json();if(!r.ok){if(data.needsBinding){setNeedsBinding(true);return}throw new Error(data.error||"讀取失敗")}setNeedsBinding(false);setShifts(data.shifts)}catch(e){setError(e instanceof Error?e.message:"讀取失敗")}finally{setLoading(false)}};
 useEffect(()=>{void load()},[month]);
 const bind=async(e:FormEvent)=>{e.preventDefault();setBusy(true);setError("");try{const r=await fetch("/api/staff",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code:code.trim()})});const data=await r.json();if(!r.ok)throw new Error(data.error||"綁定失敗");setCode("");await load()}catch(e){setError(e instanceof Error?e.message:"綁定失敗")}finally{setBusy(false)}};
 return <main className={styles.page}><header className={styles.header}><Link href="/?view=member">PPBC 預約系統</Link><span>員工班表</span></header><section className={styles.panel}><h1>員工班表</h1>{error&&<p className={styles.error}>{error}</p>}{loading?<p>正在載入…</p>:needsBinding?<form onSubmit={bind}><p>請向管理員索取綁定碼，並使用自己的 LINE 帳號綁定。</p><label className={styles.field}>員工綁定碼<input required value={code} onChange={e=>setCode(e.target.value)} autoComplete="off"/></label><button className={styles.primaryButton} disabled={busy}>綁定 LINE</button></form>:<><label className={styles.field}>月份<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label><div className={styles.ruleList}>{shifts.length===0?<p>本月尚無班次。</p>:shifts.map(s=><div className={styles.ruleRow} key={s.id}><div><strong>{s.name}・{stamp(s.starts_at)}～{stamp(s.ends_at)}</strong>{s.note&&<small>{s.note}</small>}</div></div>)}</div></>}</section></main>
}
