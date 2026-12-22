// Node 复现 + 仪器化: tiptap-markdown 0.9.0 子类与 PM 1.14.2 inline 缓冲的组合 bug。
// 机制假说: markString 里 this.out.length 快照在 PM 1.14.2 下被 inlineContext.text 缓冲冻结。
// 现在验证 PATCH 后行为: 子类的 trimInline splice 已禁用, PM 原生 processInline(expel) 接管空格排挤。
import { Schema } from "../node_modules/.pnpm/prosemirror-model@1.25.13/node_modules/prosemirror-model/dist/index.js";
import { MarkdownSerializer, MarkdownSerializerState } from "../node_modules/prosemirror-markdown/dist/index.js";

// ---- 复制 tiptap-markdown 的子类（dist 117-167 行）+ 加日志 ----
function trimStart(text, delim, from, to) {
  let pos = from, offset = to;
  while (pos < offset && text[pos] === delim[0]) { pos += delim.length; offset -= delim.length; }
  return { text, from: pos, to: offset };
}
function trimEnd(text, delim, from, to) {
  let pos = to, offset = from;
  while (pos - delim.length >= offset && text[pos - delim.length] === delim[0]) { pos -= delim.length; }
  return { text, from: offset, to: pos };
}
function trimInline(text, delim, from, to) {
  let state = { text, from, to };
  state = trimStart(state.text, delim, state.from, state.to);
  state = trimEnd(state.text, delim, state.from, state.to);
  if (state.to - state.from < delim.length + 1) {
    state.text = state.text.substring(0, state.from) + state.text.substring(state.to + delim.length);
  }
  return state.text;
}

const LOG = process.env.LOG ?? "1";
const log = (...a) => { if (LOG === "1") console.log(...a); };

class TMState extends MarkdownSerializerState {
  constructor(nodes, marks, options) {
    super(nodes, marks, options ?? {});
    this.inTable = false;
    this.inlines = [];
  }
  render(node, parent, index) {
    super.render(node, parent, index);
    const top = this.inlines[this.inlines.length - 1];
    if (top?.start && top?.end) {
      const { delimiter, start, end } = this.normalizeInline(top);
      // PATCHED (mirrors pnpm patch): disable the broken trimInline splice
      // this.out = trimInline(this.out, delimiter, start, end);
      this.inlines.pop();
    }
  }
  markString(mark, open, parent, index) {
    const info = this.marks[mark.type.name];
    if (info.expelEnclosingWhitespace) {
      log(`    [markStr] ${mark.type.name} open=${open} outLen=${this.out.length} inlineTextLen=${this.inlineContext ? this.inlineContext.text.length : "no-ctx"}`);
      if (open) {
        this.inlines.push({ start: this.out.length, delimiter: info.open });
      } else {
        const top = this.inlines.pop();
        this.inlines.push({ ...top, end: this.out.length });
      }
    }
    return super.markString(mark, open, parent, index);
  }
  normalizeInline(inline) {
    let { start, end } = inline;
    while (this.out.charAt(start).match(/\s/)) start++;
    return { ...inline, start };
  }
}

function makeSchema(docContent) {
  return new Schema({
    nodes: {
      doc: { content: docContent },
      paragraph: { content: "text*", toDOM: () => ["p", 0] },
      heading: { content: "text*", attrs: { level: { default: 2 } }, toDOM: (n) => ["h" + n.attrs.level, 0] },
      text: {},
    },
    marks: {
      link: { toDOM: () => ["a", 0] },
      bold: { toDOM: () => ["strong", 0] },
      code: { toDOM: () => ["code", 0] },
      italic: { toDOM: () => ["em", 0] },
      strike: { toDOM: () => ["s", 0] },
      underline: { toDOM: () => ["u", 0] },
      paperHighlight: { toDOM: () => ["mark", 0] },
    },
  });
}

const ser = new MarkdownSerializer(
  {
    text(state, node) { state.text(node.text); },
    paragraph(state, node) { state.renderInline(node); state.closeBlock(node); },
    heading(state, node) {
      state.write(state.repeat("#", node.attrs.level) + " ");
      state.renderInline(node, false);
      state.closeBlock(node);
    },
  },
  {
    bold: { open: "**", close: "**", mixable: true, expelEnclosingWhitespace: true },
    paperHighlight: { open: "==", close: "==", mixable: true, expelEnclosingWhitespace: true },
  }
);

function run(label, nodes) {
  const schema = nodes[0].type.schema;
  const doc = schema.node("doc", null, nodes);
  console.log(`\n=== ${label} ===`);
  const s = new TMState(ser.nodes, ser.marks, { hardBreakNodeName: "hardBreak" });
  s.renderContent(doc.content);
  console.log(`  RESULT: ${JSON.stringify(s.out)}`);
  console.log(`  inlines-left: ${JSON.stringify(s.inlines)}`);
  return s.out;
}

const s1 = makeSchema("paragraph+");
const s2 = makeSchema("heading+");
const s3 = makeSchema("paragraph heading");
const s4 = makeSchema("heading paragraph");

const bold = s1.marks.bold.create();
const hl = s1.marks.paperHighlight.create();
const B = (schema, marks, text) => schema.node("paragraph", null, [schema.text(text, marks)]);
const H = (schema, marks, text) => schema.node("heading", { level: 2 }, [schema.text(text, marks)]);

// 场景矩阵
run("P: bold+hl (单块)", [B(s1, [bold, hl], "AAA BBB CCC")]);
run("H: bold+hl (单块)", [H(s2, [bold, hl], "AAA BBB CCC")]);
run("H: hl only", [H(s2, [hl], "X")]);
run("H: bold only", [H(s2, [bold], "X")]);
run("P after H (heading-first)", [H(s4, [bold, hl], "AAA BBB CCC"), B(s4, [bold, hl], "AAA BBB CCC")]);
run("H after P (paragraph-first)", [B(s3, [bold, hl], "AAA BBB CCC"), H(s3, [bold, hl], "AAA BBB CCC")]);
// 空格排挤场景 (expel 的本意): mark 贴着空格
run("P: bold 包裹前后空格", [B(s1, [bold], "  spaced  ")]);
run("H: bold 包裹前后空格", [H(s2, [bold], "  spaced  ")]);
