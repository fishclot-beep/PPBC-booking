import { test } from "node:test";
import assert from "node:assert/strict";
import { validateUnifiedInput, type UnifiedInput } from "../src/lib/unified-activity-input.ts";

const base = (): UnifiedInput => ({ title:"測試揪團",date:"2027-01-01",start:"22:00",end:"01:00",space:"basketball_a",kind:"group",openBooking:true,capacity:20,priceType:"per_person",priceAmount:250,amount:5000,unitFee:250,playerCount:20,seasonalCount:2,seasonalFee:190,courseCount:null,courseFee:null,rentalKind:null,manualExpected:null,collectorId:null,bankTransfer:0,linepayId:null,linepayAmount:0,transferScreenshot:null,note:"" });
test("揪團金額及跨午夜結束時間由伺服器計算",()=>{const out=validateUnifiedInput(base());assert.equal(out.expected,5380);assert.equal(out.startsAt,"2027-01-01T14:00:00.000Z");assert.equal(out.endsAt,"2027-01-01T17:00:00.000Z");assert.equal(out.court,"half")});
test("半場租借需手動輸入整段應收",()=>{const item={...base(),kind:"rental" as const,rentalKind:"seasonal" as const};assert.throws(()=>validateUnifiedInput(item));assert.equal(validateUnifiedInput({...item,manualExpected:1100}).expected,1100)});
test("課程金額使用課程人數乘每人費用",()=>assert.equal(validateUnifiedInput({...base(),kind:"course",courseCount:4,courseFee:600}).expected,2400));
test("無效日期和金額不得寫入",()=>{assert.throws(()=>validateUnifiedInput({...base(),date:"2027-02-30"}));assert.throws(()=>validateUnifiedInput({...base(),amount:-1}));assert.throws(()=>validateUnifiedInput({...base(),capacity:31}))});
