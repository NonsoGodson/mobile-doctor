import test from 'node:test';
import assert from 'node:assert/strict';
import { cookieOptions, isWebClient, originAllowed, parseCookies, webGuard } from '../src/webauth.ts';

const ALLOWED = ['https://app.example.com', 'http://localhost:8081'];

test('cookies are parsed, decoded and tolerate junk', () => {
  assert.deepEqual(parseCookies(undefined), {});
  assert.deepEqual(parseCookies('a=1; md_refresh=abc%2Bdef; flag'), { a: '1', md_refresh: 'abc+def' });
  assert.deepEqual(parseCookies('bad=%E0%A4%A; ok=1'), { bad: '%E0%A4%A', ok: '1' });
  assert.equal(parseCookies('x=1; x=2').x, '2');
});

test('origins must match exactly, and a missing origin is refused', () => {
  assert.equal(originAllowed('https://app.example.com', ALLOWED), true);
  assert.equal(originAllowed('https://app.example.com.evil.test', ALLOWED), false);
  assert.equal(originAllowed('http://app.example.com', ALLOWED), false);
  assert.equal(originAllowed('https://app.example.com/', ALLOWED), false);
  assert.equal(originAllowed(undefined, ALLOWED), false);
  assert.equal(originAllowed('https://app.example.com', []), false);
});

test('the refresh cookie is httpOnly, scoped, and lasts as long as the token', () => {
  const o = cookieOptions({ secure: true, sameSite: 'lax', path: '/auth', days: 30 });
  assert.equal(o.httpOnly, true);
  assert.equal(o.secure, true);
  assert.equal(o.sameSite, 'lax');
  assert.equal(o.path, '/auth');
  assert.equal(o.maxAge, 30 * 86_400_000);
});

function run(headers: Record<string, string>) {
  let status = 0;
  let body: unknown;
  let nexted = false;
  const res: any = { status(s: number) { status = s; return this; }, json(b: unknown) { body = b; return this; } };
  webGuard(ALLOWED)({ headers } as any, res, () => { nexted = true; });
  return { status, body, nexted };
}

test('webGuard lets native apps through and checks the origin of web requests', () => {
  assert.equal(isWebClient({ headers: { 'x-client': 'web' } } as any), true);
  assert.equal(isWebClient({ headers: {} } as any), false);
  assert.equal(run({}).nexted, true); // native app: no x-client header
  assert.equal(run({ 'x-client': 'web', origin: 'https://app.example.com' }).nexted, true);
  const wrongOrigin = run({ 'x-client': 'web', origin: 'https://evil.test' });
  assert.equal(wrongOrigin.nexted, false);
  assert.equal(wrongOrigin.status, 403);
  assert.equal(run({ 'x-client': 'web' }).status, 403); // no Origin header
});
