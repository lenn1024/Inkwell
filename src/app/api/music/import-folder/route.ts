import { revalidatePath } from "next/cache";
import { listMusicFolders, listMusicTracks, scanLocalMusicFolder } from "@/lib/music";

export const dynamic = "force-dynamic";

/**
 * 关联并扫描本地音乐文件夹（零拷贝索引）：
 * POST { dirPath: string, name?: string }
 */
export async function POST(req: Request) {
  let body: { dirPath?: string; name?: string };
  try {
    body = (await req.json()) as { dirPath?: string; name?: string };
  } catch {
    return Response.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }

  const rawDir = (body.dirPath ?? "").trim();
  if (!rawDir) {
    return Response.json({ ok: false, error: "请输入或选择本地文件夹路径" }, { status: 400 });
  }

  try {
    const result = scanLocalMusicFolder(rawDir, body.name);
    revalidatePath("/", "layout");
    return Response.json({
      ok: true,
      data: {
        ...result,
        folders: listMusicFolders(),
        tracks: listMusicTracks(),
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "扫描文件夹失败";
    return Response.json({ ok: false, error: message }, { status: 400 });
  }
}
