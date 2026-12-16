import type {Metadata} from "next";
import {TaimAuthPortal} from "@/components/TaimAuthPortal";
import {getSettings,safeUrl} from "@/lib/settings";
export const metadata:Metadata={title:"استعادة كلمة المرور | TAIM STORE"};
export default async function Page(){const settings=await getSettings();return <TaimAuthPortal initialMode="forgot" logoUrl={safeUrl(settings.logo_url)}/> }
