import fs from "node:fs";
import path from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/content";
import { UPLOADS_DIR } from "@/lib/paths";
import {
  getAudioExtInfo,
  MAX_UPLOAD_AUDIO_BYTES,
  parseAudioFilename,
  type MusicTrackRow,
} from "@/lib/music-core";
import { parseAudioBufferMetadata } from "@/lib/music-tags";
import { ensureUploadFolder, persistCoverBytes, refreshFolderTrackCount } from "@/lib/music";

export const dynamic = "force-dynamic";

/**
 * 浏览器选择文件夹（webkitdirectory）或拖拽音频文件上传接口。
 * 单次上传一个音频文件（前端并发队列批量提交），可选附带同名 .lrc 文本与 folderName。
 */
export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ ok: false, error: "未选择音频文件" }, { status: 400 });
  }
  if (file.size === 0) {
    return Response.json({ ok: false, error: "音频文件为空" }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_AUDIO_BYTES) {
    return Response.json({ ok: false, error: "单个音频文件超过 120MB 上限" }, { status: 413 });
  }

  const extInfo = getAudioExtInfo(file.name);
  if (!extInfo) {
    return Response.json(
      { ok: false, error: "暂不支持此格式（支持 MP3 / FLAC / WAV / M4A / AAC / OGG / OPUS / AIFF）" },
      { status: 415 },
    );
  }

  const folderName = String(form.get("folderName") ?? "").trim() || "本地导入曲库";
  const albumHint = String(form.get("albumHint") ?? "").trim();
  const lrcText = String(form.get("lyrics") ?? "").trim() || null;

  const arrayBuf = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuf);

  // 保存到 data/uploads/music/
  const dir = path.join(UPLOADS_DIR, "music");
  fs.mkdirSync(dir, { recursive: true });
  const storedName = `${Date.now().toString(36)}-${randomBytes(4).toString("hex")}${extInfo.ext}`;
  const absPath = path.join(dir, storedName);
  fs.writeFileSync(absPath, bytes);

  const meta = parseAudioBufferMetadata(bytes, extInfo.ext, bytes.length);
  const fallback = parseAudioFilename(file.name);

  const folder = ensureUploadFolder(folderName);
  const id = randomUUID();
  const relPath = `uploads/music/${storedName}`;
  const title = (meta.title?.trim() || fallback.title).slice(0, 180);
  const artist = (meta.artist?.trim() || fallback.artist || "").slice(0, 120);
  const album = (meta.album?.trim() || albumHint || folder.name).slice(0, 140);
  const trackNo = meta.trackNo ?? fallback.trackNo;
  const coverPath = meta.cover ? persistCoverBytes(meta.cover.data, meta.cover.ext) : null;
  const lyrics = lrcText ?? meta.lyrics ?? null;
  const now = nowIso();

  getDb()
    .prepare(
      `INSERT INTO music_tracks(
        id, folder_id, title, artist, album, file_path, source_type, format, mime_type,
        duration, size_bytes, cover_path, dominant_color, palette, lyrics, favorite,
        play_count, last_played_at, track_no, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'upload', ?, ?, ?, ?, ?, NULL, '[]', ?, 0, 0, NULL, ?, ?, ?)`,
    )
    .run(
      id,
      folder.id,
      title,
      artist,
      album,
      relPath,
      extInfo.format,
      extInfo.mime,
      meta.duration ?? null,
      bytes.length,
      coverPath,
      lyrics,
      trackNo,
      now,
      now,
    );

  refreshFolderTrackCount(folder.id);
  revalidatePath("/", "layout");

  const row: MusicTrackRow = {
    id,
    folder_id: folder.id,
    title,
    artist,
    album,
    file_path: relPath,
    source_type: "upload",
    format: extInfo.format,
    mime_type: extInfo.mime,
    duration: meta.duration ?? null,
    size_bytes: bytes.length,
    cover_path: coverPath,
    dominant_color: null,
    palette: "[]",
    lyrics,
    favorite: 0,
    play_count: 0,
    last_played_at: null,
    track_no: trackNo,
    created_at: now,
    updated_at: now,
  };

  return Response.json({ ok: true, data: { track: row, folder } });
}
