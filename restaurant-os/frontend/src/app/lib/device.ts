/**
 * The credentials of a paired device, kept in this browser's localStorage:
 * the device token (from devices.pair or devices.pair-here) and, while a
 * person is switched in, their session token (from devices.unlock). lib/api.ts
 * sends them on every call as X-RO-Device and X-RO-Session; a member session
 * rides separately as the Authorization header.
 */

const DEVICE_KEY = 'ro.device';
const SESSION_KEY = 'ro.device.session';

function read(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function write(key: string, value: string): void {
  try {
    if (value === '') window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* a private window: the pairing lasts this tab */
  }
}

let device = read(DEVICE_KEY);
let session = read(SESSION_KEY);

/** This browser's device token ('' when it is not a paired device). */
export function deviceToken(): string {
  return device;
}

/** The switched-in person's session token on this device ('' when locked). */
export function sessionToken(): string {
  return session;
}

export function setDeviceToken(token: string): void {
  device = token;
  write(DEVICE_KEY, token);
  if (token === '') setSessionToken('');
}

export function setSessionToken(token: string): void {
  session = token;
  write(SESSION_KEY, token);
}

/** The headers a call from this browser carries for the device (empty when it is not a device). */
export function deviceHeaders(): Record<string, string> {
  const h: Record<string, string> = {};
  if (device !== '') h['X-RO-Device'] = device;
  if (device !== '' && session !== '') h['X-RO-Session'] = session;
  return h;
}
