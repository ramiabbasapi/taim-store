export const fmtUsd = (n: number) => "$" + new Intl.NumberFormat("en-US", { maximumFractionDigits: n !== 0 && Math.abs(n) < 0.01 ? 12 : 4 }).format(n);
export const fmtSyp = (n: number, unit = "ل.س") => new Intl.NumberFormat("en-US", { maximumFractionDigits: n !== 0 && Math.abs(n) < 0.01 ? 12 : 2 }).format(n) + " " + unit;
export const fmtCurrency = (usd: number, currency: "USD" | "SYP", rate: number, unit = "ل.س") => currency === "SYP" ? (rate > 0 ? fmtSyp(usd * rate, unit) : "سعر الصرف غير متاح") : fmtUsd(usd);
export const fmtStoredCurrency = (amount: number, currency: string) => {
  const value = new Intl.NumberFormat("en-US", { maximumFractionDigits: currency === "SYP" ? 2 : 3 }).format(amount);
  return currency === "USD" ? "$" + value : currency === "SYP" ? value + " ل.س" : value + " " + currency;
};
export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { year: "numeric", month: "2-digit", day: "2-digit" });
export const fmtDateTime = (iso: string) => new Date(iso).toLocaleString("en-GB", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
