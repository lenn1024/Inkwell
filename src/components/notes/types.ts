/** 笔记编辑页的数据形态（从磁盘 frontmatter + 索引行组装） */
export interface PageData {
  id: string;
  path: string;
  title: string;
  aliases: string[];
  tags: string[];
  body: string;
  createdAt: string;
  updatedAt: string;
  wordCount: number;
}

/** wikilink 补全候选项：现有页面 + 创建新页 */
export interface PageRef {
  id: string;
  title: string;
  path: string;
}
