import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from '../lib/firebase';
import { useAuth } from './AuthContext';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';

type ColumnUpdater = string[] | ((prev: string[]) => string[]);

interface UserPreferencesContextType {
  hiddenColumnsVtal: string[];
  hiddenColumnsVivo: string[];
  preferencesLoaded: boolean;
  setHiddenColumnsVtal: (updater: ColumnUpdater) => void;
  setHiddenColumnsVivo: (updater: ColumnUpdater) => void;
}

const UserPreferencesContext = createContext<UserPreferencesContextType | undefined>(
  undefined
);

const VTAL_LS_PREFIX = 'vtal_registros_hidden_cols_';
const VIVO_LS_PREFIX = 'vivo_registros_hidden_cols_';
const SAVE_DEBOUNCE_MS = 500;
const MAX_STORED_COLUMNS = 200;

function sanitizeColumnList(raw: unknown, lockedColumn: string): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    if (item === lockedColumn) continue;
    if (!seen.has(item)) {
      seen.add(item);
      result.push(item);
      if (result.length >= MAX_STORED_COLUMNS) break;
    }
  }
  return result;
}

function readLocalColumnsForUser(
  prefix: string,
  uid: string,
  email: string,
  lockedColumn: string
): { found: boolean; cols: string[] } {
  if (typeof window === 'undefined') {
    return { found: false, cols: [] };
  }

  const candidateKeys: string[] = [];
  if (uid) candidateKeys.push(`${prefix}${uid}`);
  if (email) {
    candidateKeys.push(`${prefix}${email}`);
    const lowerEmail = email.toLowerCase();
    if (lowerEmail !== email) {
      candidateKeys.push(`${prefix}${lowerEmail}`);
    }
  }

  for (const key of candidateKeys) {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return {
            found: true,
            cols: sanitizeColumnList(parsed, lockedColumn),
          };
        }
      }
    } catch {
      // ignore invalid JSON in localStorage
    }
  }

  return { found: false, cols: [] };
}

function writeLocalColumnsForUser(prefix: string, uid: string, cols: string[]) {
  if (typeof window === 'undefined' || !uid) return;
  try {
    localStorage.setItem(`${prefix}${uid}`, JSON.stringify(cols));
  } catch {
    // ignore localStorage quota errors
  }
}

interface PendingWrite {
  uid: string;
  email: string;
  cols: string[];
}

export const UserPreferencesProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user, profile, loading: authLoading } = useAuth();

  const currentUid = user?.uid || '';
  const currentEmail = (user?.email || profile?.email || '').trim().toLowerCase();

  const [hiddenColumnsVtal, setHiddenColumnsVtalState] = useState<string[]>([]);
  const [hiddenColumnsVivo, setHiddenColumnsVivoState] = useState<string[]>([]);
  const [preferencesLoaded, setPreferencesLoaded] = useState<boolean>(false);

  const latestVtalRef = useRef<string[]>([]);
  const latestVivoRef = useRef<string[]>([]);
  const dirtyVtalForUidRef = useRef<string | null>(null);
  const dirtyVivoForUidRef = useRef<string | null>(null);

  const vtalSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vivoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingVtalWriteRef = useRef<PendingWrite | null>(null);
  const pendingVivoWriteRef = useRef<PendingWrite | null>(null);

  const persistPreferenceField = useCallback(
    async (
      uid: string,
      email: string,
      field: 'hiddenColumnsVtal' | 'hiddenColumnsVivo',
      cols: string[]
    ) => {
      if (!isFirebaseConfigured || !uid) return;
      if (!auth.currentUser || auth.currentUser.uid !== uid) return;

      const payload: Record<string, any> = {
        [field]: cols,
        updatedAt: new Date().toISOString(),
      };
      if (email) {
        payload.email = email.slice(0, 200);
      }

      try {
        await setDoc(doc(db, 'user_preferences', uid), payload, { merge: true });
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, `user_preferences/${uid}`);
        } catch (loggedErr) {
          console.warn('Erro ao salvar preferência de colunas no Firestore:', loggedErr);
        }
      }
    },
    []
  );

  const flushPendingVtalSave = useCallback(() => {
    if (vtalSaveTimerRef.current) {
      clearTimeout(vtalSaveTimerRef.current);
      vtalSaveTimerRef.current = null;
    }
    const pending = pendingVtalWriteRef.current;
    if (!pending) return;
    pendingVtalWriteRef.current = null;
    void persistPreferenceField(
      pending.uid,
      pending.email,
      'hiddenColumnsVtal',
      pending.cols
    );
  }, [persistPreferenceField]);

  const flushPendingVivoSave = useCallback(() => {
    if (vivoSaveTimerRef.current) {
      clearTimeout(vivoSaveTimerRef.current);
      vivoSaveTimerRef.current = null;
    }
    const pending = pendingVivoWriteRef.current;
    if (!pending) return;
    pendingVivoWriteRef.current = null;
    void persistPreferenceField(
      pending.uid,
      pending.email,
      'hiddenColumnsVivo',
      pending.cols
    );
  }, [persistPreferenceField]);

  // Flush any pending debounced saves if the user closes/reloads the tab
  useEffect(() => {
    const handleFlushOnUnload = () => {
      flushPendingVtalSave();
      flushPendingVivoSave();
    };
    window.addEventListener('beforeunload', handleFlushOnUnload);
    window.addEventListener('pagehide', handleFlushOnUnload);
    return () => {
      window.removeEventListener('beforeunload', handleFlushOnUnload);
      window.removeEventListener('pagehide', handleFlushOnUnload);
    };
  }, [flushPendingVtalSave, flushPendingVivoSave]);

  // Load preferences from Firestore (source of truth) when authenticated user changes
  useEffect(() => {
    if (authLoading) return;

    if (!currentUid) {
      flushPendingVtalSave();
      flushPendingVivoSave();
      latestVtalRef.current = [];
      latestVivoRef.current = [];
      dirtyVtalForUidRef.current = null;
      dirtyVivoForUidRef.current = null;
      setHiddenColumnsVtalState([]);
      setHiddenColumnsVivoState([]);
      setPreferencesLoaded(false);
      return;
    }

    let cancelled = false;
    dirtyVtalForUidRef.current = null;
    dirtyVivoForUidRef.current = null;
    setPreferencesLoaded(false);

    const localVtal = readLocalColumnsForUser(
      VTAL_LS_PREFIX,
      currentUid,
      currentEmail,
      'DC'
    );
    const localVivo = readLocalColumnsForUser(
      VIVO_LS_PREFIX,
      currentUid,
      currentEmail,
      'ID'
    );

    // Pre-populate state strictly from THIS user's own localStorage while Firestore resolves
    latestVtalRef.current = localVtal.cols;
    latestVivoRef.current = localVivo.cols;
    setHiddenColumnsVtalState(localVtal.cols);
    setHiddenColumnsVivoState(localVivo.cols);

    const loadFromFirestore = async () => {
      if (!isFirebaseConfigured || !auth.currentUser || auth.currentUser.uid !== currentUid) {
        if (!cancelled) {
          setPreferencesLoaded(true);
        }
        return;
      }

      const prefDocRef = doc(db, 'user_preferences', currentUid);

      try {
        const snap = await getDoc(prefDocRef);
        if (cancelled) return;

        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          const hasRemoteVtal = Array.isArray(data.hiddenColumnsVtal);
          const hasRemoteVivo = Array.isArray(data.hiddenColumnsVivo);

          let resolvedVtal: string[] = [];
          let resolvedVivo: string[] = [];
          const migrationPayload: Record<string, any> = {};
          let needsMigration = false;

          if (hasRemoteVtal) {
            resolvedVtal = sanitizeColumnList(data.hiddenColumnsVtal, 'DC');
          } else if (localVtal.cols.length > 0) {
            resolvedVtal = localVtal.cols;
            migrationPayload.hiddenColumnsVtal = localVtal.cols;
            needsMigration = true;
          }

          if (hasRemoteVivo) {
            resolvedVivo = sanitizeColumnList(data.hiddenColumnsVivo, 'ID');
          } else if (localVivo.cols.length > 0) {
            resolvedVivo = localVivo.cols;
            migrationPayload.hiddenColumnsVivo = localVivo.cols;
            needsMigration = true;
          }

          if (dirtyVtalForUidRef.current !== currentUid) {
            latestVtalRef.current = resolvedVtal;
            setHiddenColumnsVtalState(resolvedVtal);
            writeLocalColumnsForUser(VTAL_LS_PREFIX, currentUid, resolvedVtal);
          }

          if (dirtyVivoForUidRef.current !== currentUid) {
            latestVivoRef.current = resolvedVivo;
            setHiddenColumnsVivoState(resolvedVivo);
            writeLocalColumnsForUser(VIVO_LS_PREFIX, currentUid, resolvedVivo);
          }

          if (needsMigration) {
            migrationPayload.updatedAt = new Date().toISOString();
            if (currentEmail) migrationPayload.email = currentEmail.slice(0, 200);
            setDoc(prefDocRef, migrationPayload, { merge: true }).catch((migErr) => {
              console.warn('Aviso ao migrar preferências parciais para o Firestore:', migErr);
            });
          }
        } else {
          // Nada no Firestore ainda: migrar uma única vez se houver preferência salva no localStorage
          const resolvedVtal = localVtal.cols;
          const resolvedVivo = localVivo.cols;

          if (dirtyVtalForUidRef.current !== currentUid) {
            latestVtalRef.current = resolvedVtal;
            setHiddenColumnsVtalState(resolvedVtal);
            if (localVtal.found) {
              writeLocalColumnsForUser(VTAL_LS_PREFIX, currentUid, resolvedVtal);
            }
          }

          if (dirtyVivoForUidRef.current !== currentUid) {
            latestVivoRef.current = resolvedVivo;
            setHiddenColumnsVivoState(resolvedVivo);
            if (localVivo.found) {
              writeLocalColumnsForUser(VIVO_LS_PREFIX, currentUid, resolvedVivo);
            }
          }

          if (resolvedVtal.length > 0 || resolvedVivo.length > 0) {
            const migrationPayload: Record<string, any> = {
              hiddenColumnsVtal: resolvedVtal,
              hiddenColumnsVivo: resolvedVivo,
              updatedAt: new Date().toISOString(),
            };
            if (currentEmail) migrationPayload.email = currentEmail.slice(0, 200);

            setDoc(prefDocRef, migrationPayload, { merge: true }).catch((migErr) => {
              console.warn('Aviso ao migrar preferências do localStorage para o Firestore:', migErr);
            });
          }
        }
      } catch (err) {
        // Fallback silencioso para o localStorage já carregado acima
        try {
          handleFirestoreError(err, OperationType.GET, `user_preferences/${currentUid}`);
        } catch (loggedErr) {
          console.warn(
            'Não foi possível ler preferências de colunas do Firestore, usando cache local:',
            loggedErr
          );
        }
      } finally {
        if (!cancelled) {
          setPreferencesLoaded(true);
        }
      }
    };

    void loadFromFirestore();

    return () => {
      cancelled = true;
      flushPendingVtalSave();
      flushPendingVivoSave();
    };
  }, [currentUid, currentEmail, authLoading, flushPendingVtalSave, flushPendingVivoSave]);

  const setHiddenColumnsVtal = useCallback(
    (updater: ColumnUpdater) => {
      const prev = latestVtalRef.current;
      const rawNext = typeof updater === 'function' ? updater(prev) : updater;
      const next = sanitizeColumnList(rawNext, 'DC');

      latestVtalRef.current = next;
      setHiddenColumnsVtalState(next);

      if (!currentUid) return;

      dirtyVtalForUidRef.current = currentUid;
      writeLocalColumnsForUser(VTAL_LS_PREFIX, currentUid, next);

      if (vtalSaveTimerRef.current) {
        clearTimeout(vtalSaveTimerRef.current);
      }
      pendingVtalWriteRef.current = {
        uid: currentUid,
        email: currentEmail,
        cols: next,
      };
      vtalSaveTimerRef.current = setTimeout(() => {
        flushPendingVtalSave();
      }, SAVE_DEBOUNCE_MS);
    },
    [currentUid, currentEmail, flushPendingVtalSave]
  );

  const setHiddenColumnsVivo = useCallback(
    (updater: ColumnUpdater) => {
      const prev = latestVivoRef.current;
      const rawNext = typeof updater === 'function' ? updater(prev) : updater;
      const next = sanitizeColumnList(rawNext, 'ID');

      latestVivoRef.current = next;
      setHiddenColumnsVivoState(next);

      if (!currentUid) return;

      dirtyVivoForUidRef.current = currentUid;
      writeLocalColumnsForUser(VIVO_LS_PREFIX, currentUid, next);

      if (vivoSaveTimerRef.current) {
        clearTimeout(vivoSaveTimerRef.current);
      }
      pendingVivoWriteRef.current = {
        uid: currentUid,
        email: currentEmail,
        cols: next,
      };
      vivoSaveTimerRef.current = setTimeout(() => {
        flushPendingVivoSave();
      }, SAVE_DEBOUNCE_MS);
    },
    [currentUid, currentEmail, flushPendingVivoSave]
  );

  return (
    <UserPreferencesContext.Provider
      value={{
        hiddenColumnsVtal,
        hiddenColumnsVivo,
        preferencesLoaded,
        setHiddenColumnsVtal,
        setHiddenColumnsVivo,
      }}
    >
      {children}
    </UserPreferencesContext.Provider>
  );
};

export const useUserPreferences = () => {
  const ctx = useContext(UserPreferencesContext);
  if (!ctx) {
    throw new Error('useUserPreferences must be used within a UserPreferencesProvider');
  }
  return ctx;
};
