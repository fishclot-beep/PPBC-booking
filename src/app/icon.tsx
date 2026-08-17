import { ImageResponse } from "next/og";
export const size = { width: 512, height: 512 };
export const contentType = "image/png";
export default function Icon() { return new ImageResponse(<div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#216c55", color: "white", fontFamily: "sans-serif" }}><div style={{ width: 250, height: 250, border: "14px solid white", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 126 }}>🏀</div><div style={{ marginTop: 28, fontSize: 52, fontWeight: 800, letterSpacing: 4 }}>PPBC</div></div>, size); }
