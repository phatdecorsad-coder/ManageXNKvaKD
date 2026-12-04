import { randomBytes, scryptSync, timingSafeEqual, createHmac } from 'node:crypto';
export function hashPassword(password: string): string {
  if (password.length < 12 || password.length > 256) throw new Error('Password length must be 12–256');
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}
export function verifyPassword(password: string, stored: string): boolean {
  if (password.length > 256 || !/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored)) return false;
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(Buffer.from(hash, 'hex'), scryptSync(password, salt, 64));
}
function secret(): string {
  const key = process.env.JWT_SECRET;
  if (!key || Buffer.byteLength(key) < 32) throw new Error('JWT_SECRET must be at least 32 bytes');
  return key;
}
function sign(body: string): string {
  return createHmac('sha256', secret()).update(body).digest('base64url');
}
export function issueSession(userId: string, version = 0): string {
  const body = Buffer.from(JSON.stringify({ sub: userId, ver: version, exp: Math.floor(Date.now()/1000)+3600 })).toString('base64url');
  return body + '.' + sign(body);
}
export function sessionClaims(token: string): {id:string;version:number}|null {
  if (token.length > 2048) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, signature] = parts;
  const expected = Buffer.from(sign(body));
  const actual = Buffer.from(signature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return typeof data.sub === 'string' && Number.isSafeInteger(data.ver) && data.ver >= 0 && Number.isInteger(data.exp) && data.exp > Date.now()/1000 ? {id:data.sub,version:data.ver} : null;
  } catch { return null; }
}

export function readSession(token:string):string|null{return sessionClaims(token)?.id??null;}
