import type { MarkdownIt, StateInline, Token } from "markdown-it";

/**
 * markdown-it 强调式分隔符 mark 工厂（架构抄自 markdown-it 内置 ~~删除线~~ 规则）。
 *
 * 与「整个 span 吞成一个 html_inline」的朴素写法不同，分隔符配对
 * （ruler2 balance_pairs 阶段配对 open/close）天然支持嵌套：
 * `**++==X==++**` 里加粗/下划线/高亮互不吞并，因为 `*`/`+`/`=`
 * 都是 text 规则的终止符，内层内容会完整流过整条规则链。
 * 未配对的定界符保持字面文本（与 `**`、`~~` 语义一致）。
 */

interface Delimiter {
  marker: number;
  length?: number;
  token: number;
  end: number;
  open: boolean;
  close: boolean;
}

export interface DelimiterMarkOptions {
  /** 规则名 + token type 前缀，如 "paper_highlight" */
  name: string;
  /** 定界符字符码，如 0x3D（=）、0x2B（+） */
  marker: number;
  /** 定界符字面，如 "=="、"++"（用于 token.markup） */
  markup: string;
  /** 渲染标签，如 "mark"、"u"（token.tag，渲染器默认输出 <tag>…</tag>） */
  tag: string;
  /** open token 的附加属性（renderToken 会原样输出） */
  attrs?: [string, string][];
}

export function delimiterMarkIt(md: MarkdownIt, opts: DelimiterMarkOptions): void {
  const { name, marker, markup, tag, attrs } = opts;
  const ch = String.fromCharCode(marker);

  // 把每个定界符作为独立 text token 推入，并登记进 delimiter 列表
  function tokenize(state: StateInline, silent?: boolean): boolean {
    const start = state.pos;

    if (silent) return false;
    if (state.src.charCodeAt(start) !== marker) return false;

    const scanned = state.scanDelims(state.pos, true);
    let len = scanned.length;

    if (len < 2) return false;

    let token: Token;

    // 奇数个字符：拆出单个字面字符（如 `~~~` → `~` + `~~`）
    if (len % 2) {
      token = state.push("text", "", 0);
      token.content = ch;
      len--;
    }

    for (let i = 0; i < len; i += 2) {
      token = state.push("text", "", 0);
      token.content = ch + ch;

      state.delimiters.push({
        marker,
        length: 0, // 关闭 emphasis 的「3 的倍数」长度检查
        token: state.tokens.length - 1,
        end: -1,
        open: scanned.can_open,
        close: scanned.can_close,
      } satisfies Delimiter);
    }

    state.pos += scanned.length;

    return true;
  }

  // 遍历 delimiter 列表，把配对成功的 text token 改写成 open/close 标签 token
  function convertPairs(state: StateInline, delimiters: Delimiter[]): void {
    const loneMarkers: number[] = [];
    const max = delimiters.length;

    for (let i = 0; i < max; i++) {
      const startDelim = delimiters[i];

      if (startDelim.marker !== marker) continue;
      if (startDelim.end === -1) continue;

      const endDelim = delimiters[startDelim.end];

      let token = state.tokens[startDelim.token];
      token.type = `${name}_open`;
      token.tag = tag;
      token.nesting = 1;
      token.markup = markup;
      token.content = "";
      if (attrs) token.attrs = attrs.map((a) => [a[0], a[1]]);

      token = state.tokens[endDelim.token];
      token.type = `${name}_close`;
      token.tag = tag;
      token.nesting = -1;
      token.markup = markup;
      token.content = "";

      const prev = state.tokens[endDelim.token - 1];
      if (prev && prev.type === "text" && prev.content === ch) {
        loneMarkers.push(endDelim.token - 1);
      }
    }

    // 奇数残留字符（`~~~~~` → `~` + `~~` + `~~`）挪到后续 close 标签之后
    while (loneMarkers.length) {
      const i = loneMarkers.pop() as number;
      let j = i + 1;

      while (j < state.tokens.length && state.tokens[j].type === `${name}_close`) {
        j++;
      }

      j--;

      if (i !== j) {
        const t = state.tokens[j];
        state.tokens[j] = state.tokens[i];
        state.tokens[i] = t;
      }
    }
  }

  // ruler2 阶段：先处理顶层 delimiters，再处理每个 inline token 自带的
  function postProcess(state: StateInline): void {
    const tokensMeta = state.tokens_meta;
    const max = tokensMeta.length;

    convertPairs(state, state.delimiters);

    for (let curr = 0; curr < max; curr++) {
      const meta = tokensMeta[curr] as { delimiters?: Delimiter[] } | null;
      if (meta && meta.delimiters) {
        convertPairs(state, meta.delimiters);
      }
    }
  }

  md.inline.ruler.before("text", name, tokenize);
  md.inline.ruler2.before("fragments_join", name, postProcess);
}
