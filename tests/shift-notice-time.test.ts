import { test } from "node:test";
import assert from "node:assert/strict";
import { formatShiftNoticeTime } from "../src/lib/shift-notice-time.ts";

test("同日班次只顯示一次日期與星期",()=>assert.equal(formatShiftNoticeTime("2027-01-05T09:00:00+08:00","2027-01-05T18:00:00+08:00"),"2027/1/5（週二） 09:00～18:00"));
test("跨日班次顯示兩個日期與星期",()=>assert.equal(formatShiftNoticeTime("2027-01-08T22:00:00+08:00","2027-01-09T01:00:00+08:00"),"2027/1/8（週五） 22:00～2027/1/9（週六） 01:00"));
test("台北日期相同即使 UTC 跨日也只顯示一次",()=>assert.equal(formatShiftNoticeTime("2027-01-05T00:30:00+08:00","2027-01-05T09:00:00+08:00"),"2027/1/5（週二） 00:30～09:00"));
test("跨年與午夜正確顯示日期",()=>assert.equal(formatShiftNoticeTime("2026-12-31T22:00:00+08:00","2027-01-01T00:00:00+08:00"),"2026/12/31（週四） 22:00～2027/1/1（週五） 00:00"));
