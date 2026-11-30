import { KeyNotSet } from '@/components/KeyNotSet';
import { Callout } from '@/components/shared/status';
import type { KeyNotice } from './types';

/** Missing key → the shared KeyNotSet; provider failure (e.g. unsupported language) → a plain warning. */
export function Notice({ notice, suffix = '' }: { notice: KeyNotice; suffix?: string }) {
  if (notice.kind === 'PROVIDER') {
    return (
      <Callout tone="warning" title={`${notice.feature}${suffix}`}>
        Not available for this language right now. English / text is used instead.
      </Callout>
    );
  }
  return <KeyNotSet keyName={notice.key} feature={`${notice.feature}${suffix}`} />;
}
