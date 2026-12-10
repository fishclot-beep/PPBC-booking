import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return { name: "PPBC 籃球俱樂部｜線上預約", short_name: "PPBC 預約", description: "PPBC 籃球俱樂部線上預約系統", start_url: "/", display: "standalone", background_color: "#f5f3ec", theme_color: "#216c55", lang: "zh-TW", icons: [{ src: "/icon.png?v=2", sizes: "512x512", type: "image/png", purpose: "any" }, { src: "/apple-icon.png?v=2", sizes: "180x180", type: "image/png" }] };
}
