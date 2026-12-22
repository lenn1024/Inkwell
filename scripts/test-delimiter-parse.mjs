// 沙箱测试: delimiter-mark-it 的 ==/++ 嵌套解析（markdown-it 层，不经 PM）
// 运行: node scripts/test-delimiter-parse.mjs
import { createRequire } from "node:module";
const require2 = createRequire(import.meta.url);
const markdownit = require2("markdown-it");

const md = markdownit({ html: false, linkify: false, breaks: false });

// 从源码内联工厂（TS 源无法直接 import 进 mjs，复制编译后的等价逻辑）
// —— 直接 import TS 不行，改用 require 路径绕道: 用 esbuild-free 手动编译？不，
// 简单起见: 这里直接 inline 复制 delimiterMarkIt 的核心（与 src 完全一致的字面逻辑）。

function delimiterMarkIt(md, opts) {
  const { name, marker, markup, tag, attrs } = opts;
  const ch = String.fromCharCode(marker);

  function tokenize(state, silent) {
    const start = state.pos;
    if (silent) return false;
    if (state.src.charCodeAt(start) !== marker) return false;
    const scanned = state.scanDelims(state.pos, true);
    let len = scanned.length;
    if (len < 2) return false;
    let token;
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
        length: 0,
        token: state.tokens.length - 1,
        end: -1,
        open: scanned.can_open,
        close: scanned.can_close,
      });
    }
    state.pos += scanned.length;
    return true;
  }

  function convertPairs(state, delimiters) {
    const loneMarkers = [];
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
    while (loneMarkers.length) {
      const i = loneMarkers.pop();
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

  function postProcess(state) {
    const tokensMeta = state.tokens_meta;
    const max = tokensMeta.length;
    convertPairs(state, state.delimiters);
    for (let curr = 0; curr < max; curr++) {
      const meta = tokensMeta[curr];
      if (meta && meta.delimiters) {
        convertPairs(state, meta.delimiters);
      }
    }
  }

  md.inline.ruler.before("text", name, tokenize);
  md.inline.ruler2.before("fragments_join", name, postProcess);
}

delimiterMarkIt(md, {
  name: "paper_highlight",
  marker: 0x3d,
  markup: "==",
  tag: "mark",
  attrs: [["data-paper-highlight", "true"]],
});
delimiterMarkIt(md, {
  name: "paper_underline",
  marker: 0x2b,
  markup: "++",
  tag: "u",
});

const cases = [
  "## **==AAA BBB CCC==**",
  "## **++AAA BBB CCC++**",
  "## **++==AAA BBB CCC==++**",
  "**++u in bold++**",
  "**==hl in bold==**",
  "==**b**==",
  "++==hl==++",
  "==++u++==",
  "plain ++under++ text",
  "==high==",
  "a == b == c",
  "C++ and C++",
  "x==y z==w",
  "====",
  "===x===",
  "not paired == at all",
];

let pass = 0;
let fail = 0;
for (const src of cases) {
  const out = md.render(src);
  console.log(JSON.stringify(src), "→", JSON.stringify(out));
}

// 断言核心嵌套组
const expect = [
  ["==**b**==", "<p><mark data-paper-highlight=\"true\"><strong>b</strong></mark></p>"],
  ["++==hl==++", "<p><u><mark data-paper-highlight=\"true\">hl</mark></u></p>"],
  ["==++u++==", "<p><mark data-paper-highlight=\"true\"><u>u</u></mark></p>"],
  ["**==hl in bold==**", "<p><strong><mark data-paper-highlight=\"true\">hl in bold</mark></strong></p>"],
  ["**++u in bold++**", "<p><strong><u>u in bold</u></strong></p>"],
  ["plain ++under++ text", "<p>plain <u>under</u> text</p>"],
];
for (const [src, want] of expect) {
  const got = md.render(src);
  if (got.trim() === want.trim()) {
    pass++;
    console.log("PASS", JSON.stringify(src));
  } else {
    fail++;
    console.log("FAIL", JSON.stringify(src), "want", JSON.stringify(want), "got", JSON.stringify(got));
  }
}
console.log(`\n${pass}/${expect.length} assertions passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
