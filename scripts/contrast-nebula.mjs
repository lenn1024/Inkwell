// WCAG 对比度计算: 为暖黄琥珀星云主题选值
function lum(hex) {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const f = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function ratio(a, b) {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}
const R = (a, b) => `${ratio(a, b).toFixed(2)}  ${a} on ${b}`;

// ---- 候选壳阶（暖棕 umber） ----
const canvas = "#12100b", surface = "#1a1712", surface2 = "#211d16", surface3 = "#26211a", surface4 = "#2c261e";

console.log("== 壳阶亮度 ==");
for (const c of [canvas, surface, surface2, surface3, surface4, "#362e21", "#4a4030", "#584c39"]) console.log(c, lum(c).toFixed(4));

console.log("\n== accent（白字 ≥4.5:1）==");
for (const a of ["#a16207", "#b45309", "#b8860b", "#9c6b00", "#8a6100", "#b1730a", "#b5820f", "#a96f00", "#b07700", "#aa6a00", "#a06207", "#9a6400", "#b57d0d"]) {
  console.log(`white on ${a}: ${ratio("#ffffff", a).toFixed(2)}   ${a} on canvas(文本): ${ratio(a, canvas).toFixed(2)}`);
}

console.log("\n== ink 阶（surface 上 ≥4.5:1 为 subtle 红线）==");
for (const ink of ["#faf7ef", "#e8e0d0", "#bdb098", "#b3a78f", "#af9f85", "#ab9d84", "#a89a82", "#82765e", "#7a6e56"]) {
  console.log(`${ink}  on surface ${ratio(ink, surface).toFixed(2)}  on surface2 ${ratio(ink, surface2).toFixed(2)}`);
}

console.log("\n== 纸面 accent（paper-bg #faf9f5 上，链接文本 ≥4.5:1）==");
for (const a of ["#8a6100", "#946200", "#976a00", "#a16207", "#8f5f00", "#9a6900"]) {
  console.log(`${a} on #faf9f5: ${ratio(a, "#faf9f5").toFixed(2)}`);
}

console.log("\n== 状态色在新壳上（现有值沿用检查）==");
for (const [n, c] of [["success #33b25a", "#33b25a"], ["warning #eda54d", "#eda54d"], ["error #ee5d5d", "#ee5d5d"]]) {
  console.log(`${n} on surface: ${ratio(c, surface).toFixed(2)}`);
}

console.log("\n== hover（白字 ≥4.5:1，比 accent 亮）==");
for (const a of ["#b1730a", "#b5820f", "#b7801a", "#bc8a1f", "#c08a00", "#ad6f05"]) {
  console.log(`white on ${a}: ${ratio("#ffffff", a).toFixed(2)}`);
}
