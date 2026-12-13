import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { SITE } from '../config/site';
import { getPublishedPosts } from '../utils/posts';

export async function GET(context: APIContext) {
  const posts = await getPublishedPosts();
  const siteUrl = (context.site ?? new URL(SITE.siteUrl)).toString().replace(/\/+$/, '');
  const feedUrl = `${siteUrl}/rss.xml`;

  return rss({
    title: SITE.title,
    description: SITE.description,
    site: siteUrl,
    stylesheet: '/rss-style.xsl',
    xmlns: {
      atom: 'http://www.w3.org/2005/Atom',
    },
    items: posts.map((post) => ({
      title: post.title,
      pubDate: post.pubDate,
      description: post.description,
      link: `/posts/${post.slug}/`,
      categories: post.tags,
      author: SITE.author,
    })),
    customData: `<language>${SITE.locale}</language><atom:link href="${feedUrl}" rel="self" type="application/rss+xml" />`,
  });
}
