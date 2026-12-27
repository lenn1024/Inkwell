import type { Metadata } from "next";
import { getSuggestedMusicDirs, listMusicFolders, listMusicTracks } from "@/lib/music";
import { MusicStudio } from "@/components/music/MusicStudio";

export const metadata: Metadata = { title: "音乐" };
export const dynamic = "force-dynamic";

export default async function MusicPage({
  searchParams,
}: {
  searchParams: Promise<{ play?: string; import?: string }>;
}) {
  const { play, import: openImport } = await searchParams;
  const folders = listMusicFolders();
  const tracks = listMusicTracks();
  const suggestedDirs = getSuggestedMusicDirs();

  return (
    <MusicStudio
      initialFolders={folders}
      initialTracks={tracks}
      suggestedDirs={suggestedDirs}
      initialPlayId={play}
      initialOpenImport={openImport === "1"}
    />
  );
}
