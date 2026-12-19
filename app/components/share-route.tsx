"use client";

import { ReactNode, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Path } from "../constant";
import { useAccessStore } from "../store/access";
import { currentIdentity } from "../utils/identity-storage";
import { lazyPage } from "./page-recovery";

const PENDING = "nextchat:pending-share-import";
const SharedPreview = lazyPage("分享预览", () => import("./shared-preview"));

function pendingShare() {
  try {
    return sessionStorage.getItem(PENDING);
  } catch {
    return null;
  }
}

// A native hash jump can leave history.state null. Next 14 reads the
// previous document state before React Router replaces the URL. Carry over
// only the document metadata, never the last route's state or history index.
function useFragmentHistory() {
  const location = useLocation();
  const documentState = useRef({});
  useLayoutEffect(() => {
    if (window.history.state == null) {
      window.history.replaceState(documentState.current, "");
      return;
    }
    const { usr, key, idx, ...metadata } = window.history.state;
    documentState.current = metadata;
  }, [location]);
  return location;
}

// HashRouter normalizes #share=... to /share=... before mounting the preview.
export function ShareRoute({ children }: { children: ReactNode }) {
  const { pathname, state } = useFragmentHistory();
  const navigate = useNavigate();
  const verified = useAccessStore((s) => s.identityVerified);
  const [pending, setPending] = useState(() =>
    pathname === Path.Auth && state?.resumeShare ? pendingShare() : null,
  );
  const encoded = pathname.startsWith("/share=")
    ? pathname.slice("/share=".length)
    : verified && currentIdentity() !== "locked"
    ? pending
    : null;

  if (encoded === null) return <>{children}</>;

  function close() {
    setPending(null);
    try {
      sessionStorage.removeItem(PENDING);
    } catch {
      // Navigation must remain available when storage is blocked.
    }
    navigate(Path.Chat, { replace: true });
  }

  function signIn() {
    if (!encoded) return false;
    try {
      sessionStorage.setItem(PENDING, encoded);
    } catch {
      return false;
    }
    setPending(encoded);
    navigate(Path.Auth, { replace: true, state: { resumeShare: true } });
    return true;
  }

  return (
    <SharedPreview
      key={encoded}
      encoded={encoded}
      onReturn={close}
      onSignIn={signIn}
    />
  );
}
