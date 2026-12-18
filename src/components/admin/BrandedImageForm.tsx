"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";

type Props = {
  action: (formData: FormData) => void | Promise<void>;
  titleField: "name" | "title";
  className?: string;
  children: ReactNode;
  transformImage?: boolean;
};

/**
 * TAIM product-card generator.
 * All artwork is deterministic SVG/canvas composition: no AI-generated text,
 * no external image service, and no per-product template variation.
 */
const OUTPUT_SIZE = 1024;
const TEMPLATE = {
  product: {
    centerX: 540,
    centerY: 450,
    width: 500,
    artworkScale: 0.92,
    height: 540,
    radius: 68,
    // Same affine transform as the glass frame in GLASS_OVERLAY_SVG.
    a: 1,
    b: 0.06,
    c: -0.1,
    d: 1,
  },
  title: {
    centerX: 512,
    centerY: 875,
    maxWidth: 620,
    maxFontSize: 76,
    minFontSize: 42,
  },
};

const BASE_TEMPLATE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#06102f"/><stop offset=".52" stop-color="#071b49"/><stop offset="1" stop-color="#160b3b"/></linearGradient>
  <linearGradient id="split" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#071b49" stop-opacity="0"/><stop offset="1" stop-color="#32105e" stop-opacity=".72"/></linearGradient>
  <linearGradient id="cyan" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#d8ffff"/><stop offset=".35" stop-color="#21dfff"/><stop offset="1" stop-color="#0872ff"/></linearGradient>
  <linearGradient id="purple" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ff7aff"/><stop offset="1" stop-color="#7b20ff"/></linearGradient>
  <linearGradient id="word" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#ffffff"/><stop offset=".52" stop-color="#26dfff"/><stop offset="1" stop-color="#df55ff"/></linearGradient>
  <linearGradient id="plaque" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#071a42"/><stop offset=".5" stop-color="#07112f"/><stop offset="1" stop-color="#1b1048"/></linearGradient>
  <radialGradient id="glow"><stop stop-color="#0b9fff" stop-opacity=".35"/><stop offset="1" stop-color="#0b9fff" stop-opacity="0"/></radialGradient>
  <filter id="softGlow" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="10"/></filter>
  <filter id="smallGlow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="3"/></filter>
</defs>
<rect width="1024" height="1024" fill="url(#bg)"/>
<path d="M650 0H1024V1024H480Z" fill="url(#split)"/>
<ellipse cx="530" cy="460" rx="440" ry="420" fill="url(#glow)"/>
<g fill="#36dfff" opacity=".55"><circle cx="92" cy="285" r="4"/><circle cx="126" cy="285" r="4"/><circle cx="160" cy="285" r="4"/><circle cx="92" cy="319" r="4"/><circle cx="126" cy="319" r="4"/><circle cx="160" cy="319" r="4"/><circle cx="92" cy="353" r="4"/><circle cx="126" cy="353" r="4"/><circle cx="160" cy="353" r="4"/><circle cx="92" cy="387" r="4"/><circle cx="126" cy="387" r="4"/><circle cx="160" cy="387" r="4"/></g>
<g fill="#d84cff" opacity=".5"><circle cx="875" cy="95" r="4"/><circle cx="909" cy="95" r="4"/><circle cx="943" cy="95" r="4"/><circle cx="875" cy="129" r="4"/><circle cx="909" cy="129" r="4"/><circle cx="943" cy="129" r="4"/><circle cx="875" cy="163" r="4"/><circle cx="909" cy="163" r="4"/><circle cx="943" cy="163" r="4"/></g>
<g fill="none" stroke-linejoin="round">
  <path d="M26 170V24H246L270 44H480" stroke="#1fe7ff" stroke-width="9" opacity=".9"/>
  <path d="M34 185V38H238L260 57H480" stroke="#52cfff" stroke-width="2"/>
  <path d="M544 42H770L794 23H998V170" stroke="#c84cff" stroke-width="8" opacity=".9"/>
  <path d="M545 57H776L800 39H985V184" stroke="#a95aff" stroke-width="2"/>
  <path d="M26 850V978H250L270 958H470" stroke="#21dfff" stroke-width="8" opacity=".9"/>
  <path d="M34 838V965H244L263 946H470" stroke="#4ccfff" stroke-width="2"/>
  <path d="M548 958H770L794 978H998V850" stroke="#ce4cff" stroke-width="8" opacity=".9"/>
  <path d="M548 946H777L800 965H985V838" stroke="#b65aff" stroke-width="2"/>
  <path d="M26 170V260L43 278V730L26 748V850M998 170V260L981 278V730L998 748V850" stroke="url(#word)" stroke-width="5"/>
</g>
<g opacity=".65" stroke-width="5" stroke-linecap="round"><path d="M285 38l-12 12m34-12l-12 12m34-12l-12 12m34-12l-12 12" stroke="#29dfff"/><path d="M720 38l12 12m20-12l12 12m20-12l12 12m20-12l12 12" stroke="#d64cff"/><path d="M285 972l-12-12m34 12l-12-12m34 12l-12-12m34 12l-12-12" stroke="#29dfff"/><path d="M720 972l12-12m20 12l12-12m20 12l12-12m20 12l12-12" stroke="#d64cff"/></g>
<!-- Fixed TAIM STORE logo, top-left -->
<g transform="translate(78 32)">
  <ellipse cx="105" cy="105" rx="105" ry="62" transform="rotate(-17 105 105)" fill="none" stroke="#1bdcff" stroke-width="9" opacity=".95" filter="url(#smallGlow)"/>
  <ellipse cx="105" cy="105" rx="105" ry="62" transform="rotate(-17 105 105)" fill="none" stroke="url(#word)" stroke-width="5"/>
  <path d="M52 62Q52 49 67 49H139Q153 49 156 64L166 145Q168 159 153 159H47Q33 159 36 144Z" fill="#071b50" stroke="url(#cyan)" stroke-width="7"/>
  <path d="M79 54V28Q79 5 103 5Q127 5 127 28V54" fill="none" stroke="url(#cyan)" stroke-width="11" stroke-linecap="round"/>
  <path d="M77 91H139L125 109H111L103 150H78L87 109H66Z" fill="#ffffff" stroke="#bdefff" stroke-width="2"/>
  <path d="M43 69L4 76M38 88L0 96M37 108L8 116" stroke="#29dfff" stroke-width="5" opacity=".8"/>
  <text x="105" y="194" text-anchor="middle" font-family="Arial,sans-serif" font-size="35" font-style="italic" font-weight="900" fill="url(#word)" stroke="#07102d" stroke-width="2" paint-order="stroke">TAIM STORE</text>
</g>
<!-- Empty name plaque: product name is rendered by Canvas, never by image generation -->
<path d="M180 842L202 822H822L844 842L824 944H194L174 862Z" fill="#07142f" stroke="#07142f" stroke-width="12" opacity=".85"/>
<path d="M180 842L202 822H822L844 842L824 944H194L174 862Z" fill="url(#plaque)" stroke="url(#word)" stroke-width="5"/>
<path d="M195 852L210 836H813L829 852L812 930H205L188 860Z" fill="none" stroke="#44dfff" stroke-width="2" opacity=".75"/>
<path d="M200 827H410M614 827H815" stroke="#2bdfff" stroke-width="3" opacity=".8"/>
<path d="M212 940H380M650 940H806" stroke="#d84cff" stroke-width="3" opacity=".8"/>
<path d="M92 878H170M852 878H932" stroke="#23dfff" stroke-width="4" opacity=".85"/>
<path d="M92 898H170M852 898H932" stroke="#a83fff" stroke-width="2" opacity=".8"/>
<g fill="#35dfff"><path d="M890 360l15 28-28-8z"/><path d="M154 548l30 8-20 24z"/><circle cx="235" cy="230" r="5"/><circle cx="788" cy="752" r="4"/></g>
<g fill="#df55ff"><path d="M865 550l28 9-20 21z"/><path d="M370 116l16 22-26-4z"/><circle cx="900" cy="680" r="4"/></g>
</svg>`;

const GLASS_OVERLAY_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs>
  <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#eaffff"/><stop offset=".22" stop-color="#28dcff"/><stop offset=".58" stop-color="#5a72ff"/><stop offset="1" stop-color="#ef5aff"/></linearGradient>
  <linearGradient id="shine" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffffff" stop-opacity=".65"/><stop offset=".4" stop-color="#8beaff" stop-opacity=".12"/><stop offset="1" stop-color="#d65aff" stop-opacity=".2"/></linearGradient>
  <filter id="glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="10"/></filter>
  <filter id="flare" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="4"/></filter>
</defs>
<g fill="none">
  <ellipse cx="540" cy="450" rx="370" ry="245" transform="rotate(-24 540 450)" stroke="#19dfff" stroke-width="5" opacity=".75" filter="url(#glow)"/>
  <ellipse cx="540" cy="450" rx="370" ry="245" transform="rotate(-24 540 450)" stroke="#27dfff" stroke-width="3" opacity=".85"/>
  <ellipse cx="540" cy="450" rx="370" ry="245" transform="rotate(22 540 450)" stroke="#e34cff" stroke-width="5" opacity=".65" filter="url(#glow)"/>
  <ellipse cx="540" cy="450" rx="370" ry="245" transform="rotate(22 540 450)" stroke="#df55ff" stroke-width="3" opacity=".85"/>
</g>
<!-- Bezel and glass highlights. Product artwork is drawn beneath this overlay. -->
<g transform="matrix(1 0.06 -0.1 1 540 450)">
  <rect x="-280" y="-300" width="560" height="600" rx="86" fill="none" stroke="#24dfff" stroke-width="28" opacity=".22" filter="url(#glow)"/>
  <rect x="-280" y="-300" width="560" height="600" rx="86" fill="none" stroke="url(#rim)" stroke-width="13"/>
  <rect x="-267" y="-287" width="534" height="574" rx="75" fill="none" stroke="#e5ffff" stroke-width="4" opacity=".92"/>
  <rect x="-253" y="-273" width="506" height="546" rx="65" fill="none" stroke="#28dfff" stroke-width="3" opacity=".72"/>
  <path d="M-225 -258Q-205 -280 -160 -280H125" fill="none" stroke="#ffffff" stroke-width="8" stroke-linecap="round" opacity=".7"/>
  <path d="M-250 235Q-220 275 -150 278H80" fill="none" stroke="#b8faff" stroke-width="5" stroke-linecap="round" opacity=".55"/>
  <path d="M165 -275Q245 -255 260 -185V-90" fill="none" stroke="#f6caff" stroke-width="6" stroke-linecap="round" opacity=".45"/>
  <path d="M-235 -130L-60 -275L-5 -275L-205 -55Z" fill="url(#shine)" opacity=".42"/>
  <path d="M-40 275L235 35V120L65 275Z" fill="url(#shine)" opacity=".16"/>
</g>
<g fill="#ffffff" filter="url(#flare)"><circle cx="790" cy="220" r="16"/><circle cx="250" cy="720" r="13"/><circle cx="840" cy="610" r="10"/></g>
<g stroke="#ffffff" stroke-width="3" opacity=".9"><path d="M790 195v50M765 220h50M250 700v40M230 720h40"/></g>
<g fill="#2fe7ff"><path d="M914 370l22 10-20 17z"/><path d="M174 604l18 5-15 17z"/></g>
<g fill="#df55ff"><path d="M845 690l20 8-18 17z"/><path d="M382 112l16 7-14 14z"/></g>
</svg>`;

function svgImage(svg: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("تعذر تحميل قالب TAIM STORE"));
    };
    image.src = url;
  });
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("تعذر قراءة الصورة المختارة"));
    image.src = src;
  });
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.quadraticCurveTo(x + width, y, x + width, y + r);
  context.lineTo(x + width, y + height - r);
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  context.lineTo(x + r, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
}

function drawProductInsideGlass(context: CanvasRenderingContext2D, source: HTMLImageElement) {
  const slot = TEMPLATE.product;
  context.save();
  context.transform(slot.a, slot.b, slot.c, slot.d, slot.centerX, slot.centerY);

  const inset = 24;
  const width = slot.width - inset * 2;
  const height = slot.height - inset * 2;
  const radius = Math.max(20, slot.radius - inset * 0.55);
  roundedRect(context, -width / 2, -height / 2, width, height, radius);
  context.clip();

  // Contain preserves the complete uploaded artwork; the rounded clip is a
  // hard boundary, so no pixel can escape beyond the inner glass window.
  const fitScale = Math.min(width / source.naturalWidth, height / source.naturalHeight);
  // A little breathing room keeps the uploaded artwork visually clear of the
  // top-left brand mark while preserving the glass frame and its reflections.
  const scale = fitScale * slot.artworkScale;
  const drawWidth = source.naturalWidth * scale;
  const drawHeight = source.naturalHeight * scale;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  context.restore();
}

function drawProductTitle(context: CanvasRenderingContext2D, value: string) {
  const title = value.trim().replace(/\s+/g, " ").slice(0, 80);
  if (!title) return;

  const { centerX, centerY, maxWidth, maxFontSize, minFontSize } = TEMPLATE.title;
  context.save();
  context.direction = "rtl";
  context.textAlign = "center";
  context.textBaseline = "middle";

  let fontSize = maxFontSize;
  context.font = `800 ${fontSize}px "IBM Plex Sans Arabic", Tahoma, Arial, sans-serif`;
  while (fontSize > minFontSize && context.measureText(title).width > maxWidth) {
    fontSize -= 2;
    context.font = `800 ${fontSize}px "IBM Plex Sans Arabic", Tahoma, Arial, sans-serif`;
  }

  const gradient = context.createLinearGradient(0, centerY - fontSize / 2, 0, centerY + fontSize / 2);
  gradient.addColorStop(0, "#ffffff");
  gradient.addColorStop(0.42, "#c8f8ff");
  gradient.addColorStop(1, "#39caff");

  context.lineJoin = "round";
  context.shadowColor = "rgba(25, 202, 255, 0.95)";
  context.shadowBlur = 20;
  context.shadowOffsetY = 3;
  context.lineWidth = 12;
  context.strokeStyle = "#061536";
  context.strokeText(title, centerX, centerY, maxWidth);

  context.shadowBlur = 13;
  context.lineWidth = 5;
  context.strokeStyle = "#29cfff";
  context.strokeText(title, centerX, centerY, maxWidth);

  context.shadowColor = "rgba(0, 100, 255, 0.72)";
  context.shadowBlur = 15;
  context.fillStyle = gradient;
  context.fillText(title, centerX, centerY, maxWidth);
  context.restore();
}

async function createBrandedImage(sourceFile: File, title: string) {
  const [baseTemplate, glassOverlay] = await Promise.all([
    svgImage(BASE_TEMPLATE_SVG),
    svgImage(GLASS_OVERLAY_SVG),
  ]);
  const sourceUrl = URL.createObjectURL(sourceFile);
  try {
    const source = await loadImage(sourceUrl);
    if (document.fonts) {
      await document.fonts.load('800 76px "IBM Plex Sans Arabic"');
    }

    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("تعذر تجهيز قالب الصورة");

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";

    // 1) Fixed branded background, logo and empty product-name plaque.
    context.drawImage(baseTemplate, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

    // 2) Product artwork clipped inside the exact transformed glass window.
    drawProductInsideGlass(context, source);

    // 3) Neon bezel, glass reflections, light rings and flares above the artwork.
    context.drawImage(glassOverlay, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

    // 4) Product name rendered as real Arabic text, centered in the bottom plaque.
    drawProductTitle(context, title);

    // Stay below Next.js's default Server Action request-body limit.
    const maxUploadBytes = 850 * 1024;
    const qualities = [0.92, 0.88, 0.84, 0.8, 0.76, 0.72, 0.68, 0.64, 0.6, 0.56, 0.52];
    let blob: Blob | null = null;
    for (const quality of qualities) {
      const candidate = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, "image/webp", quality);
      });
      if (!candidate) continue;
      blob = candidate;
      if (candidate.size <= maxUploadBytes) break;
    }
    if (!blob) throw new Error("متصفحك لا يدعم تصدير WebP؛ جرّب متصفحاً أحدث");
    if (blob.size > maxUploadBytes) {
      throw new Error("تعذر ضغط الصورة إلى أقل من 850 كيلوبايت؛ اختر صورة أصغر");
    }

    const safeName = title
      .trim()
      .replace(/[^\p{L}\p{N}-]+/gu, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "item";
    return new File([blob], `taim-${safeName}.webp`, { type: "image/webp" });
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

export default function BrandedImageForm({ action, titleField, className, children, transformImage = true }: Props) {
  const bypassRef = useRef(false);
  const [processing, setProcessing] = useState(false);
  const [message, setMessage] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (bypassRef.current) {
      bypassRef.current = false;
      return;
    }
    const form = event.currentTarget;
    const fileInput = form.querySelector<HTMLInputElement>('input[type="file"][name="image"]');
    const selectedFile = fileInput?.files?.[0];
    if (!selectedFile || !transformImage) return;
    event.preventDefault();
    if (processing) return;

    setProcessing(true);
    setMessage("جارٍ تجهيز صورة TAIM STORE...");
    try {
      const titleInput = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${titleField}"]`);
      const brandedFile = await createBrandedImage(selectedFile, titleInput?.value || "");
      if (!fileInput) throw new Error("تعذر العثور على حقل الصورة");
      const transfer = new DataTransfer();
      transfer.items.add(brandedFile);
      fileInput.files = transfer.files;
      bypassRef.current = true;
      setMessage("تم تجهيز التصميم، جارٍ حفظ العنصر...");
      form.requestSubmit();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر تجهيز الصورة");
      setProcessing(false);
    }
  }

  async function submitAction(formData: FormData) {
    try {
      await action(formData);
      setMessage("تم حفظ العنصر والصورة المصممة بنجاح.");
    } finally {
      setProcessing(false);
    }
  }

  return (
    <form action={submitAction} onSubmit={handleSubmit} className={className}>
      {children}
      {message && <p role="status" aria-live="polite" className="text-sm text-acc sm:col-span-2">{message}</p>}
      {processing && <span className="sr-only">جارٍ تجهيز صورة TAIM STORE وحفظها</span>}
    </form>
  );
}
