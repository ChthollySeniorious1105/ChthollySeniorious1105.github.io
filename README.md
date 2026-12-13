# ChthollySeniorious1105.github.io

基于 Astro 5 的个人静态文章站点，采用 Claude 官网配色与阅读排版（暖白 `#FAF9F5` / 深炭 `#1A1918` 双主题、衬线 / 无衬线正文切换）。

---

## 1. 怎么发文章

把写好的 `.md` 文件放到 `src/content/posts/` 目录下即可（可复制同目录的 `_template.md` 并改名，**注意去掉文件名开头的 `_`**）。

文章顶部支持如下 Frontmatter（除正文外全部可选；不写 `title` 会自动取正文第一个 `# 标题` 或文件名）：

```markdown
---
title: "文章标题"
subtitle: "可选副标题"
description: "可选摘要（不填会自动截取正文前 150 字）"
pubDate: 2026-12-13
updatedDate: 2026-12-14
tags:
  - 锐评
  - 随笔
draft: false
pinned: false
---

这里开始写正文……
```

发布规则：

- 文件名以 `_` 开头（例如 `_template.md`）或 `draft: true`：仅作本地草稿，**不会**被编译发布到页面、搜索索引和 RSS。
- `pinned: true`：在首页列表中置顶。
- 生成的访问路径与文件名一致，例如 `src/content/posts/my-post.md` 会生成 `/posts/my-post`。

---

## 2. 怎么在文章里加「标蓝超链接」

文章正文内所有超链接都会自动渲染为**醒目蓝字 + 下划线 + 悬停蓝色底纹**（浅色 `#1A5FD0`，深色 `#60A5FA`），直接写标准 Markdown 链接即可：

```markdown
1. 外部网页（自动新标签页打开，末尾自动附带 ↗ 标记）：
   翻开 [示例页面](https://example.com) 可以看到……

2. 带鼠标悬停提示的外链：
   参考 [这份 Issue](https://github.com/org/repo/issues/1 "点击查看原 Issue")。

3. 站内跳转到自己的其他文章或页面（当前标签页打开，无 ↗）：
   详见 [上一篇文章](/posts/another-post) 或 [关于页面](/about)。

4. 文内小节跳转（锚点）：
   见下方 [观后感](#观后感)。
```

在引文块（`>`）、加粗/斜体、列表、表格与脚注中写入链接，同样会自动标蓝可点。

---

## 3. 支持的 Markdown / GFM 语法

| 语法 | 写法 | 说明 |
| --- | --- | --- |
| 二/三级标题 | `## 标题` / `### 小节` | 自动生成右侧目录（TOC）与 `#` 锚点 |
| 蓝字超链接 | `[文字](URL)` | 标蓝可点，外链自动 `target="_blank"` + `↗` |
| 引文块 | `> 引述文字` | 暖色底纹 + 陶土色左边框 |
| 行内代码 | `` `code` `` | 等宽字体与浅底色框 |
| 代码块 | ```` ```ts ... ``` ```` | Shiki 浅/深双色高亮 + 右上角一键复制 |
| 表格 | GFM 竖线表格 | 窄屏自动横向滚动 |
| 任务清单 | `- [x] 已完成` | 支持勾选框样式 |
| 脚注 | `正文[^1]` 与 `[^1]: 注释` | 文末自动归入「注释」区并带返回锚点 |
| 分隔线 | `---` | 渐变细线 |

---

## 4. 站点信息修改

- 站名、简介、作者、导航、GitHub 链接：编辑 `src/config/site.ts`
- 关于页面正文：编辑 `src/pages/about.astro`
- 配色 / 蓝字超链接色值：编辑 `src/styles/global.css` 中的 `--link-blue` 等 CSS 变量
- 网站图标：替换 `public/favicon.svg`

---

## 5. 评论区、贴表情与风控

每篇文章底部均内置原生 Claude 风格评论区，基于当前仓库的 GitHub Issues 存储：

- **GitHub 登录**：支持一键 GitHub OAuth 跳转登录（部署免费代理见 [oauth-proxy/README.md](./oauth-proxy/README.md)，完成后填入 `src/config/comments.ts`）以及即开即用的 GitHub Token 登录。
- **版主权限（`ChthollySeniorious1105`）**：网页内直接显示每条评论的「删除」按钮与评论区「锁定评论 / 解除锁定」按钮（调用 GitHub Issues API，服务端强校验权限）；建议在 GitHub 仓库右上角开启 **Watch → All Activity** 以接收新评论通知；遇批量刷屏可在仓库 **Settings → Moderation options → Interaction limits** 一键临时限制新号发言。
- **全量表情库**：内置 233 个高清本地 QQ 常见表情（含「续标识」「拜谢」，已剔除王者荣耀等游戏联动）与 1,923 个全量系统 Unicode 表情，支持评论正文插入 `[续标识]` `[拜谢]` 以及对文章与单条评论「贴表情」表态。
- **RSS 订阅**：`/rss.xml` 同时兼容标准 RSS 2.0 阅读器抓取与浏览器可视化订阅页（`public/rss-style.xsl`）。

---

## 6. 本地预览与构建

```bash
npm install      # 安装依赖（国内网络慢可加 --registry=https://registry.npmmirror.com）
npm run dev      # 本地开发预览（http://localhost:4321）
npm run check    # TypeScript 与 Astro 类型检查
npm run build    # 生成静态文件到 dist/
npm run preview  # 预览 dist/ 编译结果
```

---

## 7. 推送并部署到 GitHub Pages

工作流 `.github/workflows/deploy.yml` 已配置完毕。确认满意后执行：

```bash
git init -b main
git add .
git commit -m "init: github.io site"
gh repo create ChthollySeniorious1105.github.io --public --source=. --push
```

再到 GitHub 仓库 **Settings → Pages → Build and deployment** 中将 **Source** 设为 **GitHub Actions**，之后每次推送到 `main` 分支都会自动构建上线至 `https://chthollyseniorious1105.github.io`。
