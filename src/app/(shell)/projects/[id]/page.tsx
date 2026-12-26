import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { getProjectById } from "@/lib/projects";
import { ProjectNotesEditor } from "@/components/projects/ProjectNotesEditor";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const project = getProjectById(id);
  return { title: project ? `${project.name} · 开源项目` : "开源项目笔记" };
}

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = getProjectById(id);
  if (!project) notFound();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-5 pb-12 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-[48rem]">
        <div className="mb-4 flex items-center justify-between">
          <Link
            href="/projects"
            className="inline-flex h-8 items-center gap-1 rounded-btn pr-3 pl-1.5 text-[13px] font-medium text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <ChevronLeft size={15} strokeWidth={1.75} aria-hidden />
            全部开源项目
          </Link>
          <span className="text-xs text-ink-tertiary">项目研究笔记</span>
        </div>
        <ProjectNotesEditor project={project} />
      </div>
    </div>
  );
}
