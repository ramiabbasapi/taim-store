import type { Metadata } from "next";
import { TaimAuthPortal } from "@/components/TaimAuthPortal";

export const metadata: Metadata = { title: "إنشاء حساب | TAIM STORE" };

export default function Page() { return <TaimAuthPortal initialMode="register" />; }
