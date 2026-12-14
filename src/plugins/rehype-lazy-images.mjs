import { visit } from 'unist-util-visit';

/**
 * Ensures every Markdown image defaults to native lazy loading and async decoding.
 */
export function rehypeLazyImages() {
  return (tree) => {
    visit(tree, 'element', (node) => {
      if (node.tagName !== 'img') return;
      const props = (node.properties ??= {});
      if (!props.loading) props.loading = 'lazy';
      if (!props.decoding) props.decoding = 'async';
    });
  };
}
