"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";

type Props = {
  action: (formData: FormData) => void | Promise<void>;
  titleField: "name" | "title";
  className?: string;
  children: ReactNode;
};

const OUTPUT_SIZE = 1024;
const GLASS = {
  centerX: 715,
  centerY: 501,
  width: 380,
  height: 450,
  radius: 54,
  rotation: (7.2 * Math.PI) / 180,
};

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("تعذر قراءة صورة القالب أو الصورة المختارة"));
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

function insideRoundedRect(x: number, y: number, halfWidth: number, halfHeight: number, radius: number) {
  const dx = Math.abs(x) - (halfWidth - radius);
  const dy = Math.abs(y) - (halfHeight - radius);
  if (dx <= 0 || dy <= 0) return Math.abs(x) <= halfWidth && Math.abs(y) <= halfHeight;
  return dx * dx + dy * dy <= radius * radius;
}

function wrapText(context: CanvasRenderingContext2D, value: string, maxWidth: number) {
  const words = value.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Extracts only the glass frame and its reflections from the supplied template.
 * The template remains the background; the product is composited below this layer.
 */
function createGlassOverlay(template: HTMLImageElement) {
  const overlay = document.createElement("canvas");
  overlay.width = OUTPUT_SIZE;
  overlay.height = OUTPUT_SIZE;
  const overlayContext = overlay.getContext("2d", { willReadFrequently: true });
  if (!overlayContext) throw new Error("تعذر تجهيز طبقة الزجاج");

  overlayContext.drawImage(template, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
  const image = overlayContext.getImageData(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
  const pixels = image.data;
  const cos = Math.cos(GLASS.rotation);
  const sin = Math.sin(GLASS.rotation);
  const halfWidth = GLASS.width / 2;
  const halfHeight = GLASS.height / 2;

  for (let y = 0; y < OUTPUT_SIZE; y += 1) {
    for (let x = 0; x < OUTPUT_SIZE; x += 1) {
      const dx = x - GLASS.centerX;
      const dy = y - GLASS.centerY;
      const localX = dx * cos + dy * sin;
      const localY = -dx * sin + dy * cos;
      const index = (y * OUTPUT_SIZE + x) * 4;

      // Outside the glass frame, this overlay must be transparent.
      if (!insideRoundedRect(localX, localY, halfWidth + 18, halfHeight + 18, GLASS.radius + 18)) {
        pixels[index + 3] = 0;
        continue;
      }

      // Keep the frame, bevel, colored rim and outer glow fully visible.
      if (!insideRoundedRect(localX, localY, halfWidth - 13, halfHeight - 13, GLASS.radius - 13)) {
        continue;
      }

      // Inside the glass, retain only a subtle tint and the brightest reflections.
      // This prevents the original pale placeholder from hiding the product image.
      const red = pixels[index];
      const green = pixels[index + 1];
      const blue = pixels[index + 2];
      const luminance = red * 0.2126 + green * 0.7152 + blue * 0.0722;
      const saturation = Math.max(red, green, blue) - Math.min(red, green, blue);
      const highlight = Math.max(0, (luminance - 220) / 35) * 0.34;
      const colorReflection = (saturation / 255) * 0.12;
      const alpha = Math.min(0.48, Math.max(0.035, highlight + colorReflection));
      pixels[index + 3] = Math.round(alpha * 255);
    }
  }

  overlayContext.putImageData(image, 0, 0);
  return overlay;
}

function drawProductInsideGlass(context: CanvasRenderingContext2D, source: HTMLImageElement) {
  const { centerX, centerY, width, height, radius, rotation } = GLASS;
  context.save();
  context.translate(centerX, centerY);
  context.rotate(rotation);

  // Keep the entire product artwork inside a smaller rounded rectangle,
  // safely inset from the glass bevel so no image edge can escape the frame.
  const inset = 30;
  const availableWidth = width - inset * 2;
  const availableHeight = height - inset * 2;
  const innerRadius = Math.max(12, radius - inset * 0.55);
  roundedRect(
    context,
    -availableWidth / 2,
    -availableHeight / 2,
    availableWidth,
    availableHeight,
    innerRadius,
  );
  context.clip();

  // Contain (not cover): preserve the complete source image without cropping
  // its edges. The rounded clipping path also protects all four corners.
  const scale = Math.min(availableWidth / source.naturalWidth, availableHeight / source.naturalHeight);
  const drawWidth = source.naturalWidth * scale;
  const drawHeight = source.naturalHeight * scale;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  context.restore();
}

function drawProductTitle(context: CanvasRenderingContext2D, value: string) {
  const title = value.trim().slice(0, 100);
  if (!title) return;

  context.save();
  context.direction = "rtl";
  context.textAlign = "center";
  context.textBaseline = "middle";

  let fontSize = 84;
  let lines: string[] = [];
  do {
    context.font = `800 ${fontSize}px "IBM Plex Sans Arabic", Tahoma, Arial, sans-serif`;
    lines = wrapText(context, title, 430);
    if (lines.length <= 2 && lines.every((line) => context.measureText(line).width <= 430)) break;
    fontSize -= 2;
  } while (fontSize >= 46);

  if (lines.length > 2) {
    lines = [lines[0], lines.slice(1).join(" ")];
  }

  const visibleLines = lines.slice(0, 2);
  const lineHeight = fontSize * 1.1;
  const centerY = 545; // Increase to move the Arabic product name downward.
  const startY = centerY - ((visibleLines.length - 1) * lineHeight) / 2;

  visibleLines.forEach((line, index) => {
    const y = startY + index * lineHeight;
    const gradient = context.createLinearGradient(0, y - fontSize / 2, 0, y + fontSize / 2);
    gradient.addColorStop(0, "#f2ffff");
    gradient.addColorStop(0.48, "#9ceeff");
    gradient.addColorStop(1, "#39bfff");

    context.shadowColor = "rgba(35, 205, 255, 0.95)";
    context.shadowBlur = 23;
    context.shadowOffsetX = 0;
    context.shadowOffsetY = 4;
    context.lineJoin = "round";
    context.lineWidth = 13;
    context.strokeStyle = "#071d50";
    context.strokeText(line, 260, y, 440);

    context.shadowBlur = 15;
    context.lineWidth = 6;
    context.strokeStyle = "#39cfff";
    context.strokeText(line, 260, y, 440);

    context.shadowColor = "rgba(0, 145, 255, 0.72)";
    context.shadowBlur = 17;
    context.fillStyle = gradient;
    context.fillText(line, 260, y, 440);

    context.shadowBlur = 0;
    context.shadowOffsetY = 0;
    context.lineWidth = 1.5;
    context.strokeStyle = "rgba(225, 253, 255, 0.72)";
    context.strokeText(line, 260, y, 440);
  });

  context.restore();
}

async function createBrandedImage(sourceFile: File, title: string) {
  const template = await loadImage("/images/reference-template.jpg");
  const sourceUrl = URL.createObjectURL(sourceFile);
  try {
    const source = await loadImage(sourceUrl);
    if (document.fonts) {
      await document.fonts.load('800 84px "IBM Plex Sans Arabic"');
    }

    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("تعذر تجهيز قالب الصورة");

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";

    // Layer 1: the original TAIM template stays untouched as the base.
    context.drawImage(template, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

    // Layer 2: the product sits inside the tilted glass, clipped to its exact silhouette.
    drawProductInsideGlass(context, source);

    // Layer 3: restore the glass bevel, reflections and neon rim above the product.
    context.drawImage(createGlassOverlay(template), 0, 0);

    // Layer 4: Arabic product title, rendered with the fixed TAIM cyan-white style.
    drawProductTitle(context, title);

    // Keep the complete Server Action request safely below Next.js's 1 MB default limit.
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
      throw new Error("تعذر ضغط الصورة إلى أقل من 850 كيلوبايت مع الحفاظ على جودتها؛ اختر صورة أبسط");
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

export default function BrandedImageForm({ action, titleField, className, children }: Props) {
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
    if (!selectedFile) return;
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
