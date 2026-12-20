import { useCallback, useEffect, useRef, useState } from "react";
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
        const cached = saveTabRecord(key, saved.value || null);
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
    if (owner === "locked" || edited.current) return;
    let active = true;
    void readLocalRecord(key).then((saved) => {
      if (!active || edited.current || currentIdentity() !== owner) return;
      if (saved == null && initial.current) setDraft(initial.current);
      else {
        current.current = saved || "";
        setValue(current.current);
      }
    });
    return () => {
      active = false;
    };
  }, [key, owner, setDraft]);

  return [value, setDraft] as const;
}
