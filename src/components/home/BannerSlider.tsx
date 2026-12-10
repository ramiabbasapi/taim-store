"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";

export type Slide = { id: number; title: string; subtitle: string; image: string; link: string | null; durationSeconds?: number };

function Wrap({ link, children }: { link: string | null; children: React.ReactNode }) {
  if (!link) return <>{children}</>;
  return link.startsWith("/")
    ? <Link href={link} className="absolute inset-0 block">{children}</Link>
    : <a href={link} target="_blank" rel="noopener noreferrer" className="absolute inset-0 block">{children}</a>;
}

export function BannerSlider({ slides }: { slides: Slide[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const n = slides.length;
  useEffect(() => {
    if (n < 2 || paused) return;
    const duration = Math.max(2000, Math.min(30000, (slides[i]?.durationSeconds || 5) * 1000));
    const t = window.setTimeout(() => setI((x) => (x + 1) % n), duration);
    return () => window.clearTimeout(t);
  }, [n, paused, i, slides]);

  return (
    <section className="slider" aria-roledescription="carousel" aria-label="العروض"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <div className="slider-track" style={{ transform: `translateX(${i * 100}%)` }}>
        {slides.map((s, k) => (
          <div key={s.id} className="slide" role="group" aria-roledescription="slide" aria-label={`${k + 1} من ${n}`} aria-hidden={k !== i}>
            <Image src={s.image} alt="" fill sizes="100vw" priority={k === 0} loading={k === 0 ? "eager" : "lazy"} unoptimized={!s.image.startsWith("/")} />
            <div className="slide-shade" />
            <Wrap link={k === i ? s.link : null}>
              <div className="slide-txt">
                {s.title && <h3>{s.title}</h3>}
                {s.subtitle && <p>{s.subtitle}</p>}
              </div>
            </Wrap>
          </div>
        ))}
      </div>
      {n > 1 && (
        <>
          <button className="arrow arrow-r" aria-label="السابق" onClick={() => setI((i - 1 + n) % n)}>›</button>
          <button className="arrow arrow-l" aria-label="التالي" onClick={() => setI((i + 1) % n)}>‹</button>
          <div className="dots">
            {slides.map((s, k) => <button key={s.id} aria-label={`الانتقال إلى الشريحة ${k + 1}`} aria-current={k === i} onClick={() => setI(k)} />)}
          </div>
        </>
      )}
    </section>
  );
}
