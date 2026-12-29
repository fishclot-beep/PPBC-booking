// Isolated local server + explicitly named test database only. LINE delivery is
// disabled. Cleanup targets only IDs created by this test, after validation.
import fs from "node:fs";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import postgres from "postgres";

const line = fs.readFileSync(".env.integration.local", "utf8").split(/\r?\n/).find(x => x.startsWith("TEST_DATABASE_URL="));
if (!line) throw new Error("缺少測試分支設定。");
const url = line.slice("TEST_DATABASE_URL=".length).trim().replace(/^["']|["']$/g, "");
const host = new URL(url).hostname;
if (!host.startsWith("ep-fragrant-tree-") || !host.endsWith(".neon.tech")) throw new Error("不是指定測試分支。");
const sql = postgres(url, { ssl:"require",max:1,connect_timeout:10,prepare:false });
const tempServer = createServer();
await new Promise((resolve,reject) => tempServer.once("error",reject).listen(0,"127.0.0.1",resolve));
const port = tempServer.address().port;
await new Promise(resolve => tempServer.close(resolve));
const secret = randomBytes(32).toString("hex");
const child = spawn(process.execPath,["./node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port",String(port)],{env:{...process.env,DATABASE_URL:url,DATABASE_SSL:"true",DATABASE_AUTO_MIGRATE:"false",SESSION_SECRET:secret,ENABLE_MEMBER_BOOKINGS:"false",LINE_CHANNEL_ACCESS_TOKEN:"",LINE_MESSAGING_CHANNEL_SECRET:"",NEXT_TELEMETRY_DISABLED:"1"},stdio:["ignore","pipe","pipe"],windowsHide:true});
child.stdout.resume(); child.stderr.resume();
const marker = `整合測試-${randomBytes(8).toString("hex")}`;
const ids = [];
let bookingId = null;
let legacyId = null;
const origin = `http://127.0.0.1:${port}`;
const tinyImage="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lS8AAAAASUVORK5CYII=";
const payload = {title:marker,date:"2098-02-02",start:"22:00",end:"01:00",space:"basketball_a",kind:"group",openBooking:false,capacity:0,priceType:"private",priceAmount:0,amount:4900,unitFee:250,playerCount:20,seasonalCount:0,seasonalFee:190,courseCount:null,courseFee:null,rentalKind:null,manualExpected:null,collectorId:null,bankTransfer:100,linepayId:null,linepayAmount:0,transferScreenshot:tinyImage,note:marker};
try {
  for (let i=0;i<100;i++) { try { await fetch(origin,{signal:AbortSignal.timeout(500)}); break; } catch { if (child.exitCode!==null || i===99) throw new Error("測試網站未啟動。"); await new Promise(r=>setTimeout(r,200)); } }
  const [admin] = await sql`SELECT id FROM members WHERE role='admin' AND is_blacklisted=false LIMIT 1`;
  if (!admin) throw new Error("測試分支沒有管理員。");
  const encoded=Buffer.from(JSON.stringify({memberId:admin.id,expiresAt:Date.now()+300000})).toString("base64url");
  const signature=createHmac("sha256",secret).update(encoded).digest("base64url");
  const headers={"Content-Type":"application/json",Cookie:`sports_booking_admin=${encoded}.${signature}`};
  const request=(path,method,body)=>fetch(origin+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  const unauthorized=await fetch(origin+"/api/admin/unified-activities",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
  assert.equal(unauthorized.status,401);
  const race={...payload,title:`${marker}-同時操作`,date:"2096-04-04",start:"07:00",end:"08:00",transferScreenshot:null};
  const pair=await Promise.all([request("/api/admin/unified-activities","POST",{activity:race,acknowledgeConflicts:false}),request("/api/admin/unified-activities","POST",{activity:race,acknowledgeConflicts:false})]);
  assert.deepEqual(pair.map(item=>item.status).sort(),[201,409],"同時新增相同場地時，第二筆應顯示衝突提醒");
  const raceCreated=await pair.find(item=>item.status===201).json();ids.push(raceCreated.activityId);
  let raceDelete=await request("/api/admin/unified-activities","DELETE",{activityId:raceCreated.activityId});assert.equal(raceDelete.status,204);
  let response=await request("/api/admin/unified-activities","POST",{activity:payload,acknowledgeConflicts:true});
  assert.equal(response.status,201,`新增回應狀態 ${response.status}`);
  const created=await response.json(); ids.push(created.activityId);
  assert.equal(created.bookingId,null);
  response=await request("/api/admin/unified-activities","POST",{activity:payload,acknowledgeConflicts:false});
  assert.equal(response.status,409);
  response=await request("/api/admin/unified-activities","POST",{activity:{...payload,title:`${marker}-已確認重疊`},acknowledgeConflicts:true});assert.equal(response.status,201);const overlap=await response.json();ids.push(overlap.activityId);
  response=await request("/api/admin/unified-activities","PATCH",{activityId:created.activityId,activity:{...payload,amount:4800,transferScreenshot:null},acknowledgeConflicts:false});assert.equal(response.status,200,"僅修改收款金額時不應重複要求確認既有時段");
  response=await request("/api/admin/unified-activities","DELETE",{activityId:overlap.activityId});assert.equal(response.status,204);
  response=await request("/api/admin/unified-activities","POST",{activity:{...payload,openBooking:true},acknowledgeConflicts:true});
  assert.equal(response.status,400);
  response=await request("/api/admin/unified-activities","PATCH",{activityId:created.activityId,activity:{...payload,title:`${marker}-修改`,end:"02:00",transferScreenshot:null},acknowledgeConflicts:true});
  assert.equal(response.status,200,`修改回應狀態 ${response.status}`);
  response=await request(`/api/admin/accounts?screenshot=${created.accountId}`,"GET");
  assert.equal(response.status,200,"編輯後原本轉帳截圖應保留");
  response=await request("/api/admin/accounts?calendar=activities&month=2098-02","GET");
  assert.equal(response.status,200,`月曆回應狀態 ${response.status}`);
  const rows=await response.json(); const row=rows.find(row=>row.id===created.accountId&&row.activity_title===`${marker}-修改`);assert.ok(row);assert.equal(Number(row.amount)+Number(row.bank_transfer)+Number(row.linepay_amount),5000);
  response=await request("/api/admin/accounts?month=2098-02","GET");assert.equal(response.status,200);const accountRows=await response.json();assert.ok(accountRows.some(item=>item.id===created.accountId&&item.activity_id===created.activityId));
  const rental={...payload,title:`${marker}-租借`,kind:"rental",date:"2098-02-05",rentalKind:"single",manualExpected:1200,amount:1200,bankTransfer:0,transferScreenshot:null};
  response=await request("/api/admin/unified-activities","POST",{activity:rental,acknowledgeConflicts:true});assert.equal(response.status,201);const rented=await response.json();ids.push(rented.activityId);
  const course={...payload,title:`${marker}-課程`,kind:"course",date:"2098-02-06",space:"badminton",courseCount:4,courseFee:600,amount:2400,bankTransfer:0,transferScreenshot:null};
  response=await request("/api/admin/unified-activities","POST",{activity:course,acknowledgeConflicts:true});assert.equal(response.status,201);const taught=await response.json();ids.push(taught.activityId);
  const amounts=await sql`SELECT id,expected_amount FROM account_entries WHERE id IN (${rented.accountId},${taught.accountId})`;
  assert.equal(Number(amounts.find(row=>row.id===rented.accountId)?.expected_amount),1200);
  assert.equal(Number(amounts.find(row=>row.id===taught.accountId)?.expected_amount),2400);
  for(const id of [rented.activityId,taught.activityId]){response=await request("/api/admin/unified-activities","DELETE",{activityId:id});assert.equal(response.status,204);}
  response=await request("/api/admin/accounts","DELETE",{id:created.accountId});
  assert.equal(response.status,404);
  response=await request("/api/admin/unified-activities","DELETE",{activityId:created.activityId});
  assert.equal(response.status,204);
  const [remaining]=await sql`SELECT (SELECT count(*)::int FROM unified_activities WHERE id=${created.activityId}) AS activities,(SELECT count(*)::int FROM account_entries WHERE id=${created.accountId}) AS accounts`;
  assert.equal(remaining.activities,0);assert.equal(remaining.accounts,0);
  const [oldBooking]=await sql`INSERT INTO booking_sessions (title,starts_at,ends_at,capacity,price_type,price_amount,created_by) VALUES (${marker},${"2098-02-10T10:00:00+08:00"},${"2098-02-10T12:00:00+08:00"},${10},${"per_person"},${200},${admin.id}) RETURNING id`;
  bookingId=oldBooking.id;
  response=await request(`/api/sessions/${bookingId}/reserve`,"POST",{seats:2});
  assert.equal(response.status,400,"暫停時應拒絕新增預約");
  const [before]=await sql`SELECT count(*)::int AS n FROM session_reservations WHERE session_id=${bookingId}`;assert.equal(before.n,0);
  const [reservation]=await sql`INSERT INTO session_reservations (session_id,member_id,seats) VALUES (${bookingId},${admin.id},${1}) RETURNING id`;
  response=await request(`/api/sessions/${bookingId}/reserve`,"POST",{seats:2});assert.equal(response.status,200,"既有預約仍可修改");
  response=await request("/api/sessions?from=2098-02-10&to=2098-02-10","GET");assert.equal(response.status,200);assert.equal(response.headers.get("X-Booking-Enabled"),"false");const sessions=await response.json();assert.equal(sessions.find(item=>item.id===bookingId)?.own_seats,2);
  response=await request(`/api/my-reservations/${reservation.id}`,"DELETE");assert.equal(response.status,204,"既有預約仍可取消");
  const [legacy]=await sql`INSERT INTO account_entries (entry_date,sport,court,start_time,end_time,amount,note,created_by) VALUES (${"2097-03-03"},${"basketball"},${"half"},${"10:00"},${"12:00"},${100},${marker},${admin.id}) RETURNING id`;
  legacyId=legacy.id;
  response=await request("/api/admin/unified-activities","POST",{activity:{...payload,title:`${marker}-時段衝突`,date:"2097-03-04",start:"10:00",end:"12:00",transferScreenshot:null},acknowledgeConflicts:true});assert.equal(response.status,201);const anchor=await response.json();ids.push(anchor.activityId);
  const legacyBody={id:legacyId,date:"2097-03-03",sport:"basketball",court:"half",start:"10:00",end:"12:00",amount:200,unitFee:200,playerCount:1,seasonalCount:0,seasonalFee:190,chargeMode:"group",rentalKind:"seasonal",collectorId:null,bankTransfer:0,linepayId:null,linepayAmount:0,note:marker,transferScreenshot:null};
  response=await request("/api/admin/accounts","PATCH",legacyBody);assert.equal(response.status,200,"舊記帳紀錄仍可編輯");
  const [oldRow]=await sql`SELECT amount,activity_id FROM account_entries WHERE id=${legacyId}`;assert.equal(Number(oldRow.amount),200);assert.equal(oldRow.activity_id,null);
  response=await request("/api/admin/accounts","PATCH",{...legacyBody,date:"2097-03-04"});assert.equal(response.status,409,"舊記帳紀錄更改日期時仍須提醒衝突");
  response=await request("/api/admin/accounts","PATCH",{...legacyBody,date:"2097-03-04",acknowledgeConflicts:true});assert.equal(response.status,200,"確認衝突後才儲存");
  response=await request("/api/admin/accounts","DELETE",{id:legacyId});assert.equal(response.status,204,"舊記帳紀錄仍可刪除");
  response=await request("/api/admin/unified-activities","DELETE",{activityId:anchor.activityId});assert.equal(response.status,204);
  console.log("後台 API 測試通過：權限、新增、編輯、衝突、月曆、禁止預約及整合刪除。");
} catch (error) { console.error(`後台 API 測試失敗：${error instanceof Error ? error.message : "未知錯誤"}`); process.exitCode=1; }
finally {
  if (legacyId && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(legacyId)) await sql`DELETE FROM account_entries WHERE id=${legacyId} AND activity_id IS NULL AND note=${marker}`.catch(()=>{process.exitCode=1;console.error("測試舊紀錄清理失敗，請檢查測試分支。")});
  if (bookingId && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(bookingId)) {
    await sql.begin(async tx=>{const [row]=await tx`SELECT id FROM booking_sessions WHERE id=${bookingId} AND title=${marker} FOR UPDATE`;if(row){await tx`DELETE FROM session_reservation_events WHERE session_id=${bookingId}`;await tx`DELETE FROM session_reservations WHERE session_id=${bookingId}`;await tx`DELETE FROM booking_sessions WHERE id=${bookingId} AND title=${marker}`;}}).catch(()=>{process.exitCode=1;console.error("測試預約清理失敗，請檢查測試分支。")});
  }
  for (const id of ids) {
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) continue;
    await sql.begin(async tx => { const [row]=await tx`SELECT id FROM unified_activities WHERE id=${id} AND title LIKE ${marker+"%"} FOR UPDATE`;if(row){await tx`DELETE FROM account_entries WHERE activity_id=${id} AND note=${marker}`;await tx`DELETE FROM unified_activities WHERE id=${id} AND title LIKE ${marker+"%"}`;} }).catch(()=>{process.exitCode=1;console.error("測試紀錄清理失敗，請檢查測試分支。");});
  }
  child.kill(); await sql.end({timeout:5});
}
