// Runs only against the explicitly provisioned Neon test branch. All test rows
// are rolled back, and no LINE or other external notifications are sent.
import fs from "node:fs";
import assert from "node:assert/strict";
import postgres from "postgres";

const entry = fs.readFileSync(".env.integration.local", "utf8").split(/\r?\n/).find(line => line.startsWith("TEST_DATABASE_URL="));
if (!entry) throw new Error("缺少測試分支連線設定。");
const url = entry.slice("TEST_DATABASE_URL=".length).trim().replace(/^["']|["']$/g, "");
const host = new URL(url).hostname;
if (!host.startsWith("ep-fragrant-tree-") || !host.endsWith(".neon.tech")) throw new Error("不是指定的測試分支，拒絕執行。");

const sql = postgres(url, { ssl: "require", max: 1, connect_timeout: 10, prepare: false });
const rollback = new Error("TEST_ROLLBACK");
try {
  await sql.begin(async tx => {
    const [member] = await tx`SELECT id FROM members LIMIT 1`;
    if (!member) throw new Error("測試分支沒有可用的會員資料，無法測試關聯。");
    const [activity] = await tx`INSERT INTO unified_activities (title,space,starts_at,ends_at,kind,public_booking,created_by) VALUES (${"整合測試"},${"basketball_a"},${"2099-01-01T08:00:00+08:00"},${"2099-01-01T10:00:00+08:00"},${"group"},${true},${member.id}) RETURNING id`;
    await tx`INSERT INTO booking_sessions (title,starts_at,ends_at,capacity,price_type,price_amount,created_by,activity_id) VALUES (${"整合測試"},${"2099-01-01T08:00:00+08:00"},${"2099-01-01T10:00:00+08:00"},${20},${"per_person"},${250},${member.id},${activity.id})`;
    await tx`INSERT INTO account_entries (entry_date,sport,court,start_time,end_time,amount,note,created_by,activity_id) VALUES (${"2099-01-01"},${"basketball"},${"half"},${"08:00"},${"10:00"},${0},${"測試資料"},${member.id},${activity.id})`;
    const [links] = await tx`SELECT (SELECT count(*)::int FROM booking_sessions WHERE activity_id=${activity.id}) AS bookings, (SELECT count(*)::int FROM account_entries WHERE activity_id=${activity.id}) AS accounts`;
    assert.equal(links.bookings, 1); assert.equal(links.accounts, 1);
    let duplicateBlocked = false;
    try {
      await tx.savepoint(async sp => { await sp`INSERT INTO booking_sessions (title,starts_at,ends_at,capacity,price_type,price_amount,created_by,activity_id) VALUES (${"重複測試"},${"2099-01-01T08:00:00+08:00"},${"2099-01-01T10:00:00+08:00"},${20},${"per_person"},${250},${member.id},${activity.id})`; });
    } catch (error) { if (error.code !== "23505") throw error; duplicateBlocked = true; }
    assert.ok(duplicateBlocked, "同一活動不應重複連結多個預約場次");
    throw rollback;
  });
} catch (error) {
  if (error !== rollback) { console.error("測試分支的整合結構檢查未通過。"); process.exitCode = 1; }
  else console.log("整合結構測試通過：預約與記帳可連結，重複連結受限制；測試資料已回滾。");
} finally { await sql.end({ timeout: 5 }); }
