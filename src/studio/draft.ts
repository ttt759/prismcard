import { useEffect, useRef, useState } from 'react';
import { demos } from '../demo';
import { readOverrides } from '../settings';
import type { Language, Settings } from '../settings';

export interface Draft {
  markdown: string;
  language: Language;
  splitH2: boolean;
  overrides: Partial<Settings>;
}

const storageKey = 'prismcard.studio.v1';

export function demoDraft(language: Language): Draft {
  return { markdown: demos[language], language, splitH2: false, overrides: {} };
}

function decodeDraft(saved: string | null): Draft {
  const browserLanguage = navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en';
  try {
    if (saved) {
      const fields: unknown = JSON.parse(saved);
      if (typeof fields === 'object' && fields !== null) {
        const data = fields as Record<string, unknown>;
        const language = data.language === 'en' || data.language === 'zh' ? data.language : browserLanguage;
        return {
          language,
          markdown: typeof data.markdown === 'string' ? data.markdown : demos[language],
          splitH2: data.splitH2 === true,
          overrides: readOverrides(data.overrides),
        };
      }
    }
  } catch {
    return demoDraft(browserLanguage);
  }
  return demoDraft(browserLanguage);
}

function readSession(key: string) {
  try {
    const raw = localStorage.getItem(key);
    return { key, raw, draft: decodeDraft(raw), available: true };
  } catch {
    return { key, raw: null, draft: decodeDraft(null), available: false };
  }
}

export function useStudioDraft() {
  const [initial] = useState(() => {
    const id = new URL(location.href).searchParams.get('draft');
    return readSession(id ? storageKey + '.' + id : storageKey);
  });
  const session = useRef(initial);
  const [draft, setDraft] = useState(initial.draft);
  const [saved, setSaved] = useState(initial.available);
  const [conflict, setConflict] = useState(false);

  useEffect(() => {
    function checkStorage(event: StorageEvent) {
      const current = session.current;
      if (event.key !== null && event.key !== current.key) return;
      try {
        const changed = localStorage.getItem(current.key) !== current.raw;
        setConflict(changed);
      } catch {
        setSaved(false);
      }
    }
    window.addEventListener('storage', checkStorage);
    return () => window.removeEventListener('storage', checkStorage);
  }, []);

  useEffect(() => {
    const current = session.current;
    if (conflict || draft === current.draft) return;
    let cancelled = false;
    function persist() {
      if (cancelled || current !== session.current) return;
      const raw = JSON.stringify(draft);
      const latest = localStorage.getItem(current.key);
      if (latest !== current.raw && latest !== raw) {
        setConflict(true);
        return;
      }
      if (latest !== raw) localStorage.setItem(current.key, raw);
      current.raw = raw;
      current.draft = draft;
      setSaved(true);
    }
    async function save() {
      try {
        if (navigator.locks) await navigator.locks.request(current.key, persist);
        else persist();
      } catch {
        if (!cancelled) setSaved(false);
      }
    }
    void save();
    return () => { cancelled = true; };
  }, [draft, conflict]);

  useEffect(() => {
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      if (draft === session.current.draft) return;
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving);
  }, [draft]);

  function loadLatest() {
    const latest = readSession(session.current.key);
    setSaved(latest.available);
    if (!latest.available) return;
    session.current = latest;
    setDraft(latest.draft);
    setConflict(false);
  }

  function saveCopy() {
    try {
      const id = crypto.randomUUID();
      const key = storageKey + '.' + id;
      const raw = JSON.stringify(draft);
      localStorage.setItem(key, raw);
      const url = new URL(location.href);
      url.searchParams.set('draft', id);
      history.replaceState(history.state, '', url);
      session.current = { key, raw, draft, available: true };
      setSaved(true);
      setConflict(false);
    } catch {
      setSaved(false);
    }
  }

  return { draft, setDraft, saved, conflict, loadLatest, saveCopy };
}
