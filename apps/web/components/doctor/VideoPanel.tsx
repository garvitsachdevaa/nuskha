'use client';
import { useEffect, useRef, useState } from 'react';
import { Video, X } from 'lucide-react';

export type VideoRoomInfo = { provider: 'mock' | 'jitsi'; roomName: string; roomUrl: string | null; boothNotified: boolean };

/**
 * Floating video consult window (A8). mock: the doctor's own camera preview (no external service).
 * jitsi: the hosted room in an iframe. Stays above the prescription editor.
 */
export function VideoPanel({ room, onClose }: { room: VideoRoomInfo; onClose: () => void }) {
  const video = useRef<HTMLVideoElement | null>(null);
  const [camError, setCamError] = useState<string | null>(null);

  useEffect(() => {
    if (room.provider !== 'mock') return;
    let stream: MediaStream | null = null;
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: true, audio: false })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) video.current.srcObject = s;
      })
      .catch(() => !cancelled && setCamError('Camera not available. Allow camera access to see the preview.'));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [room.provider]);

  return (
    <div className="fixed bottom-20 end-4 z-overlay w-[min(420px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-ink-700 bg-ink-900 text-white shadow-e3" role="dialog" aria-label="Video consult">
      <div className="flex items-center justify-between px-3 py-2 text-sm">
        <span className="inline-flex items-center gap-2 font-semibold"><Video aria-hidden className="size-4" /> Video consult</span>
        <button onClick={onClose} aria-label="Close video" className="rounded-sm p-1 text-ink-300 hover:text-white">
          <X className="size-4" />
        </button>
      </div>
      {room.provider === 'jitsi' && room.roomUrl ? (
        <iframe
          src={`${room.roomUrl}#config.prejoinPageEnabled=false`}
          title="Video consult room"
          allow="camera; microphone; fullscreen; display-capture; autoplay"
          className="aspect-video w-full border-0"
        />
      ) : (
        <div className="relative aspect-video w-full bg-black">
          <video ref={video} autoPlay playsInline muted className="h-full w-full object-cover" />
          {camError && <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-small text-ink-300">{camError}</p>}
          <span className="absolute start-2 top-2 rounded-sm bg-priority-bg px-1.5 text-caption font-semibold text-priority">Demo preview</span>
        </div>
      )}
      <p className="px-3 py-2 text-caption text-ink-300">
        Consult mode is <b className="text-white">video</b>: LIST_A medicines are allowed by the prescribing rules.{' '}
        {room.provider === 'mock'
          ? 'Demo preview of your camera; a hosted room is used when video is configured.'
          : room.boothNotified
            ? 'The booth has been sent the room link.'
            : 'The patient is no longer at the booth.'}
      </p>
    </div>
  );
}
