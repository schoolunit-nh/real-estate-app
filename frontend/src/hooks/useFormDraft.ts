import { useCallback, useEffect, useRef, useState } from "react";

const PREFIX = "jajarent.draft:";

function readStoredDraft<T extends Record<string, unknown>>(
  storageKey: string,
  initialValue: T,
): { values: T; restored: boolean } {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<T>;
      return { values: { ...initialValue, ...parsed }, restored: true };
    }
  } catch {
    /* ignore corrupted draft */
  }
  return { values: initialValue, restored: false };
}

export function useFormDraft<T extends Record<string, unknown>>(
  draftKey: string,
  initialValue: T,
) {
  const storageKey = `${PREFIX}${draftKey}`;
  const initialRef = useRef<string>(JSON.stringify(initialValue));
  const lastKeyRef = useRef<string>(storageKey);

  const [values, setValues] = useState<T>(() => readStoredDraft(storageKey, initialValue).values);
  const [restored, setRestored] = useState<boolean>(
    () => readStoredDraft(storageKey, initialValue).restored,
  );

  useEffect(() => {
    if (lastKeyRef.current !== storageKey) {
      lastKeyRef.current = storageKey;
      initialRef.current = JSON.stringify(initialValue);
      const next = readStoredDraft(storageKey, initialValue);
      setValues(next.values);
      setRestored(next.restored);
      return;
    }

    try {
      const serialized = JSON.stringify(values);
      if (serialized !== initialRef.current) {
        localStorage.setItem(storageKey, serialized);
      } else {
        localStorage.removeItem(storageKey);
      }
    } catch {
      /* ignore quota */
    }
  }, [storageKey, values, initialValue]);

  const clearDraft = useCallback(() => {
    try {
      localStorage.removeItem(storageKey);
    } catch {
      /* ignore */
    }
    initialRef.current = JSON.stringify(initialValue);
    setRestored(false);
    setValues(initialValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  return { values, setValues, restored, clearDraft };
}
