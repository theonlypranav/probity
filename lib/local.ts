/** The browser-only build has no server, so requests are answered here by the same handlers. */
import * as h from './handlers';
export async function local(url: string, init: RequestInit = {}): Promise<Response> {
  const p = url.split('?')[0], req = new Request('http://local' + url, init);
  const c = p.match(/^\/api\/cases\/([^/]+)(\/resubmit)?$/), f = p.match(/^\/api\/files\/([^/]+)\/([^/]+)$/);
  if (p === '/api/state') return h.getState();
  if (p === '/api/reset') return h.postReset();
  if (p === '/api/run') return h.postRun(req);
  if (p === '/api/form') return h.postForm(req);
  if (p === '/api/rulebook') return h.postRulebook(req);
  if (p === '/api/rules') return h.postRule(req);
  if (p === '/api/rules/preview') return h.postPreview(req);
  if (c) return c[2] ? h.postResubmit(req, c[1]) : h.postAction(req, c[1]);
  if (f) return h.getUpload(f[1], f[2]);
  return new Response('{}', { status: 404 });
}
