import type { Metadata } from "next";
import { listGalleryImages } from "@/lib/gallery";
import { GalleryBoard } from "@/components/gallery/GalleryBoard";

export const metadata: Metadata = { title: "画廊" };
export const dynamic = "force-dynamic";

export default async function GalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ open?: string; tag?: string; new?: string }>;
}) {
  const { open, tag, new: focusNew } = await searchParams;
  const images = listGalleryImages();
  const initialOpenId = (open ?? "").trim() || null;
  const initialTag = (tag ?? "").trim() || null;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[1380px] px-5 py-6 sm:px-8 lg:px-10">
        <GalleryBoard
          images={images}
          initialOpenId={initialOpenId}
          initialTag={initialTag}
          focusNew={focusNew === "1"}
        />
      </div>
    </div>
  );
}
