import { defineConfig } from 'astro/config';
import remarkGfm from 'remark-gfm';
import rehypeSlug from 'rehype-slug';
import rehypeAutolinkHeadings from 'rehype-autolink-headings';
import { rehypeExternalLinks } from './src/plugins/rehype-external-links.mjs';
import { rehypeLazyImages } from './src/plugins/rehype-lazy-images.mjs';

export default defineConfig({
  site: 'https://bestchtholly.com',
  output: 'static',
  trailingSlash: 'ignore',
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'hover',
  },
  markdown: {
    remarkPlugins: [remarkGfm],
    remarkRehype: {
      footnoteLabel: '注释',
      footnoteBackLabel: '返回正文',
    },
    rehypePlugins: [
      rehypeSlug,
      [
        rehypeAutolinkHeadings,
        {
          behavior: 'append',
          properties: {
            className: ['heading-anchor'],
            ariaLabel: '小节链接',
          },
          content: [],
        },
      ],
      rehypeExternalLinks,
      rehypeLazyImages,
    ],
    shikiConfig: {
      themes: {
        light: 'github-light',
        dark: 'github-dark-dimmed',
      },
      wrap: false,
    },
  },
});
