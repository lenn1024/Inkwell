import type { Metadata } from "next";
import { listProjects } from "@/lib/projects";
import { parseProjectStatus } from "@/lib/projects-core";
import { ProjectsBoard } from "@/components/projects/ProjectsBoard";

export const metadata: Metadata = { title: "开源项目" };
export const dynamic = "force-dynamic";

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; tag?: string; lang?: string; new?: string }>;
}) {
  const { view, tag, lang, new: focusNew } = await searchParams;
  const projects = listProjects();
  const statusView = parseProjectStatus(view);
  const activeTag = (tag ?? "").trim() || null;
  const activeLang = (lang ?? "").trim() || null;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-5 py-6 sm:px-8 lg:px-10">
        <ProjectsBoard
          projects={projects}
          view={statusView ?? "all"}
          activeTag={activeTag}
          activeLang={activeLang}
          focusNew={focusNew === "1"}
        />
      </div>
    </div>
  );
}
