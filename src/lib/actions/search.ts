"use server";

import { searchAll, type SearchHit } from "@/lib/search";

/** 面板 / 搜索页共用的查询入口（server action，客户端去抖后调用） */
export async function searchContent(query: string): Promise<SearchHit[]> {
  const q = typeof query === "string" ? query : "";
  return searchAll(q.slice(0, 64));
}
