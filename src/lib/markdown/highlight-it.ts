import type { MarkdownIt, StateInline } from "markdown-it";

/**
 * markdown-it 内联插件：把 `==高亮==` 解析为
 * `<mark data-paper-highlight="true">高亮</mark>`，交给 Highlight mark 的 parseHTML。
 * 注册在 "text" 规则之前，与 wikilink-it 的 text 替换共存。
 */
export function highlightIt(md: MarkdownIt): void {
  function replaceHighlightInline(state: StateInline): boolean {
    const src = state.src.slice(state.pos, state.posMax);
    const m = /^==([^=\n]+)==/.exec(src);
    if (!m) return false;
    const text = m[1].trim();
    if (!text) return false;
    const token = state.push("html_inline", "", 0);
    token.content = `<mark data-paper-highlight="true">${escapeHtml(text)}</mark>`;
    state.pos += m[0].length;
    return true;
  }
  md.inline.ruler.before("text", "paper_highlight", replaceHighlightInline);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
