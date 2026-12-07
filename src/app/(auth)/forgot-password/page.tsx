import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";
import { requestReset } from "../actions";

export const metadata: Metadata = { title: "استعادة كلمة المرور | TAIM STORE" };

export default function Page() { return <AuthForm mode="forgot" action={requestReset} />; }
