import { AppShell } from "@/components/shell/AppShell";
import { countIndexedPages } from "@/lib/indexer";
import { getSavedMusicPlayback } from "@/lib/music";

export const dynamic = "force-dynamic";

export default function ShellLayout({ children }: { children: React.ReactNode }) {
  const indexCount = countIndexedPages();
  const initialMusicPlayback = getSavedMusicPlayback();
  return (
    <AppShell indexCount={indexCount} initialMusicPlayback={initialMusicPlayback}>
      {children}
    </AppShell>
  );
}
