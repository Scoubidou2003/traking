/**
 * Smoke run of the API on a real server (e.g. `next start`): sign-in with the
 * refresh cookie, token rotation, business flow, public tracking, logout.
 * Usage: node test/smoke/api-flow.mjs <baseUrl> <agencyId> <password>
 */
const [base, agencyId, password] = process.argv.slice(2);
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
};
const api = async (method, path, { token, body, cookie } = {}) => {
  const res = await fetch(`${base}/api/v1${path}`, {
    method,
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(cookie && { Cookie: cookie }),
    },
    body: body && JSON.stringify(body),
    redirect: 'manual',
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, headers: res.headers };
};
const login = async email => {
  const r = await api('POST', '/auth/login', { body: { email, password } });
  const cookie = r.headers.getSetCookie().find(c => c.startsWith('refreshToken='));
  return { ...r, cookie: cookie?.split(';')[0], rawCookie: cookie };
};

const health = await api('GET', '/health/ready');
check('readiness', health.status === 200 && health.json.status === 'ok');
const bad = await api('POST', '/auth/login', { body: { email: 'owner@smoke.test', password: 'wrong-Password1!' } });
check('wrong password refused', bad.status === 401 && bad.json.message === 'Invalid credentials');

const owner = await login('owner@smoke.test');
check('owner login', owner.status === 200 && !!owner.json.accessToken);
check('refresh cookie httpOnly + SameSite=Strict', /HttpOnly/.test(owner.rawCookie) && /SameSite=Strict/.test(owner.rawCookie));
const me = await api('GET', '/auth/me', { token: owner.json.accessToken });
check('me', me.status === 200 && me.json.email === 'owner@smoke.test');
const refreshed = await api('POST', '/auth/refresh', { cookie: owner.cookie });
check('refresh rotates the session', refreshed.status === 200 && !!refreshed.json.accessToken);
const reuse = await api('POST', '/auth/refresh', { cookie: owner.cookie });
check('reused refresh token refused', reuse.status === 401);

const dispatch = await login('dispatch@smoke.test');
const created = await api('POST', '/shipments', {
  token: dispatch.json.accessToken,
  body: {
    destinationAgencyId: agencyId,
    recipient: { name: 'Claire Martin', phone: '+33612345678', addressLine1: '12 rue des Lilas', city: 'Lyon', postalCode: '69003', countryCode: 'FR' },
  },
});
check('create shipment', created.status === 201 && !!created.json.trackingNumber);
const list = await api('GET', '/shipments', { token: dispatch.json.accessToken });
check('list shipments', list.status === 200 && list.json.data?.length === 1);
const csv = await fetch(`${base}/api/v1/shipments/export.csv`, { headers: { Authorization: `Bearer ${owner.json.accessToken}` } });
check('csv export', csv.status === 200 && (csv.headers.get('content-type') ?? '').startsWith('text/csv'));
const tracking = await api('GET', `/tracking/${created.json.trackingNumber}`);
check('public tracking', tracking.status === 200);
const courier = await login('courier@smoke.test');
const forbidden = await api('POST', '/shipments', { token: courier.json.accessToken, body: {} });
check('courier cannot create shipments', forbidden.status === 403);
const anonymous = await api('GET', '/shipments');
check('anonymous refused', anonymous.status === 401);
const out = await api('POST', '/auth/logout', { token: owner.json.accessToken, cookie: owner.cookie });
check('logout clears the cookie', out.status === 200 && (out.headers.getSetCookie()[0] ?? '').includes('Expires=Thu, 01 Jan 1970'));

console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
process.exit(failures ? 1 : 0);
