import { AppShell } from "@/components/shell/AppShell";
import { countIndexedPages } from "@/lib/indexer";

export default function ShellLayout({ children }: { children: React.ReactNode }) {
  const indexCount = countIndexedPages();
  return <AppShell indexCount={indexCount}>{children}</AppShell>;
}
