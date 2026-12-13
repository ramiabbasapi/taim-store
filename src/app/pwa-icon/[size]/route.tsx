import { ImageResponse } from "next/og";

/** Branded square TAIM STORE install icon. Kept independent from optional admin logo settings. */
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size } = await params;
  if (size !== "192" && size !== "512") return new Response("Not found", { status: 404 });
  const n = Number(size);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden", background: "radial-gradient(circle at 50% 34%, #182b68 0%, #090d28 52%, #030611 100%)" }}>
        <div style={{ position: "absolute", width: "88%", height: "88%", borderRadius: "50%", border: "2px solid rgba(123, 69, 255, .35)", boxShadow: "0 0 34px rgba(114, 55, 255, .32), inset 0 0 32px rgba(0, 195, 255, .13)" }} />
        <div style={{ position: "absolute", width: "82%", height: "82%", borderRadius: "50%", border: "3px solid transparent", borderTopColor: "#9b4dff", borderRightColor: "#15c9ff", transform: "rotate(-28deg)" }} />
        <div style={{ position: "relative", width: "59%", height: "48%", marginTop: "-5%", borderRadius: "9% 9% 13% 13%", border: "5px solid #9a8cff", background: "linear-gradient(145deg, #242b50 0%, #090d20 65%, #15103b 100%)", boxShadow: "0 0 22px rgba(117, 67, 255, .75), inset 0 0 22px rgba(0, 195, 255, .2)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ position: "absolute", top: "-29%", width: "42%", height: "36%", border: "7px solid #b78aff", borderBottom: "none", borderRadius: "50% 50% 0 0", boxShadow: "0 0 14px #7b42ff" }} />
          <div style={{ fontSize: n * .34, lineHeight: 1, fontWeight: 900, color: "#f4f7ff", textShadow: "0 0 10px #8c4cff, 3px 4px 0 #39208d" }}>T</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: "5%", fontWeight: 900, lineHeight: .92, letterSpacing: n * .008, textShadow: "0 0 12px rgba(130, 73, 255, .7)" }}>
          <div style={{ fontSize: n * .115, color: "#f4f5ff" }}>TAIM</div>
          <div style={{ fontSize: n * .105, color: "#c77aff", marginTop: "2%" }}>STORE</div>
        </div>
        <div style={{ position: "absolute", bottom: "7%", width: "40%", height: "3px", borderRadius: "50%", background: "linear-gradient(90deg, transparent, #13cfff, #a54bff, transparent)", boxShadow: "0 0 12px #8b4dff" }} />
      </div>
    ),
    { width: n, height: n, headers: { "Cache-Control": "public, max-age=31536000, immutable" } },
  );
}
