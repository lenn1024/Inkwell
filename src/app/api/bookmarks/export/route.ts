import { listBookmarks } from "@/lib/bookmarks";
import { tagsFromString } from "@/lib/bookmarks-core";

/**
 * 收藏全部导出 JSON（§6.4 验收项）。
 * GET /api/bookmarks/export → bookmarks-export.json
 */
export async function GET() {
  const rows = listBookmarks();
  const payload = {
    exported_at: new Date().toISOString(),
    count: rows.length,
    bookmarks: rows.map((b) => ({
      id: b.id,
      url: b.url,
      title: b.title,
      description: b.description,
      favicon: b.favicon,
      status: b.status,
      tags: tagsFromString(b.tags),
      reading_notes: b.reading_notes,
      highlights: safeHighlights(b.highlights),
      created_at: b.created_at,
      updated_at: b.updated_at,
    })),
  };
  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": 'attachment; filename="bookmarks-export.json"',
      "cache-control": "no-store",
    },
  });
}

function safeHighlights(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
