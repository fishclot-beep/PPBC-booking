import type { ReactNode } from "react";
import { AdminFeedback } from "@/components/admin-feedback";
export default function AdminLayout({children}:{children:ReactNode}){return <>{children}<AdminFeedback/></>}
