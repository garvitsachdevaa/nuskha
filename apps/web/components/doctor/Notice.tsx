import { KeyNotSet } from '@/components/KeyNotSet';
import type { KeyNotice } from './types';

/** Missing key → the shared <KeyNotSet />; provider failure (e.g. unsupported language) → a plain warning. */
export function Notice({ notice, suffix = '' }: { notice: KeyNotice; suffix?: string }) {
  if (notice.kind === 'PROVIDER') {
    return (
      <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
        ⚠ {notice.feature}{suffix}: not available for this language right now. English / text is used instead.
      </p>
    );
  }
  return <KeyNotSet keyName={notice.key} feature={`${notice.feature}${suffix}`} />;
}
