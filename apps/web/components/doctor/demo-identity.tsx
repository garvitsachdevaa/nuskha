'use client';
// TEMPORARY until G5 login is on this branch: the doctor app picks a seeded doctor and sends
// `x-doctor-id` with every request (the API accepts this only when DEMO_MODE is not false).
// After G5, delete this file: the session cookie identifies the doctor and fetches need no header.
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { fetchJson, type FetchJsonResult } from '@/lib/fetchJson';

const STORAGE_KEY = 'nuskha.demoDoctorId';

type DemoDoctor = { id: string; name: string; specialties: string[] };

// Tiny external store over localStorage (in-memory fallback when storage is blocked).
let memoryValue: string | null = null;
const listeners = new Set<() => void>();

function readStored(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return memoryValue;
  }
}

function writeStored(id: string | null) {
  memoryValue = id;
  try {
    if (id) window.localStorage.setItem(STORAGE_KEY, id);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage unavailable: memoryValue is used
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener('storage', cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', cb);
  };
}

export function useDemoDoctor() {
  const doctorId = useSyncExternalStore(subscribe, readStored, () => null);
  const [doctors, setDoctors] = useState<DemoDoctor[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchJson<{ doctors: DemoDoctor[] }>('/api/dev/doctors').then((r) => {
      if (cancelled) return;
      if (r.ok) setDoctors(r.data.doctors);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setDoctorId = useCallback((id: string | null) => writeStored(id), []);

  const doctorFetch = useCallback(
    <T,>(url: string, init: RequestInit = {}): Promise<FetchJsonResult<T>> =>
      fetchJson<T>(url, {
        ...init,
        headers: {
          ...(init.body ? { 'content-type': 'application/json' } : {}),
          ...(init.headers as Record<string, string> | undefined),
          ...(doctorId ? { 'x-doctor-id': doctorId } : {}),
        },
      }),
    [doctorId],
  );

  return { doctorId, setDoctorId, doctors, ready, doctorFetch };
}

export function DoctorPicker({
  doctors,
  value,
  onChange,
}: {
  doctors: DemoDoctor[];
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="rounded bg-yellow-100 px-1.5 py-0.5 text-xs font-semibold text-yellow-900">DEMO</span>
      <select
        className="rounded border border-gray-300 bg-white px-2 py-1"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
      >
        <option value="">Choose a doctor…</option>
        {doctors.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name} ({d.specialties.join(', ')})
          </option>
        ))}
      </select>
    </label>
  );
}
