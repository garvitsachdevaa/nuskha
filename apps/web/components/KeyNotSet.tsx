export function KeyNotSet({ keyName, feature }: { keyName: string; feature: string }) {
  return (
    <div role="status" className="rounded-lg border border-amber-400 bg-amber-50 p-3 text-amber-900">
      🔑 <b>{keyName}</b> key not set: {feature} is unavailable. Add it to <code>.env</code> and restart.
    </div>
  );
}
