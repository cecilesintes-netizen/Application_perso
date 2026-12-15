// API de Mon Budget — Cloudflare Pages Functions + D1.
// Toutes les routes sont sous /api/… ; les données de chaque utilisateur sont privées.

const COOKIE = 'mb_session';
const SESSION_DAYS = 90;          // durée de la connexion sur un appareil
const UNLOCK_MINUTES = 15;        // après 15 min sans activité, le code PIN est redemandé
const MAX_PIN_FAILURES = 5;       // au-delà, il faut se reconnecter avec e-mail + mot de passe
const PBKDF2_ITERATIONS = 100000;
const KINDS = new Set(['settings', 'account', 'category', 'tx', 'schedule', 'goal', 'goalentry', 'budget', 'plan', 'review']);
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_ITEM_BYTES = 64 * 1024;
const MAX_PHOTO_BYTES = 1.5 * 1024 * 1024;

const now = () => Date.now();
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
const fail = (status, error, extra = {}) => json({ error, ...extra }, status);

/* ---------------- Cryptographie ---------------- */
const enc = new TextEncoder();
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex) => new Uint8Array(hex.match(/.{2}/g).map((h) => parseInt(h, 16)));
const randomHex = (n) => toHex(crypto.getRandomValues(new Uint8Array(n)));

async function pbkdf2(secret, saltHex) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations: PBKDF2_ITERATIONS },
    key,
    256,
  );
  return toHex(bits);
}
async function sha256(text) {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/* ---------------- Sessions ---------------- */
function readCookie(req) {
  const m = (req.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`));
  return m ? m[1] : null;
}
function sessionCookie(token, maxAgeSeconds) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSeconds}`;
}
async function createSession(env, userId) {
  const token = randomHex(32);
  const t = now();
  await env.DB.prepare(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at, unlocked_until, pin_failures) VALUES (?, ?, ?, ?, ?, 0)',
  ).bind(await sha256(token), userId, t, t + SESSION_DAYS * 86400e3, t + UNLOCK_MINUTES * 60e3).run();
  return sessionCookie(token, SESSION_DAYS * 86400);
}
async function getSession(env, req) {
  const token = readCookie(req);
  if (!token) return null;
  const hash = await sha256(token);
  const s = await env.DB.prepare(
    'SELECT s.*, u.email, u.name, u.pin_hash, u.pin_salt FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?',
  ).bind(hash).first();
  if (!s) return null;
  if (s.expires_at < now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run();
    return null;
  }
  return { ...s, hash };
}

/* ---------------- Limitation des tentatives ---------------- */
async function tooManyAttempts(env, key, max, windowMs) {
  const row = await env.DB.prepare('SELECT count, window_start FROM attempts WHERE key = ?').bind(key).first();
  const t = now();
  if (!row || t - row.window_start > windowMs) {
    await env.DB.prepare('INSERT OR REPLACE INTO attempts (key, count, window_start) VALUES (?, 1, ?)').bind(key, t).run();
    return false;
  }
  if (row.count >= max) return true;
  await env.DB.prepare('UPDATE attempts SET count = count + 1 WHERE key = ?').bind(key).run();
  return false;
}

/* ---------------- Validation ---------------- */
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const PIN_RE = /^\d{4}$/;
async function body(req) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

/* ---------------- Création automatique des tables (au premier appel) ---------------- */
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users ( id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL DEFAULT '', pass_hash TEXT NOT NULL, pass_salt TEXT NOT NULL, pin_hash TEXT NOT NULL, pin_salt TEXT NOT NULL, created_at INTEGER NOT NULL )`,
  `CREATE TABLE IF NOT EXISTS sessions ( token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, unlocked_until INTEGER NOT NULL DEFAULT 0, pin_failures INTEGER NOT NULL DEFAULT 0 )`,
  `CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS items ( user_id TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (user_id, kind, id) )`,
  `CREATE TABLE IF NOT EXISTS photos ( id TEXT PRIMARY KEY, user_id TEXT NOT NULL, mime TEXT NOT NULL, bytes BLOB NOT NULL, created_at INTEGER NOT NULL )`,
  `CREATE TABLE IF NOT EXISTS attempts ( key TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start INTEGER NOT NULL )`,
];
let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch(SCHEMA.map((q) => env.DB.prepare(q)));
  schemaReady = true;
}

/* ---------------- Routes ---------------- */
export async function onRequest(ctx) {
  const { request: req, env, params } = ctx;
  const parts = params.path || [];
  const path = '/' + parts.join('/');
  const method = req.method;

  if (!env.DB) return fail(500, 'La base de données n’est pas reliée au site (liaison « DB » manquante).');
  // Protection CSRF : toute requête qui modifie quelque chose doit venir de l'application.
  if (method !== 'GET' && req.headers.get('x-requested-with') !== 'mon-budget') return fail(403, 'Requête refusée.');

  try {
    await ensureSchema(env);
    /* ----- Authentification ----- */
    if (path === '/auth/register' && method === 'POST') return await register(env, req);
    if (path === '/auth/login' && method === 'POST') return await login(env, req);

    const session = await getSession(env, req);
    if (!session) return fail(401, 'Non connecté.');

    if (path === '/auth/me' && method === 'GET') {
      return json({ user: { email: session.email, name: session.name }, unlocked: session.unlocked_until > now() });
    }
    if (path === '/auth/pin' && method === 'POST') return await checkPin(env, req, session);
    if (path === '/auth/lock' && method === 'POST') {
      await env.DB.prepare('UPDATE sessions SET unlocked_until = 0 WHERE token_hash = ?').bind(session.hash).run();
      return json({ ok: true });
    }
    if (path === '/auth/logout' && method === 'POST') {
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(session.hash).run();
      return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
    }

    /* ----- Tout le reste demande une session déverrouillée par le code PIN ----- */
    if (session.unlocked_until <= now()) return fail(423, 'Code PIN requis.');
    // Prolonge le déverrouillage tant que l'application est utilisée.
    if (session.unlocked_until - now() < (UNLOCK_MINUTES - 1) * 60e3) {
      await env.DB.prepare('UPDATE sessions SET unlocked_until = ? WHERE token_hash = ?')
        .bind(now() + UNLOCK_MINUTES * 60e3, session.hash).run();
    }
    const uid = session.user_id;

    if (path === '/auth/change-password' && method === 'POST') return await changeSecret(env, req, uid, 'password');
    if (path === '/auth/change-pin' && method === 'POST') return await changeSecret(env, req, uid, 'pin');

    if (path === '/items' && method === 'GET') {
      const { results } = await env.DB.prepare('SELECT kind, id, data FROM items WHERE user_id = ?').bind(uid).all();
      return json({ items: results.map((r) => ({ kind: r.kind, id: r.id, data: JSON.parse(r.data) })) });
    }
    if (path === '/items/batch' && method === 'POST') {
      const { ops } = await body(req);
      if (!Array.isArray(ops) || ops.length > 500) return fail(400, 'Lot invalide.');
      const stmts = [];
      for (const op of ops) {
        const err = checkItem(op.kind, op.id, op.data, op.op === 'delete');
        if (err) return fail(400, err);
        stmts.push(itemStatement(env, uid, op));
      }
      if (stmts.length) await env.DB.batch(stmts);
      return json({ ok: true });
    }
    if (parts[0] === 'items' && parts.length === 3) {
      const [, kind, id] = parts;
      if (method === 'PUT') {
        const { data } = await body(req);
        const err = checkItem(kind, id, data, false);
        if (err) return fail(400, err);
        await itemStatement(env, uid, { op: 'put', kind, id, data }).run();
        return json({ ok: true });
      }
      if (method === 'DELETE') {
        const err = checkItem(kind, id, null, true);
        if (err) return fail(400, err);
        await itemStatement(env, uid, { op: 'delete', kind, id }).run();
        return json({ ok: true });
      }
    }

    /* ----- Photos des objectifs ----- */
    if (path === '/photos' && method === 'POST') {
      const { dataUrl } = await body(req);
      const m = typeof dataUrl === 'string' && dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
      if (!m) return fail(400, 'Image invalide.');
      const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
      if (bytes.length > MAX_PHOTO_BYTES) return fail(413, 'Image trop lourde.');
      const id = randomHex(12);
      await env.DB.prepare('INSERT INTO photos (id, user_id, mime, bytes, created_at) VALUES (?, ?, ?, ?, ?)')
        .bind(id, uid, m[1], bytes, now()).run();
      return json({ id });
    }
    if (parts[0] === 'photos' && parts.length === 2 && /^[a-f0-9]{24}$/.test(parts[1])) {
      if (method === 'GET') {
        const p = await env.DB.prepare('SELECT mime, bytes FROM photos WHERE id = ? AND user_id = ?').bind(parts[1], uid).first();
        if (!p) return fail(404, 'Photo introuvable.');
        return new Response(new Uint8Array(p.bytes), {
          headers: { 'content-type': p.mime, 'cache-control': 'private, max-age=31536000, immutable' },
        });
      }
      if (method === 'DELETE') {
        await env.DB.prepare('DELETE FROM photos WHERE id = ? AND user_id = ?').bind(parts[1], uid).run();
        return json({ ok: true });
      }
    }

    return fail(404, 'Route inconnue.');
  } catch (e) {
    console.error(e);
    return fail(500, 'Erreur du serveur. Réessayez dans un instant.');
  }
}

function checkItem(kind, id, data, isDelete) {
  if (!KINDS.has(kind)) return 'Type de donnée inconnu.';
  if (typeof id !== 'string' || !ID_RE.test(id)) return 'Identifiant invalide.';
  if (isDelete) return null;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return 'Donnée invalide.';
  if (JSON.stringify(data).length > MAX_ITEM_BYTES) return 'Donnée trop volumineuse.';
  return null;
}
function itemStatement(env, uid, op) {
  if (op.op === 'delete') {
    return env.DB.prepare('DELETE FROM items WHERE user_id = ? AND kind = ? AND id = ?').bind(uid, op.kind, op.id);
  }
  return env.DB.prepare(
    'INSERT INTO items (user_id, kind, id, data, updated_at) VALUES (?, ?, ?, ?, ?) ' +
      'ON CONFLICT(user_id, kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at',
  ).bind(uid, op.kind, op.id, JSON.stringify({ ...op.data, id: op.id }), now());
}

async function register(env, req) {
  const { email, password, pin, name, inviteCode } = await body(req);
  if (!env.INVITE_CODE) return fail(403, 'Les inscriptions sont fermées (aucun code d’invitation configuré).');
  if (!safeEqual(String(inviteCode || ''), env.INVITE_CODE)) {
    const ip = req.headers.get('cf-connecting-ip') || 'local';
    if (await tooManyAttempts(env, 'invite:' + ip, 10, 3600e3)) return fail(429, 'Trop d’essais. Réessayez plus tard.');
    return fail(403, 'Code d’invitation incorrect.');
  }
  const mail = String(email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(mail)) return fail(400, 'Adresse e-mail invalide.');
  if (typeof password !== 'string' || password.length < 8) return fail(400, 'Le mot de passe doit faire au moins 8 caractères.');
  if (!PIN_RE.test(String(pin || ''))) return fail(400, 'Le code PIN doit comporter 4 chiffres.');
  const max = Number(env.MAX_USERS || 2);
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
  if (n >= max) return fail(403, `Le nombre maximum de comptes (${max}) est atteint.`);
  if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(mail).first()) return fail(409, 'Un compte existe déjà avec cette adresse.');

  const id = randomHex(12);
  const passSalt = randomHex(16);
  const pinSalt = randomHex(16);
  await env.DB.prepare(
    'INSERT INTO users (id, email, name, pass_hash, pass_salt, pin_hash, pin_salt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(id, mail, String(name || '').slice(0, 60), await pbkdf2(password, passSalt), passSalt, await pbkdf2(String(pin), pinSalt), pinSalt, now()).run();
  return json({ ok: true, user: { email: mail, name } }, 201, { 'set-cookie': await createSession(env, id) });
}

async function login(env, req) {
  const { email, password } = await body(req);
  const mail = String(email || '').trim().toLowerCase();
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  if (await tooManyAttempts(env, 'login:' + mail + ':' + ip, 8, 15 * 60e3)) {
    return fail(429, 'Trop de tentatives. Réessayez dans 15 minutes.');
  }
  const u = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(mail).first();
  // On calcule le hachage même si l'utilisateur n'existe pas, pour ne pas révéler les adresses inscrites.
  const hash = await pbkdf2(String(password || ''), u ? u.pass_salt : '00'.repeat(16));
  if (!u || !safeEqual(hash, u.pass_hash)) return fail(401, 'E-mail ou mot de passe incorrect.');
  await env.DB.prepare('DELETE FROM attempts WHERE key = ?').bind('login:' + mail + ':' + ip).run();
  return json({ ok: true, user: { email: u.email, name: u.name } }, 200, { 'set-cookie': await createSession(env, u.id) });
}

async function checkPin(env, req, session) {
  const { pin } = await body(req);
  const ok = PIN_RE.test(String(pin || '')) && safeEqual(await pbkdf2(String(pin), session.pin_salt), session.pin_hash);
  if (!ok) {
    const failures = session.pin_failures + 1;
    if (failures >= MAX_PIN_FAILURES) {
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(session.hash).run();
      return fail(401, 'Trop d’erreurs de code. Reconnectez-vous avec votre e-mail et votre mot de passe.', { relogin: true });
    }
    await env.DB.prepare('UPDATE sessions SET pin_failures = ? WHERE token_hash = ?').bind(failures, session.hash).run();
    return fail(403, `Code incorrect. Encore ${MAX_PIN_FAILURES - failures} essai(s).`);
  }
  await env.DB.prepare('UPDATE sessions SET unlocked_until = ?, pin_failures = 0 WHERE token_hash = ?')
    .bind(now() + UNLOCK_MINUTES * 60e3, session.hash).run();
  return json({ ok: true });
}

async function changeSecret(env, req, uid, what) {
  const { currentPassword, newValue } = await body(req);
  const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(uid).first();
  if (!safeEqual(await pbkdf2(String(currentPassword || ''), u.pass_salt), u.pass_hash)) return fail(403, 'Mot de passe actuel incorrect.');
  const salt = randomHex(16);
  if (what === 'password') {
    if (typeof newValue !== 'string' || newValue.length < 8) return fail(400, 'Le mot de passe doit faire au moins 8 caractères.');
    await env.DB.prepare('UPDATE users SET pass_hash = ?, pass_salt = ? WHERE id = ?').bind(await pbkdf2(newValue, salt), salt, uid).run();
  } else {
    if (!PIN_RE.test(String(newValue || ''))) return fail(400, 'Le code PIN doit comporter 4 chiffres.');
    await env.DB.prepare('UPDATE users SET pin_hash = ?, pin_salt = ? WHERE id = ?').bind(await pbkdf2(String(newValue), salt), salt, uid).run();
  }
  return json({ ok: true });
}
