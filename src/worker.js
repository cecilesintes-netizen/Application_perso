// Point d'entrée Cloudflare Workers : les pages du site viennent de public/,
// tout ce qui commence par /api/ est traité par le serveur (functions/api).
import { onRequest } from '../functions/api/[[path]].js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      const path = url.pathname.slice('/api/'.length).split('/').filter(Boolean);
      return onRequest({ request, env, params: { path }, waitUntil: (p) => ctx.waitUntil(p) });
    }
    return env.ASSETS.fetch(request);
  },
};
