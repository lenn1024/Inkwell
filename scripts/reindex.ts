import { rebuildAll, countIndexedPages } from "../src/lib/indexer";

rebuildAll();
const n = countIndexedPages();
console.log(`索引重建完成：${n} 个 Markdown 页面`);
