"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";

type Props = {
  action: (formData: FormData) => void | Promise<void>;
  titleField: "name" | "title";
  className?: string;
  children: ReactNode;
};

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("تعذر قراءة صورة القالب أو الصورة المختارة"));
    image.src = src;
  });
}

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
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

async function createBrandedImage(sourceFile: File, title: string) {
  const template = await loadImage("/images/reference-template.jpg");
  const sourceUrl = URL.createObjectURL(sourceFile);
  try {
    const source = await loadImage(sourceUrl);
    if (document.fonts) {
      await document.fonts.load('700 84px "IBM Plex Sans Arabic"');
    }

    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("تعذر تجهيز قالب الصورة");

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(template, 0, 0, 1024, 1024);

    // Match the full glass tile in the supplied TAIM template.
    // The source is clipped directly to the glass shape: no artificial white card or inner padding.
    const frame = { x: 505, y: 318, width: 445, height: 445, radius: 91 };
    context.save();
    roundedRect(context, frame.x, frame.y, frame.width, frame.height, frame.radius);
    context.clip();

    // Fill the glass tile edge-to-edge while keeping its rounded silhouette.
    // Center-cropping is limited to the frame; the uploaded file itself is never modified.
    const scale = Math.max(frame.width / source.naturalWidth, frame.height / source.naturalHeight);
    const drawWidth = source.naturalWidth * scale;
    const drawHeight = source.naturalHeight * scale;
    context.drawImage(
      source,
      frame.x + (frame.width - drawWidth) / 2,
      frame.y + (frame.height - drawHeight) / 2,
      drawWidth,
      drawHeight,
    );
    context.restore();

    const cleanTitle = title.trim().slice(0, 100);
    if (cleanTitle) {
      context.save();
      context.direction = "rtl";
      context.textAlign = "center";
      context.textBaseline = "middle";

      let fontSize = 86;
      let lines: string[] = [];
      do {
        context.font = `800 ${fontSize}px "IBM Plex Sans Arabic", Tahoma, Arial, sans-serif`;
        lines = wrapText(context, cleanTitle, 420);
        if (lines.length <= 2 && lines.every((line) => context.measureText(line).width <= 420)) break;
        fontSize -= 2;
      } while (fontSize >= 48);

      const lineHeight = fontSize * 1.12;
      const visibleLines = lines.slice(0, 2);
      const centerY = 700;
      const startY = centerY - ((visibleLines.length - 1) * lineHeight) / 2;

      visibleLines.forEach((line, index) => {
        const y = startY + index * lineHeight;
        const gradient = context.createLinearGradient(0, y - fontSize / 2, 0, y + fontSize / 2);
        gradient.addColorStop(0, "#c8fbff");
        gradient.addColorStop(0.42, "#55ddff");
        gradient.addColorStop(1, "#1688ff");

        // Deep blue dimensional edge, cyan outer glow, then the bright blue-cyan fill.
        context.shadowColor = "rgba(35, 205, 255, 0.95)";
        context.shadowBlur = 24;
        context.shadowOffsetX = 0;
        context.shadowOffsetY = 4;
        context.lineJoin = "round";
        context.lineWidth = 13;
        context.strokeStyle = "#071d50";
        context.strokeText(line, 275, y, 440);

        context.shadowBlur = 15;
        context.lineWidth = 6;
        context.strokeStyle = "#39cfff";
        context.strokeText(line, 275, y, 440);

        context.shadowColor = "rgba(0, 145, 255, 0.72)";
        context.shadowBlur = 17;
        context.fillStyle = gradient;
        context.fillText(line, 275, y, 440);

        context.shadowBlur = 0;
        context.shadowOffsetY = 0;
        context.lineWidth = 1.5;
        context.strokeStyle = "rgba(225, 253, 255, 0.62)";
        context.strokeText(line, 275, y, 440);
      });
      context.restore();
    }

    // Keep the complete Server Action request safely below Next.js's 1 MB default limit.
    // Prefer high visual quality and reduce WebP quality only as much as needed.
    const maxUploadBytes = 850 * 1024;
    const qualities = [0.92, 0.88, 0.84, 0.80, 0.76, 0.72, 0.68, 0.64, 0.60, 0.56, 0.52];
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
    const safeName = cleanTitle.replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/^-|-$/g, "").slice(0, 48) || "item";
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
