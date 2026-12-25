import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { CONNECT_PROTOCOL_VERSION } from '@galacean/artis-app-protocol';
import type { ConnectSession } from '@galacean/artis-app-protocol';
import { HTTPError } from '@galacean/artis-app-server';

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();
const key = (value: string): string => digest(value).toString('hex');
const secret = (): string => randomBytes(32).toString('base64url');

type Session = { origin: string; expiresAt: number; readKey: string };

/** Only pairing/session state lives here; projects and Runs stay in App Service. */
export class ConnectSessions {
  readonly instanceId = randomUUID();
  readonly controlToken = secret();
  private readonly tickets = new Map<string, { origin: string; expiresAt: number }>();
  private readonly sessions = new Map<string, Session>();
  private readonly reads = new Map<string, string>();

  constructor(
    readonly appOrigin: string,
    readonly namespace: string,
    private readonly now: () => number = Date.now,
    private readonly ticketTTL = 5 * 60_000,
    private readonly sessionTTL = 8 * 60 * 60_000,
  ) {}

  controls(token: string): boolean { return timingSafeEqual(digest(token), digest(this.controlToken)); }

  issue(): string {
    this.prune();
    if (this.tickets.size >= 32) { throw new HTTPError(429, 'CONNECT_BUSY', 'Too many unused pairing invitations.'); }
    const ticket = secret();

    this.tickets.set(key(ticket), { origin: this.appOrigin, expiresAt: this.now() + this.ticketTTL });

    return ticket;
  }

  pair(ticket: string, origin: string, protocolVersion: unknown, serviceURL: string): ConnectSession {
    if (protocolVersion !== CONNECT_PROTOCOL_VERSION) {
      throw new HTTPError(409, 'CONNECT_VERSION_MISMATCH', 'The App and local connector use different pairing versions.');
    }
    const id = key(ticket);
    const invitation = this.tickets.get(id);

    if (!invitation || invitation.expiresAt <= this.now()) {
      this.tickets.delete(id);
      throw new HTTPError(410, 'CONNECT_TICKET_EXPIRED', 'The pairing invitation expired or was already used. Run artis-connect again.');
    }
    if (origin !== invitation.origin) { throw new HTTPError(403, 'CONNECT_ORIGIN_DENIED', 'This invitation belongs to another App origin.'); }
    this.tickets.delete(id);
    this.prune();
    if (this.sessions.size >= 64) { throw new HTTPError(429, 'CONNECT_BUSY', 'Too many active browser connections.'); }
    const accessToken = secret();
    const readToken = secret();
    const expiresAt = this.now() + this.sessionTTL;

    this.sessions.set(key(accessToken), { origin, expiresAt, readKey: key(readToken) });
    this.reads.set(key(readToken), key(accessToken));

    return {
      protocolVersion: CONNECT_PROTOCOL_VERSION, instanceId: this.instanceId, namespace: this.namespace,
      serviceURL, baseURL: `${serviceURL}/_artis/connect/${readToken}`, accessToken, expiresAt,
    };
  }

  authenticate(token: string, origin?: string): boolean {
    this.prune();
    const session = this.sessions.get(key(token));

    return session !== undefined && (origin === undefined || session.origin === origin);
  }

  canRead(token: string): boolean {
    this.prune();
    const session = this.reads.get(key(token));

    return session !== undefined && this.sessions.has(session);
  }

  revoke(token: string): void {
    const id = key(token);
    const session = this.sessions.get(id);

    if (session) { this.reads.delete(session.readKey); }
    this.sessions.delete(id);
  }

  close(): void { this.tickets.clear(); this.sessions.clear(); this.reads.clear(); }

  private prune(): void {
    for (const [id, ticket] of this.tickets) { if (ticket.expiresAt <= this.now()) { this.tickets.delete(id); } }
    for (const [id, session] of this.sessions) {
      if (session.expiresAt <= this.now()) { this.reads.delete(session.readKey); this.sessions.delete(id); }
    }
  }
}
