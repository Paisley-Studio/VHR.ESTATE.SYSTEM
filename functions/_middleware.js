// Cloudflare Pages middleware: one canonical form for every URL, private areas kept out of search
// engines, and preview hosts (*.pages.dev) never indexed.
const PRIVATE = /^\/(admin|portal|setup|apply|join|signin|flow)(\/|$)/;

export async function onRequest(ctx) {
  const url = new URL(ctx.request.url);
  if (url.pathname.startsWith('/api/')) return ctx.next();
  if (url.pathname.length > 1 && url.pathname.endsWith('/') && !url.pathname.startsWith('/assets/')) {
    return Response.redirect(`${url.origin}${url.pathname.replace(/\/+$/, '')}${url.search}`, 301);
  }
  const res = await ctx.next();
  const type = res.headers.get('content-type') || '';
  if (!type.includes('text/html') && !url.host.endsWith('.pages.dev')) return res;
  const out = new Response(res.body, res);
  if (url.host.endsWith('.pages.dev') || PRIVATE.test(url.pathname)) out.headers.set('X-Robots-Tag', 'noindex, nofollow');
  if (type.includes('text/html')) out.headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  return out;
}
