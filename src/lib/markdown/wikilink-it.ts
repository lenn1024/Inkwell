import type { MarkdownIt, StateInline } from "markdown-it";

/**
 * markdown-it 内联插件：把 `[[Target]]` / `[[Target|Alias]]` 解析为
 * `<span data-wikilink>…</span>`，交给 Wikilink 节点的 parseHTML。
 */
export function wikilinkIt(md: MarkdownIt): void {
  function replaceTextInline(state: StateInline): boolean {
    const src = state.src.slice(state.pos, state.posMax);
    // 原生形态：[[Target]] 或 [[Target|Alias]]
    const mNative = /^\[\[([^\[\]]+?)\]\]/.exec(src);
    if (mNative) {
      const full = mNative[0];
      const inner = mNative[1];
      const bar = inner.indexOf("|");
      const target = (bar === -1 ? inner : inner.slice(0, bar)).trim();
      const alias = bar === -1 ? null : inner.slice(bar + 1).trim();
      if (!target) return false;
      const token = state.push("html_inline", "", 0);
      const aliasAttr = alias ? ` data-alias="${escapeHtml(alias)}"` : "";
      token.content = `<span data-wikilink="${escapeHtml(target)}"${aliasAttr}>${escapeHtml(alias || target)}</span>`;
      state.pos += full.length;
      return true;
    }
    // 转义形态：\[\[Target\]\]
    if (src.startsWith("\\[")) {
      const m = /^\\\[\\\[(.+?)\\\]\\\]/.exec(src);
      if (m) {
        const target = m[1].trim();
        if (target) {
          const token = state.push("html_inline", "", 0);
          token.content = `<span data-wikilink="${escapeHtml(target)}">${escapeHtml(target)}</span>`;
          state.pos += m[0].length;
          return true;
        }
      }
    }
    return false;
  }
  md.inline.ruler.at("text", replaceTextInline);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
