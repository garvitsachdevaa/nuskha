// Server-side realtime emit. Typed with SocketEvents from contracts. Never throws.
import type { SocketEventName, SocketEvents } from '@nuskha/contracts';
import { emitRealtime } from '@nuskha/providers';

export async function emit<E extends SocketEventName>(room: string, event: E, payload: SocketEvents[E]) {
  await emitRealtime(room, event, payload); // logs a warning if the worker is unreachable
}
