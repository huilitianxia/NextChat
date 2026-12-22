import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { SetStateAction } from "react";
import type { ChatSession } from "../store/chat";
import { composerDraft } from "./composer-draft";
import { hideCredentials } from "./local-privacy";
import { readTabRecord, saveTabRecord } from "./tab-storage";
import { UNFINISHED_INPUT } from "../constant";
import { currentIdentity, identityStorageKey } from "./identity-storage";
import {
  readLocalRecord,
  reportStorageError,
  writeLocalRecord,
} from "./indexedDB-storage";

export function usePendingDraft(session: ChatSession) {
  const draft = composerDraft(session);
  const pending = useSyncExternalStore(
    draft.subscribe,
    draft.pending,
    () => undefined,
  );
  const owner = currentIdentity();
  const saved = useMemo(() => {
    if (owner === "locked" || pending !== undefined) return false;
    const key = identityStorageKey(UNFINISHED_INPUT(session.id), owner);
    return !!readTabRecord(key)?.trim();
  }, [owner, session.id, pending]);
  return pending ?? saved;
}

export function useChatDraft(session: ChatSession) {
  const draft = composerDraft(session);
  const { id: sessionId, initialPrompt = "" } = session;
  const owner = currentIdentity();
  const key = identityStorageKey(UNFINISHED_INPUT(sessionId), owner);
  const initial = useRef(initialPrompt);
  const [tabText] = useState(() =>
    owner === "locked" ? undefined : readTabRecord(key),
  );
  const edited = useRef(draft.text !== undefined || tabText !== undefined);
  const [value, setValue] = useState(() => draft.text?.value ?? tabText ?? "");
  const current = useRef(value);

  const setDraft = useCallback(
    (next: SetStateAction<string>) => {
      if (currentIdentity() !== owner) return;
      edited.current = true;
      current.current =
        typeof next === "function" ? next(current.current) : next;
      setValue(current.current);
      if (owner !== "locked") {
        const saved = { value: hideCredentials(current.current) };
        draft.touched = true;
        draft.text = saved;
        draft.noteText(saved.value);
        // An explicitly cleared field is also a tab choice. Removing the
        // key would resurrect another tab's draft after a reload.
        const cached = saveTabRecord(key, saved.value);
        void writeLocalRecord(key, saved.value || null)
          .then(() => {
            if (cached && draft.text === saved) draft.text = undefined;
          })
          .catch(reportStorageError);
      }
    },
    [key, owner, draft],
  );

  useEffect(() => {
    if (owner === "locked") return;
    if (edited.current) {
      draft.noteText(current.current);
      return;
    }
    let active = true;
    void readLocalRecord(key).then((saved) => {
      if (!active || edited.current || currentIdentity() !== owner) return;
      if (saved == null && initial.current) setDraft(initial.current);
      else {
        current.current = saved || "";
        draft.noteText(current.current);
        setValue(current.current);
      }
    });
    return () => {
      active = false;
    };
  }, [key, owner, setDraft, draft]);

  return [value, setDraft] as const;
}
