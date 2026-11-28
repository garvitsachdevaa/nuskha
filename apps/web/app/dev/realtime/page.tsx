// OWNER: Garvit. Demo-only page to check the realtime path end to end:
// browser → POST /api/realtime/test → worker /internal/emit → Socket.IO room → every open tab.
// Open it in two tabs, send from one, see it arrive in both.
import { RealtimeTester } from './RealtimeTester';

export default function RealtimeTestPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-4 p-6">
      <h1 className="text-2xl font-bold">Realtime test</h1>
      <p className="text-neutral-600">Open this page in two tabs. Send a message from one; both tabs should receive it.</p>
      <RealtimeTester />
    </main>
  );
}
