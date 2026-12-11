"use client";
const eventName="ppbc-admin-feedback";
export const adminFeedbackEvent=eventName;
export async function adminFetch(input:RequestInfo|URL,init?:RequestInit):Promise<Response>{
 const response=await fetch(input,init);
 const url=typeof input==="string"?input:input instanceof URL?input.href:input.url;
 const path=new URL(url,window.location.origin).pathname;
 const method=(init?.method || (input instanceof Request?input.method:"GET")).toUpperCase();
 if(!response.ok || !path.startsWith("/api/admin/") || path.startsWith("/api/admin/maintenance/") || !["POST","PUT","PATCH","DELETE"].includes(method))return response;
 let body:Record<string,unknown>={};
 try{if(typeof init?.body==="string")body=JSON.parse(init.body)}catch{}
 let text=method==="DELETE"?"刪除成功":method==="POST"?"新增完成":"修改完成";
 if(path.endsWith("/notification-link") && method==="POST")text="綁定碼已產生";
 if(path.endsWith("/staff") && method==="PATCH")text="綁定碼已產生";
 if(path.endsWith("/reservations") && method==="DELETE")text="取消預約成功";
 if(path==="/api/admin/sessions" && method==="PATCH" && body.reopen===true)text="取消結案成功";
 else if(path==="/api/admin/sessions" && method==="PATCH" && typeof body.actualCollected==="number")text="結案完成";
 if(method==="POST" && (path==="/api/admin/accounts"||path==="/api/admin/shifts")){
  let date=typeof body.date==="string"?body.date:"";
  if(!date && typeof body.startsAt==="string"){const parsed=new Date(body.startsAt);if(!Number.isNaN(parsed.getTime()))date=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei"}).format(parsed)}
  if(/^\d{4}-\d{2}-\d{2}$/.test(date))text=`${date.replaceAll("-","/")} 新增完成`;
 }
 window.dispatchEvent(new CustomEvent(eventName,{detail:text}));
 return response;
}
