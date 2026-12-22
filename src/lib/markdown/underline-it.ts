import type { MarkdownIt } from "markdown-it";
import { delimiterMarkIt } from "./delimiter-mark-it";

/**
 * markdown-it 内联插件：`++下划线++` → <u>…</u>
 *
 * 分隔符配对实现（与内置 ~~删除线~~ 同架构），`++下划线++` 与 `**加粗**`、
 * `==高亮==` 可任意嵌套；未配对的 `++` 保持字面文本。
 */
export function underlineIt(md: MarkdownIt): void {
  delimiterMarkIt(md, {
    name: "paper_underline",
    marker: 0x2b, // '+'
    markup: "++",
    tag: "u",
  });
}
