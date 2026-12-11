"use client";
import { useEffect,useRef,useState } from "react";
import { adminFeedbackEvent } from "@/lib/admin-feedback";
import styles from "@/app/admin/page.module.css";
export function AdminFeedback(){
 const [message,setMessage]=useState("");const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>{const show=(event:Event)=>{const text=(event as CustomEvent<string>).detail;if(typeof text!=="string")return;if(timer.current)clearTimeout(timer.current);setMessage(text);timer.current=setTimeout(()=>setMessage(""),1000)};window.addEventListener(adminFeedbackEvent,show);return()=>{window.removeEventListener(adminFeedbackEvent,show);if(timer.current)clearTimeout(timer.current)}},[]);
 return message?<div className={styles.shiftToast} role="status" aria-live="polite">{message}</div>:null;
}
