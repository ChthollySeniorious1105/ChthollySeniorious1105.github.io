import { COMMENTS_CONFIG } from '../config/comments';
import {
  QQ_EMOJI_META,
  QQ_NAME_TO_ID,
  QQ_SPRITE_COLS,
  QQ_SPRITE_ROWS,
  QQ_SPRITE_URL,
} from '../data/qq-emojis';

interface GitHubUser {
  login: string;
  avatar_url: string;
  html_url: string;
}

interface GitHubIssue {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  locked?: boolean;
}

interface GitHubComment {
  id: number;
  body: string;
  created_at: string;
  html_url: string;
  user: GitHubUser;
}

interface EmojiCatalog {
  qq: Array<[string, string, string?]>;
  featuredQq: string[];
  featuredSys: string[];
  system: Array<{
    id: number;
    name: string;
    items: Array<[string, string, string?]>;
  }>;
}

type ReactionMap = Record<string, string[]>; // target ("post" | "c_<id>") -> emoji keys ("qq:424" | "😂")

interface AggregatedReaction {
  key: string;
  users: string[];
  mine: boolean;
}

const TOKEN_STORAGE_KEY = 'site_gh_token';
const USER_STORAGE_KEY = 'site_gh_user';
const OAUTH_STATE_KEY = 'site_gh_oauth_state';
const OAUTH_RETURN_KEY = 'site_gh_oauth_return';
const REACTION_PREFIX = '<!-- site-reactions-v1:';
const REACTION_SUFFIX = '-->';

let catalogPromise: Promise<EmojiCatalog> | null = null;
let activeCleanup: (() => void) | null = null;

function loadCatalog(): Promise<EmojiCatalog> {
  if (!catalogPromise) {
    catalogPromise = fetch('/emojis/catalog.json').then((r) => {
      if (!r.ok) throw new Error('表情目录加载失败');
      return r.json() as Promise<EmojiCatalog>;
    });
  }
  return catalogPromise;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

let spritePreloaded = false;
function preloadSprite() {
  if (spritePreloaded) return;
  spritePreloaded = true;
  const img = new Image();
  img.src = QQ_SPRITE_URL;
}

function qqSpritePos(col: number, row: number): string {
  const x = (col / (QQ_SPRITE_COLS - 1)) * 100;
  const y = (row / (QQ_SPRITE_ROWS - 1)) * 100;
  return `${x.toFixed(4)}% ${y.toFixed(4)}%`;
}

function renderQqSpriteSpan(id: string, extraClass: string, titlePrefix = ''): string {
  const meta = QQ_EMOJI_META[id];
  if (!meta) return '';
  const [name, col, row] = meta;
  const safeName = escapeHtml(name);
  const pos = qqSpritePos(col, row);
  return `<span class="qq-sprite ${extraClass}" style="background-position:${pos}" role="img" aria-label="${titlePrefix ? escapeHtml(titlePrefix) : safeName}" title="${safeName}"></span>`;
}

function renderQqTag(id: string): string {
  const meta = QQ_EMOJI_META[id];
  if (!meta) return '';
  return renderQqSpriteSpan(id, 'qq-emoji-inline', `[${meta[0]}]`);
}

/**
 * XSS-safe Markdown + QQ emoji renderer for user comments.
 * Supports: code blocks, inline code, blockquotes, links (http/https/relative),
 * bold, italic, strikethrough, and [续标识] / [拜谢] / [qq:424] inline QQ faces.
 */
export function renderCommentMarkdown(raw: string): string {
  const codeBlocks: string[] = [];
  let text = raw.replace(/\r\n/g, '\n');

  // Extract fenced code blocks first
  text = text.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_m, _lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push(`<pre><code>${escapeHtml(code.replace(/\n$/, ''))}</code></pre>`);
    return `\u0000CODEBLOCK${idx}\u0000`;
  });

  // Escape remaining HTML strictly
  text = escapeHtml(text);

  // Extract inline code
  const inlineCodes: string[] = [];
  text = text.replace(/`([^`\n]+)`/g, (_m, code) => {
    const idx = inlineCodes.length;
    inlineCodes.push(`<code>${code}</code>`);
    return `\u0000INLINECODE${idx}\u0000`;
  });

  // Markdown links: [label](url)
  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label, url) => {
    const decodedUrl = url.replace(/&amp;/g, '&');
    if (/^https?:\/\//i.test(decodedUrl)) {
      return `<a href="${escapeHtml(decodedUrl)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    }
    if (decodedUrl.startsWith('/')) {
      return `<a href="${escapeHtml(decodedUrl)}">${label}</a>`;
    }
    return label;
  });

  // Bold, italic, strikethrough
  text = text
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');

  // QQ inline emoji shortcodes: [续标识], [拜谢], [狗头], [qq:424]
  text = text.replace(/\[qq:(\d+)\]/g, (m, id) => renderQqTag(id) || m);
  text = text.replace(/\[([^\[\]\s]{1,12})\]/g, (m, name) => {
    const id = QQ_NAME_TO_ID[name];
    return id ? renderQqTag(id) : m;
  });

  // Paragraph & blockquote layout
  const blocks = text.split(/\n{2,}/).map((block) => {
    const trimmed = block.trim();
    if (!trimmed) return '';
    if (/^\u0000CODEBLOCK\d+\u0000$/.test(trimmed)) return trimmed;
    const lines = trimmed.split('\n');
    if (lines.every((l) => l.startsWith('&gt;'))) {
      const inner = lines.map((l) => l.replace(/^&gt;\s?/, '')).join('<br />');
      return `<blockquote>${inner}</blockquote>`;
    }
    return `<p>${lines.join('<br />')}</p>`;
  });

  let html = blocks.filter(Boolean).join('');
  html = html.replace(/\u0000INLINECODE(\d+)\u0000/g, (_m, i) => inlineCodes[Number(i)] ?? '');
  html = html.replace(/\u0000CODEBLOCK(\d+)\u0000/g, (_m, i) => codeBlocks[Number(i)] ?? '');
  return html;
}

function parseReactionComment(body: string): ReactionMap | null {
  const trimmed = body.trim();
  if (!trimmed.startsWith(REACTION_PREFIX) || !trimmed.endsWith(REACTION_SUFFIX)) return null;
  const jsonPart = trimmed.slice(REACTION_PREFIX.length, -REACTION_SUFFIX.length).trim();
  try {
    const parsed = JSON.parse(jsonPart);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as ReactionMap;
    }
  } catch {}
  return null;
}

function serializeReactionComment(map: ReactionMap): string {
  return `${REACTION_PREFIX}${JSON.stringify(map)}${REACTION_SUFFIX}`;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

function getStoredToken(): string {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function getStoredUser(): GitHubUser | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as GitHubUser) : null;
  } catch {
    return null;
  }
}

function saveSession(token: string, user: GitHubUser) {
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  } catch {}
}

function clearSession() {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
  } catch {}
}

async function ghFetch<T>(path: string, token?: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (init?.body) headers['Content-Type'] = 'application/json';

  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
  });

  if (res.status === 204) return undefined as T;
  if (!res.ok) {
    let msg = `GitHub API 请求失败 (${res.status})`;
    try {
      const errData = (await res.json()) as { message?: string };
      if (errData?.message) msg = `${errData.message} (${res.status})`;
    } catch {}
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

function renderStickerBadgeHtml(key: string): { html: string; label: string } {
  if (key.startsWith('qq:')) {
    const id = key.slice(3);
    const meta = QQ_EMOJI_META[id];
    const name = meta ? meta[0] : `QQ#${id}`;
    return {
      html: meta ? renderQqSpriteSpan(id, 'reaction-chip-img') : escapeHtml(name),
      label: name,
    };
  }
  return {
    html: `<span class="reaction-chip-uni">${escapeHtml(key)}</span>`,
    label: key,
  };
}

export function initCommentsSection() {
  activeCleanup?.();
  activeCleanup = null;

  const root = document.getElementById('comments-root');
  if (!root) return;

  const slug = root.dataset.slug || '';
  const postTitle = root.dataset.title || slug;
  const { owner, repo, moderator, oauthClientId, oauthProxyUrl } = COMMENTS_CONFIG;
  const hasOAuth = Boolean(oauthClientId && oauthProxyUrl);
  const slugMarker = `<!-- post-slug:${slug} -->`;

  let token = getStoredToken();
  let currentUser = getStoredUser();
  let currentIssue: GitHubIssue | null = null;
  let normalComments: GitHubComment[] = [];
  let reactionComments: Array<{ comment: GitHubComment; map: ReactionMap }> = [];
  let myReactionComment: GitHubComment | null = null;
  let myReactionMap: ReactionMap = {};
  let composerMode: 'write' | 'preview' = 'write';
  let tokenDrawerOpen = false;
  let pendingDeleteId: number | null = null;
  let isLoading = true;
  let loadError = '';
  let statusText = '';
  let statusIsError = false;
  let isSubmitting = false;
  let isLockUpdating = false;

  // Emoji popover state
  let popoverOpen = false;
  let popoverMode: 'insert' | 'react' = 'insert';
  let popoverTarget = 'post';
  let popoverMainTab: 'qq' | 'system' = 'qq';
  let popoverSysGroup = 0;
  let popoverQuery = '';
  let loadedCatalog: EmojiCatalog | null = null;

  const cleanups: Array<() => void> = [];

  // Shared floating emoji popover
  let popoverEl = document.getElementById('site-emoji-popover');
  if (!popoverEl) {
    popoverEl = document.createElement('div');
    popoverEl.id = 'site-emoji-popover';
    popoverEl.className = 'emoji-popover';
    popoverEl.setAttribute('role', 'dialog');
    popoverEl.setAttribute('aria-label', '选择表情');
    popoverEl.addEventListener('click', (e) => e.stopPropagation());
    document.body.appendChild(popoverEl);
  }

  function isModerator(login?: string): boolean {
    return Boolean(login && login.toLowerCase() === moderator.toLowerCase());
  }

  function aggregateReactions(target: string): AggregatedReaction[] {
    const bucket = new Map<string, Set<string>>();
    const allSources: Array<{ user: string; map: ReactionMap }> = reactionComments.map((rc) => ({
      user: rc.comment.user.login,
      map: rc.map,
    }));

    // Ensure optimistic myReactionMap overrides stale server copy for current user
    if (currentUser) {
      const idx = allSources.findIndex(
        (s) => s.user.toLowerCase() === currentUser!.login.toLowerCase()
      );
      if (idx >= 0) allSources[idx].map = myReactionMap;
      else if (Object.keys(myReactionMap).length > 0) {
        allSources.push({ user: currentUser.login, map: myReactionMap });
      }
    }

    for (const src of allSources) {
      const list = src.map[target];
      if (!Array.isArray(list)) continue;
      for (const key of list) {
        if (typeof key !== 'string' || !key) continue;
        let users = bucket.get(key);
        if (!users) {
          users = new Set();
          bucket.set(key, users);
        }
        users.add(src.user);
      }
    }

    return [...bucket.entries()].map(([key, usersSet]) => {
      const users = [...usersSet];
      return {
        key,
        users,
        mine: Boolean(
          currentUser && users.some((u) => u.toLowerCase() === currentUser!.login.toLowerCase())
        ),
      };
    });
  }

  function renderReactionBar(target: string, addLabel = '贴表情'): string {
    const list = aggregateReactions(target);
    const chips = list
      .map((item) => {
        const { html, label } = renderStickerBadgeHtml(item.key);
        const title = `${label} · ${item.users.join(', ')}`;
        return `<button type="button" class="reaction-chip${item.mine ? ' is-mine' : ''}" data-react-toggle="${escapeHtml(item.key)}" data-react-target="${escapeHtml(target)}" title="${escapeHtml(title)}">${html}<span class="reaction-chip-count">${item.users.length}</span></button>`;
      })
      .join('');

    return `
      <div class="reaction-bar">
        ${chips}
        <button type="button" class="reaction-add-btn" data-open-emoji="react" data-react-target="${escapeHtml(target)}" title="贴一个 QQ 表情或系统表情">
          <span>+</span><span>${escapeHtml(addLabel)}</span>
        </button>
      </div>
    `;
  }

  function render() {
    const existingTextarea = root!.querySelector<HTMLTextAreaElement>('#comment-textarea');
    const draftText = existingTextarea ? existingTextarea.value : '';

    const lockControlHtml =
      currentUser && isModerator(currentUser.login) && !isLoading && !loadError
        ? `<button type="button" class="btn btn-secondary btn-sm" id="gh-lock-toggle-btn" title="版主控制：锁定或解除本文评论" ${isLockUpdating ? 'disabled' : ''}>${currentIssue?.locked ? '解除锁定' : '锁定评论'}</button>`
        : '';

    const authHtml = currentUser
      ? `
        ${lockControlHtml}
        <div class="auth-user-pill">
          <img class="auth-avatar" src="${escapeHtml(currentUser.avatar_url)}" alt="${escapeHtml(currentUser.login)}" />
          <span>${escapeHtml(currentUser.login)}</span>
          ${isModerator(currentUser.login) ? '<span class="mod-badge">版主</span>' : ''}
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="gh-logout-btn">退出</button>
      `
      : hasOAuth
        ? '<button type="button" class="btn btn-primary btn-sm" id="gh-oauth-btn">GitHub 登录</button>'
        : '<button type="button" class="btn btn-primary btn-sm" id="gh-token-toggle-btn">GitHub 登录</button>';

    const tokenDrawerHtml =
      !currentUser && tokenDrawerOpen
        ? `
          <div class="token-drawer">
            <p class="token-drawer-desc">
              ${
                hasOAuth
                  ? '除一键 OAuth 外，你也可以直接使用 GitHub Personal Access Token（勾选 <code>public_repo</code> 权限）登录：'
                  : '点击前往 <a href="https://github.com/settings/tokens/new?scopes=public_repo&description=ChthollyBlogComments" target="_blank" rel="noopener noreferrer">GitHub 生成一个 <code>public_repo</code> Token ↗</a> 粘贴到下方即可登录（仅保存在本地浏览器）。配置 OAuth 代理后可切换为全自动一键跳转登录。'
              }
            </p>
            <div class="token-form-row">
              <input type="password" id="gh-token-input" class="token-input" placeholder="粘贴 ghp_... 或 github_pat_..." autocomplete="off" />
              <button type="button" class="btn btn-primary btn-sm" id="gh-token-submit-btn">验证并登录</button>
              <button type="button" class="btn btn-secondary btn-sm" id="gh-token-cancel-btn">取消</button>
            </div>
          </div>
        `
        : '';

    const isLockedForVisitor = Boolean(
      currentIssue?.locked && !(currentUser && isModerator(currentUser.login))
    );

    const composerHtml = isLockedForVisitor
      ? `
        <div class="composer-card">
          <div class="login-prompt-box">本文评论区已被版主临时锁定。</div>
        </div>
      `
      : currentUser
      ? `
        <div class="composer-card">
          <div class="composer-tabs">
            <div class="composer-tab-group">
              <button type="button" class="composer-tab ${composerMode === 'write' ? 'is-active' : ''}" data-composer-tab="write">撰写</button>
              <button type="button" class="composer-tab ${composerMode === 'preview' ? 'is-active' : ''}" data-composer-tab="preview">预览</button>
            </div>
            <span class="composer-hint">支持 Markdown 与 [续标识] [拜谢] 表情</span>
          </div>
          <div class="composer-body">
            <textarea
              id="comment-textarea"
              class="composer-textarea"
              placeholder="写点什么…（支持 Markdown、Ctrl+Enter 发送，点击下方表情按钮可插入 QQ 小黄脸或全量系统表情）"
              style="${composerMode === 'preview' ? 'display:none;' : ''}"
            >${escapeHtml(draftText)}</textarea>
            ${
              composerMode === 'preview'
                ? `<div class="composer-preview comment-content">${draftText.trim() ? renderCommentMarkdown(draftText) : '<span style="color:var(--text-muted);">暂无预览内容</span>'}</div>`
                : ''
            }
          </div>
          <div class="composer-footer">
            <div class="composer-tools">
              <button type="button" class="composer-tool-btn" data-open-emoji="insert" title="插入 QQ 表情或系统 Emoji">
                ${renderQqSpriteSpan('297', 'reaction-chip-img')}
                <span>插入表情</span>
              </button>
              ${statusText ? `<span class="composer-status ${statusIsError ? 'is-error' : ''}">${escapeHtml(statusText)}</span>` : ''}
            </div>
            <button type="button" class="btn btn-primary btn-sm" id="comment-submit-btn" ${isSubmitting ? 'disabled' : ''}>
              ${isSubmitting ? '发送中…' : '发表评论'}
            </button>
          </div>
        </div>
      `
      : `
        <div class="composer-card">
          <div class="login-prompt-box">
            <div>使用 GitHub 登录后即可发表评论、插入 QQ/系统表情或给评论贴表情</div>
            <div class="login-prompt-actions">
              ${
                hasOAuth
                  ? '<button type="button" class="btn btn-primary btn-sm" data-trigger-oauth="1">使用 GitHub 登录</button>'
                  : '<button type="button" class="btn btn-primary btn-sm" data-trigger-token="1">使用 GitHub 登录</button>'
              }
              ${
                currentIssue
                  ? `<a href="${escapeHtml(currentIssue.html_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">前往 GitHub 查看 ↗</a>`
                  : ''
              }
            </div>
            ${statusText ? `<div class="composer-status ${statusIsError ? 'is-error' : ''}" style="margin-top:10px;">${escapeHtml(statusText)}</div>` : ''}
          </div>
        </div>
      `;

    let listHtml = '';
    if (isLoading) {
      listHtml = '<div class="comments-empty">正在加载评论…</div>';
    } else if (loadError) {
      listHtml = `<div class="comments-empty">${escapeHtml(loadError)}</div>`;
    } else if (normalComments.length === 0) {
      listHtml = '<div class="comments-empty">还没有评论。</div>';
    } else {
      listHtml = `<div class="comments-list">${normalComments
        .map((c) => {
          const canDelete = Boolean(
            currentUser &&
              (isModerator(currentUser.login) ||
                c.user.login.toLowerCase() === currentUser.login.toLowerCase())
          );
          const isAuthorMod = isModerator(c.user.login);
          const delHtml = canDelete
            ? pendingDeleteId === c.id
              ? `
                <button type="button" class="comment-del-confirm" data-del-confirm="${c.id}">确认删除</button>
                <button type="button" class="comment-del-cancel" data-del-cancel="1">取消</button>
              `
              : `<button type="button" class="comment-del-btn" data-del-ask="${c.id}">删除</button>`
            : '';

          return `
            <article class="comment-item" data-comment-id="${c.id}">
              <div class="comment-item-head">
                <div class="comment-author">
                  <img class="comment-avatar" src="${escapeHtml(c.user.avatar_url)}" alt="${escapeHtml(c.user.login)}" loading="lazy" />
                  <a class="comment-author-name" href="${escapeHtml(c.user.html_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(c.user.login)}</a>
                  ${isAuthorMod ? '<span class="mod-badge">版主</span>' : ''}
                  <time class="comment-time" datetime="${escapeHtml(c.created_at)}">${escapeHtml(formatTime(c.created_at))}</time>
                </div>
                <div class="comment-actions">${delHtml}</div>
              </div>
              <div class="comment-content">${renderCommentMarkdown(c.body)}</div>
              <div class="comment-reactions">
                ${renderReactionBar(`c_${c.id}`, '贴表情')}
              </div>
            </article>
          `;
        })
        .join('')}</div>`;
    }

    root!.innerHTML = `
      <div class="post-reactions-wrap">
        <div class="post-reactions-label">
          <span>给文章贴个表情</span>
          <span style="font-size:0.74rem;color:var(--text-muted);font-weight:400;">支持 QQ 表情与全部系统 Emoji</span>
        </div>
        ${renderReactionBar('post', '贴表情')}
      </div>

      <div class="comments-head">
        <h2 class="comments-title">
          评论
          <span class="comments-count">${normalComments.length}</span>
        </h2>
        <div class="comments-auth-bar">${authHtml}</div>
      </div>

      ${tokenDrawerHtml}
      ${composerHtml}
      ${listHtml}
    `;

    bindSectionEvents();
  }

  function renderPopover() {
    if (!popoverEl) return;
    if (!popoverOpen) {
      popoverEl.classList.remove('is-open');
      return;
    }
    popoverEl.classList.add('is-open');

    if (!loadedCatalog) {
      popoverEl.innerHTML = `<div style="padding:28px;text-align:center;color:var(--text-muted);font-size:0.86rem;">正在加载表情库…</div>`;
      loadCatalog()
        .then((cat) => {
          loadedCatalog = cat;
          renderPopover();
        })
        .catch(() => {
          if (popoverEl) {
            popoverEl.innerHTML = `<div style="padding:24px;text-align:center;color:var(--text-muted);font-size:0.86rem;">表情库加载失败，请刷新重试</div>`;
          }
        });
      return;
    }

    const q = popoverQuery.trim().toLowerCase();
    let subBarHtml = '';
    let bodyHtml = '';

    if (q) {
      // Search across BOTH QQ and all 1923 system emojis
      const qqMatches = loadedCatalog.qq.filter(([id, name, kw]) =>
        `${id} ${name} ${kw || ''}`.toLowerCase().includes(q)
      );
      const sysMatches: Array<[string, string]> = [];
      for (const grp of loadedCatalog.system) {
        for (const [uni, label, tags] of grp.items) {
          if (`${label} ${tags || ''}`.toLowerCase().includes(q)) {
            sysMatches.push([uni, label]);
            if (sysMatches.length >= 120) break;
          }
        }
        if (sysMatches.length >= 120) break;
      }

      if (qqMatches.length === 0 && sysMatches.length === 0) {
        bodyHtml = `<div style="padding:28px 12px;text-align:center;color:var(--text-muted);font-size:0.84rem;">未找到「${escapeHtml(popoverQuery)}」相关表情</div>`;
      } else {
        if (qqMatches.length > 0) {
          bodyHtml += `<p class="emoji-group-title">QQ 表情（${qqMatches.length}）</p><div class="emoji-grid">${qqMatches
            .map(
              ([id, name]) =>
                `<button type="button" class="emoji-cell" data-pick-qq="${escapeHtml(id)}" title="${escapeHtml(name)}">${renderQqSpriteSpan(id, '')}</button>`
            )
            .join('')}</div>`;
        }
        if (sysMatches.length > 0) {
          bodyHtml += `<p class="emoji-group-title">系统表情（${sysMatches.length}${sysMatches.length >= 120 ? '+' : ''}）</p><div class="emoji-grid">${sysMatches
            .map(
              ([uni, label]) =>
                `<button type="button" class="emoji-cell" data-pick-sys="${escapeHtml(uni)}" title="${escapeHtml(label)}"><span class="emoji-cell-uni">${escapeHtml(uni)}</span></button>`
            )
            .join('')}</div>`;
        }
      }
    } else if (popoverMainTab === 'qq') {
      const featuredSet = new Set(loadedCatalog.featuredQq);
      const featuredItems = loadedCatalog.qq.filter(([id]) => featuredSet.has(id));
      const restItems = loadedCatalog.qq.filter(([id]) => !featuredSet.has(id));

      bodyHtml = `
        <p class="emoji-group-title">核心常用（续标识 · 拜谢 · 经典高频）</p>
        <div class="emoji-grid">
          ${featuredItems
            .map(
              ([id, name]) =>
                `<button type="button" class="emoji-cell" data-pick-qq="${escapeHtml(id)}" title="${escapeHtml(name)}">${renderQqSpriteSpan(id, '')}</button>`
            )
            .join('')}
        </div>
        <p class="emoji-group-title">全部 QQ 小黄脸（${restItems.length}）</p>
        <div class="emoji-grid">
          ${restItems
            .map(
              ([id, name]) =>
                `<button type="button" class="emoji-cell" data-pick-qq="${escapeHtml(id)}" title="${escapeHtml(name)}">${renderQqSpriteSpan(id, '')}</button>`
            )
            .join('')}
        </div>
      `;
    } else {
      const SYS_SHORT_LABELS: Record<number, string> = {
        0: '😀 表情',
        1: '👋 人物',
        3: '🐾 动物',
        4: '🍔 食物',
        5: '🌍 旅行',
        6: '⚽ 活动',
        7: '💡 物品',
        8: '✨ 符号',
        9: '🚩 旗帜',
      };
      const groups = loadedCatalog.system;
      const activeGroup = groups.find((g) => g.id === popoverSysGroup) ?? groups[0];
      popoverSysGroup = activeGroup.id;

      subBarHtml = `
        <div class="emoji-sub-bar">
          ${groups
            .map(
              (g) =>
                `<button type="button" class="emoji-sub-pill ${g.id === activeGroup.id ? 'is-active' : ''}" data-sys-group="${g.id}" title="${escapeHtml(g.name)}">${escapeHtml(SYS_SHORT_LABELS[g.id] || g.name)}</button>`
            )
            .join('')}
        </div>
      `;

      bodyHtml = `
        <p class="emoji-group-title">${escapeHtml(activeGroup.name)}（${activeGroup.items.length}）</p>
        <div class="emoji-grid">
          ${activeGroup.items
            .map(
              ([uni, label]) =>
                `<button type="button" class="emoji-cell" data-pick-sys="${escapeHtml(uni)}" title="${escapeHtml(label)}"><span class="emoji-cell-uni">${escapeHtml(uni)}</span></button>`
            )
            .join('')}
        </div>
      `;
    }

    const activeSearchFocused = document.activeElement?.id === 'emoji-search-input';
    const selStart = activeSearchFocused
      ? (document.activeElement as HTMLInputElement).selectionStart
      : null;

    popoverEl.innerHTML = `
      <div class="emoji-popover-top">
        <div class="emoji-search-row">
          <input id="emoji-search-input" class="emoji-search-input" type="search" placeholder="搜索 QQ 或系统表情（如 续标识、拜谢、笑哭）…" value="${escapeHtml(popoverQuery)}" autocomplete="off" />
          <button type="button" class="kbd-hint" id="emoji-close-btn" aria-label="关闭表情面板">✕</button>
        </div>
        <div class="emoji-main-tabs">
          <button type="button" class="emoji-main-tab ${popoverMainTab === 'qq' ? 'is-active' : ''}" data-emoji-tab="qq">QQ 表情 (${loadedCatalog.qq.length})</button>
          <button type="button" class="emoji-main-tab ${popoverMainTab === 'system' ? 'is-active' : ''}" data-emoji-tab="system">系统表情 (${loadedCatalog.system.reduce((s, g) => s + g.items.length, 0)})</button>
        </div>
      </div>
      ${subBarHtml}
      <div class="emoji-scroll">${bodyHtml}</div>
      <div class="emoji-popover-foot">
        <span>${popoverMode === 'insert' ? '点击插入到评论正文' : '点击贴到对应位置'}</span>
        <span>QQ 小黄脸 + 全量系统 Emoji</span>
      </div>
    `;

    const searchInput = popoverEl.querySelector<HTMLInputElement>('#emoji-search-input');
    if (activeSearchFocused && searchInput) {
      searchInput.focus();
      if (selStart !== null) searchInput.setSelectionRange(selStart, selStart);
    }

    searchInput?.addEventListener('input', (e) => {
      popoverQuery = (e.target as HTMLInputElement).value;
      renderPopover();
    });

    popoverEl.querySelector('#emoji-close-btn')?.addEventListener('click', () => {
      popoverOpen = false;
      renderPopover();
    });

    popoverEl.querySelectorAll<HTMLButtonElement>('[data-emoji-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        popoverMainTab = btn.dataset.emojiTab === 'system' ? 'system' : 'qq';
        popoverQuery = '';
        renderPopover();
      });
    });

    popoverEl.querySelectorAll<HTMLButtonElement>('[data-sys-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        popoverSysGroup = Number(btn.dataset.sysGroup || 0);
        renderPopover();
      });
    });

    popoverEl.querySelectorAll<HTMLButtonElement>('[data-pick-qq]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.pickQq!;
        const meta = QQ_EMOJI_META[id];
        const name = meta ? meta[0] : `qq:${id}`;
        if (popoverMode === 'insert') {
          insertAtCursor(`[${name}]`);
        } else {
          popoverOpen = false;
          renderPopover();
          void toggleReaction(popoverTarget, `qq:${id}`);
        }
      });
    });

    popoverEl.querySelectorAll<HTMLButtonElement>('[data-pick-sys]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uni = btn.dataset.pickSys!;
        if (popoverMode === 'insert') {
          insertAtCursor(uni);
        } else {
          popoverOpen = false;
          renderPopover();
          void toggleReaction(popoverTarget, uni);
        }
      });
    });
  }

  function positionAndOpenPopover(anchor: HTMLElement, mode: 'insert' | 'react', target = 'post') {
    if (!popoverEl) return;
    if (popoverOpen && popoverMode === mode && popoverTarget === target) {
      popoverOpen = false;
      renderPopover();
      return;
    }

    popoverMode = mode;
    popoverTarget = target;
    popoverOpen = true;
    popoverQuery = '';
    renderPopover();

    const rect = anchor.getBoundingClientRect();
    const popW = Math.min(390, window.innerWidth - 24);
    const popH = 420;

    let left = rect.left;
    if (left + popW > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - popW - 12);
    }

    let top = rect.bottom + 8;
    if (top + popH > window.innerHeight - 12 && rect.top - popH - 8 > 12) {
      top = rect.top - popH - 8;
    } else if (top + popH > window.innerHeight - 12) {
      top = Math.max(12, window.innerHeight - popH - 12);
    }

    popoverEl.style.left = `${Math.round(left)}px`;
    popoverEl.style.top = `${Math.round(top)}px`;
  }

  function insertAtCursor(snippet: string) {
    const textarea = root!.querySelector<HTMLTextAreaElement>('#comment-textarea');
    if (!textarea) return;
    if (composerMode === 'preview') {
      composerMode = 'write';
      render();
    }
    const ta = root!.querySelector<HTMLTextAreaElement>('#comment-textarea');
    if (!ta) return;
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    ta.value = `${ta.value.slice(0, start)}${snippet}${ta.value.slice(end)}`;
    const nextPos = start + snippet.length;
    ta.focus();
    ta.setSelectionRange(nextPos, nextPos);
  }

  function startOAuthLogin() {
    if (!hasOAuth) {
      tokenDrawerOpen = true;
      render();
      return;
    }
    const state = Math.random().toString(36).slice(2) + Date.now().toString(36);
    try {
      sessionStorage.setItem(OAUTH_STATE_KEY, state);
      sessionStorage.setItem(OAUTH_RETURN_KEY, window.location.pathname + window.location.search);
    } catch {}
    // Must match registered GitHub App Callback URL (origin root) exactly;
    // GitHub Apps enforce fine-grained permissions on the app itself (no legacy OAuth scopes).
    const redirectUri = window.location.origin;
    const url = new URL('https://github.com/login/oauth/authorize');
    url.searchParams.set('client_id', oauthClientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('state', state);
    window.location.href = url.toString();
  }

  async function handleOAuthCallbackIfPresent() {
    if (!hasOAuth) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state');
    if (!code) return;

    const savedState = (() => {
      try {
        return sessionStorage.getItem(OAUTH_STATE_KEY);
      } catch {
        return null;
      }
    })();

    // Clean code/state from URL bar immediately
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete('code');
    cleanUrl.searchParams.delete('state');
    history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);

    if (savedState && state !== savedState) {
      statusText = 'OAuth 状态校验失败，请重新登录';
      statusIsError = true;
      render();
      return;
    }

    try {
      statusText = '正在完成 GitHub 登录…';
      statusIsError = false;
      render();

      const res = await fetch(oauthProxyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const payload = (await res.json()) as { access_token?: string; error?: string };
      if (!res.ok || !payload.access_token) {
        throw new Error(payload.error || 'OAuth 代理换取令牌失败');
      }

      const user = await ghFetch<GitHubUser>('/user', payload.access_token);
      token = payload.access_token;
      currentUser = user;
      saveSession(token, user);
      statusText = '';
      statusIsError = false;
    } catch (err) {
      statusText = err instanceof Error ? err.message : 'GitHub 登录失败';
      statusIsError = true;
    }
  }

  async function loginWithToken(rawToken: string) {
    const trimmed = rawToken.trim();
    if (!trimmed) return;
    try {
      statusText = '正在验证 GitHub 身份…';
      statusIsError = false;
      render();
      const user = await ghFetch<GitHubUser>('/user', trimmed);
      token = trimmed;
      currentUser = user;
      saveSession(token, user);
      tokenDrawerOpen = false;
      statusText = '';
      syncMyReactionsFromLoaded();
      render();
    } catch (err) {
      statusText = err instanceof Error ? `登录失败：${err.message}` : 'Token 验证失败';
      statusIsError = true;
      render();
    }
  }

  function syncMyReactionsFromLoaded() {
    myReactionComment = null;
    myReactionMap = {};
    if (!currentUser) return;
    const found = reactionComments.find(
      (rc) => rc.comment.user.login.toLowerCase() === currentUser!.login.toLowerCase()
    );
    if (found) {
      myReactionComment = found.comment;
      myReactionMap = JSON.parse(JSON.stringify(found.map)) as ReactionMap;
    }
  }

  async function ensureIssueExists(): Promise<GitHubIssue> {
    if (currentIssue) return currentIssue;
    if (!token || !currentUser) throw new Error('请先使用 GitHub 登录');

    const payload: Record<string, unknown> = {
      title: `[评论] ${postTitle}`,
      body: `${slugMarker}\n\n文章页面：[${postTitle}](${window.location.origin}/posts/${slug})`,
    };
    if (isModerator(currentUser.login)) {
      payload.labels = ['comments'];
    }

    const created = await ghFetch<GitHubIssue>(`/repos/${owner}/${repo}/issues`, token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    currentIssue = created;
    return created;
  }

  async function loadThread() {
    isLoading = true;
    loadError = '';
    render();

    try {
      const issues = await ghFetch<GitHubIssue[]>(
        `/repos/${owner}/${repo}/issues?state=open&per_page=100`,
        token || undefined
      );
      const matched = issues.find(
        (iss) =>
          (iss.body && iss.body.includes(slugMarker)) ||
          iss.title === `[评论] ${postTitle}` ||
          iss.title === `[评论] ${slug}`
      );
      currentIssue = matched ?? null;

      if (!currentIssue) {
        normalComments = [];
        reactionComments = [];
        syncMyReactionsFromLoaded();
        isLoading = false;
        render();
        return;
      }

      const allComments = await ghFetch<GitHubComment[]>(
        `/repos/${owner}/${repo}/issues/${currentIssue.number}/comments?per_page=100`,
        token || undefined
      );

      normalComments = [];
      reactionComments = [];
      for (const c of allComments) {
        const parsed = parseReactionComment(c.body);
        if (parsed) {
          reactionComments.push({ comment: c, map: parsed });
        } else {
          normalComments.push(c);
        }
      }

      syncMyReactionsFromLoaded();
      isLoading = false;
      render();
    } catch (err) {
      isLoading = false;
      loadError =
        err instanceof Error
          ? `评论加载失败（${err.message}），登录 GitHub 后可解除匿名速率限制。`
          : '评论加载失败。';
      render();
    }
  }

  async function submitComment() {
    const textarea = root!.querySelector<HTMLTextAreaElement>('#comment-textarea');
    const body = (textarea?.value ?? '').trim();
    if (!body) {
      statusText = '请先输入评论内容';
      statusIsError = true;
      render();
      return;
    }
    if (!token || !currentUser) {
      statusText = '请先登录 GitHub';
      statusIsError = true;
      render();
      return;
    }

    isSubmitting = true;
    statusText = '';
    statusIsError = false;
    render();

    try {
      const issue = await ensureIssueExists();
      const created = await ghFetch<GitHubComment>(
        `/repos/${owner}/${repo}/issues/${issue.number}/comments`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({ body }),
        }
      );
      normalComments.push(created);
      if (textarea) textarea.value = '';
      composerMode = 'write';
      isSubmitting = false;
      render();
      // Clear textarea after re-render
      const nextTa = root!.querySelector<HTMLTextAreaElement>('#comment-textarea');
      if (nextTa) nextTa.value = '';
    } catch (err) {
      isSubmitting = false;
      statusText = err instanceof Error ? `发送失败：${err.message}` : '发送失败';
      statusIsError = true;
      render();
    }
  }

  async function deleteComment(commentId: number) {
    if (!token || !currentUser) return;
    try {
      statusText = '';
      statusIsError = false;
      await ghFetch<void>(`/repos/${owner}/${repo}/issues/comments/${commentId}`, token, {
        method: 'DELETE',
      });
      normalComments = normalComments.filter((c) => c.id !== commentId);
      pendingDeleteId = null;
      render();
    } catch (err) {
      pendingDeleteId = null;
      statusText = err instanceof Error ? `删除失败：${err.message}` : '删除失败';
      statusIsError = true;
      render();
    }
  }

  async function toggleReaction(target: string, emojiKey: string) {
    if (!token || !currentUser) {
      statusText = '请先登录 GitHub 再贴表情';
      statusIsError = true;
      tokenDrawerOpen = !hasOAuth;
      render();
      return;
    }

    const prevMap = JSON.parse(JSON.stringify(myReactionMap)) as ReactionMap;
    const currentList = Array.isArray(myReactionMap[target]) ? [...myReactionMap[target]] : [];
    const idx = currentList.indexOf(emojiKey);
    if (idx >= 0) {
      currentList.splice(idx, 1);
    } else {
      currentList.push(emojiKey);
    }
    if (currentList.length === 0) delete myReactionMap[target];
    else myReactionMap[target] = currentList;

    // Optimistic UI render
    statusText = '';
    statusIsError = false;
    render();

    try {
      const issue = await ensureIssueExists();
      const serialized = serializeReactionComment(myReactionMap);

      if (myReactionComment) {
        const updated = await ghFetch<GitHubComment>(
          `/repos/${owner}/${repo}/issues/comments/${myReactionComment.id}`,
          token,
          {
            method: 'PATCH',
            body: JSON.stringify({ body: serialized }),
          }
        );
        myReactionComment = updated;
        const rcIdx = reactionComments.findIndex((r) => r.comment.id === updated.id);
        if (rcIdx >= 0) {
          reactionComments[rcIdx] = { comment: updated, map: JSON.parse(JSON.stringify(myReactionMap)) };
        }
      } else {
        const created = await ghFetch<GitHubComment>(
          `/repos/${owner}/${repo}/issues/${issue.number}/comments`,
          token,
          {
            method: 'POST',
            body: JSON.stringify({ body: serialized }),
          }
        );
        myReactionComment = created;
        reactionComments.push({ comment: created, map: JSON.parse(JSON.stringify(myReactionMap)) });
      }
    } catch (err) {
      // Revert optimistic change on failure
      myReactionMap = prevMap;
      statusText = err instanceof Error ? `贴表情失败：${err.message}` : '贴表情失败';
      statusIsError = true;
      render();
    }
  }

  async function toggleIssueLock() {
    if (!token || !currentUser || !isModerator(currentUser.login) || isLoading || loadError || isLockUpdating) {
      return;
    }
    const wasLocked = Boolean(currentIssue?.locked);
    if (wasLocked && !currentIssue) return;

    isLockUpdating = true;
    try {
      statusText = wasLocked ? '正在解除评论锁定…' : '正在锁定评论区…';
      statusIsError = false;
      render();

      const targetIssue = wasLocked ? currentIssue! : await ensureIssueExists();
      if (wasLocked) {
        await ghFetch<void>(`/repos/${owner}/${repo}/issues/${targetIssue.number}/lock`, token, {
          method: 'DELETE',
        });
      } else {
        await ghFetch<void>(`/repos/${owner}/${repo}/issues/${targetIssue.number}/lock`, token, {
          method: 'PUT',
          body: JSON.stringify({ lock_reason: 'spam' }),
        });
      }
      targetIssue.locked = !wasLocked;
      currentIssue = targetIssue;
      statusText = currentIssue.locked ? '已锁定本文评论区' : '已解除评论区锁定';
      statusIsError = false;
    } catch (err) {
      statusText = err instanceof Error ? `操作失败：${err.message}` : '锁定操作失败';
      statusIsError = true;
    } finally {
      isLockUpdating = false;
      render();
    }
  }

  function bindSectionEvents() {
    root!.querySelector('#gh-lock-toggle-btn')?.addEventListener('click', () => {
      void toggleIssueLock();
    });
    root!.querySelector('#gh-oauth-btn')?.addEventListener('click', startOAuthLogin);
    root!.querySelector('[data-trigger-oauth]')?.addEventListener('click', startOAuthLogin);

    root!.querySelector('#gh-token-toggle-btn')?.addEventListener('click', () => {
      tokenDrawerOpen = !tokenDrawerOpen;
      render();
    });
    root!.querySelector('[data-trigger-token]')?.addEventListener('click', () => {
      tokenDrawerOpen = true;
      render();
      setTimeout(() => root!.querySelector<HTMLInputElement>('#gh-token-input')?.focus(), 20);
    });
    root!.querySelector('#gh-token-cancel-btn')?.addEventListener('click', () => {
      tokenDrawerOpen = false;
      render();
    });
    root!.querySelector('#gh-token-submit-btn')?.addEventListener('click', () => {
      const val = root!.querySelector<HTMLInputElement>('#gh-token-input')?.value ?? '';
      void loginWithToken(val);
    });
    root!.querySelector('#gh-token-input')?.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter') {
        const val = (e.target as HTMLInputElement).value;
        void loginWithToken(val);
      }
    });

    root!.querySelector('#gh-logout-btn')?.addEventListener('click', () => {
      clearSession();
      token = '';
      currentUser = null;
      myReactionComment = null;
      myReactionMap = {};
      pendingDeleteId = null;
      statusText = '';
      render();
    });

    root!.querySelectorAll<HTMLButtonElement>('[data-composer-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        composerMode = btn.dataset.composerTab === 'preview' ? 'preview' : 'write';
        render();
      });
    });

    root!.querySelector('#comment-submit-btn')?.addEventListener('click', () => {
      void submitComment();
    });

    root!.querySelector('#comment-textarea')?.addEventListener('keydown', (e) => {
      const ke = e as KeyboardEvent;
      if ((ke.ctrlKey || ke.metaKey) && ke.key === 'Enter') {
        ke.preventDefault();
        void submitComment();
      }
    });

    root!.querySelectorAll<HTMLButtonElement>('[data-open-emoji]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const mode = btn.dataset.openEmoji === 'insert' ? 'insert' : 'react';
        const target = btn.dataset.reactTarget || 'post';
        positionAndOpenPopover(btn, mode, target);
      });
    });

    root!.querySelectorAll<HTMLButtonElement>('[data-react-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.reactToggle!;
        const target = btn.dataset.reactTarget!;
        void toggleReaction(target, key);
      });
    });

    root!.querySelectorAll<HTMLButtonElement>('[data-del-ask]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pendingDeleteId = Number(btn.dataset.delAsk);
        render();
      });
    });

    root!.querySelectorAll<HTMLButtonElement>('[data-del-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pendingDeleteId = null;
        render();
      });
    });

    root!.querySelectorAll<HTMLButtonElement>('[data-del-confirm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.delConfirm);
        void deleteComment(id);
      });
    });
  }

  // Close popover when clicking outside or pressing Escape
  const onDocClick = (e: MouseEvent) => {
    if (!popoverOpen || !popoverEl) return;
    const target = e.target as Node;
    if (popoverEl.contains(target)) return;
    if ((target as HTMLElement).closest?.('[data-open-emoji]')) return;
    popoverOpen = false;
    renderPopover();
  };
  const onDocKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && popoverOpen) {
      popoverOpen = false;
      renderPopover();
    }
  };

  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onDocKey);
  cleanups.push(() => {
    document.removeEventListener('click', onDocClick);
    document.removeEventListener('keydown', onDocKey);
    popoverOpen = false;
    popoverEl?.classList.remove('is-open');
  });

  activeCleanup = () => {
    cleanups.forEach((fn) => fn());
  };

  // Preload single QQ sprite sheet in background so opening the picker is instant
  preloadSprite();

  // Boot: handle OAuth callback first if present, then verify/load comments
  void (async () => {
    await handleOAuthCallbackIfPresent();
    if (token && !currentUser) {
      try {
        currentUser = await ghFetch<GitHubUser>('/user', token);
        saveSession(token, currentUser);
      } catch {
        clearSession();
        token = '';
        currentUser = null;
      }
    }
    await loadThread();
  })();
}
