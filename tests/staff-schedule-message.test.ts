import { test } from "node:test";
import assert from "node:assert/strict";
import { staffScheduleMessage } from "../src/lib/staff-schedule-message.ts";

test("當月班表包含完整班次與跨日資訊",()=>{const text=staffScheduleMessage("2027-01",[{starts_at:"2027-01-05T09:00:00+08:00",ends_at:"2027-01-05T18:00:00+08:00"},{starts_at:"2027-01-08T22:00:00+08:00",ends_at:"2027-01-09T01:00:00+08:00"}]);assert.match(text,/2027\/1\/5（週二） 09:00～18:00/);assert.match(text,/2027\/1\/8（週五） 22:00～2027\/1\/9（週六） 01:00/);assert.match(text,/查看完整班表/) });
test("沒有班次時明確顯示",()=>assert.match(staffScheduleMessage("2027-01",[]),/本月目前沒有班次/));
test("班次很多時顯示提示且訊息長度受到限制",()=>{const shifts=Array.from({length:500},()=>({starts_at:"2027-01-05T09:00:00+08:00",ends_at:"2027-01-05T18:00:00+08:00"}));const text=staffScheduleMessage("2027-01",shifts);assert.ok(text.length<=5000);assert.match(text,/共 500 個班次/)});
test("查詢時未結束班次由近到遠，已結束班次放後方由近到遠",()=>{
 const shifts=[
  {starts_at:"2027-01-02T09:00:00+08:00",ends_at:"2027-01-02T18:00:00+08:00"},
  {starts_at:"2027-01-10T09:00:00+08:00",ends_at:"2027-01-10T18:00:00+08:00"},
  {starts_at:"2027-01-05T09:00:00+08:00",ends_at:"2027-01-05T18:00:00+08:00"},
  {starts_at:"2027-01-08T09:00:00+08:00",ends_at:"2027-01-08T18:00:00+08:00"},
 ];
 const text=staffScheduleMessage("2027-01",shifts,new Date("2027-01-06T12:00:00+08:00"));
 const dates=["2027/1/8", "2027/1/10", "2027/1/5", "2027/1/2"].map(day=>text.indexOf(day));
 assert.ok(dates.every(index=>index>=0));assert.ok(dates.every((index,i)=>i===0||index>dates[i-1]));
 assert.ok(text.indexOf("【接下來的班次（含進行中）】")<text.indexOf("【已結束班次】"));
});
test("跨午夜班次尚未結束時列在前方，結束瞬間列到後方",()=>{
 const shift={starts_at:"2027-01-08T22:00:00+08:00",ends_at:"2027-01-09T01:00:00+08:00"};
 assert.match(staffScheduleMessage("2027-01",[shift],new Date("2027-01-09T00:30:00+08:00")),/接下來的班次（含進行中）/);
 assert.match(staffScheduleMessage("2027-01",[shift],new Date("2027-01-09T01:00:00+08:00")),/已結束班次/);
});
