<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:atom="http://www.w3.org/2005/Atom">
  <xsl:output method="html" version="1.0" encoding="UTF-8" indent="yes" />
  <xsl:template match="/">
    <html lang="zh-CN">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>RSS 订阅 · <xsl:value-of select="/rss/channel/title" /></title>
        <style>
          :root {
            color-scheme: light dark;
            --bg: #faf9f5;
            --bg-subtle: #f3f1e9;
            --bg-surface: #ffffff;
            --text: #141413;
            --text-secondary: #5c5b56;
            --text-muted: #84827a;
            --border: rgba(20, 20, 19, 0.1);
            --border-strong: rgba(20, 20, 19, 0.18);
            --accent: #d97757;
            --accent-hover: #c56140;
            --link-blue: #1a5fd0;
            --link-blue-bg: rgba(26, 95, 208, 0.085);
            --font-serif: Georgia, 'Source Han Serif SC', 'Noto Serif SC', 'Songti SC', 'STSong', serif;
            --font-sans: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Segoe UI', 'Microsoft YaHei', sans-serif;
            --font-mono: ui-monospace, 'Cascadia Mono', 'SFMono-Regular', Menlo, Consolas, monospace;
          }
          @media (prefers-color-scheme: dark) {
            :root {
              --bg: #1a1918;
              --bg-subtle: #232220;
              --bg-surface: #252422;
              --text: #f0eee6;
              --text-secondary: #b0aea5;
              --text-muted: #828078;
              --border: rgba(240, 238, 230, 0.11);
              --border-strong: rgba(240, 238, 230, 0.2);
              --accent: #e08565;
              --accent-hover: #ec997b;
              --link-blue: #60a5fa;
              --link-blue-bg: rgba(96, 165, 250, 0.14);
            }
          }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            background: var(--bg);
            color: var(--text);
            font-family: var(--font-sans);
            line-height: 1.65;
            -webkit-font-smoothing: antialiased;
          }
          .wrap {
            max-width: 780px;
            margin: 0 auto;
            padding: 36px 24px 72px;
          }
          .topbar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding-bottom: 20px;
            margin-bottom: 32px;
            border-bottom: 1px solid var(--border);
            font-size: 0.9rem;
          }
          .back-link {
            color: var(--text-secondary);
            text-decoration: none;
          }
          .back-link:hover { color: var(--text); }
          .badge {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-family: var(--font-mono);
            font-size: 0.75rem;
            color: var(--accent);
            padding: 2px 9px;
            border-radius: 999px;
            background: rgba(217, 119, 87, 0.12);
          }
          h1 {
            margin: 0;
            font-family: var(--font-serif);
            font-size: 2rem;
            font-weight: 600;
            letter-spacing: -0.02em;
          }
          .desc {
            margin: 10px 0 0;
            color: var(--text-secondary);
            font-size: 0.98rem;
          }
          .sub-card {
            margin-top: 26px;
            padding: 20px;
            border-radius: 14px;
            border: 1px solid var(--border);
            background: var(--bg-surface);
          }
          .sub-label {
            font-size: 0.82rem;
            font-weight: 600;
            color: var(--text-secondary);
            margin-bottom: 10px;
          }
          .url-row {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
          }
          .url-box {
            flex: 1;
            min-width: 220px;
            padding: 9px 12px;
            border-radius: 8px;
            border: 1px solid var(--border-strong);
            background: var(--bg-subtle);
            color: var(--text);
            font-family: var(--font-mono);
            font-size: 0.84rem;
          }
          .copy-btn {
            padding: 9px 16px;
            border-radius: 8px;
            border: 1px solid var(--text);
            background: var(--text);
            color: var(--bg);
            font: inherit;
            font-size: 0.85rem;
            font-weight: 500;
            cursor: pointer;
          }
          .copy-btn:hover {
            background: var(--accent);
            border-color: var(--accent);
            color: #fff;
          }
          .readers {
            margin-top: 14px;
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px 12px;
            font-size: 0.83rem;
            color: var(--text-muted);
          }
          .reader-pill {
            display: inline-flex;
            align-items: center;
            padding: 4px 11px;
            border-radius: 999px;
            border: 1px solid var(--border);
            background: var(--bg-subtle);
            color: var(--link-blue);
            text-decoration: none;
            font-weight: 500;
          }
          .reader-pill:hover {
            background: var(--link-blue-bg);
            border-color: var(--link-blue);
          }
          .section-head {
            margin: 38px 0 14px;
            display: flex;
            align-items: baseline;
            justify-content: space-between;
          }
          .section-head h2 {
            margin: 0;
            font-family: var(--font-serif);
            font-size: 1.25rem;
          }
          .count {
            font-family: var(--font-mono);
            font-size: 0.8rem;
            color: var(--text-muted);
          }
          .item-list {
            border-top: 1px solid var(--border);
          }
          .item {
            padding: 18px 0;
            border-bottom: 1px solid var(--border);
          }
          .item-title {
            display: inline-block;
            font-family: var(--font-serif);
            font-size: 1.15rem;
            font-weight: 600;
            color: var(--link-blue);
            text-decoration: underline;
            text-underline-offset: 0.22em;
            text-decoration-color: rgba(26, 95, 208, 0.35);
          }
          .item-title:hover {
            background: var(--link-blue-bg);
            border-radius: 4px;
          }
          .item-meta {
            margin-top: 6px;
            font-family: var(--font-mono);
            font-size: 0.78rem;
            color: var(--text-muted);
            display: flex;
            flex-wrap: wrap;
            gap: 6px 12px;
          }
          .item-desc {
            margin: 8px 0 0;
            font-size: 0.92rem;
            color: var(--text-secondary);
          }
          .empty {
            padding: 24px 0;
            color: var(--text-muted);
          }
        </style>
      </head>
      <body>
        <div class="wrap">
          <div class="topbar">
            <a class="back-link" href="/">← 返回 <xsl:value-of select="/rss/channel/title" /></a>
            <span class="badge">RSS 2.0</span>
          </div>

          <h1>订阅 <xsl:value-of select="/rss/channel/title" /></h1>
          <p class="desc"><xsl:value-of select="/rss/channel/description" /></p>

          <div class="sub-card">
            <div class="sub-label">将下方订阅地址粘贴到任意 RSS 阅读器（如 Follow、NetNewsWire、Inoreader、Reeder、Fluent Reader）即可自动追踪新文章：</div>
            <div class="url-row">
              <input id="feed-url" class="url-box" type="text" readonly="readonly">
                <xsl:attribute name="value">
                  <xsl:value-of select="/rss/channel/atom:link/@href" />
                </xsl:attribute>
              </input>
              <button type="button" id="copy-feed-btn" class="copy-btn">复制订阅地址</button>
            </div>
            <div class="readers">
              <span>一键打开：</span>
              <a class="reader-pill" target="_blank" rel="noopener noreferrer">
                <xsl:attribute name="href">https://app.follow.is/add?url=<xsl:value-of select="/rss/channel/atom:link/@href" /></xsl:attribute>
                Follow ↗
              </a>
              <a class="reader-pill" target="_blank" rel="noopener noreferrer">
                <xsl:attribute name="href">https://www.inoreader.com/feed/<xsl:value-of select="/rss/channel/atom:link/@href" /></xsl:attribute>
                Inoreader ↗
              </a>
              <a class="reader-pill" target="_blank" rel="noopener noreferrer">
                <xsl:attribute name="href">https://feedly.com/i/subscription/feed/<xsl:value-of select="/rss/channel/atom:link/@href" /></xsl:attribute>
                Feedly ↗
              </a>
            </div>
          </div>

          <div class="section-head">
            <h2>最新内容</h2>
            <span class="count">共 <xsl:value-of select="count(/rss/channel/item)" /> 篇</span>
          </div>

          <div class="item-list">
            <xsl:choose>
              <xsl:when test="count(/rss/channel/item) = 0">
                <p class="empty">暂无已发布文章。</p>
              </xsl:when>
              <xsl:otherwise>
                <xsl:for-each select="/rss/channel/item">
                  <article class="item">
                    <a class="item-title">
                      <xsl:attribute name="href"><xsl:value-of select="link" /></xsl:attribute>
                      <xsl:value-of select="title" />
                    </a>
                    <div class="item-meta">
                      <span><xsl:value-of select="pubDate" /></span>
                      <xsl:for-each select="category">
                        <span>#<xsl:value-of select="." /></span>
                      </xsl:for-each>
                    </div>
                    <xsl:if test="description != ''">
                      <p class="item-desc"><xsl:value-of select="description" /></p>
                    </xsl:if>
                  </article>
                </xsl:for-each>
              </xsl:otherwise>
            </xsl:choose>
          </div>
        </div>
        <script>
          (function () {
            var btn = document.getElementById('copy-feed-btn');
            var input = document.getElementById('feed-url');
            if (!btn || !input) return;
            btn.addEventListener('click', function () {
              var text = input.value || window.location.href;
              if (navigator.clipboard &amp;&amp; navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(function () {
                  btn.textContent = '已复制';
                  setTimeout(function () { btn.textContent = '复制订阅地址'; }, 1600);
                });
              } else {
                input.select();
                document.execCommand('copy');
                btn.textContent = '已复制';
                setTimeout(function () { btn.textContent = '复制订阅地址'; }, 1600);
              }
            });
          })();
        </script>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
