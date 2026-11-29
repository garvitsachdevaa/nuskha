// Design-system gallery: every shared component, in any language/direction/density. Demo mode only.
import { notFound } from 'next/navigation';
import { Gallery } from './Gallery';

export const dynamic = 'force-dynamic';

export default function UiGalleryPage() {
  if (process.env.DEMO_MODE === 'false') notFound();
  return <Gallery />;
}
