import json

COL = 'postman/nestjs-starter.postman_collection.json'
ENV = 'postman/local.postman_environment.json'
c = json.load(open(COL))

# --------------------------------------------------------------------------
# Helpers to build items
# --------------------------------------------------------------------------
def url(path):
    return {"raw": "{{baseUrl}}/" + path, "host": ["{{baseUrl}}"], "path": path.split('/')}

def item(name, method, path, body=None, auth_var=None, prereq=None, test=None):
    r = {"method": method, "header": [], "url": url(path)}
    if body is not None:
        r["header"].append({"key": "Content-Type", "value": "application/json"})
        r["body"] = {"mode": "raw", "raw": body, "options": {"raw": {"language": "json"}}}
    if auth_var:
        r["auth"] = {"type": "bearer", "bearer": [{"key": "token", "value": "{{" + auth_var + "}}", "type": "string"}]}
    it = {"name": name, "request": r, "response": []}
    ev = []
    if prereq:
        ev.append({"listen": "prerequest", "script": {"type": "text/javascript", "exec": prereq}})
    if test:
        ev.append({"listen": "test", "script": {"type": "text/javascript", "exec": test}})
    if ev:
        it["event"] = ev
    return it

def folder(name, items, prereq=None):
    f = {"name": name, "item": items}
    if prereq:
        f["event"] = [{"listen": "prerequest", "script": {"type": "text/javascript", "exec": prereq}}]
    return f

# --------------------------------------------------------------------------
# Collection-level TOTP generator (runs before every request)
# --------------------------------------------------------------------------
TOTP = [
"// Defines globalThis.genTOTP(base32Secret) — RFC 6238 TOTP (SHA1/6/30s),",
"// matching the server's otplib defaults. Used to complete the 2FA login",
"// challenge and step-up re-auth. Runs before every request.",
"const CryptoJS = require('crypto-js');",
"globalThis.genTOTP = function (secret) {",
"  if (!secret) throw new Error('genTOTP: missing secret');",
"  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';",
"  let bits = '';",
"  secret.replace(/=+$/, '').toUpperCase().replace(/\\s/g, '').split('').forEach(function (ch) {",
"    const v = A.indexOf(ch);",
"    if (v >= 0) bits += v.toString(2).padStart(5, '0');",
"  });",
"  const bytes = [];",
"  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.substr(i, 8), 2));",
"  function toWA(arr) {",
"    const w = [];",
"    for (let i = 0; i < arr.length; i++) w[i >>> 2] |= (arr[i] & 0xff) << (24 - (i % 4) * 8);",
"    return CryptoJS.lib.WordArray.create(w, arr.length);",
"  }",
"  let counter = Math.floor(Date.now() / 1000 / 30);",
"  const cb = [];",
"  for (let i = 7; i >= 0; i--) { cb[i] = counter & 0xff; counter = Math.floor(counter / 256); }",
"  const hmac = CryptoJS.HmacSHA1(toWA(cb), toWA(bytes));",
"  const hw = hmac.words, hb = [];",
"  for (let i = 0; i < 20; i++) hb[i] = (hw[i >>> 2] >>> (24 - (i % 4) * 8)) & 0xff;",
"  const o = hb[19] & 0x0f;",
"  const bin = ((hb[o] & 0x7f) << 24) | ((hb[o + 1] & 0xff) << 16) | ((hb[o + 2] & 0xff) << 8) | (hb[o + 3] & 0xff);",
"  return (bin % 1000000).toString().padStart(6, '0');",
"};",
]
c["event"] = [{"listen": "prerequest", "script": {"type": "text/javascript", "exec": TOTP}}]

# --------------------------------------------------------------------------
# Shared script fragments
# --------------------------------------------------------------------------
def login_test(prefix):
    # prefix '' for admin, 'sys' for system admin -> collection vars
    ac = 'accessToken' if prefix == '' else 'sysAccessToken'
    req = 'mfaRequired' if prefix == '' else 'sysMfaRequired'
    tok = 'mfaToken' if prefix == '' else 'sysMfaToken'
    enr = 'mfaEnrolled' if prefix == '' else 'sysMfaEnrolled'
    mcp = 'mustChangePassword' if prefix == '' else 'sysMustChangePassword'
    return [
        "const j = pm.response.json();",
        "pm.test('login accepted (200)', () => pm.response.to.have.status(200));",
        "if (j.accessToken) {",
        f"  pm.collectionVariables.set('{ac}', j.accessToken);",
        f"  pm.collectionVariables.set('{req}', 'false');",
        f"  if (j.user) pm.collectionVariables.set('{mcp}', String(j.user.mustChangePassword === true));",
        "} else {",
        f"  pm.collectionVariables.set('{req}', String(j.mfaRequired === true));",
        f"  pm.collectionVariables.set('{tok}', j.mfaToken || '');",
        f"  pm.collectionVariables.set('{enr}', String(j.mfaEnrolled === true));",
        "}",
    ]

def mfa_login_test(prefix):
    ac = 'accessToken' if prefix == '' else 'sysAccessToken'
    mcp = 'mustChangePassword' if prefix == '' else 'sysMustChangePassword'
    return [
        "pm.test('MFA login returns 200 + accessToken', () => {",
        "  pm.response.to.have.status(200);",
        "  pm.expect(pm.response.json().accessToken).to.be.a('string');",
        "});",
        "const j = pm.response.json();",
        f"pm.collectionVariables.set('{ac}', j.accessToken);",
        f"if (j.user) pm.collectionVariables.set('{mcp}', String(j.user.mustChangePassword === true));",
    ]

# --------------------------------------------------------------------------
# 01 Auth — admin bootstrap (MFA-aware)
# --------------------------------------------------------------------------
def admin_auth_items():
    items = []
    items.append(item(
        "POST /auth/login (admin)", "POST", "auth/login",
        body='{\n  "email": "{{adminEmail}}",\n  "password": "{{adminPassword}}"\n}',
        test=login_test('')))
    items.append(item(
        "POST /auth/login/mfa/enroll (first run only)", "POST", "auth/login/mfa/enroll",
        body='{\n  "mfaToken": "{{mfaToken}}"\n}',
        prereq=["if (!(pm.collectionVariables.get('mfaRequired') === 'true' && pm.collectionVariables.get('mfaEnrolled') === 'false')) pm.execution.skipRequest();"],
        test=[
            "pm.test('enrol returns a secret', () => { pm.response.to.have.status(200); pm.expect(pm.response.json().secret).to.be.a('string'); });",
            "pm.environment.set('adminMfaSecret', pm.response.json().secret);",
        ]))
    items.append(item(
        "POST /auth/login/mfa (complete challenge)", "POST", "auth/login/mfa",
        body='{\n  "mfaToken": "{{mfaToken}}",\n  "code": "{{otp}}"\n}',
        prereq=[
            "if (pm.collectionVariables.get('mfaRequired') !== 'true') { pm.execution.skipRequest(); }",
            "else { pm.collectionVariables.set('otp', globalThis.genTOTP(pm.environment.get('adminMfaSecret'))); }",
        ],
        test=mfa_login_test('')))
    items.append(item(
        "POST /auth/change-initial-password (first run only)", "POST", "auth/change-initial-password",
        body='{\n  "currentPassword": "{{adminPassword}}",\n  "newPassword": "{{adminNewPassword}}"\n}',
        prereq=["if (pm.collectionVariables.get('mustChangePassword') !== 'true') pm.execution.skipRequest();"],
        test=[
            "pm.test('Initial password changed', () => pm.response.to.have.status(200));",
            "if (pm.response.code === 200) pm.environment.set('adminPassword', pm.variables.replaceIn('{{adminNewPassword}}'));",
        ]))
    items.append(item(
        "POST /auth/login (re-login after change)", "POST", "auth/login",
        body='{\n  "email": "{{adminEmail}}",\n  "password": "{{adminPassword}}"\n}',
        prereq=["if (pm.collectionVariables.get('mustChangePassword') !== 'true') pm.execution.skipRequest();"],
        test=login_test('')))
    items.append(item(
        "POST /auth/login/mfa (re-login challenge)", "POST", "auth/login/mfa",
        body='{\n  "mfaToken": "{{mfaToken}}",\n  "code": "{{otp}}"\n}',
        prereq=[
            "if (!(pm.collectionVariables.get('mustChangePassword') === 'true' && pm.collectionVariables.get('mfaRequired') === 'true')) { pm.execution.skipRequest(); }",
            "else { pm.collectionVariables.set('otp', globalThis.genTOTP(pm.environment.get('adminMfaSecret'))); }",
        ],
        test=[
            "pm.test('Re-login returns 200 + accessToken', () => { pm.response.to.have.status(200); pm.expect(pm.response.json().accessToken).to.be.a('string'); });",
            "pm.collectionVariables.set('accessToken', pm.response.json().accessToken);",
            "pm.collectionVariables.set('mustChangePassword', 'false');",
        ]))
    items.append(item(
        "GET /auth/me", "GET", "auth/me",
        test=[
            "pm.test('Me returns the admin account', () => {",
            "  pm.response.to.have.status(200);",
            "  pm.expect(pm.response.json().email.toLowerCase()).to.eql(pm.variables.replaceIn('{{adminEmail}}').toLowerCase());",
            "});",
        ]))
    items.append(item(
        "POST /auth/refresh", "POST", "auth/refresh",
        test=[
            "pm.test('Refresh rotates the access token (cookie-based)', () => { pm.response.to.have.status(200); pm.expect(pm.response.json().accessToken).to.be.a('string'); });",
            "pm.collectionVariables.set('accessToken', pm.response.json().accessToken);",
        ]))
    items.append(item(
        "POST /auth/register", "POST", "auth/register",
        body='{\n  "email": "{{registerEmail}}",\n  "password": "E2eTesting!2345",\n  "firstName": "E2e",\n  "lastName": "Register"\n}',
        prereq=["pm.collectionVariables.set('registerEmail', `e2e.register.${Date.now()}@example.com`);"],
        test=["pm.test('Register accepted (verification email queued)', () => { pm.expect([200, 201]).to.include(pm.response.code); });"]))
    return items

# --------------------------------------------------------------------------
# Control plane (system admin) — bootstrap + step-up + tenants + feature flags
# Whole section self-skips when sysAdminEmail is not configured.
# --------------------------------------------------------------------------
SKIP_IF_NO_SYS = "if (!pm.environment.get('sysAdminEmail')) { pm.execution.skipRequest(); return; }"

def sys_auth_items():
    items = []
    items.append(item(
        "POST /auth/login (system admin)", "POST", "auth/login",
        body='{\n  "email": "{{sysAdminEmail}}",\n  "password": "{{sysAdminPassword}}"\n}',
        prereq=[SKIP_IF_NO_SYS],
        test=login_test('sys')))
    items.append(item(
        "POST /auth/login/mfa/enroll (first run only)", "POST", "auth/login/mfa/enroll",
        body='{\n  "mfaToken": "{{sysMfaToken}}"\n}',
        prereq=[SKIP_IF_NO_SYS,
                "if (!(pm.collectionVariables.get('sysMfaRequired') === 'true' && pm.collectionVariables.get('sysMfaEnrolled') === 'false')) pm.execution.skipRequest();"],
        test=[
            "pm.test('enrol returns a secret', () => { pm.response.to.have.status(200); pm.expect(pm.response.json().secret).to.be.a('string'); });",
            "pm.environment.set('sysAdminMfaSecret', pm.response.json().secret);",
        ]))
    items.append(item(
        "POST /auth/login/mfa (complete challenge)", "POST", "auth/login/mfa",
        body='{\n  "mfaToken": "{{sysMfaToken}}",\n  "code": "{{sysOtp}}"\n}',
        prereq=[SKIP_IF_NO_SYS,
                "if (pm.collectionVariables.get('sysMfaRequired') !== 'true') { pm.execution.skipRequest(); }",
                "else { pm.collectionVariables.set('sysOtp', globalThis.genTOTP(pm.environment.get('sysAdminMfaSecret'))); }"],
        test=mfa_login_test('sys')))
    items.append(item(
        "POST /auth/change-initial-password (first run only)", "POST", "auth/change-initial-password",
        body='{\n  "currentPassword": "{{sysAdminPassword}}",\n  "newPassword": "{{sysAdminNewPassword}}"\n}',
        auth_var='sysAccessToken',
        prereq=[SKIP_IF_NO_SYS,
                "if (pm.collectionVariables.get('sysMustChangePassword') !== 'true') pm.execution.skipRequest();"],
        test=[
            "pm.test('Initial password changed', () => pm.response.to.have.status(200));",
            "if (pm.response.code === 200) pm.environment.set('sysAdminPassword', pm.variables.replaceIn('{{sysAdminNewPassword}}'));",
        ]))
    items.append(item(
        "POST /auth/login (re-login after change)", "POST", "auth/login",
        body='{\n  "email": "{{sysAdminEmail}}",\n  "password": "{{sysAdminPassword}}"\n}',
        prereq=[SKIP_IF_NO_SYS,
                "if (pm.collectionVariables.get('sysMustChangePassword') !== 'true') pm.execution.skipRequest();"],
        test=login_test('sys')))
    items.append(item(
        "POST /auth/login/mfa (re-login challenge)", "POST", "auth/login/mfa",
        body='{\n  "mfaToken": "{{sysMfaToken}}",\n  "code": "{{sysOtp}}"\n}',
        prereq=[SKIP_IF_NO_SYS,
                "if (!(pm.collectionVariables.get('sysMustChangePassword') === 'true' && pm.collectionVariables.get('sysMfaRequired') === 'true')) { pm.execution.skipRequest(); }",
                "else { pm.collectionVariables.set('sysOtp', globalThis.genTOTP(pm.environment.get('sysAdminMfaSecret'))); }"],
        test=[
            "pm.test('Re-login returns 200 + accessToken', () => { pm.response.to.have.status(200); pm.expect(pm.response.json().accessToken).to.be.a('string'); });",
            "pm.collectionVariables.set('sysAccessToken', pm.response.json().accessToken);",
            "pm.collectionVariables.set('sysMustChangePassword', 'false');",
        ]))
    return items

def step_up_item(name="POST /auth/step-up (system admin)"):
    return item(
        name, "POST", "auth/step-up",
        body='{\n  "password": "{{sysAdminPassword}}",\n  "code": "{{sysOtp}}"\n}',
        auth_var='sysAccessToken',
        prereq=[SKIP_IF_NO_SYS,
                "pm.collectionVariables.set('sysOtp', globalThis.genTOTP(pm.environment.get('sysAdminMfaSecret')));"],
        test=[
            "pm.test('Step-up returns 200', () => pm.response.to.have.status(200));",
            "// The signed `stepup` cookie is stored in newman's cookie jar and",
            "// sent automatically on the @StepUp-protected mutations below.",
        ])

def tenants_items():
    items = [step_up_item()]
    items.append(item(
        "POST /tenants (create)", "POST", "tenants",
        body='{\n  "name": "E2E Tenant",\n  "slug": "{{tenantSlug}}"\n}',
        auth_var='sysAccessToken',
        prereq=[SKIP_IF_NO_SYS,
                "pm.collectionVariables.set('tenantSlug', 'e2e-' + Date.now());"],
        test=[
            "pm.test('Tenant created (201)', () => pm.response.to.have.status(201));",
            "pm.collectionVariables.set('tenantId', pm.response.json().id);",
        ]))
    items.append(item(
        "POST /tenants (403 without step-up)", "POST", "tenants",
        body='{\n  "name": "No StepUp",\n  "slug": "{{tenantSlugNo}}"\n}',
        auth_var='sysAccessToken',
        prereq=[SKIP_IF_NO_SYS,
                "// Clear the step-up cookie so this mutation is denied.",
                "const jar = pm.cookies.jar();",
                "jar.clear(pm.environment.get('baseUrl'), function () {});",
                "pm.collectionVariables.set('tenantSlugNo', 'e2e-nostepup-' + Date.now());"],
        test=[
            "pm.test('Denied without step-up (403 STEP_UP_REQUIRED)', () => {",
            "  pm.response.to.have.status(403);",
            "  pm.expect(pm.response.json().errorCode).to.eql('STEP_UP_REQUIRED');",
            "});",
        ]))
    items.append(step_up_item("POST /auth/step-up (re-arm for update/delete)"))
    items.append(item(
        "GET /tenants/:id", "GET", "tenants/{{tenantId}}",
        auth_var='sysAccessToken', prereq=[SKIP_IF_NO_SYS],
        test=["pm.test('Get tenant (200)', () => pm.response.to.have.status(200));"]))
    items.append(item(
        "PATCH /tenants/:id (deactivate)", "PATCH", "tenants/{{tenantId}}",
        body='{\n  "isActive": false\n}',
        auth_var='sysAccessToken', prereq=[SKIP_IF_NO_SYS],
        test=["pm.test('Tenant updated (200)', () => pm.response.to.have.status(200));"]))
    items.append(item(
        "DELETE /tenants/:id", "DELETE", "tenants/{{tenantId}}",
        auth_var='sysAccessToken', prereq=[SKIP_IF_NO_SYS],
        test=["pm.test('Tenant deleted (204)', () => pm.response.to.have.status(204));"]))
    return items

def feature_flag_items():
    items = [step_up_item("POST /auth/step-up (for flag mutations)")]
    items.append(item(
        "POST /features/definitions (create)", "POST", "features/definitions",
        body='{\n  "key": "{{flagKey}}",\n  "enabled": false\n}',
        auth_var='sysAccessToken',
        prereq=[SKIP_IF_NO_SYS,
                "pm.collectionVariables.set('flagKey', 'beta-' + Date.now());"],
        test=[
            "pm.test('Flag created (201)', () => pm.response.to.have.status(201));",
        ]))
    items.append(item(
        "GET /features/definitions", "GET", "features/definitions",
        auth_var='sysAccessToken', prereq=[SKIP_IF_NO_SYS],
        test=["pm.test('List flags (200)', () => pm.response.to.have.status(200));"]))
    items.append(item(
        "PUT /features/definitions/:key/overrides (beta for one user)", "PUT",
        "features/definitions/{{flagKey}}/overrides",
        body='{\n  "userId": "{{accountId}}",\n  "enabled": true\n}',
        auth_var='sysAccessToken',
        prereq=[SKIP_IF_NO_SYS,
                "if (!pm.collectionVariables.get('accountId')) pm.execution.skipRequest();"],
        test=["pm.test('Override set (200)', () => pm.response.to.have.status(200));"]))
    items.append(item(
        "DELETE /features/definitions/:key (cascades overrides)", "DELETE",
        "features/definitions/{{flagKey}}",
        auth_var='sysAccessToken', prereq=[SKIP_IF_NO_SYS],
        test=["pm.test('Flag deleted (204)', () => pm.response.to.have.status(204));"]))
    return items

# --------------------------------------------------------------------------
# Splice the new folders into the collection
# --------------------------------------------------------------------------
by_name = {f['name']: i for i, f in enumerate(c['item'])}

# Replace folder 01
c['item'][by_name['01 Auth — core flow']]['item'] = admin_auth_items()

# Build control-plane folders
cp_auth = folder("09 Control plane · Auth (system admin)", sys_auth_items())
cp_tenants = folder("10 Control plane · Tenants", tenants_items())
cp_flags = folder("11 Control plane · Feature Flags", feature_flag_items())

# Insert before the Cleanup folder
cleanup_idx = next(i for i, f in enumerate(c['item']) if f['name'].startswith('08 Cleanup'))
c['item'][cleanup_idx:cleanup_idx] = [cp_auth, cp_tenants, cp_flags]

json.dump(c, open(COL, 'w'), indent='\t')
open(COL, 'a').write('\n')

# --------------------------------------------------------------------------
# Environment additions
# --------------------------------------------------------------------------
env = json.load(open(ENV))
existing = {v['key'] for v in env['values']}
additions = [
    {"key": "adminMfaSecret", "value": "", "type": "secret", "enabled": True,
     "description": "TOTP secret captured during the admin's first-login 2FA enrolment; reused on later runs."},
    {"key": "sysAdminEmail", "value": "", "enabled": True,
     "description": "SYSTEM_ADMIN email. Leave EMPTY to skip the control-plane folders. Set to INITIAL_SYSTEM_ADMIN_EMAIL after seeding one."},
    {"key": "sysAdminPassword", "value": "", "type": "secret", "enabled": True,
     "description": "Current system-admin password. Starts as INITIAL_SYSTEM_ADMIN_PASSWORD; auto-updated after the forced first-login change."},
    {"key": "sysAdminNewPassword", "value": "E2eSysAdmin!12345", "type": "secret", "enabled": True,
     "description": "Used once by the system-admin change-initial-password step."},
    {"key": "sysAdminMfaSecret", "value": "", "type": "secret", "enabled": True,
     "description": "TOTP secret captured during the system-admin's first-login 2FA enrolment."},
]
for a in additions:
    if a['key'] not in existing:
        env['values'].append(a)
json.dump(env, open(ENV, 'w'), indent=4)
open(ENV, 'a').write('\n')

print("Rebuilt collection folders:", [f['name'] for f in c['item']])
print("Env vars:", [v['key'] for v in env['values']])
