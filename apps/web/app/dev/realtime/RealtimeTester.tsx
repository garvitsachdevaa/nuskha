'use client';
import { useState } from 'react';
import { useRealtime } from '@/components/useRealtime';

const ROOM = 'test:realtime';

export function RealtimeTester() {
  const [message, setMessage] = useState('hello');
  const [received, setReceived] = useState<string[]>([]);

  useRealtime(ROOM, {
    'test:ping': (p: { message: string; at: string }) =>
      setReceived((r) => [`${new Date(p.at).toLocaleTimeString()}: ${p.message}`, ...r].slice(0, 20)),
  });

  async function send() {
    await fetch('/api/realtime/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ room: ROOM, message }),
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <input className="flex-1 rounded-lg border border-neutral-300 px-3 py-2" value={message}
          onChange={(e) => setMessage(e.target.value)} />
        <button type="button" onClick={send} className="rounded-lg bg-neutral-900 px-4 py-2 text-white">
          Send
        </button>
      </div>
      <ul data-testid="received" className="flex flex-col gap-1 rounded-lg bg-neutral-50 p-3 font-mono text-sm">
        {received.length === 0 ? <li className="text-neutral-400">Nothing received yet…</li> : null}
        {received.map((r, i) => (
          <li key={i}>{r}</li>
        ))}
      </ul>
    </div>
  );
}
