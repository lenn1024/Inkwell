import { revalidatePath } from "next/cache";
import { listVideoFolders, listVideos, scanLocalVideoFolder } from "@/lib/videos";

export const dynamic = "force-dynamic";

/** 关联并扫描本地视频文件夹（零拷贝索引） */
export async function POST(req: Request) {
  let body: { dirPath?: string; name?: string };
  try {
    body = (await req.json()) as { dirPath?: string; name?: string };
  } catch {
    return Response.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }

  const rawDir = (body.dirPath ?? "").trim();
  if (!rawDir) {
    return Response.json({ ok: false, error: "请输入或选择本地视频文件夹路径" }, { status: 400 });
  }

  try {
    const result = scanLocalVideoFolder(rawDir, body.name);
    revalidatePath("/", "layout");
    return Response.json({
      ok: true,
      data: {
        ...result,
        folders: listVideoFolders(),
        videos: listVideos(),
      },
    });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : "扫描文件夹失败" },
      { status: 400 },
    );
  }
}
