import type { APIRoute } from 'astro';
import { formatDate, getPublishedPosts } from '../utils/posts';

export const GET: APIRoute = async () => {
  const posts = await getPublishedPosts();

  const items = posts.map((post) => ({
    title: post.title,
    url: `/posts/${post.slug}`,
    description: post.description,
    date: formatDate(post.pubDate),
    tags: post.tags,
  }));

  return new Response(JSON.stringify(items), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
