import type {Metadata} from "next";
import Link from "next/link";
import {TaimAuthPortal} from "@/components/TaimAuthPortal";
import {supabaseServer} from "@/lib/supabase/server";
import {getSettings,safeUrl} from "@/lib/settings";
export const metadata:Metadata={title:"كلمة مرور جديدة | TAIM STORE"};export const dynamic="force-dynamic";
export default async function Page(){const [sb,settings]=await Promise.all([supabaseServer(),getSettings()]);const {data:{user}}=await sb.auth.getUser();if(!user)return <main className="tg-page" dir="rtl"><div className="tg-col"><h2>انتهت صلاحية الرابط</h2><p className="tg-sub">روابط الاستعادة تعمل لفترة قصيرة ولمرة واحدة. اطلب رابطاً جديداً.</p><Link className="tg-go tg-button-link" href="/forgot-password">طلب رابط جديد</Link></div></main>;return <TaimAuthPortal initialMode="reset" logoUrl={safeUrl(settings.logo_url)}/>}
