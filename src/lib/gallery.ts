import { getDb } from "./db";
import type { GalleryImageRow } from "./gallery-core";

/**
 * 图片画廊查询层（SQLite 存储元信息，原图落盘 data/uploads/gallery/）。
 */

export type { GalleryImageRow, GalleryOrientation } from "./gallery-core";

export function listGalleryImages(): GalleryImageRow[] {
  return getDb()
    .prepare(
      `SELECT id, title, file_path, source_url, mime_type, width, height, size_bytes,
              dominant_color, palette, tags, notes, favorite, created_at, updated_at
       FROM gallery_images
       ORDER BY created_at DESC`,
    )
    .all() as GalleryImageRow[];
}

export function getGalleryImageById(id: string): GalleryImageRow | undefined {
  return getDb()
    .prepare(
      `SELECT id, title, file_path, source_url, mime_type, width, height, size_bytes,
              dominant_color, palette, tags, notes, favorite, created_at, updated_at
       FROM gallery_images WHERE id = ?`,
    )
    .get(id) as GalleryImageRow | undefined;
}
