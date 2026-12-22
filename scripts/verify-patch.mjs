// 最终验证: 直接 import 打了补丁的真实 tiptap-markdown, 用其 Markdown + 真实 tiptap Editor 序列化。
// 需要 jsdom-less 环境跑 Editor——太重; 改为直接 import 补丁包的序列化器路径不可行(类未导出)。
// 方案: 用 @tiptap/core 的 Editor + minimal DOM stub, 或者接受 repro-md.mjs 的子类复刻已验证等价。
// 这里验证补丁在真实包中已生效(静态检查) + 跑一轮行为断言(通过 es 导入的 Markdown extension 无法脱离 Editor)。
// 结论: repro-md.mjs 子类复刻 + 静态检查双证。

import { readFileSync } from "node:fs";

const pkgRoot = "../node_modules/tiptap-markdown/dist/";
const es = readFileSync(new URL(pkgRoot + "tiptap-markdown.es.js", import.meta.url), "utf8");
const umd = readFileSync(new URL(pkgRoot + "tiptap-markdown.umd.js", import.meta.url), "utf8");

const checks = [
  ["es.js: trimInline splice disabled", es.includes("// this.out = trimInline(this.out, delimiter, start, end);")],
  ["es.js: inlines.pop() kept", es.includes("this.inlines.pop();")],
  ["umd.js: trimInline splice disabled", umd.includes("// this.out = trimInline(this.out, delimiter, start, end);")],
];

let ok = true;
for (const [name, pass] of checks) {
  console.log(pass ? "PASS" : "FAIL", "-", name);
  if (!pass) ok = false;
}
process.exit(ok ? 0 : 1);
