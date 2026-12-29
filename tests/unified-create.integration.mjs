// Only the explicitly named Neon test branch is allowed. Test data is rolled
// back, and this test does not initialize LINE or send any notifications.
import fs from "node:fs";
import assert from "node:assert/strict";
import postgres from "postgres";
import { createUnifiedActivity, VenueConflictError } from "../src/lib/unified-activity-create.ts";

const entry = fs.readFileSync(".env.integration.local", "utf8").split(/\r?\n/).find(line => line.startsWith("TEST_DATABASE_URL="));
if (!entry) throw new Error("缺少測試分支設定。");
const url = entry.slice("TEST_DATABASE_URL=".length).trim().replace(/^["']|["']$/g, "");
const host = new URL(url).hostname;
if (!host.startsWith("ep-fragrant-tree-") || !host.endsWith(".neon.tech")) throw new Error("不是指定的測試分支。");
const sql = postgres(url, { ssl:"require",max:1,connect_timeout:10,prepare:false });
const rollback = new Error("TEST_ROLLBACK");
const base = { title:"場次整合測試",date:"2099-01-01",start:"22:00",end:"01:00",space:"basketball_a",kind:"group",openBooking:true,capacity:20,priceType:"per_person",priceAmount:250,amount:5000,unitFee:250,playerCount:20,seasonalCount:0,seasonalFee:190,courseCount:null,courseFee:null,rentalKind:null,manualExpected:null,collectorId:null,bankTransfer:0,linepayId:null,linepayAmount:0,transferScreenshot:null,note:"" };
try {
  await sql.begin(async tx => {
    const [admin] = await tx`SELECT id FROM members WHERE role='admin' AND is_blacklisted=false LIMIT 1`;
    if (!admin) throw new Error("測試分支沒有管理員。");
    const nested = { begin: fn => tx.savepoint(fn) };
    const first = await createUnifiedActivity(nested,admin.id,base,true);
    assert.ok(first.activityId && first.accountId && first.bookingId);
    const [linked] = await tx`SELECT (SELECT count(*)::int FROM account_entries WHERE activity_id=${first.activityId}) AS accounts,(SELECT count(*)::int FROM booking_sessions WHERE activity_id=${first.activityId}) AS bookings`;
    assert.equal(linked.accounts,1); assert.equal(linked.bookings,1);
    const [totals] = await tx`SELECT expected_amount FROM account_entries WHERE id=${first.accountId}`;
    assert.equal(Number(totals.expected_amount),5000);
    await assert.rejects(() => createUnifiedActivity(nested,admin.id,base,false), VenueConflictError);
    const halfB = await createUnifiedActivity(nested,admin.id,{...base,space:"basketball_b"},false);
    assert.ok(halfB.activityId);
    const badminton = await createUnifiedActivity(nested,admin.id,{...base,space:"badminton",openBooking:false},false);
    assert.equal(badminton.bookingId,null);
    await createUnifiedActivity(nested,admin.id,{...base,title:"修改後測試",space:"badminton",openBooking:false,end:"02:00"},false,badminton.activityId);
    const [edited] = await tx`SELECT u.title,to_char(a.end_time,'HH24:MI') AS end_time FROM unified_activities u JOIN account_entries a ON a.activity_id=u.id WHERE u.id=${badminton.activityId}`;
    assert.equal(edited.title,"修改後測試"); assert.equal(edited.end_time,"02:00");
    await assert.rejects(() => createUnifiedActivity(nested,admin.id,{...base,space:"basketball_full"},false), VenueConflictError);
    await tx`INSERT INTO account_entries (entry_date,sport,court,start_time,end_time,amount,note,created_by) VALUES (${"2099-01-03"},${"basketball"},${"half"},${"10:00"},${"11:00"},${0},${"舊半場測試"},${admin.id})`;
    await assert.rejects(() => createUnifiedActivity(nested,admin.id,{...base,date:"2099-01-03",start:"10:00",end:"11:00"},false), error => error instanceof VenueConflictError && error.conflicts.some(item => item.needsReview));
    throw rollback;
  });
} catch (error) {
  if (error === rollback) console.log("統一新增測試通過：預約與記帳連結、場地衝突及非公開場次；所有測試資料已回滾。");
  else { console.error(`統一新增測試失敗（${error?.code || error?.name || "未知錯誤"}）。`); process.exitCode=1; }
} finally { await sql.end({timeout:5}); }
