# LianMarkup

受到 `markdown` 格式的启发, 决定做一个自己写起来舒服的东西

**LianMarkup** 二进制文件以 `.ly` 或 `.lian` 为后缀

---

## 要做什么?

我希望这个语法格式最先用到我的Blog页面中, 也就是这个项目:

1) [YukiLog](https://github.com/Yueosa/YukiLog)

所以一定要先支持渲染为 HTML + CSS + JS 的格式

* `HTML`: 负责将文本解析为容器对象
* `CSS`: 负责给标记语法画样式
* `JS`: 负责处理一些复杂的显示逻辑

产物可以被 V8 引擎渲染, 理论上可以嵌入任何网页中显示

于是我开始思考这两个问题:

1) 是不是应该先定义几个语法和规范?
2) 是不是应该先思考一下解析器怎么写?

---

## 部署模式

我决定给这个项目写一个前端, 并且部署到自己的网站上去

前端的作用就是查看 `.ly` 语法示例, 并且提供一个编辑器和实时渲染功能

* [ly editor](https://ly.yeastar.xin)

编辑器在浏览器内通过 WebAssembly 调用本仓库的 Rust 解析器。语法示例直接读取 `examples/first-post.ly`。

本地开发需要 Node.js 22+、npm 和 Rust 工具链：

```sh
rustup target add wasm32-unknown-unknown
npm --prefix web ci
npm --prefix web run dev
```

服务器需要 Node.js 22+、npm、Rust（通过 rustup 安装）、sudo、Nginx、Certbot 和 rsync。脚本使用 Debian/Ubuntu 的 Nginx 站点目录布局。首次部署前把域名指向服务器，开放 80 和 443 端口，并启用系统提供的 Certbot 自动续期任务。

首次部署：

```sh
git clone https://github.com/Yueosa/LianMarkup.git
cd LianMarkup
bash deploy.sh
```

后续更新，在同一个 checkout 中运行：

```sh
git pull --ff-only
bash deploy.sh
```

脚本会从当前 checkout 安装锁定的前端依赖并构建 WASM 和静态站点。随后通过 sudo 发布，询问站点域名和确认；首次签发时另询问 Certbot 邮箱。已有证书会在更新时复用。如果在另一台机器构建，也可以执行 `sudo bash deploy.sh --dist /path/to/dist` 发布现有产物。

---

## 文档地图

* [如何读取文本流.md](./docs/如何读取文本流.md) —— 字节流解析思路 (为什么)
* [语法规范.md](./docs/语法规范.md) —— 完整语法定义 (是什么)
* [语法速查.md](./docs/语法速查.md) —— 一页速查 (怎么写)
* [产物契约.md](./docs/产物契约.md) —— 与 YukiLog 的接口 (怎么对接)
* [解析器架构.md](./docs/解析器架构.md) —— 实现层面的设计 (怎么实现的)
* [设计决定.md](./docs/设计决定.md) —— 关键取舍的记录 (当时怎么想的)

