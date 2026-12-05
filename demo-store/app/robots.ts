import type { MetadataRoute } from 'next';

// Our own store: the agent may read every product page. Admin and API stay out of indexes.
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/api/'] }] };
}
