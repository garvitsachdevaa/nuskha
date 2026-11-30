import { NextResponse } from 'next/server';
import { isProviderUnavailable, KeyNotSetError, ProviderUnavailableError } from '@nuskha/providers';

/**
 * Wrap EVERY API route that may use a provider. A missing key becomes
 * 503 { error: 'KEY_NOT_SET', key, feature } instead of a 500. A vendor that can't serve us (no
 * credits, bad key, outage) when no other vendor could take over becomes
 * 503 { error: 'PROVIDER_UNAVAILABLE', feature, message }.
 */
export function withKeyHandling<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A) => {
    try {
      return await handler(...args);
    } catch (e) {
      if (e instanceof KeyNotSetError) {
        return NextResponse.json(
          { error: 'KEY_NOT_SET', key: e.keyName, feature: e.feature, message: `${e.keyName} key not set` },
          { status: 503 },
        );
      }
      if (e instanceof ProviderUnavailableError || isProviderUnavailable(e)) {
        const feature = e instanceof ProviderUnavailableError ? e.feature : 'An external service';
        const message = e instanceof Error ? e.message.slice(0, 300) : 'unavailable';
        console.warn(`[api] ${message}`);
        return NextResponse.json({ error: 'PROVIDER_UNAVAILABLE', feature, message }, { status: 503 });
      }
      throw e;
    }
  };
}
