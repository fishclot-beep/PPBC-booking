"use client";

import { ReactNode, useEffect, useState } from "react";

declare global {
  interface Window { liff?: { init: (config: { liffId: string; withLoginOnExternalBrowser?: boolean }) => Promise<void>; isLoggedIn: () => boolean; login: (options?: { redirectUri?: string }) => void; logout: () => void; getIDToken: () => string | null }; }
}

export function LineLoginGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("正在連線至 LINE…");
  const retryLogin = async () => {
    await fetch("/api/auth/me", { method: "DELETE" }).catch(() => undefined);
    window.liff?.logout();
    window.location.reload();
  };

  useEffect(() => {
    let cancelled = false;
    let script: HTMLScriptElement | undefined;
    let enterTimer: ReturnType<typeof setTimeout> | undefined;
    const animationStarted = Date.now();
    const animationDuration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 2500;
    // A LIFF ID is public by design. The fallback keeps this production app functional
    // if Vercel has not yet rebuilt after its public environment variable was added.
    const liffId = process.env.NEXT_PUBLIC_LINE_LIFF_ID || "2010876193-eoCnYlYX";
    if (!liffId) { setMessage("LINE LIFF 尚未設定。請在 .env.local 填入 NEXT_PUBLIC_LINE_LIFF_ID。 "); setState("error"); return; }
    const proceed = (role: string) => {
      const delay = Math.max(0, animationDuration - (Date.now() - animationStarted));
      enterTimer = setTimeout(() => { if (!cancelled) enterSystem(role); }, delay);
    };
    const enterSystem = (role: string) => {
      const returnPath = sessionStorage.getItem("sports-booking-return-path");
      if (returnPath && returnPath !== `${window.location.pathname}${window.location.search}`) {
        sessionStorage.removeItem("sports-booking-return-path");
        window.location.replace(returnPath); return;
      }
      sessionStorage.removeItem("sports-booking-return-path");
      if (role === "admin" && window.location.pathname === "/" && new URLSearchParams(window.location.search).get("view") !== "member") {
        window.location.replace("/admin"); return;
      }
      setState("ready");
    };
    const loadLine = () => {
    if (cancelled) return;
    script = document.createElement("script"); script.src = "https://static.line-scdn.net/liff/edge/2/sdk.js"; script.async = true;
    script.onload = async () => {
      try {
        const liff = window.liff; if (!liff) throw new Error("LIFF SDK 載入失敗。");
        await liff.init({ liffId, withLoginOnExternalBrowser: true });
        if (!liff.isLoggedIn()) {
          sessionStorage.setItem("sports-booking-return-path", `${window.location.pathname}${window.location.search}`);
          liff.login({ redirectUri: window.location.href }); return;
        }
        const idToken = liff.getIDToken(); if (!idToken) throw new Error("未取得 LINE ID Token。請確認 LIFF 已啟用 openid scope。");
        const response = await fetch("/api/auth/line", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken }) });
        if (!response.ok) { const payload = await response.json(); throw new Error(payload.error ?? "LINE 登入失敗。"); }
        const { member } = await response.json();
        if (!cancelled) proceed(member?.role);
      } catch (error) { setMessage(error instanceof Error ? error.message : "LINE 登入失敗。"); setState("error"); }
    };
    script.onerror = () => { setMessage("無法載入 LINE LIFF SDK。"); setState("error"); };
    document.head.appendChild(script);
    };
    const params = new URLSearchParams(window.location.search);
    if (params.has("code") || params.has("state") || params.has("liff.state") || params.has("liff.referrer")) loadLine();
    else void fetch("/api/auth/me", { cache: "no-store" }).then(async response => {
      if (cancelled) return;
      if (response.ok) { const member = await response.json(); if (!cancelled) proceed(member.role); return; }
      if (response.status === 401 || response.status === 403) { loadLine(); return; }
      throw new Error("暫時無法確認登入狀態，請稍後再試。");
    }).catch(() => { if (!cancelled) { setMessage("暫時無法確認登入狀態，請檢查網路後重試。"); setState("error"); } });
    return () => { cancelled = true; if (enterTimer) clearTimeout(enterTimer); script?.remove(); };
  }, []);

  if (state === "ready") return <>{children}</>;
  return <main className="line-login-state"><section>{state === "loading" && <svg className="login-basketball" viewBox="0 0 320 190" role="img" aria-label="後仰跳投，籃球飛入籃框"><defs><linearGradient id="court-bg" x2="0" y2="1"><stop stopColor="#13213b"/><stop offset="1" stopColor="#304367"/></linearGradient></defs><rect width="320" height="190" rx="18" fill="url(#court-bg)"/><circle cx="256" cy="25" r="50" fill="#fff" opacity=".035"/><path d="M0 164h320" stroke="#eda84a" strokeWidth="3"/><path d="M0 174h320" stroke="#fff" strokeOpacity=".12"/><path d="M270 20h24v52h-24" fill="none" stroke="#e9edf2" strokeWidth="4"/><path d="M248 70h29" stroke="#f18b38" strokeWidth="5" strokeLinecap="round"/><path d="M252 73l4 16h12l5-16M253 78h19M255 84h15" fill="none" stroke="#e9edf2" strokeWidth="1.5"/><g className="fadeaway-player"><circle cx="92" cy="61" r="10" fill="#d89e76"/><path d="M89 73l-8 32 24 5 7-31z" fill="#533188" stroke="#e4b84a" strokeWidth="2"/><text x="90" y="96" fill="#f3c75d" fontSize="10" fontWeight="bold">24</text><path d="M85 105l-7 18 10 3 8-15 8 17 10-3-6-18z" fill="#533188" stroke="#e4b84a" strokeWidth="1.5"/><path d="M85 125l-7 20-13 8M108 126l9 17 13 4" fill="none" stroke="#d89e76" strokeWidth="7" strokeLinecap="round"/><path d="M65 153l-9 2M130 147l9 3" stroke="#f3c75d" strokeWidth="5" strokeLinecap="round"/><path d="M103 79l18-14 11-19M92 77l16-19 15-17" fill="none" stroke="#d89e76" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"/></g><g className="fadeaway-ball"><circle cx="132" cy="42" r="8" fill="#f58232" stroke="#532d20" strokeWidth="1.5"/><path d="M124 42h16M132 34v16M127 36q7 6 5 14M138 36q-7 6-5 14" fill="none" stroke="#532d20" strokeWidth="1"/></g></svg>}<p>LINE LOGIN</p><h1>{state === "loading" ? "正在登入" : "尚未完成 LINE 設定"}</h1><span>{message}</span>{state === "error" && <button className="line-retry" onClick={() => void retryLogin()}>重新登入 LINE</button>}</section></main>;
}
