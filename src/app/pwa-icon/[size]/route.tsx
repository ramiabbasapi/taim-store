import { ImageResponse } from "next/og";
import { getSettings, safeUrl } from "@/lib/settings";

/** Branded TAIM STORE install icon, using the exact logo configured in Store Settings. */
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size } = await params;
  if (size !== "192" && size !== "512") return new Response("Not found", { status: 404 });
  const n = Number(size);
  const settings = await getSettings();
  const logo = safeUrl(settings.logo_url) || safeUrl(settings.favicon_url);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden", background: "radial-gradient(circle at 25% 15%,#173b78 0%,#071329 55%,#09091f 100%)" }}>
        {logo ? (
          <img src={logo} width={Math.round(n * 0.84)} height={Math.round(n * 0.84)} style={{ objectFit: "contain" }} />
        ) : (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "76%", height: "76%", borderRadius: "24%", border: "8px solid #22d3ee", background: "linear-gradient(145deg,#102b58,#17143d)", color: "#eff6ff", fontSize: n * 0.48, fontWeight: 900 }}>T</div>
        )}
      </div>
    ),
    { width: n, height: n, headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
