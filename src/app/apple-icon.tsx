import { ImageResponse } from "next/og";
export const size = { width: 180, height: 180 };
export const contentType = "image/png";
export default function AppleIcon() { return new ImageResponse(<div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#216c55", color: "white", fontFamily: "sans-serif" }}><div style={{ fontSize: 75 }}>🏀</div><div style={{ fontSize: 27, fontWeight: 800 }}>PPBC</div></div>, size); }
