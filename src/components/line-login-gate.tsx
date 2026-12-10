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
    // A LIFF ID is public by design. The fallback keeps this production app functional
    // if Vercel has not yet rebuilt after its public environment variable was added.
    const liffId = process.env.NEXT_PUBLIC_LINE_LIFF_ID || "2010876193-eoCnYlYX";
    if (!liffId) { setMessage("LINE LIFF 尚未設定。請在 .env.local 填入 NEXT_PUBLIC_LINE_LIFF_ID。 "); setState("error"); return; }
    const proceed = (role: string) => {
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
    return () => { cancelled = true; script?.remove(); };
  }, []);

  if (state === "ready") return <>{children}</>;
  return <main className="line-login-state"><section><p>LINE LOGIN</p><h1>{state === "loading" ? "正在登入" : "尚未完成 LINE 設定"}</h1><span>{message}</span>{state === "error" && <button className="line-retry" onClick={() => void retryLogin()}>重新登入 LINE</button>}</section></main>;
}
