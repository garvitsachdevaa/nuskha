'use client';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { LangCode } from '@nuskha/contracts';
import { EN_MESSAGES as en } from '@nuskha/i18n';
import { fetchJson } from '@/lib/fetchJson';

export type StringTree = typeof en;
type ResolvedTree = StringTree & { _source?: 'static' | 'translated' | 'fallback-en' };

type Ctx = {
  tree: ResolvedTree;
  lang: LangCode;
  loading: boolean;
  source: 'static' | 'translated' | 'fallback-en' | 'loading';
  t: (path: string, vars?: Record<string, string | number>) => string;
};

const defaultCtx: Ctx = {
  tree: en as ResolvedTree,
  lang: 'en-IN',
  loading: false,
  source: 'static',
  t: (p) => p,
};

const I18nContext = createContext<Ctx>(defaultCtx);

function dig(tree: unknown, path: string): string | null {
  let cur: unknown = tree;
  for (const part of path.split('.')) {
    if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else return null;
  }
  return typeof cur === 'string' ? cur : null;
}

/** Patient-language string; falls back to English per key (draft languages lack newer keys), never the raw key. */
function pick(tree: StringTree, path: string, vars: Record<string, string | number> = {}): string {
  const raw = dig(tree, path) ?? dig(en, path) ?? path;
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
}

/** True when the key exists in the patient's language (not an English fallback). */
export function hasOwnString(tree: StringTree, path: string): boolean {
  return dig(tree, path) !== null;
}

/**
 * Wrap any screen that shows text in the patient's language. Fetches the resolved
 * string tree from GET /api/booth/i18n/[lang] on mount; falls back to the English
 * tree on error (so the kiosk keeps working with no translate key).
 */
export function BoothI18nProvider({
  lang,
  children,
}: {
  lang: LangCode;
  children: ReactNode;
}) {
  // Loading is derived (loaded.for !== lang), not set synchronously inside the effect.
  const [loaded, setLoaded] = useState<{ for: LangCode | null; tree: ResolvedTree; source: Ctx['source'] }>({
    for: null,
    tree: en as ResolvedTree,
    source: 'loading',
  });

  useEffect(() => {
    let cancelled = false;
    void fetchJson<ResolvedTree>(`/api/booth/i18n/${lang}`).then((r) => {
      if (cancelled) return;
      setLoaded(
        r.ok
          ? { for: lang, tree: r.data, source: r.data._source ?? 'static' }
          : { for: lang, tree: en as ResolvedTree, source: 'fallback-en' }, // zero-key or network trouble: English
      );
    });
    return () => {
      cancelled = true;
    };
  }, [lang]);

  const loading = loaded.for !== lang;
  const tree = loaded.tree;
  const source: Ctx['source'] = loading ? 'loading' : loaded.source;

  const value = useMemo<Ctx>(
    () => ({
      tree,
      lang,
      loading,
      source,
      t: (path, vars) => pick(tree, path, vars),
    }),
    [tree, lang, loading, source],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useBoothI18n() {
  return useContext(I18nContext);
}

export function useBoothText(path: string, vars?: Record<string, string | number>): string {
  const ctx = useContext(I18nContext);
  return ctx.t(path, vars);
}
