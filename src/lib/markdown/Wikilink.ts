import type { Node } from "@tiptap/core";
import { mergeAttributes, Node as TiptapNode } from "@tiptap/core";
import type { MarkdownIt } from "markdown-it";
import { wikilinkIt } from "./wikilink-it";

/**
 * Wikilink 内联节点：`[[Target]]` 或 `[[Target|显示别名]]`
 * 序列化由 tiptap-markdown 的 markdown spec 处理（见 addStorage）。
 */
export interface WikilinkOptions {
  HTMLAttributes: Record<string, unknown>;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    wikiLink: {
      insertWikilink: (target: string, alias?: string) => ReturnType;
    };
  }
}

export const WikiLink = TiptapNode.create<WikilinkOptions>({
  name: "wikiLink",

  group: "inline",
  inline: true,
  atom: true,

  addOptions() {
    return { HTMLAttributes: {} };
  },

  addAttributes() {
    return {
      target: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("data-wikilink") || "",
      },
      alias: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("data-alias") || "",
      },
    };
  },

  parseHTML() {
    return [{ tag: `span[data-wikilink]` }];
  },

  renderHTML({ HTMLAttributes, node }) {
    const target = node.attrs.target as string | null;
    const alias = node.attrs.alias as string | null;
    return [
      "span",
      mergeAttributes(this.options.HTMLAttributes, {
        "data-wikilink": target ?? "",
        "data-alias": alias ?? "",
        class: "wikilink",
        "data-resolved": "pending",
      }),
      alias || target || "",
    ];
  },

  addCommands() {
    return {
      insertWikilink:
        (target: string, alias?: string) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: { target, alias: alias ?? null } }),
    };
  },

  addStorage() {
    return {
      /** tiptap-markdown 序列化 + 解析 spec */
      markdown: {
        // 注意必须用 state.write（原样输出）：state.text 会把 [ ] 转义成 \[ \]，
        // 保存回写时把 [[链接]] 破坏成 \[\[链接\]\]（已踩坑）。
        serialize(state: { write: (s: string) => void }, node: { attrs: { target: string | null; alias: string | null } }) {
          const { target, alias } = node.attrs;
          if (alias && alias !== target) {
            state.write(`[[${target}|${alias}]]`);
          } else {
            state.write(`[[${target}]]`);
          }
        },
        parse: {
          setup(md: MarkdownIt) {
            md.use(wikilinkIt);
          },
          updateDOM() {
            // no-op：节点由 parseHTML 的 span[data-wikilink] 规则生成
          },
        },
      },
    };
  },
});

// 供 markdown-it 插件创建的临时 HTML 节点转 PM 节点（parseHTML tag 匹配 span[data-wikilink]）
export function wikilinkHTML(target: string, alias: string | null): string {
  const aliasAttr = alias ? ` alias="${alias}"` : "";
  return `<span data-wikilink="${target}"${aliasAttr} data-alias="${alias ?? ""}">${alias || target}</span>`;
}
