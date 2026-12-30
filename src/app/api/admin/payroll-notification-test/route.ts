import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { notifyPayrollQuestion, payrollManagerId } from "@/lib/payroll-question-notify";

export async function POST() {
  try {
    const admin = await requireAdmin();
    if (admin.id !== payrollManagerId) return NextResponse.json({ error: "僅指定收件人鎮利可發送此測試通知。" }, { status: 403 });
    const sent = await notifyPayrollQuestion("測試員工（非真實資料）", "測試月份", "【測試通知】這是一則薪資疑問通知測試，無須處理。");
    if (!sent) return NextResponse.json({ error: "通知未能送出，請確認鎮利的 LINE 通知綁定及系統設定。" }, { status: 502 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return new NextResponse(error.body, { status: error.status });
    return NextResponse.json({ error: "測試通知送出失敗，請稍後再試。" }, { status: 500 });
  }
}
