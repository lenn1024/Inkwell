import { markInputRule } from "@tiptap/core";
import { Underline } from "@tiptap/extension-underline";
import type { MarkdownIt } from "markdown-it";
import { underlineIt } from "./underline-it";

/**
 * ++下划线++ mark：
 * - 输入：markInputRule 让用户键入 `++文本++` 即时上下划线（保留原生 <u>…</u> 输入规则）
 * - 解析：markdown-it 插件把 `++x++` 转 <u>，由 parseHTML 接住
 * - 序列化：tiptap-markdown mark spec { open: "++", close: "++" }
 * 说明：原生 @tiptap/extension-underline 无 markdown 持久化（存盘即丢、
 * Markdown.configure({ html:false }) 下 <u> 源文本也被转义），本扩展补齐
 * storage，语法语义与 ==高亮==（Highlight.ts）对齐。
 */
const UNDERLINE_INPUT_RE = /\+\+([^+]+)\+\+$/;

export const PaperUnderline = Underline.extend({
  addInputRules() {
    return [
      ...(this.parent?.() ?? []),
      markInputRule({
        find: UNDERLINE_INPUT_RE,
        type: this.type,
      }),
    ];
  },

  addStorage() {
    return {
      markdown: {
        serialize: {
          open: "++",
          close: "++",
          mixable: true,
          expelEnclosingWhitespace: true,
        } as {
          open: string;
          close: string;
          mixable: boolean;
          expelEnclosingWhitespace: boolean;
        },
        parse: {
          setup(md: MarkdownIt) {
            md.use(underlineIt);
          },
          updateDOM() {
            // no-op：节点由 Underline mark 的 parseHTML（tag "u"）规则生成
          },
        },
      },
    };
  },
});
