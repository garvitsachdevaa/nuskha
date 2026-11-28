import { NextResponse } from 'next/server';
import { KeyNotSetError } from '@nuskha/providers';

/**
 * Wrap EVERY API route that may use a provider. A missing key becomes
 * 503 { error: 'KEY_NOT_SET', key, feature } instead of a 500.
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
      throw e;
    }
  };
}
