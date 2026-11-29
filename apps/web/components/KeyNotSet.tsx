import { KeyNotSetCallout } from './shared/status';

/** Legacy name kept for existing call sites; renders the shared design-system callout. */
export function KeyNotSet({ keyName, feature }: { keyName: string; feature: string }) {
  return <KeyNotSetCallout keyName={keyName} feature={feature} />;
}
