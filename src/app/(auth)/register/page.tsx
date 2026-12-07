import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";
import { signUp } from "../actions";

export const metadata: Metadata = { title: "إنشاء حساب | TAIM STORE" };

export default function Page() { return <AuthForm mode="register" action={signUp} />; }
