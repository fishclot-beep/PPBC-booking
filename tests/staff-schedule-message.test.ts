import { test } from "node:test";
import assert from "node:assert/strict";
import { staffScheduleMessage } from "../src/lib/staff-schedule-message.ts";

test("當月班表包含完整班次與跨日資訊",()=>{const text=staffScheduleMessage("2027-01",[{starts_at:"2027-01-05T09:00:00+08:00",ends_at:"2027-01-05T18:00:00+08:00"},{starts_at:"2027-01-08T22:00:00+08:00",ends_at:"2027-01-09T01:00:00+08:00"}]);assert.match(text,/2027\/1\/5（週二） 09:00～18:00/);assert.match(text,/2027\/1\/8（週五） 22:00～2027\/1\/9（週六） 01:00/);assert.match(text,/查看完整班表/) });
test("沒有班次時明確顯示",()=>assert.match(staffScheduleMessage("2027-01",[]),/本月目前沒有班次/));
test("班次很多時顯示提示且訊息長度受到限制",()=>{const shifts=Array.from({length:500},()=>({starts_at:"2027-01-05T09:00:00+08:00",ends_at:"2027-01-05T18:00:00+08:00"}));const text=staffScheduleMessage("2027-01",shifts);assert.ok(text.length<=5000);assert.match(text,/共 500 個班次/)});
