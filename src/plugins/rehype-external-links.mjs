import { visit } from 'unist-util-visit';

/**
 * Enhances all hyperlinks inside Markdown content:
 * - External http(s) links get `target="_blank"`, `rel="noopener noreferrer"`,
 *   `class="md-link md-link-external"`, and `data-host` for subtle hover clarity.
 * - Internal/hash links get `class="md-link md-link-internal"`.
 */
export function rehypeExternalLinks() {
  return (tree) => {
    visit(tree, 'element', (node) => {
      if (node.tagName !== 'a') return;
      const props = (node.properties ??= {});
      const href = typeof props.href === 'string' ? props.href.trim() : '';
      if (!href) return;

      const existingClasses = Array.isArray(props.className)
        ? props.className
        : typeof props.className === 'string'
          ? props.className.split(/\s+/).filter(Boolean)
          : [];

      // Skip heading anchor self-links
      if (existingClasses.includes('heading-anchor')) return;

      const isExternal = /^https?:\/\//i.test(href);
      const isProtocol = /^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith('#') && !href.startsWith('/');

      if (isExternal) {
        props.target = '_blank';
        props.rel = 'noopener noreferrer';
        props.className = [...new Set([...existingClasses, 'md-link', 'md-link-external'])];
        try {
          const url = new URL(href);
          props['data-host'] = url.hostname.replace(/^www\./, '');
        } catch {
          // ignore malformed URL
        }
      } else if (isProtocol) {
        // mailto:, thunder:, magnet:, etc.
        props.className = [...new Set([...existingClasses, 'md-link', 'md-link-protocol'])];
      } else {
        props.className = [...new Set([...existingClasses, 'md-link', 'md-link-internal'])];
      }
    });
  };
}
