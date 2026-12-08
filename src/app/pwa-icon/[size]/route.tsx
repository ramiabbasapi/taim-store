import { ImageResponse } from "next/og";

/** أيقونة التطبيق (حرف T على تدرج الهوية). الأحجام المسموحة 192 و512 فقط. */
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size } = await params;
  const n = size === "512" ? 512 : 192;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(135deg,#5b4ce1,#8b7cff 55%,#2dd4bf)", color: "#fff", fontSize: n * 0.62, fontWeight: 900 }}>T</div>
    ),
    { width: n, height: n },
  );
}
