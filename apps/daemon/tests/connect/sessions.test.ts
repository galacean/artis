import { describe, expect, it } from 'vitest';
import { ConnectSessions } from '../../src/connect/sessions.js';

describe('browser pairing grants', () => {
  it('binds one-use invitations to the selected App and pairing protocol', () => {
    const sessions = new ConnectSessions('http://localhost:3001', 'local-test');
    const ticket = sessions.issue();

    expect(() => sessions.pair(ticket, 'https://other.test', 1, 'http://127.0.0.1:4000')).toThrow(expect.objectContaining({ statusCode: 403 }));
    expect(() => sessions.pair(ticket, 'http://localhost:3001', 99, 'http://127.0.0.1:4000')).toThrow(expect.objectContaining({ statusCode: 409 }));
    const session = sessions.pair(ticket, 'http://localhost:3001', 1, 'http://127.0.0.1:4000');

    expect(sessions.authenticate(session.accessToken, 'http://localhost:3001')).toBe(true);
    expect(sessions.authenticate(session.accessToken, 'https://other.test')).toBe(false);
    expect(() => sessions.pair(ticket, 'http://localhost:3001', 1, session.serviceURL)).toThrow(expect.objectContaining({ statusCode: 410 }));
  });

  it('expires invitations and revokes associated resource access with the session', () => {
    let now = 100;
    const sessions = new ConnectSessions('http://localhost:3001', 'local-test', () => now, 10, 50);
    const stale = sessions.issue();

    now += 11;
    expect(() => sessions.pair(stale, sessions.appOrigin, 1, 'http://127.0.0.1:4000')).toThrow(expect.objectContaining({ code: 'CONNECT_TICKET_EXPIRED' }));
    const session = sessions.pair(sessions.issue(), sessions.appOrigin, 1, 'http://127.0.0.1:4000');
    const read = new URL(session.baseURL).pathname.split('/').at(-1)!;

    expect(sessions.canRead(read)).toBe(true);
    sessions.revoke(session.accessToken);
    expect(sessions.canRead(read)).toBe(false);
    const next = sessions.pair(sessions.issue(), sessions.appOrigin, 1, session.serviceURL);

    now += 51;
    expect(sessions.authenticate(next.accessToken)).toBe(false);
    expect(sessions.canRead(new URL(next.baseURL).pathname.split('/').at(-1)!)).toBe(false);
  });
});
