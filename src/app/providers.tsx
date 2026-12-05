"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { SessionProvider, useSession } from "next-auth/react";
import type { ReactNode } from "react";

import {
  ApiError,
  getCurrentUser as fetchCurrentUser,
  getErrorMessage,
  SESSION_EXPIRED_EVENT,
} from "@/lib/api";
import type { CurrentUser } from "@/lib/api";

interface CurrentUserContextValue {
  currentUser: CurrentUser | null;
  loadingUser: boolean;
  accountError: string;
  refreshCurrentUser: () => Promise<CurrentUser>;
  updateCurrentUser: (update: (user: CurrentUser) => CurrentUser) => void;
}

const CurrentUserContext = createContext<CurrentUserContextValue | null>(null);

function CurrentUserProvider({ children }: { children: ReactNode }) {
  const { data: session, status, update: updateSession } = useSession();
  const sessionSubject = session?.user?.googleSubject ?? null;
  const sessionSubjectRef = useRef(sessionSubject);
  sessionSubjectRef.current = sessionSubject;

  const [currentUser, setCurrentUserState] = useState<CurrentUser | null>(null);
  const currentUserRef = useRef<CurrentUser | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [accountError, setAccountError] = useState("");
  const requestIdRef = useRef(0);
  const requestRef = useRef<{
    subject: string;
    promise: Promise<CurrentUser>;
  } | null>(null);
  const loadedSubjectRef = useRef<string | null>(null);
  const failedSubjectRef = useRef<string | null>(null);
  const updatingSessionRef = useRef(false);

  const setCurrentUser = useCallback((user: CurrentUser | null) => {
    currentUserRef.current = user;
    setCurrentUserState(user);
  }, []);

  const clearCurrentUser = useCallback(() => {
    requestIdRef.current += 1;
    requestRef.current = null;
    loadedSubjectRef.current = null;
    setCurrentUser(null);
    setLoadingUser(false);
    setAccountError("");
  }, [setCurrentUser]);

  const refreshCurrentUser = useCallback((): Promise<CurrentUser> => {
    if (!sessionSubject) {
      return Promise.reject(
        new ApiError("Your session has expired. Please sign in again.", 401),
      );
    }

    failedSubjectRef.current = null;
    if (requestRef.current?.subject === sessionSubject) {
      return requestRef.current.promise;
    }

    const requestId = ++requestIdRef.current;
    setLoadingUser(!currentUserRef.current);
    setAccountError("");

    const promise = fetchCurrentUser()
      .then((user) => {
        if (
          requestIdRef.current === requestId &&
          sessionSubjectRef.current === sessionSubject
        ) {
          loadedSubjectRef.current = sessionSubject;
          setCurrentUser(user);
        }
        return user;
      })
      .catch((error: unknown) => {
        if (
          requestIdRef.current === requestId &&
          sessionSubjectRef.current === sessionSubject
        ) {
          const expired = error instanceof ApiError && error.status === 401;
          const unauthorized = error instanceof ApiError && error.status === 403;
          if (expired || unauthorized) {
            failedSubjectRef.current = sessionSubject;
            loadedSubjectRef.current = null;
            setCurrentUser(null);
          }
          setAccountError(getErrorMessage(error));
        }
        throw error;
      })
      .finally(() => {
        if (requestIdRef.current === requestId) {
          requestRef.current = null;
          setLoadingUser(false);
        }
      });

    requestRef.current = { subject: sessionSubject, promise };
    return promise;
  }, [sessionSubject, setCurrentUser]);

  const updateCurrentUser = useCallback(
    (update: (user: CurrentUser) => CurrentUser) => {
      const current = currentUserRef.current;
      if (current) {
        setCurrentUser(update(current));
      }
    },
    [setCurrentUser],
  );

  useEffect(() => {
    if (status === "unauthenticated") {
      failedSubjectRef.current = null;
      clearCurrentUser();
      return;
    }

    if (status === "authenticated" && sessionSubject) {
      if (loadedSubjectRef.current === sessionSubject && currentUserRef.current) {
        setLoadingUser(false);
        return;
      }
      if (failedSubjectRef.current === sessionSubject) {
        setLoadingUser(false);
        return;
      }
      if (loadedSubjectRef.current !== sessionSubject) {
        loadedSubjectRef.current = null;
        setCurrentUser(null);
        setAccountError("");
      }
      void refreshCurrentUser().catch(() => undefined);
      return;
    }

    if (!currentUserRef.current) {
      setLoadingUser(true);
    }
  }, [
    clearCurrentUser,
    refreshCurrentUser,
    sessionSubject,
    setCurrentUser,
    status,
  ]);

  useEffect(() => {
    function handleExpiredSession() {
      failedSubjectRef.current = sessionSubjectRef.current;
      clearCurrentUser();
      setAccountError("Your session has expired. Please sign in again.");
      if (updatingSessionRef.current) {
        return;
      }
      updatingSessionRef.current = true;
      void updateSession()
        .catch(() => undefined)
        .finally(() => {
          updatingSessionRef.current = false;
        });
    }

    window.addEventListener(SESSION_EXPIRED_EVENT, handleExpiredSession);
    return () =>
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleExpiredSession);
  }, [clearCurrentUser, updateSession]);

  return (
    <CurrentUserContext.Provider
      value={{
        currentUser,
        loadingUser,
        accountError,
        refreshCurrentUser,
        updateCurrentUser,
      }}
    >
      {children}
    </CurrentUserContext.Provider>
  );
}

export function useCurrentUser() {
  const context = useContext(CurrentUserContext);
  if (!context) {
    throw new Error("useCurrentUser must be used within CurrentUserProvider.");
  }
  return context;
}

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <CurrentUserProvider>{children}</CurrentUserProvider>
    </SessionProvider>
  );
}
