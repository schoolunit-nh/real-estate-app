import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * The current page's title + one-line description, published by <PageHeader> so the
 * dashboard topbar can show them on desktop instead of repeating them in the page body.
 */
export interface PageMeta {
  title: ReactNode;
  description?: ReactNode;
}

// Split so pages that only *set* the meta never re-render when it changes.
const PageMetaValueContext = createContext<PageMeta | null>(null);
const PageMetaSetterContext = createContext<(meta: PageMeta | null) => void>(() => {});

export function PageMetaProvider({ children }: { children: ReactNode }) {
  const [meta, setMeta] = useState<PageMeta | null>(null);
  return (
    <PageMetaSetterContext.Provider value={setMeta}>
      <PageMetaValueContext.Provider value={meta}>{children}</PageMetaValueContext.Provider>
    </PageMetaSetterContext.Provider>
  );
}

/** Title/description of the mounted <PageHeader>, or null on pages without one (e.g. the dashboard). */
export function usePageMeta(): PageMeta | null {
  return useContext(PageMetaValueContext);
}

export function usePublishPageMeta(title: ReactNode, description?: ReactNode) {
  const setMeta = useContext(PageMetaSetterContext);
  useEffect(() => {
    setMeta({ title, description });
  }, [setMeta, title, description]);
  useEffect(() => () => setMeta(null), [setMeta]);
}
