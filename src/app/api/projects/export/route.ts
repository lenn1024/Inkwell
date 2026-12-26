import { NextResponse } from "next/server";
import { listProjects } from "@/lib/projects";

export const dynamic = "force-dynamic";

export async function GET() {
  const projects = listProjects();
  const payload = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      count: projects.length,
      projects,
    },
    null,
    2,
  );
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(payload, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="inkwell-projects-${stamp}.json"`,
    },
  });
}
