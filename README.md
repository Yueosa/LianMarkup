# LianMarkup

LianMarkup 是 YukiLog 使用的纯文本标记语言

Rust 解析器把 `.ly` 和 `.lian` 转为 HTML, 目录和旁注

打开 [LianMarkup Editor](https://ly.yeastar.xin) 可以试写并查看语法示例

## 编辑器与部署

编辑器在浏览器内通过 WebAssembly 调用本仓库的 Rust 解析器

本地开发需要 Node.js 22+, npm 和 Rust 工具链:

```sh
rustup target add wasm32-unknown-unknown
npm --prefix web ci
npm --prefix web run dev
```

服务器需要 Node.js 22+, npm, Rust (通过 rustup 安装), sudo, Nginx, Certbot 和 rsync. 脚本使用 Debian/Ubuntu 的 Nginx 站点目录布局. 首次部署前把域名指向服务器, 开放 80 和 443 端口, 并启用系统提供的 Certbot 自动续期任务.

首次部署:

```sh
git clone https://github.com/Yueosa/LianMarkup.git
cd LianMarkup
bash deploy.sh
```

后续更新, 在同一个 checkout 中运行:

```sh
git pull --ff-only
bash deploy.sh
```

脚本会从当前 checkout 安装锁定的前端依赖并构建 WASM 和静态站点

随后通过 sudo 发布, 询问站点域名和确认; 首次签发时另询问 Certbot 邮箱

已有证书会在更新时复用. 如果在另一台机器构建, 也可以执行 `sudo bash deploy.sh --dist /path/to/dist` 发布现有产物.

