#!/usr/bin/env python3
"""Send email notifications via Resend when a new blog comment is posted.

Triggered by `.github/workflows/comment-notify.yml` on:
  - `issue_comment` (types: [created])
  - `workflow_dispatch` (manual test email)

Environment variables:
  RESEND_API_KEY     Resend API key (required unless --dry-run)
  NOTIFY_TO          Comma/newline-separated recipient email list (required)
  NOTIFY_FROM        Optional sender header (default: 雅文集 <notify@bestchtholly.com>)
  SITE_URL           Optional base site URL (default: https://bestchtholly.com)
  MODERATOR_LOGIN    Optional moderator GitHub login (default: ChthollySeniorious1105)
  GITHUB_EVENT_NAME  GitHub Actions event name
  GITHUB_EVENT_PATH  Path to GitHub Actions event JSON payload
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

RESEND_API_URL = "https://api.resend.com/emails"
DEFAULT_SITE_URL = "https://bestchtholly.com"
DEFAULT_FROM = "雅文集 <notify@bestchtholly.com>"
DEFAULT_MODERATOR = "ChthollySeniorious1105"

REACTION_PREFIX = "<!-- site-reactions-v1:"
SLUG_PATTERN = re.compile(r"<!--\s*post-slug:([^\s>]+)\s*-->")
BEIJING_TZ = timezone(timedelta(hours=8))
MAX_BODY_CHARS = 8000


def parse_recipients(raw: str) -> list[str]:
    seen: set[str] = set()
    recipients: list[str] = []
    cleaned = (raw or "").replace("\ufeff", "").replace("\u200b", "")
    for part in re.split(r"[,;\r\n]+", cleaned):
        addr = part.strip()
        if not addr:
            continue
        if not addr.isascii() or "@" not in addr or "." not in addr.split("@", 1)[-1]:
            raise ValueError("NOTIFY_TO contains a malformed or non-ASCII email entry")
        key = addr.lower()
        if key not in seen:
            seen.add(key)
            recipients.append(addr)
    return recipients


def format_beijing_time(iso_str: str | None) -> str:
    if not iso_str:
        dt = datetime.now(BEIJING_TZ)
    else:
        normalized = iso_str.strip()
        if normalized.endswith("Z"):
            normalized = normalized[:-1] + "+00:00"
        try:
            dt = datetime.fromisoformat(normalized).astimezone(BEIJING_TZ)
        except ValueError:
            return iso_str
    return dt.strftime("%Y-%m-%d %H:%M:%S (UTC+8)")


def is_blog_comment_issue(issue: dict[str, Any]) -> tuple[bool, str | None]:
    if "pull_request" in issue:
        return False, None

    issue_body = issue.get("body") or ""
    match = SLUG_PATTERN.search(issue_body)
    if match:
        return True, match.group(1).strip()

    issue_title = (issue.get("title") or "").strip()
    if issue_title.startswith("[评论]"):
        return True, None

    labels = issue.get("labels") or []
    for lbl in labels:
        if isinstance(lbl, dict) and str(lbl.get("name", "")).strip().lower() == "comments":
            return True, None

    return False, None


def is_reaction_comment(body: str) -> bool:
    return body.strip().startswith(REACTION_PREFIX)


def clean_post_title(issue_title: str, slug: str | None) -> str:
    title = (issue_title or "").strip()
    if title.startswith("[评论]"):
        title = title[len("[评论]") :].strip()
    return title or slug or "未命名文章"


def truncate_text(text: str, limit: int = MAX_BODY_CHARS) -> str:
    if len(text) <= limit:
        return text
    return text[:limit].rstrip() + "\n\n…（评论较长，请前往网页查看完整内容）"


def build_comment_email(
    event: dict[str, Any],
    site_url: str,
    moderator_login: str,
) -> tuple[str, str, str] | None:
    action = event.get("action")
    if action and action != "created":
        print(f"Skip: unsupported issue_comment action ({action}).")
        return None

    issue = event.get("issue") or {}
    comment = event.get("comment") or {}

    matched, slug = is_blog_comment_issue(issue)
    if not matched:
        print("Skip: issue is not a blog comment thread.")
        return None

    raw_body = comment.get("body") or ""
    if is_reaction_comment(raw_body):
        print("Skip: synthetic emoji reaction comment.")
        return None

    post_title = clean_post_title(issue.get("title") or "", slug)
    author = (comment.get("user") or {}).get("login") or "anonymous"
    author_url = (comment.get("user") or {}).get("html_url") or f"https://github.com/{author}"
    is_mod = author.lower() == moderator_login.lower()
    created_at = format_beijing_time(comment.get("created_at"))
    comment_html_url = comment.get("html_url") or issue.get("html_url") or site_url

    if slug:
        safe_slug = "/".join(urllib.parse.quote(seg, safe="") for seg in slug.split("/"))
        post_url = f"{site_url.rstrip('/')}/posts/{safe_slug}/#comments-root"
    else:
        post_url = comment_html_url

    body_clean = truncate_text(raw_body.replace("\r\n", "\n").strip() or "（空评论）")

    subject = f"[雅文集] {author} 评论了《{post_title}》"

    mod_tag_text = " (版主)" if is_mod else ""
    text_body = (
        f"文章：《{post_title}》\n"
        f"评论者：@{author}{mod_tag_text}\n"
        f"时间：{created_at}\n"
        f"文章评论区：{post_url}\n"
        f"GitHub 原评论：{comment_html_url}\n"
        f"\n"
        f"--- 评论内容 ---\n"
        f"{body_clean}\n"
    )

    escaped_title = html.escape(post_title)
    escaped_author = html.escape(author)
    escaped_author_url = html.escape(author_url, quote=True)
    escaped_time = html.escape(created_at)
    escaped_post_url = html.escape(post_url, quote=True)
    escaped_comment_url = html.escape(comment_html_url, quote=True)
    escaped_body_html = html.escape(body_clean).replace("\n", "<br />")

    mod_badge_html = (
        '<span style="display:inline-block;margin-left:6px;padding:1px 7px;'
        "font-size:11px;border-radius:999px;background:#F3E4DC;color:#B85A3A;"
        'vertical-align:middle;">版主</span>'
        if is_mod
        else ""
    )

    html_body = f"""<!doctype html>
<html lang="zh-CN">
<body style="margin:0;padding:24px 12px;background:#FAF9F5;color:#1A1918;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;line-height:1.7;">
  <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E8E4DC;border-radius:14px;overflow:hidden;">
    <div style="padding:20px 24px;border-bottom:1px solid #EFECE6;background:#FDFCF9;">
      <div style="font-size:12px;letter-spacing:0.08em;color:#8A8277;margin-bottom:6px;">雅文集 · 新评论提醒</div>
      <div style="font-size:18px;font-weight:700;color:#1A1918;">《{escaped_title}》</div>
    </div>
    <div style="padding:22px 24px;">
      <div style="font-size:14px;color:#5C564E;margin-bottom:16px;">
        <a href="{escaped_author_url}" style="color:#1A1918;font-weight:600;text-decoration:none;">@{escaped_author}</a>{mod_badge_html}
        <span style="margin:0 6px;color:#C5BEB3;">·</span>
        <span>{escaped_time}</span>
      </div>
      <div style="padding:16px 18px;background:#FAF9F5;border-left:3px solid #D97757;border-radius:8px;font-size:15px;color:#1A1918;word-break:break-word;">
        {escaped_body_html}
      </div>
      <div style="margin-top:22px;">
        <a href="{escaped_post_url}" style="display:inline-block;padding:10px 18px;background:#D97757;color:#FFFFFF;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">前往文章评论区查看 ↗</a>
        <a href="{escaped_comment_url}" style="display:inline-block;margin-left:10px;padding:10px 14px;color:#5C564E;text-decoration:none;font-size:13px;">GitHub 原楼层</a>
      </div>
    </div>
    <div style="padding:14px 24px;border-top:1px solid #EFECE6;font-size:12px;color:#9A9186;background:#FDFCF9;">
      本邮件由 {html.escape(site_url)} 评论监听工作流自动发送，已过滤纯表情贴纸事件。
    </div>
  </div>
</body>
</html>"""

    return subject, text_body, html_body


def build_test_email(event: dict[str, Any], site_url: str) -> tuple[str, str, str]:
    now_str = format_beijing_time(None)
    inputs = event.get("inputs") or {}
    note = str(inputs.get("note") or "").strip()
    note_line = f"备注：{note}\n" if note else ""
    note_html = (
        f'<p style="margin:12px 0 0;color:#5C564E;font-size:14px;">备注：{html.escape(note)}</p>'
        if note
        else ""
    )

    subject = "[雅文集] 评论邮件通知通道测试"
    text_body = (
        f"这是一封来自 {site_url} 的手动测试邮件。\n"
        f"触发时间：{now_str}\n"
        f"{note_line}"
        f"如果你在所有订阅邮箱里都收到了这封信，说明 Resend + GitHub Actions 评论通知已正常工作。\n"
    )
    html_body = f"""<!doctype html>
<html lang="zh-CN">
<body style="margin:0;padding:24px 12px;background:#FAF9F5;color:#1A1918;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;line-height:1.7;">
  <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E8E4DC;border-radius:14px;padding:24px;">
    <div style="font-size:12px;letter-spacing:0.08em;color:#D97757;font-weight:600;margin-bottom:8px;">雅文集 · 通知通道测试</div>
    <h2 style="margin:0 0 12px;font-size:18px;color:#1A1918;">评论邮件通知已连通</h2>
    <p style="margin:0;font-size:14px;color:#5C564E;">触发时间：{html.escape(now_str)}</p>
    {note_html}
    <p style="margin:16px 0 0;font-size:14px;color:#1A1918;">后续只要博客文章下出现新评论（自动忽略纯表情贴纸操作），这里就会实时把评论正文和直达链接送到你配置的邮箱。</p>
    <div style="margin-top:20px;">
      <a href="{html.escape(site_url, quote=True)}" style="display:inline-block;padding:9px 16px;background:#D97757;color:#FFFFFF;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">打开雅文集 ↗</a>
    </div>
  </div>
</body>
</html>"""
    return subject, text_body, html_body


def send_via_resend(
    api_key: str,
    sender: str,
    recipients: list[str],
    subject: str,
    text_body: str,
    html_body: str,
) -> str:
    payload = {
        "from": sender,
        "to": recipients,
        "subject": subject,
        "text": text_body,
        "html": html_body,
    }
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": "bestchtholly-comment-notifier/1.0",
    }

    last_err: Exception | None = None
    for attempt in range(1, 4):
        req = urllib.request.Request(RESEND_API_URL, data=data, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                raw_resp = resp.read().decode("utf-8", errors="replace")
                parsed = json.loads(raw_resp) if raw_resp else {}
                return str(parsed.get("id") or "unknown")
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="replace")
            # Redact recipient emails just in case the API echoes them back
            for addr in recipients:
                err_body = err_body.replace(addr, "[REDACTED_EMAIL]")
            if exc.code >= 500 and attempt < 3:
                last_err = RuntimeError(f"Resend HTTP {exc.code}: {err_body}")
                time.sleep(2 * attempt)
                continue
            raise RuntimeError(f"Resend HTTP {exc.code}: {err_body}") from exc
        except urllib.error.URLError as exc:
            last_err = exc
            if attempt < 3:
                time.sleep(2 * attempt)
                continue
            raise RuntimeError(f"Network error calling Resend: {exc.reason}") from exc

    raise RuntimeError(f"Resend failed after retries: {last_err}")


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(description="Notify blog comment subscribers via Resend.")
    parser.add_argument("--event-name", default=os.environ.get("GITHUB_EVENT_NAME", ""))
    parser.add_argument("--event-path", default=os.environ.get("GITHUB_EVENT_PATH", ""))
    parser.add_argument("--dry-run", action="store_true", help="Render payload without sending.")
    args = parser.parse_args()

    event_name = args.event_name.strip()
    event_path = args.event_path.strip()

    event: dict[str, Any] = {}
    if event_path:
        path_obj = Path(event_path)
        if path_obj.is_file():
            event = json.loads(path_obj.read_text(encoding="utf-8"))

    site_url = os.environ.get("SITE_URL", "").strip() or DEFAULT_SITE_URL
    sender = os.environ.get("NOTIFY_FROM", "").strip() or DEFAULT_FROM
    moderator = os.environ.get("MODERATOR_LOGIN", "").strip() or DEFAULT_MODERATOR

    if event_name == "workflow_dispatch":
        built = build_test_email(event, site_url)
    elif event_name == "issue_comment":
        built = build_comment_email(event, site_url, moderator)
    else:
        print(f"Skip: unsupported event ({event_name or 'empty'}).")
        return 0

    if built is None:
        return 0

    subject, text_body, html_body = built

    recipients = parse_recipients(os.environ.get("NOTIFY_TO", ""))
    if not recipients:
        print("Error: NOTIFY_TO secret is empty or not configured.", file=sys.stderr)
        return 1

    if args.dry_run:
        print(f"[DRY-RUN] Event: {event_name}")
        print(f"[DRY-RUN] From: {sender}")
        print(f"[DRY-RUN] Recipients: {len(recipients)} configured")
        print(f"[DRY-RUN] Subject: {subject}")
        print("[DRY-RUN] Plain-text body:")
        print(text_body)
        return 0

    api_key = os.environ.get("RESEND_API_KEY", "").strip()
    if not api_key:
        print("Error: RESEND_API_KEY secret is empty or not configured.", file=sys.stderr)
        return 1

    email_id = send_via_resend(
        api_key=api_key,
        sender=sender,
        recipients=recipients,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
    )
    print(f"Notification sent successfully (resend_id={email_id}, recipients={len(recipients)}).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
