export const COMMENTS_CONFIG = {
  owner: 'ChthollySeniorious1105',
  repo: 'ChthollySeniorious1105.github.io',
  /** 版主 GitHub 用户名（可在网页内直接删除任何人的评论） */
  moderator: 'ChthollySeniorious1105',
  /**
   * 填好下方两项即可开启访客「一键 GitHub OAuth 跳转登录」；
   * 代理源码与 2 分钟免费部署教程见仓库根目录 oauth-proxy/README.md。
   * 留空时页面内仍支持直接用 GitHub Token 登录写评论、贴表情与版主删评。
   */
  oauthClientId: 'Iv23lidIJYhLJTjN94sm',
  oauthProxyUrl: 'https://chtholly-blog-oauth.chtholly1105.workers.dev',
} as const;
