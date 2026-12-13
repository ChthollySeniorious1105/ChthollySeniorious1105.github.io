# GitHub OAuth 登录代理部署指南（约 2 分钟，永久免费）

由于 GitHub 官方令牌换取接口（`https://github.com/login/oauth/access_token`）不返回浏览器 CORS 头且需要保密 `client_secret`，纯静态 GitHub Pages 开启「访客一键 GitHub 跳转登录」需要部署一个 30 行代码的无服务器代理。

> 未部署代理之前，站点也已经自带「使用 GitHub Token 登录」入口，你可以立刻测试发评论、贴 QQ/系统表情、版主删评和锁评。

## 第 1 步：创建 GitHub OAuth App

1. 打开 https://github.com/settings/developers → **OAuth Apps** → **New OAuth App**。
2. 填写信息：
   - **Application name**：`ChthollySeniorious1105 Blog Comments`
   - **Homepage URL**：`https://chthollyseniorious1105.github.io`
   - **Authorization callback URL**：`https://chthollyseniorious1105.github.io`（GitHub 允许任意子路径回调，文章页 `/posts/...` 会自动匹配）
3. 点击注册后，记下 **Client ID**，并点击 **Generate a new client secret** 记下 **Client Secret**。

## 第 2 步：部署代理（二选一，均免费）

### 方案 A：Cloudflare Workers（推荐，最省事）

1. 登录 Cloudflare Dashboard → **Workers & Pages** → **Create Worker**。
2. 将本目录的 `cloudflare-worker.js` 完整粘贴进去并点 **Deploy**。
3. 进入 Worker 的 **Settings → Variables and Secrets**，新增两个加密变量（Secret）：
   - `GITHUB_CLIENT_ID` = 你的 Client ID
   - `GITHUB_CLIENT_SECRET` = 你的 Client Secret
4. 记下 Worker 地址（例如 `https://chtholly-blog-oauth.你的子域.workers.dev`）。

（也可本地执行 `cd oauth-proxy && npx wrangler deploy`，再执行 `npx wrangler secret put GITHUB_CLIENT_ID` 和 `GITHUB_CLIENT_SECRET`。）

### 方案 B：Vercel

1. 将 `oauth-proxy/vercel` 目录导入 Vercel（免费 Hobby 计划）。
2. 在 Project Settings → Environment Variables 填入 `GITHUB_CLIENT_ID` 与 `GITHUB_CLIENT_SECRET`。
3. 代理地址即为 `https://<你的vercel域名>/api/github-oauth`。

## 第 3 步：填入博客配置并推送

打开 `src/config/comments.ts`，填入刚刚拿到的两项：

```ts
export const COMMENTS_CONFIG = {
  owner: 'ChthollySeniorious1105',
  repo: 'ChthollySeniorious1105.github.io',
  moderator: 'ChthollySeniorious1105',
  oauthClientId: '你的_CLIENT_ID',
  oauthProxyUrl: 'https://你的代理域名',
} as const;
```

`git commit` 并 `git push` 后，评论区就会自动切换为「一键 GitHub OAuth 登录」。

## 评论区风控与通知建议

- **开启仓库通知**：在 GitHub 仓库右上角将 **Watch** 设为 **All Activity**（并在 GitHub Settings → Notifications 开启邮件或站内提醒），有人发新评论或贴表情时你会第一时间收到通知。
- **单篇快速删评 / 锁评**：用版主账号 `ChthollySeniorious1105` 登录评论区后，每条评论右侧都会出现「删除」按钮，评论区右上角也有「锁定评论 / 解除锁定」按钮，无需离开网站即可操作。
- **批量防小号捣乱**：遇到恶意刷屏时，前往仓库 **Settings → Moderation options → Interaction limits** 可一键开启临时互动限制（例如限制新注册账号发言）。
