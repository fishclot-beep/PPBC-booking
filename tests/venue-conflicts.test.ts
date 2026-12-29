import { test } from "node:test";
import assert from "node:assert/strict";
import { venueConflict, type VenueInterval, type VenueSpace } from "../src/lib/venue-conflicts.ts";

const interval = (space: VenueSpace, startsAt = "2027-01-01T22:00:00+08:00", endsAt = "2027-01-02T01:00:00+08:00"): VenueInterval => ({ space, startsAt, endsAt });
test("籃球與羽球可以同時使用", () => assert.equal(venueConflict(interval("basketball_full"), interval("badminton")), "none"));
test("籃球全場占用兩個半場", () => { for (const space of ["basketball_a", "basketball_b", "basketball_half_legacy"] as const) assert.equal(venueConflict(interval("basketball_full"), interval(space)), "conflict"); });
test("不同半場可以同時使用，同一半場不行", () => { assert.equal(venueConflict(interval("basketball_a"), interval("basketball_b")), "none"); assert.equal(venueConflict(interval("basketball_a"), interval("basketball_a")), "conflict"); });
test("舊半場沒有指定 A 或 B，須人工確認", () => assert.equal(venueConflict(interval("basketball_half_legacy"), interval("basketball_a")), "needs_review"));
test("跨日重疊需要提醒，但緊接上一場結束可以使用", () => { assert.equal(venueConflict(interval("badminton"), interval("badminton", "2027-01-02T00:30:00+08:00", "2027-01-02T02:00:00+08:00")), "conflict"); assert.equal(venueConflict(interval("badminton"), interval("badminton", "2027-01-02T01:00:00+08:00", "2027-01-02T02:00:00+08:00")), "none"); });
test("無效時間不能判定為可用", () => assert.throws(() => venueConflict(interval("basketball_a", "bad", "bad"), interval("basketball_b"))));
