import AswadProviderPanel from "./aswad-provider-panel";

export const maxDuration = 300;

export default function ProvidersLayout({ children }: { children: React.ReactNode }) {
  return <div className="space-y-6"><AswadProviderPanel />{children}</div>;
}
