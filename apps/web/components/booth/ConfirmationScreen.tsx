'use client';
// Read-back before sending to the doctor (R6): one line at a time, auto-played, with progress dots.
// "Change" re-records the line with a tap-to-talk VoiceOrb; Back returns to the previous line.
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SkeletonRows } from '@/components/shared/states';
import { confirmAll, fetchConfirmation, postConfirmationVoice, type ConfirmationLine } from './api';
import { useBoothI18n } from './i18n-context';
import { useBack, useKiosk } from './kiosk/KioskContext';
import { OperatorError, ReadBackCard } from './kiosk/parts';
import { VoiceOrb } from './kiosk/VoiceOrb';

export function ConfirmationScreen({ sessionId, onConfirmed }: { sessionId: string; onConfirmed: () => void }) {
  const { t } = useBoothI18n();
  const { playUrl, speak } = useKiosk();
  const [lines, setLines] = useState<ConfirmationLine[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [busy, setBusy] = useState(true);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchConfirmation(sessionId).then(async (r) => {
      if (cancelled) return;
      setBusy(false);
      if (!r.ok) return setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
      setLines(r.data.lines);
      if (r.data.lines[0]?.audioUrl) await playUrl(r.data.lines[0].audioUrl);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, playUrl]);

  const current = lines?.[idx];
  const goTo = (i: number) => {
    setIdx(i);
    setChanging(false);
    setError(null);
    const url = lines?.[i]?.audioUrl;
    if (url) void playUrl(url);
  };
  useBack(lines && idx > 0 ? () => goTo(idx - 1) : changing ? () => setChanging(false) : null);

  async function yes() {
    if (!lines) return;
    if (idx + 1 < lines.length) return goTo(idx + 1);
    setBusy(true);
    const r = await confirmAll(sessionId);
    setBusy(false);
    if (!r.ok) return setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
    onConfirmed();
  }

  async function correction(blob: Blob) {
    if (!current || !lines) return;
    setBusy(true);
    const r = await postConfirmationVoice(sessionId, { audio: blob, lineId: current.id, field: current.field, lineEn: current.textEn, valueBefore: current.textEn });
    setBusy(false);
    if (!r.ok) return setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
    if (r.data.accepted && r.data.newLineEn && r.data.newLinePatient) {
      const copy = [...lines];
      copy[idx] = { ...current, textEn: r.data.newLineEn, textPatient: r.data.newLinePatient, audioUrl: r.data.audioUrl ?? null };
      setLines(copy);
      setChanging(false);
      if (r.data.audioUrl) await playUrl(r.data.audioUrl);
    } else {
      void speak(t('booth.confirm.notUnderstood'));
      setError(r.data.rationale ?? 'Correction not understood');
    }
  }

  if (!lines) return error ? <OperatorError>{error}</OperatorError> : <SkeletonRows rows={3} className="w-full max-w-3xl" />;
  if (!current) {
    return (
      <div className="flex flex-col items-center gap-4">
        <p lang="en" className="text-title text-secondary-foreground">
          Nothing to read back.
        </p>
        <Button size="kiosk" onClick={() => void yes()} loading={busy}>
          {t('booth.confirm.yes')}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col items-center gap-6">
      <ReadBackCard
        heard={current.textPatient}
        english={current.textEn !== current.textPatient ? current.textEn : undefined}
        progress={{ current: idx, total: lines.length }}
        onYes={() => void yes()}
        onReplay={current.audioUrl ? () => void playUrl(current.audioUrl) : undefined}
        onChange={() => {
          setChanging(true);
          void speak(t('booth.confirm.changePrompt'));
        }}
        busy={busy}
        changeSlot={
          changing ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-primary bg-primary-subtle p-3">
              <VoiceOrb onAudio={(b) => void correction(b)} busy={busy} size="md" />
              <Button variant="ghost" onClick={() => setChanging(false)}>
                <X aria-hidden /> {t('booth.back')}
              </Button>
            </div>
          ) : undefined
        }
      />
      {error && <OperatorError>{error}</OperatorError>}
    </div>
  );
}
