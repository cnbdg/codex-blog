import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const source = await readFile(new URL("../forum.js", import.meta.url), "utf8");

// forum.js is an IIFE that needs a live document to boot, so the teaser rule is
// extracted through the same export path the runtime uses.
const exported = {};
const context = {
  window: exported,
  document: {
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}
  },
  localStorage: { getItem: () => null, setItem() {} },
  location: { href: "https://cnbdg.co/", origin: "https://cnbdg.co" },
  navigator: { language: "zh-CN" },
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  setTimeout,
  clearTimeout,
  console
};
try {
  runInNewContext(source, context);
} catch {
  // Booting the feed against a stub document can throw; the export is assigned
  // before any of that work runs, so the helper is still available.
}
const excerptOf = exported.forumThreadExcerpt;
assert.equal(typeof excerptOf, "function", "forum.js must export forumThreadExcerpt");

const storage = "https://kwewqbkyrsvvwywhzguy.supabase.co/storage/v1/object/public/communitymedia/c479cadcad9745b8b10fac0d999764fb/1795944404050.png";

// Every case is a shape that actually reached production.
const cases = [
  {
    name: "image upload keeps only the prose",
    input: `百合牛福。！\n\n![社区图片](${storage})`,
    expected: "百合牛福。！"
  },
  {
    name: "image-only post leaves an empty teaser",
    input: `![社区图片](${storage})`,
    expected: ""
  },
  {
    name: "video upload drops its URL",
    input: `看这个\n\n@[视频](${storage})`,
    expected: "看这个"
  },
  {
    name: "titled image is still removed",
    input: `配图\n\n![社区图片](${storage} "标题")`,
    expected: "配图"
  },
  {
    name: "inline link degrades to its text",
    input: "参考 [文档](https://example.com/a) 即可",
    expected: "参考 文档 即可"
  },
  {
    name: "bare URL is not shown raw",
    input: "地址是 https://example.com/very/long/path 谢谢",
    expected: "地址是 谢谢"
  },
  {
    name: "markdown emphasis is stripped",
    input: "**重点** 和 `代码` 与 # 标签",
    expected: "重点 和 代码 与 标签"
  },
  {
    name: "newlines collapse to one line",
    input: "第一行\n\n\n第二行",
    expected: "第一行 第二行"
  }
];

const failures = [];
for (const { name, input, expected } of cases) {
  const actual = excerptOf(input);
  if (actual !== expected) failures.push({ name, expected, actual });
}

// Regression guard: no storage URL may survive in any shipped teaser.
assert.ok(
  !/https?:\/\//.test(excerptOf(`图 ![社区图片](${storage}) 尾`)),
  "storage URLs must never reach a feed card"
);

if (failures.length) {
  console.error("FAIL forum excerpts:");
  failures.forEach(({ name, expected, actual }) => {
    console.error(`  - ${name}\n    expected: ${JSON.stringify(expected)}\n    actual:   ${JSON.stringify(actual)}`);
  });
  process.exit(1);
}

console.log(`PASS forum excerpts: ${cases.length} shapes, no storage URLs in teasers.`);
