'use client';
import { useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Mic, Phone, Plus, Trash2 } from 'lucide-react';
import { langMeta } from '@nuskha/i18n/lang-meta';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton, Switch, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { Field, Input } from '@/components/ui/input';
import { Toaster, toast } from '@/components/ui/toaster';
import { TooltipProvider, Tooltip } from '@/components/ui/overlays';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Countdown } from '@/components/shared/Countdown';
import { DataTable } from '@/components/shared/DataTable';
import { DemoDrawer } from '@/components/shared/DemoDrawer';
import { DoseSchedule } from '@/components/shared/DoseSchedule';
import { MedicineCard } from '@/components/shared/MedicineCard';
import { EnvironmentBadge, FreshnessChip, StatTile } from '@/components/shared/metrics';
import * as P from '@/components/shared/pictograms';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/shared/states';
import { AIBadge, AIBlock, Callout, KeyNotSetCallout, StatusPill, UrgencyPill, VerifiedPill } from '@/components/shared/status';
import { Stepper } from '@/components/shared/Stepper';
import { Bdi, BilingualText } from '@/components/shared/text';
import { TranslatedByAi, TranslatedText, TranslationStatus } from '@/components/shared/translation';
import { Wordmark } from '@/components/shared/Wordmark';
import { LanguageChip, LanguagePopover, LanguageSheet } from '@/components/shared/language/LanguagePicker';

const SAMPLE: Record<string, { q: string; en: string }> = {
  'en-IN': { q: 'How many days have you had this problem?', en: '' },
  'te-IN': { q: 'ఈ సమస్య ఎన్ని రోజులుగా ఉంది?', en: 'How many days have you had this problem?' },
  'hi-IN': { q: 'यह समस्या कितने दिनों से है?', en: 'How many days have you had this problem?' },
  'ur-IN': { q: 'یہ مسئلہ کتنے دنوں سے ہے؟', en: 'How many days have you had this problem?' },
  'ml-IN': { q: 'ഈ പ്രശ്നം എത്ര ദിവസമായി നിങ്ങൾക്കുണ്ട്?', en: 'How many days have you had this problem?' },
  'sat-IN': { q: 'ᱱᱚᱶᱟ ᱮᱴᱠᱮᱴᱚᱬᱮ ᱫᱚ ᱛᱤᱱᱟᱹᱜ ᱫᱤᱱ ᱠᱷᱚᱱ?', en: 'How many days have you had this problem?' },
};

const SWATCHES: [string, string][] = [
  ['primary', 'bg-primary'],
  ['primary-hover', 'bg-primary-hover'],
  ['primary-subtle', 'bg-primary-subtle'],
  ['foreground', 'bg-foreground'],
  ['secondary-fg', 'bg-secondary-foreground'],
  ['muted-fg', 'bg-muted-foreground'],
  ['input border', 'bg-input'],
  ['border', 'bg-border'],
  ['muted', 'bg-muted'],
  ['canvas', 'bg-background'],
  ['emergency', 'bg-emergency'],
  ['priority', 'bg-priority'],
  ['routine', 'bg-routine'],
  ['success', 'bg-success'],
  ['info', 'bg-info'],
  ['ai', 'bg-ai'],
];

type Row = { id: string; patient: string; age: string; booth: string; urgency: string; waiting: string };
const ROWS: Row[] = [
  { id: '1', patient: 'Shubham Reddy', age: '45 M', booth: 'AAM Kothapalli', urgency: 'EMERGENCY', waiting: '3m' },
  { id: '2', patient: 'Lakshmi Devi', age: '62 F', booth: 'AAM Nalgonda', urgency: 'PRIORITY', waiting: '9m' },
  { id: '3', patient: 'Ravi Kumar', age: '30 M', booth: 'AAM Kothapalli', urgency: 'ROUTINE', waiting: '14m' },
];

function Section({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <section className="flex flex-col gap-3 border-t border-border pt-6">
      <div>
        <h2 lang="en" className="text-h3 font-semibold">
          {title}
        </h2>
        {note && (
          <p lang="en" className="text-small text-muted-foreground">
            {note}
          </p>
        )}
      </div>
      {children}
    </section>
  );
}

export function Gallery() {
  const [lang, setLang] = useState('te-IN');
  const [density, setDensity] = useState<'comfortable' | 'compact' | 'kiosk'>('comfortable');
  const [sheet, setSheet] = useState<'kiosk' | 'patient' | null>(null);
  const m = langMeta(lang);
  const sample = SAMPLE[lang] ?? SAMPLE['te-IN']!;
  const [now] = useState(() => Date.now()); // fixed reference time for the countdown samples

  return (
    <TooltipProvider>
      <div className="min-h-screen bg-background">
        <header className="sticky top-0 z-nav flex flex-wrap items-center gap-3 border-b border-border bg-card px-4 py-3 sm:px-8">
          <Wordmark subline="Design system" />
          <div className="ms-auto flex flex-wrap items-center gap-2" lang="en">
            <span className="text-small text-muted-foreground">Language</span>
            {Object.keys(SAMPLE).map((l) => (
              <Button key={l} size="sm" variant={l === lang ? 'primary' : 'secondary'} onClick={() => setLang(l)}>
                {langMeta(l).englishName}
              </Button>
            ))}
            <span className="ms-2 text-small text-muted-foreground">Density</span>
            {(['compact', 'comfortable', 'kiosk'] as const).map((d) => (
              <Button key={d} size="sm" variant={d === density ? 'primary' : 'secondary'} onClick={() => setDensity(d)}>
                {d}
              </Button>
            ))}
          </div>
        </header>

        <main className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8 sm:px-8" data-density={density}>
          <Section title="Brand" note="Text-only government identity: our monogram + department line. No State Emblem.">
            <div className="flex flex-wrap items-center gap-8">
              <Wordmark size="lg" subline="department" />
              <Wordmark subline="service" />
              <Wordmark size="sm" />
            </div>
          </Section>

          <Section title="Colour tokens" note="One teal accent; colour only for meaning. Input border is 3:1 (WCAG 1.4.11).">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
              {SWATCHES.map(([name, cls]) => (
                <div key={name} className="flex flex-col gap-1">
                  <span className={`h-12 rounded-md border border-border ${cls}`} />
                  <span lang="en" className="text-caption text-muted-foreground">
                    {name}
                  </span>
                </div>
              ))}
            </div>
          </Section>

          <Section title={`Type in ${m.englishName} (${m.dir.toUpperCase()}, ${m.script})`} note="Per-script line-height via :lang(); never uppercase or letter-spacing on Indic/Arabic.">
            <div {...{ lang: m.code.split('-')[0], dir: m.dir }} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-5">
              <p className="text-display font-semibold">{sample.q}</p>
              <h1 className="text-h1 font-semibold">{sample.q}</h1>
              <h2 className="text-h2 font-semibold">{sample.q}</h2>
              <p className="text-body">
                {sample.q} <Bdi>Pantoprazole 40 mg · 08:30 · 14 days · TSMC/12345</Bdi>
              </p>
              <p className="text-small text-muted-foreground">{sample.q}</p>
            </div>
            <BilingualText primary={{ text: sample.q, lang }} english={sample.en} size="kiosk" />
          </Section>

          <Section title="Buttons">
            <div className="flex flex-wrap items-center gap-3">
              <Button>Prescribe</Button>
              <Button variant="secondary">Save draft</Button>
              <Button variant="ghost">Ask AI</Button>
              <Button variant="danger">
                <Phone aria-hidden />
                Call 108
              </Button>
              <Button variant="danger-outline">
                <Trash2 aria-hidden />
                Remove access
              </Button>
              <Button variant="link">View prescription</Button>
              <Button loading>Signing…</Button>
              <Button disabled>Disabled</Button>
              <Button size="icon" aria-label="Add">
                <Plus aria-hidden />
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-3" dir={m.dir}>
              <Button size="kiosk" variant="secondary">
                <ArrowLeft aria-hidden className="rtl:rotate-180" />
                Back
              </Button>
              <Button size="kiosk">
                <Mic aria-hidden />
                Tap to speak
              </Button>
              <Button size="kiosk" variant="secondary">
                Next
                <ArrowRight aria-hidden className="rtl:rotate-180" />
              </Button>
            </div>
          </Section>

          <Section title="Status" note="Always icon + word, never colour alone.">
            <div className="flex flex-wrap gap-2">
              <UrgencyPill urgency="EMERGENCY" />
              <UrgencyPill urgency="PRIORITY" />
              <UrgencyPill urgency="ROUTINE" />
              <VerifiedPill />
              <StatusPill tone="success">Signed</StatusPill>
              <StatusPill tone="info">Under review</StatusPill>
              <AIBadge />
              <TranslationStatus lang="sat-IN" />
              <EnvironmentBadge demo />
              <Badge tone="outline">Teleconsultation</Badge>
            </div>
          </Section>

          <Section title="Callouts">
            <div className="grid gap-3 md:grid-cols-2">
              <Callout tone="critical" title="Red flag: chest pain with sweating">Call 108 now. Do not wait for the doctor.</Callout>
              <Callout tone="warning" title="Access ends in 14 minutes">Finish or request an extension.</Callout>
              <Callout tone="info" title="Signal for review">Fever with rash, Kothapalli: 6 vs usual 3 (2.0×).</Callout>
              <Callout tone="success" title="Signed 01:32 IST by Dr. A. Rao">The booth has been told to print it.</Callout>
              <AIBlock>Consider GERD vs. cardiac cause; ECG not available at booth [1].</AIBlock>
              <KeyNotSetCallout keyName="OPENAI_API_KEY" feature="Dictation" />
            </div>
          </Section>

          <Section title="Translation states" note="Raw [te-IN] tags never render: old rows are cleaned and flagged.">
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
              <TranslatedText text="[te-IN] Take before breakfast." lang="te-IN" audience="staff" />
              <TranslatedText text="[te-IN] Take before breakfast." lang="te-IN" audience="patient" />
              <TranslatedText text="ఉదయం అల్పాహారానికి ముందు వేసుకోండి." lang="te-IN" audience="patient" />
              <TranslatedByAi />
            </div>
          </Section>

          <Section title="Countdown, stepper, freshness">
            <div className="flex flex-wrap items-center gap-4">
              <Countdown until={new Date(now + 12 * 60_000)} totalMs={15 * 60_000} />
              <Countdown until={new Date(now + 5 * 60_000)} totalMs={15 * 60_000} />
              <Countdown until={new Date(now - 4 * 60_000)} totalMs={15 * 60_000} />
              <Countdown until={new Date(now + 6 * 60_000)} totalMs={15 * 60_000} variant="bar" />
              <FreshnessChip at={new Date()} />
              <FreshnessChip at={new Date(now - 10 * 60_000)} />
            </div>
            <Stepper steps={[{ label: 'Dictate' }, { label: 'Review' }, { label: 'Preview' }, { label: 'Sign' }]} current={2} />
            <Stepper
              variant="dots"
              current={2}
              steps={[
                { label: 'Consent', icon: <P.ConsentData title="Consent" size={18} /> },
                { label: 'Details', icon: <P.ConsentDoctor title="Details" size={18} /> },
                { label: 'Symptoms', icon: <Mic className="size-4" /> },
                { label: 'Vitals', icon: <P.Tablet title="Vitals" size={18} /> },
                { label: 'Reports', icon: <P.ConsentData title="Reports" size={18} /> },
                { label: 'Check', icon: <P.FollowUp title="Check" size={18} /> },
              ]}
            />
          </Section>

          <Section title="Pictograms" note="Monochrome, thermal-safe, used instead of emoji.">
            <div className="flex flex-wrap gap-4 text-foreground">
              {(
                [
                  ['Morning', P.Morning],
                  ['Afternoon', P.Afternoon],
                  ['Night', P.Night],
                  ['Before food', P.BeforeFood],
                  ['After food', P.AfterFood],
                  ['Tablet', P.Tablet],
                  ['Follow-up', P.FollowUp],
                  ['Call 108', P.Call108],
                  ['Male', P.Male],
                  ['Female', P.Female],
                  ['Other', P.OtherSex],
                  ['Data', P.ConsentData],
                  ['Doctor', P.ConsentDoctor],
                  ['Calls', P.ConsentCalls],
                  ['Map', P.ConsentMap],
                ] as const
              ).map(([name, Icon]) => (
                <figure key={name} className="flex w-20 flex-col items-center gap-1">
                  <Icon title={name} size={44} />
                  <figcaption lang="en" className="text-caption text-muted-foreground">
                    {name}
                  </figcaption>
                </figure>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-6">
              <DoseSchedule frequency="1-0-1" timing="AFTER_FOOD" size="sm" />
              <DoseSchedule frequency="1-0-0" timing="BEFORE_FOOD" />
              <div className="bg-white p-2 text-black">
                <DoseSchedule frequency="1-1-1" timing="AFTER_FOOD" size="print" />
              </div>
            </div>
            <MedicineCard
              name="Pantoprazole"
              strength="40 mg"
              form="Tablet"
              dose="1 tablet"
              frequency="1-0-0"
              timing="BEFORE_FOOD"
              durationDays={14}
              instructions={<span lang="te">ఉదయం అల్పాహారానికి 30 నిమిషాల ముందు.</span>}
              translatedByAi
              alternatives={['Rabeprazole 20 mg']}
              className="max-w-lg"
            />
          </Section>

          <Section title="Language picker" note="No per-language tabs anywhere. All 23 languages, suggestions first.">
            <div className="flex flex-wrap items-center gap-3">
              <LanguageChip lang={lang} onClick={() => setSheet('patient')} />
              <Button variant="secondary" onClick={() => setSheet('kiosk')}>
                Open kiosk picker
              </Button>
              <LanguagePopover value={lang} suggested={['te-IN', 'ur-IN', 'hi-IN', 'en-IN']} onSelect={setLang} />
            </div>
            <LanguageSheet
              open={sheet !== null}
              onOpenChange={(o) => !o && setSheet(null)}
              value={lang}
              suggested={['te-IN', 'ur-IN', 'hi-IN', 'en-IN']}
              variant={sheet ?? 'patient'}
              showSearch={sheet === 'kiosk'}
              onSelect={(c) => (c === 'other' ? toast('Operator will help choose a language') : setLang(c))}
            />
          </Section>

          <Section title="Data table" note="Sticky header, tabular numbers; becomes cards under 640px.">
            <DataTable<Row>
              rows={ROWS}
              getKey={(r) => r.id}
              onRowClick={(r) => toast(`Open ${r.patient}`)}
              groupHeaders={[
                { label: '', span: 3 },
                { label: 'Today', span: 2 },
              ]}
              columns={[
                { key: 'urgency', header: 'Urgency', cell: (r) => <UrgencyPill urgency={r.urgency} /> },
                { key: 'patient', header: 'Patient', primary: true, cell: (r) => <span className="font-medium">{r.patient}</span> },
                { key: 'age', header: 'Age / sex', cell: (r) => r.age },
                { key: 'booth', header: 'Booth', cell: (r) => r.booth },
                { key: 'waiting', header: 'Waiting', align: 'end', cell: (r) => r.waiting },
              ]}
            />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatTile label="Booths online" value="2 / 2" source="Booth heartbeat" asOf={new Date()} />
              <StatTile label="Doctors available" value="2 / 3" delta={{ value: 1, label: 'vs yesterday' }} />
              <StatTile label="Open signals" value="1" tone="emergency" href="#" />
              <StatTile label="SLA breaches today" value="1" tone="priority" delta={{ value: 1 }} deltaGood="down" />
            </div>
          </Section>

          <Section title="Forms, tabs, overlays">
            <div className="grid gap-6 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Add doctor</CardTitle>
                  <CardDescription>Registration is checked against the state council.</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <Field id="g-name" label="Full name" hint="As on the registration certificate">
                    <Input placeholder="Dr. A. Rao" />
                  </Field>
                  <Field id="g-reg" label="Registration number" error="Registration number is required">
                    <Input />
                  </Field>
                  <Select defaultValue="gm">
                    <SelectTrigger aria-label="Specialty">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="gm">General Medicine</SelectItem>
                      <SelectItem value="ped">Paediatrics</SelectItem>
                    </SelectContent>
                  </Select>
                  <label className="flex items-center gap-2 text-body">
                    <Checkbox defaultChecked /> I checked the back-translation
                  </label>
                  <label className="flex items-center gap-3 text-body">
                    <Switch defaultChecked /> Available for consults
                  </label>
                </CardContent>
                <CardFooter className="justify-end">
                  <Button variant="secondary">Cancel</Button>
                  <Button>Add doctor</Button>
                </CardFooter>
              </Card>
              <div className="flex flex-col gap-4">
                <Tabs defaultValue="ai">
                  <TabsList>
                    <TabsTrigger value="ai">Ask AI</TabsTrigger>
                    <TabsTrigger value="patient">Ask patient</TabsTrigger>
                  </TabsList>
                  <TabsContent value="ai" className="pt-3 text-body">
                    Not available · Not found in this case&apos;s records · Ask the patient?
                  </TabsContent>
                  <TabsContent value="patient" className="pt-3 text-body">
                    The question is translated and spoken at the booth.
                  </TabsContent>
                </Tabs>
                <div className="flex flex-wrap gap-2">
                  <ConfirmDialog
                    trigger={<Button variant="danger-outline">Dismiss signal</Button>}
                    title="Dismiss this signal?"
                    body="No patient-level data is available or shared (R13)."
                    confirmLabel="Dismiss signal"
                    tone="danger"
                    requireReason={{ label: 'Reason (saved with the decision)', placeholder: 'Field visit found…' }}
                    onConfirm={(r) => void toast.success(`Dismissed: ${r}`)}
                  />
                  <Button variant="secondary" onClick={() => toast('Access removed', { action: { label: 'Undo', onClick: () => toast('Restored') } })}>
                    Toast with undo
                  </Button>
                  <Tooltip content="Opens the source in the side rail">
                    <Button variant="ghost">Tooltip</Button>
                  </Tooltip>
                </div>
                <Skeleton className="h-24 w-full" />
              </div>
            </div>
          </Section>

          <Section title="Empty, error, loading">
            <div className="grid gap-4 md:grid-cols-3">
              <EmptyState title="No medicines today" body="Your prescription from Dr. Rao has 1 medicine." action={<Button>View prescription</Button>} />
              <ErrorState onRetry={() => toast('Retrying')} />
              <SkeletonRows />
            </div>
          </Section>
        </main>
        <DemoDrawer demo>
          <p lang="en" className="text-body">
            Fast-forward, seeded logins and sample cases live here.
          </p>
        </DemoDrawer>
        <Toaster />
      </div>
    </TooltipProvider>
  );
}
