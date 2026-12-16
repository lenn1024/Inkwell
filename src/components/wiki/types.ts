export interface WikiPageData {
  id: string;
  path: string;
  title: string;
  aliases: string[];
  tags: string[];
  body: string;
  updatedAt: string;
  wordCount: number;
}

export interface BacklinkItem {
  id: string;
  title: string;
  path: string;
  snippet: string;
}

/** wikilink 补全候选项：现有页面 + 创建新页 */
export interface PageRef {
  id: string;
  title: string;
  path: string;
}
