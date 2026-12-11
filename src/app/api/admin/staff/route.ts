import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { db } from "@/lib/db";
import { ensureStaffSchema } from "@/lib/staff";
const fail=(e:unknown)=>e instanceof Response?new NextResponse(e.body,{status:e.status}):NextResponse.json({error:e instanceof Error?e.message:"操作失敗"},{status:500});
export async function GET(){try{await requireAdmin();await ensureStaffSchema();return NextResponse.json(await db()`SELECT e.id,e.name,e.member_id,m.display_name AS line_name FROM staff_employees e LEFT JOIN members m ON m.id=e.member_id ORDER BY e.name`)}catch(e){return fail(e)}}
export async function POST(request:Request){try{await requireAdmin();const b=await request.json();if(typeof b.name!=="string"||!b.name.trim()||b.name.trim().length>80)return NextResponse.json({error:"請輸入員工姓名。"},{status:400});await ensureStaffSchema();const [row]=await db()`INSERT INTO staff_employees (name) VALUES (${b.name.trim()}) RETURNING id,name,member_id`;return NextResponse.json(row,{status:201})}catch(e){return fail(e)}}
export async function PATCH(request:Request){try{await requireAdmin();const {id}=await request.json();if(typeof id!=="string"||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))return NextResponse.json({error:"員工資料無效。"},{status:400});await ensureStaffSchema();const code=randomBytes(16).toString("hex");const hash=createHash("sha256").update(code).digest("hex");const [row]=await db()`UPDATE staff_employees SET binding_hash=${hash},binding_expires_at=now()+interval '24 hours' WHERE id=${id} AND member_id IS NULL RETURNING id`;if(!row)return NextResponse.json({error:"員工不存在或已綁定。"},{status:409});return NextResponse.json({code,expiresHours:24})}catch(e){return fail(e)}}
