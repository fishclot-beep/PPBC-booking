import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const secret=process.env.CRON_SECRET;
  if(!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("Unauthorized",{status:401});
  try {
    const sql=db();
    const [exists]=await sql`SELECT to_regclass('public.account_entries') AS name`;
    if(!exists.name) return NextResponse.json({removed:0});
    await sql`ALTER TABLE account_entries ADD COLUMN IF NOT EXISTS transfer_screenshot text, ADD COLUMN IF NOT EXISTS screenshot_uploaded_at timestamptz`;
    await sql`UPDATE account_entries SET screenshot_uploaded_at=now() WHERE transfer_screenshot IS NOT NULL AND screenshot_uploaded_at IS NULL`;
    const removed=await sql`UPDATE account_entries SET transfer_screenshot=NULL,screenshot_uploaded_at=NULL WHERE transfer_screenshot IS NOT NULL AND screenshot_uploaded_at <= now() - interval '30 days' RETURNING id`;
    return NextResponse.json({removed:removed.length});
  } catch { return NextResponse.json({error:"cleanup failed"},{status:500}); }
}
