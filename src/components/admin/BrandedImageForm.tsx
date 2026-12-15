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
  const words = value.trim().split(/\\s+/).filter(Boolean);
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
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("تعذر تجهيز قالب الصورة");

    context.drawImage(template, 0, 0, 1024, 1024);
    const frame = { x: 540, y: 345, width: 385, height: 385, radius: 72 };
    context.save();
    roundedRect(context, frame.x, frame.y, frame.width, frame.height, frame.radius);
    context.clip();
    context.fillStyle = "rgba(255,255,255,0.96)";
    context.fillRect(frame.x, frame.y, frame.width, frame.height);
    const scale = Math.min((frame.width - 30) / source.naturalWidth, (frame.height - 30) / source.naturalHeight);
    const drawWidth = source.naturalWidth * scale;
    const drawHeight = source.naturalHeight * scale;
    context.shadowColor = "rgba(28, 190, 255, 0.22)";
    context.shadowBlur = 18;
    context.drawImage(source, frame.x + (frame.width - drawWidth) / 2, frame.y + (frame.height - drawHeight) / 2, drawWidth, drawHeight);
    context.restore();

    const cleanTitle = title.trim().slice(0, 100);
    if (cleanTitle) {
      context.save();
      context.direction = "rtl";
      context.textAlign = "center";
      context.textBaseline = "middle";
      let fontSize = 48;
      let lines: string[] = [];
      do {
        context.font = `800 ${fontSize}px Arial, "Noto Sans Arabic", sans-serif`;
        lines = wrapText(context, cleanTitle, 350);
        if (lines.length <= 3 && lines.every((line) => context.measureText(line).width <= 350)) break;
        fontSize -= 2;
      } while (fontSize >= 30);
      const lineHeight = fontSize * 1.35;
      const startY = 610 - ((Math.min(lines.length, 3) - 1) * lineHeight) / 2;
      context.shadowColor = "rgba(45, 205, 255, 0.75)";
      context.shadowBlur = 18;
      context.lineWidth = 1.5;
      context.strokeStyle = "rgba(75, 205, 255, 0.55)";
      context.fillStyle = "#ffffff";
      lines.slice(0, 3).forEach((line, index) => {
        const y = startY + index * lineHeight;
        context.strokeText(line, 275, y, 360);
        context.fillText(line, 275, y, 360);
      });
      context.restore();
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error("تعذر تصدير التصميم النهائي")), "image/jpeg", 0.92);
    });
    if (blob.size > 5 * 1024 * 1024) throw new Error("حجم التصميم النهائي تجاوز 5 ميغابايت؛ اختر صورة أصغر");
    const safeName = cleanTitle.replace(/[^\\p{L}\\p{N}-]+/gu, "-").replace(/^-|-$/g, "").slice(0, 48) || "item";
    return new File([blob], `taim-${safeName}.jpg`, { type: "image/jpeg" });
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
