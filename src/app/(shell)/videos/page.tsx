import type { Metadata } from "next";
import { getSuggestedVideoDirs, listVideoFolders, listVideos } from "@/lib/videos";
import { VideosStudio } from "@/components/videos/VideosStudio";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "视频" };

export default async function VideosPage({
  searchParams,
}: {
  searchParams: Promise<{ play?: string; import?: string }>;
}) {
  const params = await searchParams;
  const folders = listVideoFolders();
  const videos = listVideos();
  const suggestedDirs = getSuggestedVideoDirs();

  return (
    <VideosStudio
      initialFolders={folders}
      initialVideos={videos}
      suggestedDirs={suggestedDirs}
      initialPlayId={params.play}
      initialOpenImport={params.import === "1"}
    />
  );
}
