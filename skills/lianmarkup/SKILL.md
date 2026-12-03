---
name: lianmarkup
description: 编写、编辑、转换、检查和渲染 LianMarkup（.ly/.lian）文档，包括 YukiLog 正文。用随技能提供的语法、样文和 Rust 解析器验证。普通 Markdown 文档保留原格式。
---

# LianMarkup

LianMarkup 是 YukiLog 使用的标记语言。用下面的最小文档开始。标题标记后留一个半角空格，段落之间留空行，旁注跟在它解释的词句后面。

~~~ly
@toc depth=2

# 实验记录

## 观察结果 {#results}

第二次测量更稳定[^两次测量使用同一套仪器]。

- 记录温度
    - 附上测量时间
- [返回观察结果](#results)
~~~

## 写作和转换

1. 确认交付的是 `.ly` / `.lian` 文件还是 YukiLog 后台正文。编辑文件时保留已有的 YAML front matter，按任务更新元数据。交付后台正文时从正文开始。
2. 用 [语法参考](references/syntax.md) 确认目标写法。转换时保留事实、段落关系、链接和媒体描述，逐项转换旁注、提示框、表格等结构。
3. 需要观察整篇文章的写法时读 [first-post.ly](references/first-post.ly)。遇到表格列数、容器边界、旁注编号或行内样式冲突时，读 [combinations.ly](references/combinations.ly) 中对应的小节。
4. 写完后渲染实际交付的正文，检查生成的 HTML、目录和旁注。对编辑任务尤其要检查改动处后面的内容是否仍在预期的块内。

## 验证与资料

在 [LianMarkup 源仓库](https://github.com/Yueosa/LianMarkup) 根目录运行，参数用文章的实际路径。若已有 checkout，优先用目标项目所对应的版本。只读 checkout 可将 `CARGO_TARGET_DIR` 指向可写的临时目录。

```sh
cargo run --offline --example render -- /absolute/path/to/article.ly
```

- **HTML** 检查定界符有没有意外显示为字面文本、表格列数、容器边界和媒体类型。未闭合的围栏可能吞到文件末尾，解析器仍会成功退出。
- **TOC** 检查顶层标题的层级、标题 ID 和跳转目标。
- **NOTES** 检查旁注内容、引用和嵌套编号。
- **浏览器** 用 [LianMarkup Editor](https://ly.yeastar.xin) 或目标站点预览公式、Mermaid、diff、灯箱、卡片和 CSS 特效。Rust 示例输出的是 HTML 片段及元数据。

只有技能目录时，可以离线阅读随附资料。有网络时可打开编辑器，或取得源仓库后运行解析器。离线构建缺少依赖时，说明具体缺项和实际验证范围。

[博客版教程](https://blog.yeastar.xin/articles/hello-lianmarkup) 可以预览整篇文章。页面正文读取不到时可试 [SSR 版本](https://blog.yeastar.xin/articles/hello-lianmarkup?ssr=1)，也可直接使用随技能分发的样文。遇到版本差异或语法歧义，查目标版本的 `tests/syntax.rs`、`src/block.rs` 和 `src/inline.rs`。

维护技能时，从仓库根目录同步样文：

```sh
cp examples/first-post.ly skills/lianmarkup/references/first-post.ly
```
