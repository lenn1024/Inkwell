import type { Metadata } from "next";
import { listPoetryWorks } from "@/lib/poetry";
import { PoetryStudio } from "@/components/poetry/PoetryStudio";

export const metadata: Metadata = { title: "诗词歌赋" };
export const dynamic = "force-dynamic";

export default async function PoetryPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; new?: string }>;
}) {
  const { id, new: openNew } = await searchParams;
  const works = listPoetryWorks();

  return (
    <PoetryStudio
      initialWorks={works}
      initialSelectedId={id}
      initialOpenNew={openNew === "1"}
    />
  );
}
