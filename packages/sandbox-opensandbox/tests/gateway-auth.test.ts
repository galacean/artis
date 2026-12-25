import { describe, expect, it } from 'vitest';
import { ConnectionConfig } from '@alibaba-group/opensandbox';
import { gatewayHeaders } from '../src/gateway-auth.js';

describe('OpenSandbox gateway authentication', () => {
  const connection = new ConnectionConfig({ domain: 'https://sandbox.example.test/api', useServerProxy: true, apiKey: 'management-secret' });

  it('uses the SDK API base including its version prefix and keeps credentials on that route', () => {
    expect(gatewayHeaders(connection, 'https://sandbox.example.test/api/v1/sandboxes/sbx-1/proxy/4173', 'sbx-1', 4173, { 'X-Route': 'route-token' }))
      .toEqual({ 'X-Route': 'route-token', 'OPEN-SANDBOX-API-KEY': 'management-secret' });
    for (const endpoint of ['https://elsewhere.test/api/v1/sandboxes/sbx-1/proxy/4173', 'http://sandbox.example.test/api/v1/sandboxes/sbx-1/proxy/4173', 'https://sandbox.example.test/api/v1/sandboxes/sbx-2/proxy/4173', 'https://sandbox.example.test/api/sandboxes/sbx-1/proxy/4173', 'https://sandbox.example.test/api/unrelated']) {
      expect(() => gatewayHeaders(connection, endpoint, 'sbx-1', 4173)).toThrow('unexpected authenticated proxy');
    }
  });
  it('does not forward a management key to direct sandbox endpoints', () => {
    const direct = new ConnectionConfig({ domain: 'https://sandbox.example.test/api', useServerProxy: false, apiKey: 'management-secret' });

    expect(gatewayHeaders(direct, 'https://direct.example.test', 'sbx-1', 4173, { 'X-Route': 'route-token' }))
      .toEqual({ 'X-Route': 'route-token' });
  });
});
