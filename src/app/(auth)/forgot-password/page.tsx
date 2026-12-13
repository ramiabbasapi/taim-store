import type {Metadata} from "next";
import {TaimAuthPortal} from "@/components/TaimAuthPortal";
export const metadata:Metadata={title:"استعادة كلمة المرور | TAIM STORE"};
export default function Page(){return <TaimAuthPortal initialMode="forgot"/>}
