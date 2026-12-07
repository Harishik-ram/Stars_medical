/**
 * STARS admin login service (Cloudflare Worker).
 *
 * What it does, in plain English:
 * The admin panel opens this service in a small popup. The popup shows an
 * email + password form. If the details are right, the service hands the admin
 * panel a GitHub key that can only edit the website's own files. The client
 * never sees GitHub.
 *
 * Secrets (set with `wrangler secret put`, never written in this file):
 *   ADMIN_EMAIL          the one email allowed to log in
 *   ADMIN_PASSWORD_HASH  made by `node hash-password.mjs` (the password itself is never stored)
 *   GITHUB_TOKEN         fine-grained token: this repository only, Contents read/write
 * Plain settings (wrangler.toml [vars]):
 *   ALLOWED_ORIGINS      comma separated list of sites allowed to receive the key
 * Optional KV binding:
 *   LOGIN_ATTEMPTS       if present, 5 wrong passwords lock that visitor out for 15 minutes
 */

const PROVIDER = 'github';
const MAX_ATTEMPTS = 5;
const LOCK_SECONDS = 15 * 60;

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

const securityHeaders = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};

const page = (body, status = 200) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>STARS Website Admin</title><style>
    body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f7f9f8;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#12313a}
    main{width:min(360px,calc(100vw - 48px));padding:28px;background:#fff;border:1px solid #dfe7e8;border-radius:16px}
    h1{margin:0 0 6px;font-size:22px}p{margin:0 0 18px;font-size:16px;color:#4b6168}
    label{display:block;margin:0 0 14px;font-size:14px;font-weight:600}
    input{display:block;box-sizing:border-box;width:100%;margin-top:6px;padding:12px;font-size:16px;border:1px solid #b9c7ca;border-radius:10px}
    button{width:100%;padding:13px;font-size:16px;font-weight:700;color:#fff;background:#0b5366;border:0;border-radius:10px;cursor:pointer}
    .error{padding:10px 12px;margin:0 0 16px;font-size:14px;color:#8a1c22;background:#fdecec;border:1px solid #f3c2c5;border-radius:10px}
    </style></head><body><main>${body}</main></body></html>`,
    { status, headers: securityHeaders },
  );

const loginForm = (error = '') =>
  page(`<h1>STARS Website Admin</h1><p>Sign in to edit the website.</p>
    ${error ? `<div class="error" role="alert">${escapeHtml(error)}</div>` : ''}
    <form method="post" action="/login" autocomplete="on">
      <label>Email<input type="email" name="email" autocomplete="username" required autofocus></label>
      <label>Password<input type="password" name="password" autocomplete="current-password" required></label>
      <button type="submit">Sign in</button>
    </form>`, error ? 401 : 200);

/** Final page: passes the key to the admin panel, but only if it is one of our own sites. */
const successPage = (token, allowedOrigins) =>
  page(`<h1>Signed in</h1><p>You can close this window if it does not close by itself.</p>
    <script>
      (() => {
        const allowed = ${JSON.stringify(allowedOrigins)};
        const handshake = 'authorizing:${PROVIDER}';
        const message = 'authorization:${PROVIDER}:success:' + JSON.stringify({ provider: '${PROVIDER}', token: ${JSON.stringify(token)} });
        window.addEventListener('message', ({ data, origin }) => {
          if (data !== handshake || !allowed.includes(origin)) return;
          window.opener?.postMessage(message, origin);
        });
        window.opener?.postMessage(handshake, '*');
      })();
    </script>`);

/** Used when the email/password were typed on the admin page itself: report the problem back there and close. */
const errorPage = (messageText, allowedOrigins) =>
  page(`<h1>Could not sign in</h1><p>${escapeHtml(messageText)}</p>
    <script>
      (() => {
        const allowed = ${JSON.stringify(allowedOrigins)};
        const handshake = 'authorizing:${PROVIDER}';
        const message = 'authorization:${PROVIDER}:error:' + JSON.stringify({ provider: '${PROVIDER}', error: ${JSON.stringify(messageText)} });
        window.addEventListener('message', ({ data, origin }) => {
          if (data !== handshake || !allowed.includes(origin)) return;
          window.opener?.postMessage(message, origin);
          setTimeout(() => window.close(), 150);
        });
        window.opener?.postMessage(handshake, '*');
      })();
    </script>`, 401);

const fromBase64 = (text) => Uint8Array.from(atob(text), (ch) => ch.charCodeAt(0));

/** Checks a password against a stored hash of the form pbkdf2$<iterations>$<salt>$<hash>. */
async function passwordMatches(password, stored) {
  const [scheme, iterations, saltB64, hashB64] = String(stored || '').split('$');
  if (scheme !== 'pbkdf2' || !iterations || !saltB64 || !hashB64) return false;
  const expected = fromBase64(hashB64);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(saltB64), iterations: Number(iterations) },
    key,
    expected.length * 8,
  );
  const actual = new Uint8Array(bits);
  let difference = actual.length ^ expected.length;
  for (let i = 0; i < expected.length; i += 1) difference |= actual[i] ^ expected[i];
  return difference === 0;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const allowedOrigins = String(env.ALLOWED_ORIGINS || '').split(',').map((item) => item.trim()).filter(Boolean);

    if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD_HASH || !env.GITHUB_TOKEN || !allowedOrigins.length) {
      return page('<h1>Not set up yet</h1><p>The login service is missing its settings. See auth-worker/README.md.</p>', 500);
    }

    if (request.method === 'GET' && (url.pathname === '/auth' || url.pathname === '/')) {
      return loginForm();
    }

    if (request.method === 'POST' && url.pathname === '/login') {
      // Only accept the form when it was sent from this service's own page.
      // The form may come from two places only: this service's own page, or the
      // admin page of one of our own sites (ALLOWED_ORIGINS). Anything else is refused.
      const origin = request.headers.get('Origin');
      const fetchSite = request.headers.get('Sec-Fetch-Site');
      const fromAdminPage = allowedOrigins.includes(origin);
      const fromOwnPage = fetchSite ? fetchSite === 'same-origin' : origin === url.origin;
      if (!fromAdminPage && !fromOwnPage) return loginForm('Please try again.');
      const fail = (text) => (fromAdminPage ? errorPage(text, allowedOrigins) : loginForm(text));

      const visitor = request.headers.get('CF-Connecting-IP') || 'unknown';
      const attemptsKey = `attempts:${visitor}`;
      const attempts = env.LOGIN_ATTEMPTS ? Number(await env.LOGIN_ATTEMPTS.get(attemptsKey)) || 0 : 0;
      if (attempts >= MAX_ATTEMPTS) return fail('Too many wrong attempts. Please wait 15 minutes and try again.');

      const form = await request.formData();
      const email = String(form.get('email') || '').trim().toLowerCase();
      const password = String(form.get('password') || '');

      const emailOk = email === String(env.ADMIN_EMAIL).trim().toLowerCase();
      const passwordOk = await passwordMatches(password, env.ADMIN_PASSWORD_HASH);

      if (!emailOk || !passwordOk) {
        if (env.LOGIN_ATTEMPTS) await env.LOGIN_ATTEMPTS.put(attemptsKey, String(attempts + 1), { expirationTtl: LOCK_SECONDS });
        await sleep(800);
        return fail('The email or password is not correct.');
      }

      if (env.LOGIN_ATTEMPTS) await env.LOGIN_ATTEMPTS.delete(attemptsKey);
      return successPage(env.GITHUB_TOKEN, allowedOrigins);
    }

    return page('<h1>Page not found</h1>', 404);
  },
};
