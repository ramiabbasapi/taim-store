import { requireUser } from "@/lib/auth";
import { getSypRate, selectTolerant } from "@/lib/shop";
import { getT } from "@/lib/i18n-server";
import { Empty } from "@/components/ui";
import { PageHead } from "@/components/shop/PageHead";
import { DepositMethods, type DepositMethod } from "@/components/shop/DepositMethods";

export const dynamic = "force-dynamic";

export default async function Deposit() {
  const { sb, user } = await requireUser();
  const { t } = await getT();
  const [rows, rate, { data: profile }, { data: identityRows, error: identityError }] = await Promise.all([
    selectTolerant<Record<string, unknown>>((cols) => sb.from("topup_methods").select(cols).eq("active", true).order("sort"),
      "id,name,currency,min_amount,max_amount,fee_percent,account_info,instructions_ar,payment_mode,emoji,c1,c2", "image_url"),
    getSypRate(),
    sb.from("profiles").select("preferred_currency").eq("id", user.id).single(),
    sb.rpc("get_my_identity_status"),
  ]);
  if(identityError) return <div><PageHead title={t("إضافة رصيد")} icon="addcard" back="/account/wallet"/><Empty title="تعذر التحقق من أهلية الإيداع" hint="حدّث الصفحة أو تواصل مع الدعم قبل متابعة الإيداع."/></div>;
  const identity=Array.isArray(identityRows)?identityRows[0]:null;
  const status=identity?.identity_verified===true?"verified":identity?.status==="pending"?"pending":"unverified";
  const {data:setting,error:settingError}=await sb.from("verification_deposit_settings").select("configured").eq("verification_status",status).maybeSingle();
  if(settingError) return <div><PageHead title={t("إضافة رصيد")} icon="addcard" back="/account/wallet"/><Empty title="تعذر تحميل ضوابط الإيداع" hint="يرجى المحاولة لاحقاً."/></div>;
  let eligibleIds:Set<number>|null=null;
  if(setting?.configured){
    const {data:allowed,error}=await sb.from("verification_deposit_methods").select("method_id").eq("verification_status",status).eq("enabled",true);
    if(error) return <div><PageHead title={t("إضافة رصيد")} icon="addcard" back="/account/wallet"/><Empty title="تعذر تحميل وسائل الإيداع المسموحة"/></div>;
    eligibleIds=new Set((allowed||[]).map(x=>Number(x.method_id)));
  }
  const eligibleRows=eligibleIds?rows.filter(r=>eligibleIds!.has(Number(r.id))):rows;
  const methods: DepositMethod[] = eligibleRows.map((r) => ({
    id: Number(r.id), name: String(r.name), currency: r.currency === "USD" ? "USD" : "SYP", min_amount: Number(r.min_amount),
    max_amount: r.max_amount == null ? null : Number(r.max_amount), fee_percent: Number(r.fee_percent ?? 0),
    account_info: String(r.account_info ?? ""), instructions_ar: String(r.instructions_ar ?? ""), payment_mode: String(r.payment_mode ?? "manual"),
    emoji: (r.emoji as string | null) ?? null, c1: (r.c1 as string | null) ?? null, c2: (r.c2 as string | null) ?? null, image_url: (r.image_url as string | null) ?? null,
  }));
  return <div><PageHead title={t("إضافة رصيد")} icon="addcard" back="/account/wallet"/>
    {methods.length?<DepositMethods methods={methods} rate={rate} preferredCurrency={profile?.preferred_currency==="SYP"?"SYP":"USD"}/>:<Empty emoji="💳" title={t("لا توجد وسائل إيداع متاحة لهذا الحساب حالياً")} hint={t("تحقق من حالة توثيق حسابك أو تواصل مع الإدارة")}/>}
  </div>;
}
