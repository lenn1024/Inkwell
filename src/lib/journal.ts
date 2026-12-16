import { newPageFile, readPageFile, writePageFile, type PageFile } from "./content";
import { getPageByPath, indexPage } from "./indexer";
import { journalRelPath, journalTitle, isValidDateStr } from "./dates";

/** 模板缺失时的兜底骨架（templates/daily.md 可由用户自行编辑） */
const DEFAULT_DAILY_BODY = `## 今日待办\n\n- [ ] \n\n## 记录\n\n\n## 感想\n\n`;

/**
 * 打开日记：不存在则按模板创建（幂等——同一天永远只有一篇）。
 * 文件路径 journal/<年>/<年-月-日>.md 即唯一性保证。
 */
export function getOrCreateJournalPage(date: string): PageFile | null {
  if (!isValidDateStr(date)) return null;
  const relPath = journalRelPath(date);

  const existing = getPageByPath(relPath);
  if (existing) {
    const disk = readPageFile(relPath);
    if (disk) return disk;
    // 索引有行但文件被外部删了：往下走重建
  }

  const tpl = readPageFile("templates/daily.md");
  const body = tpl?.body && tpl.body.trim().length > 0 ? tpl.body : DEFAULT_DAILY_BODY;

  const file = newPageFile({
    title: journalTitle(date),
    type: "journal",
    relPath,
    body,
  });
  writePageFile(file);
  indexPage(relPath);
  return file;
}
