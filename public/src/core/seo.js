// Keeps <head> right for the page in view: title, description, canonical, social cards, robots and the
// schema.org JSON-LD. Public pages take their metadata from config/seo.js; every other page (portal,
// console, sign-in, gate) is marked noindex.
import { metaFor, jsonLdFor, ORIGIN } from '../config/seo.js';

const set = (selector, attr, value, make) => {
  let el = document.head.querySelector(selector);
  if (!el) { el = document.createElement(make.tag); Object.entries(make.attrs).forEach(([k, v]) => el.setAttribute(k, v)); document.head.append(el); }
  el.setAttribute(attr, value);
};
const meta = (name, value) => set(`meta[name="${name}"]`, 'content', value, { tag: 'meta', attrs: { name } });
const prop = (property, value) => set(`meta[property="${property}"]`, 'content', value, { tag: 'meta', attrs: { property } });

export function applySeo(path, route = {}) {
  const m = metaFor(path);
  const canonical = m ? m.canonical : ORIGIN + path;
  set('link[rel="canonical"]', 'href', canonical, { tag: 'link', attrs: { rel: 'canonical' } });
  prop('og:url', canonical);
  if (!m) {
    meta('robots', 'noindex, nofollow');
    // Portal and console titles are set by their shell; other pages without their own get the route's.
    if (!route.area && route.title) document.title = `${route.title} · Vigilance Homes`;
    return;
  }
  document.title = m.title;
  meta('robots', m.robots);
  meta('description', m.description);
  prop('og:title', m.title);
  prop('og:description', m.description);
  prop('og:image', m.image.url);
  prop('og:image:alt', m.image.alt);
  meta('twitter:title', m.title);
  meta('twitter:description', m.description);
  meta('twitter:image', m.image.url);
  let ld = document.getElementById('ld-json');
  if (!ld) { ld = document.createElement('script'); ld.type = 'application/ld+json'; ld.id = 'ld-json'; document.head.append(ld); }
  ld.textContent = JSON.stringify(jsonLdFor(path));
}
