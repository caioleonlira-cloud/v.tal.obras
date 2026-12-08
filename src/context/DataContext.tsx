import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  collection,
  doc,
  getDocs,
  getDocsFromCache,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  deleteField,
  onSnapshot,
  query,
  where,
  limit,
  orderBy,
  getCountFromServer,
} from 'firebase/firestore';
import { db, auth, isFirebaseConfigured, missingFirebaseEnvVars } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { useAuth } from './AuthContext';
import {
  Registro,
  RegistroBloco1,
  RegistroBloco2,
  Segmentacao,
  SegmentacaoKey,
  DEFAULT_SEGMENTATIONS,
  BLOCO_1_KEYS,
  BLOCO_2_KEYS,
  ALL_COLUMNS,
  ImportMetadata,
  HistoricoEdicaoItem,
  isSystemAdminEmail,
  getRegistroRegional,
  SegmentacaoDivergencia,
  COLUNAS_SEGMENTADAS_MASSIVA,
  ColunaSegmentadaMassiva,
  RegistroVivo,
  RegistroVivoBloco1,
  RegistroVivoBloco2,
  VIVO_BLOCO_1_KEYS,
  VIVO_BLOCO_2_KEYS,
  VIVO_ALL_COLUMNS,
  SegmentacaoVivoKey,
  VIVO_SEGMENTATION_KEYS,
  COLUNAS_SEGMENTADAS_MASSIVA_VIVO,
  ColunaSegmentadaMassivaVivo,
  DEFAULT_VIVO_SEGMENTATIONS,
  cleanVivoID,
  isValidVivoID,
  getSafeVivoDocId,
} from '../types';
import {
  matchCanonicalColumn,
  exportarRelatorioHistoricoParaExcel,
  cleanDC,
  isValidDC,
  validarColunasSegmentadas,
  verificarColunasLeituraMatriz,
  getOpcoesSegmentacaoParaColuna,
  matchCanonicalVivoColumn,
  verificarColunasLeituraMatrizVivo,
  validarColunasSegmentadasVivo,
  detectCSVClient,
  DATE_COLUMNS,
  VIVO_DATE_COLUMNS,
  normalizeDateValue,
} from '../utils/excel';

export interface ImportPadraoDiff {
  novas: RegistroBloco1[];
  removidas: Registro[];
  atualizadas: {
    dc: string;
    antigoBloco1: Partial<RegistroBloco1>;
    novoBloco1: RegistroBloco1;
    bloco2Existente: RegistroBloco2;
  }[];
  inalteradas: number;
}

export interface ImportPadraoVivoDiff {
  novas: RegistroVivoBloco1[];
  removidas: RegistroVivo[];
  atualizadas: {
    id: string;
    antigoBloco1: Partial<RegistroVivoBloco1>;
    novoBloco1: RegistroVivoBloco1;
    bloco2Existente: RegistroVivoBloco2;
  }[];
  inalteradas: number;
}

interface ImportMassivaResult {
  totalRows: number;
  updatedRows: number;
  notFoundRows: { dc: string; rowData: any }[];
  updatedColumns: string[];
  historyLoggedCount?: number;
  historyWarning?: string | null;
}

export interface ExecutarImportacaoVivoResult {
  totalGravadas: number;
  totalNoBanco: number;
  divergenciaCount: number;
  missingIds: string[];
}

interface DataContextType {
  registros: Registro[];
  segmentacoes: Record<SegmentacaoKey, string[]>;
  lastImportInfo: ImportMetadata | null;
  historicoEdicoes: HistoricoEdicaoItem[];
  loadingRegistros: boolean;
  loadingSegmentacoes: boolean;
  isRealtimeConnected: boolean;
  realtimeStatus: 'connected' | 'syncing' | 'reconnecting' | 'offline';
  lastSyncTimestamp: number | null;
  quotaExhausted: boolean;
  quotaErrorMessage: string | null;
  error: string | null;
  clearQuotaError: () => void;
  refreshRegistros: () => Promise<void>;
  migrarNomesDeCampos: (
    onProgress?: (processados: number, total: number) => void
  ) => Promise<{ migrados: number; jaOk: number; total: number; erro?: string }>;
  fetchHistoricoForDC: (dc: string) => Promise<HistoricoEdicaoItem[]>;
  exportarAuditoriaGeral: (limite?: number) => Promise<void>;
  arquivarELimparHistorico: (diasRetencao?: number) => Promise<{ exportados: number; removidos: number }>;
  updateRegistroBloco2: (dc: string, bloco2: Partial<RegistroBloco2>) => Promise<void>;
  addSegmentacaoOpcao: (segKey: SegmentacaoKey, novaOpcao: string) => Promise<void>;
  addMultiplasSegmentacaoOpcoes: (segKey: SegmentacaoKey, novasOpcoes: string[]) => Promise<void>;
  editSegmentacaoOpcao: (segKey: SegmentacaoKey, index: number, novoValor: string) => Promise<void>;
  removeSegmentacaoOpcao: (segKey: SegmentacaoKey, index: number) => Promise<void>;
  limparSegmentacao: (segKey: SegmentacaoKey) => Promise<void>;
  reorderSegmentacaoOpcoes: (segKey: SegmentacaoKey, novasOpcoes: string[]) => Promise<void>;
  restaurarSegmentacoesPadrao: () => Promise<void>;
  analisarImportacaoPadrao: (
    planilhaLinhas: Record<string, any>[],
    detectedColumns?: string[]
  ) => ImportPadraoDiff;
  executarImportacaoPadrao: (
    diff: ImportPadraoDiff,
    onProgress?: (porcentagem: number, etapa: string) => void
  ) => Promise<void>;
  executarImportacaoMassiva: (
    planilhaLinhas: Record<string, any>[],
    onProgress?: (porcentagem: number, etapa: string) => void
  ) => Promise<ImportMassivaResult>;
  popularDadosExemplo: () => Promise<void>;

  // --- VIVO CLIENT SUPPORT ---
  registrosVivo: RegistroVivo[];
  loadingRegistrosVivo: boolean;
  segmentacoesVivo: Record<SegmentacaoVivoKey, string[]>;
  loadingSegmentacoesVivo: boolean;
  lastImportInfoVivo: ImportMetadata | null;
  subscribeVivoData: () => () => void;
  refreshRegistrosVivo: () => Promise<void>;
  updateRegistroVivoBloco2: (id: string, bloco2: Partial<RegistroVivoBloco2>) => Promise<void>;
  addSegmentacaoVivoOpcao: (segKey: SegmentacaoVivoKey, novaOpcao: string) => Promise<void>;
  addMultiplasSegmentacaoVivoOpcoes: (segKey: SegmentacaoVivoKey, novasOpcoes: string[]) => Promise<void>;
  editSegmentacaoVivoOpcao: (segKey: SegmentacaoVivoKey, index: number, novoValor: string) => Promise<void>;
  removeSegmentacaoVivoOpcao: (segKey: SegmentacaoVivoKey, index: number) => Promise<void>;
  limparSegmentacaoVivo: (segKey: SegmentacaoVivoKey) => Promise<void>;
  reorderSegmentacaoVivoOpcoes: (segKey: SegmentacaoVivoKey, novasOpcoes: string[]) => Promise<void>;
  analisarImportacaoPadraoVivo: (
    planilhaLinhas: Record<string, any>[],
    detectedColumns?: string[]
  ) => ImportPadraoVivoDiff;
  executarImportacaoPadraoVivo: (
    diff: ImportPadraoVivoDiff,
    onProgress?: (porcentagem: number, etapa: string) => void
  ) => Promise<ExecutarImportacaoVivoResult>;
  executarImportacaoMassivaVivo: (
    planilhaLinhas: Record<string, any>[],
    onProgress?: (porcentagem: number, etapa: string) => void
  ) => Promise<ImportMassivaResult & { totalNoBanco?: number }>;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

// Helper to sanitize Firestore document IDs
function getSafeDocId(dc: string, fallbackIdx?: number): string {
  const raw = String(dc || '').trim();
  const cleaned = raw
    .replace(/[\/\\]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_\-\.]/g, '_');

  if (!cleaned || cleaned === '.' || cleaned === '..' || cleaned.startsWith('__')) {
    return `dc_${fallbackIdx ?? Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  }
  return cleaned;
}

const LOCAL_STORAGE_REGISTROS_KEY = 'vtal_local_registros_backup_v5';
const LOCAL_STORAGE_SEG_KEY = 'vtal_local_segmentacoes_backup';
const LOCAL_STORAGE_META_KEY = 'vtal_local_import_metadata';
const LOCAL_STORAGE_HISTORICO_KEY = 'vtal_local_historico_edicoes';

const LOCAL_STORAGE_REGISTROS_VIVO_KEY = 'vtal_local_registros_vivo_backup_v1';
const LOCAL_STORAGE_SEG_VIVO_KEY = 'vtal_local_segmentacoes_vivo_backup_v1';
const LOCAL_STORAGE_META_VIVO_KEY = 'vtal_local_import_metadata_vivo';

export function normalizeRegistroVivoData(data: any, docId: string): RegistroVivo {
  const norm = { _id: docId, ...data } as any;
  norm['Tipo'] =
    norm['Tipo'] !== undefined && norm['Tipo'] !== null
      ? String(norm['Tipo']).trim()
      : '';
  return norm as RegistroVivo;
}

function clearLegacyLocalRegistrosVivo() {
  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(LOCAL_STORAGE_REGISTROS_VIVO_KEY);
    }
  } catch {}
}

function getLocalStoredRegistrosVivo(): RegistroVivo[] {
  // A base completa não é mais lida do localStorage, utiliza IndexedDB do Firestore
  return [];
}

function saveLocalRegistrosVivo(_list: RegistroVivo[]) {
  // Conforme requisito 1d: paramos de armazenar a base VIVO no localStorage (~5MB limit).
  // O cache persistente do Firestore em IndexedDB já cuida do armazenamento local dos documentos.
}

export function normalizeRegistroData(data: any, docId: string): Registro {
  const norm = { _id: docId, ...data } as any;
  if (norm['TIPO (Carteira)'] === undefined && norm['TIPO (Cateira)'] !== undefined) {
    norm['TIPO (Carteira)'] = norm['TIPO (Cateira)'];
  }
  if (norm['Plan. Estruturante'] === undefined && norm['Backlog/Input?'] !== undefined) {
    norm['Plan. Estruturante'] = norm['Backlog/Input?'];
  }
  const regResolved = getRegistroRegional(norm);
  if (regResolved) {
    norm.REG = regResolved;
  }
  return norm as Registro;
}

function normalizeFieldValueForDiff(val: any, colName: string): string {
  if (val === undefined || val === null) return '';
  const str = String(val).trim();
  if (!str) return '';
  if (DATE_COLUMNS.has(colName) || VIVO_DATE_COLUMNS.has(colName)) {
    try {
      return normalizeDateValue(str, colName, false) || str;
    } catch {
      return str;
    }
  }
  return str;
}

function hasBloco1Changed<T extends Record<string, any>>(
  existente: Partial<T>,
  novo: T,
  keys: readonly (keyof T)[]
): boolean {
  for (const key of keys) {
    const colName = String(key);
    const oldNorm = normalizeFieldValueForDiff(existente[key], colName);
    const newNorm = normalizeFieldValueForDiff(novo[key], colName);
    if (oldNorm !== newNorm) {
      return true;
    }
  }
  return false;
}

function formatFieldValueForLog(val: any): string {
  if (val === undefined || val === null) return '';
  return String(val).trim();
}

function generateUniqueHistoricoId(safeDc: string, timestamp: number, seq: number): string {
  const rand = Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  return `hist_${safeDc}_${timestamp}_${seq}_${rand}`;
}

function deduplicateHistorico(list: HistoricoEdicaoItem[]): HistoricoEdicaoItem[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const result: HistoricoEdicaoItem[] = [];
  for (const item of list) {
    if (!item) continue;
    const key =
      item.id ||
      `hist_${item.dc}_${item.colunaEditada || item.coluna}_${item.timestamp}_${item.valorAnterior}_${item.valorNovo}_${item.origem || 'manual'}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  }
  return result;
}

function getLocalStoredHistorico(): HistoricoEdicaoItem[] {
  try {
    const raw = typeof window !== 'undefined' ? localStorage.getItem(LOCAL_STORAGE_HISTORICO_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return deduplicateHistorico(parsed);
    }
  } catch (e) {
    // ignore
  }
  return [];
}

function saveLocalHistorico(list: HistoricoEdicaoItem[]) {
  try {
    if (typeof window !== 'undefined') {
      const deduped = deduplicateHistorico(list).sort(
        (a, b) => (b.timestamp || 0) - (a.timestamp || 0)
      );
      localStorage.setItem(LOCAL_STORAGE_HISTORICO_KEY, JSON.stringify(deduped.slice(0, 2000)));
    }
  } catch (e) {
    console.warn('Erro ao salvar historico no cache local:', e);
  }
}

function getLocalStoredRegistros(): Registro[] {
  try {
    const raw = typeof window !== 'undefined' ? localStorage.getItem(LOCAL_STORAGE_REGISTROS_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((r) => r && isValidDC(r.DC));
      }
    }
  } catch (e) {
    // ignore
  }
  return [];
}

function saveLocalRegistros(list: Registro[]) {
  try {
    if (typeof window !== 'undefined') {
      const validOnly = list.filter((r) => r && isValidDC(r.DC));
      localStorage.setItem(LOCAL_STORAGE_REGISTROS_KEY, JSON.stringify(validOnly));
    }
  } catch (e: any) {
    const isQuota =
      e?.name === 'QuotaExceededError' ||
      e?.code === 22 ||
      e?.code === 1014 ||
      String(e?.message || '').toLowerCase().includes('quota');
    if (isQuota) {
      console.warn(
        '[V.TAL Cache] Cota do localStorage excedida ao salvar registros. O app usará o cache persistente do Firestore (IndexedDB) como fallback.',
        e
      );
    } else {
      console.warn('[V.TAL Cache] Erro ao salvar registros no localStorage:', e);
    }
  }
}

// Helper to commit Firestore batch with safety timeout (prevents hanging indefinitely on network/permission stalls)
async function commitBatchWithTimeout(
  batch: ReturnType<typeof writeBatch>,
  timeoutMs = 30000,
  contextLabel = 'gravação em lote'
): Promise<void> {
  let timer: any;
  let timeoutFired = false;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timeoutFired = true;
      reject(
        new Error(
          `Tempo esgotado (${Math.round(timeoutMs / 1000)}s) ao executar ${contextLabel} no Firestore. Verifique a conexão e as credenciais do Firebase.`
        )
      );
    }, timeoutMs);
  });

  const commitPromise = batch.commit().catch((err) => {
    if (timeoutFired) {
      console.warn(`Firestore commit completou com erro após timeout (${contextLabel}):`, err?.message);
      return;
    }
    throw err;
  });

  try {
    await Promise.race([commitPromise, timeoutPromise]);
  } finally {
    clearTimeout(timer);
  }
}

// Helper to format detailed batch errors preserving exact Firebase error code and message
function formatBatchErrorMessage(
  err: any,
  successBatches: number,
  failedBatches: number,
  totalBatches: number,
  context: string
): string {
  const code = err?.code ? `${err.code}: ` : (err?.name && err.name !== 'Error' ? `${err.name}: ` : 'permission-denied: ');
  const message = err?.message || 'Missing or insufficient permissions / Falha na comunicação com o Firestore.';
  return `${code}${message} (${successBatches} lote(s) gravado(s) com sucesso, ${failedBatches} de ${totalBatches} lote(s) falharam no Firestore durante ${context}). Atenção: Os dados foram salvos temporariamente apenas na memória local deste navegador e NÃO foram gravados no banco de dados Firestore.`;
}

function createBatchError(
  err: any,
  successBatches: number,
  failedBatches: number,
  totalBatches: number,
  context: string
): Error {
  const code = err?.code || 'permission-denied';
  const message = err?.message || 'Missing or insufficient permissions';
  const fullMsg = formatBatchErrorMessage(err, successBatches, failedBatches, totalBatches, context);
  const errorObj = new Error(fullMsg);
  (errorObj as any).code = code;
  (errorObj as any).originalMessage = message;
  (errorObj as any).successBatches = successBatches;
  (errorObj as any).failedBatches = failedBatches;
  (errorObj as any).totalBatches = totalBatches;
  return errorObj;
}

// Helper to clean objects so Firestore never receives `undefined`
function sanitizeRecord<T extends Record<string, any>>(obj: T): T {
  const clean: any = {};
  Object.keys(obj).forEach((key) => {
    const val = obj[key];
    if (val === undefined || val === null) {
      clean[key] = '';
    } else if (typeof val === 'number') {
      clean[key] = isNaN(val) ? 0 : val;
    } else {
      clean[key] = typeof val === 'string' ? val.trim() : String(val).trim();
    }
  });
  return clean;
}

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, profile, isAdmin } = useAuth();
  const isAdminRef = React.useRef(isAdmin);
  const userRef = React.useRef(user);
  const profileRef = React.useRef(profile);

  useEffect(() => {
    isAdminRef.current = isAdmin;
  }, [isAdmin]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const checkIsAdmin = useCallback(() => {
    return (
      isAdmin ||
      isAdminRef.current ||
      profile?.role === 'ADM' ||
      profileRef.current?.role === 'ADM' ||
      isSystemAdminEmail(user?.email) ||
      isSystemAdminEmail(userRef.current?.email) ||
      isSystemAdminEmail(profile?.email) ||
      isSystemAdminEmail(profileRef.current?.email)
    );
  }, [isAdmin, profile, user]);

  const [registros, setRegistros] = useState<Registro[]>([]);
  const [segmentacoes, setSegmentacoes] = useState<Record<SegmentacaoKey, string[]>>(DEFAULT_SEGMENTATIONS);
  const [lastImportInfo, setLastImportInfo] = useState<ImportMetadata | null>(null);
  const [historicoEdicoes, setHistoricoEdicoes] = useState<HistoricoEdicaoItem[]>([]);
  const historicoEdicoesRef = React.useRef<HistoricoEdicaoItem[]>([]);
  useEffect(() => {
    historicoEdicoesRef.current = historicoEdicoes;
  }, [historicoEdicoes]);
  const [loadingRegistros, setLoadingRegistros] = useState<boolean>(true);
  const [loadingSegmentacoes, setLoadingSegmentacoes] = useState<boolean>(true);
  const [isRealtimeConnected, setIsRealtimeConnected] = useState<boolean>(false);
  const [realtimeStatus, setRealtimeStatus] = useState<'connected' | 'syncing' | 'reconnecting' | 'offline'>('syncing');
  const [lastSyncTimestamp, setLastSyncTimestamp] = useState<number | null>(null);
  const [quotaExhausted, setQuotaExhausted] = useState<boolean>(false);
  const [quotaErrorMessage, setQuotaErrorMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // --- VIVO State ---
  const [registrosVivo, setRegistrosVivo] = useState<RegistroVivo[]>([]);
  const registrosVivoRef = useRef<RegistroVivo[]>([]);
  useEffect(() => {
    registrosVivoRef.current = registrosVivo;
  }, [registrosVivo]);
  const [loadingRegistrosVivo, setLoadingRegistrosVivo] = useState<boolean>(true);
  const [segmentacoesVivo, setSegmentacoesVivo] = useState<Record<SegmentacaoVivoKey, string[]>>(DEFAULT_VIVO_SEGMENTATIONS);
  const [loadingSegmentacoesVivo, setLoadingSegmentacoesVivo] = useState<boolean>(false);
  const [lastImportInfoVivo, setLastImportInfoVivo] = useState<ImportMetadata | null>(null);

  const vivoSubscribersCountRef = useRef<number>(0);
  const vivoUnsubListenerRef = useRef<(() => void) | null>(null);
  const isVivoSyncStartedRef = useRef<boolean>(false);
  const hasCheckedVivoCountRef = useRef<boolean>(false);

  const clearQuotaError = () => {
    setQuotaExhausted(false);
    setQuotaErrorMessage(null);
  };

  const checkQuotaError = (err: any) => {
    if (!err) return false;
    const code = String(err?.code || '');
    const msg = String(err?.message || '').toLowerCase();
    const isExhausted =
      code === 'resource-exhausted' ||
      code === 'quota-exceeded' ||
      code === '8' ||
      msg.includes('resource-exhausted') ||
      msg.includes('resource_exhausted') ||
      msg.includes('quota exceeded') ||
      msg.includes('quota') ||
      msg.includes('limit exceeded');

    if (isExhausted) {
      setQuotaExhausted(true);
      setQuotaErrorMessage(
        'Limite diário de operações do Firestore atingido (Cota Gratuita Spark: 50.000 leituras/dia). O banco pausou temporariamente as leituras remotas. O sistema continuará operando com segurança no modo cache local.'
      );
    }
    return isExhausted;
  };

  // Limpeza única das chaves antigas de FR no localStorage
  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('vtal_local_fr_registros_backup_v5');
        localStorage.removeItem('vtal_local_fr_metadata_v5');
      }
    } catch {}
  }, []);

  // 1. Fetch & continuous real-time sync for registros with Delta-Reading optimization
  useEffect(() => {
    if (!user) {
      setRegistros([]);
      setLoadingRegistros(false);
      setIsRealtimeConnected(false);
      setRealtimeStatus('offline');
      return;
    }

    // 1.1 Fast local storage hydration (zero-delay initial UI render)
    const cached = getLocalStoredRegistros();
    let hasLocalData = false;
    if (cached && cached.length > 0) {
      setRegistros(cached.map((r, idx) => normalizeRegistroData(r, r._id || getSafeDocId(r.DC, idx))));
      setLoadingRegistros(false);
      hasLocalData = true;
    } else {
      setLoadingRegistros(true);
    }

    if (!isFirebaseConfigured) {
      setRealtimeStatus('offline');
      setIsRealtimeConnected(false);
      setLoadingRegistros(false);
      return;
    }

    setRealtimeStatus('syncing');

    const regCol = collection(db, 'registros');
    let unsubDelta: (() => void) | null = null;
    let isCancelled = false;

    // 1.2 Smart Initial Load:
    // If localStorage cache exists, use it; otherwise try Firestore persistent cache (getDocsFromCache)
    // before falling back to a full server getDocs(regCol).
    const initSync = async () => {
      try {
        let baseRecords: Registro[] = hasLocalData ? cached : [];

        if (!hasLocalData) {
          try {
            const cacheSnap = await getDocsFromCache(regCol);
            if (!isCancelled && !cacheSnap.empty) {
              const cachedFromDb: Registro[] = [];
              cacheSnap.forEach((docSnap) => {
                const docData = normalizeRegistroData(docSnap.data(), docSnap.id);
                if (isValidDC(docData.DC)) {
                  cachedFromDb.push(docData);
                }
              });
              if (cachedFromDb.length > 0) {
                baseRecords = cachedFromDb;
                hasLocalData = true;
                setRegistros(cachedFromDb);
                setLoadingRegistros(false);
              }
            }
          } catch (cacheErr: any) {
            console.warn('[V.TAL Cache] Falha ao ler getDocsFromCache, seguindo para servidor:', cacheErr?.message);
          }
        }

        if (hasLocalData) {
          // Find most recent updatedAt in local/IndexedDB cache or fallback to 24h ago
          let latestUpdated = '';
          for (const r of baseRecords) {
            if (r._updatedAt && r._updatedAt > latestUpdated) {
              latestUpdated = r._updatedAt;
            }
          }
          const cutoff = latestUpdated || new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

          // Fetch only modified documents since cache timestamp
          const deltaQuery = query(regCol, where('_updatedAt', '>', cutoff));
          const deltaSnap = await getDocs(deltaQuery);

          if (!isCancelled && !deltaSnap.empty) {
            setRegistros((prev) => {
              const docMap = new Map<string, Registro>();
              for (const r of prev) {
                if (isValidDC(r.DC)) {
                  const key = r._id || getSafeDocId(r.DC);
                  docMap.set(key, r);
                }
              }
              deltaSnap.forEach((docSnap) => {
                const docData = normalizeRegistroData(docSnap.data(), docSnap.id);
                if (isValidDC(docData.DC)) {
                  docMap.set(docSnap.id, docData);
                } else {
                  // Purge phantom/blank document from Firestore
                  deleteDoc(doc(db, 'registros', docSnap.id)).catch(console.warn);
                }
              });
              const nextList = Array.from(docMap.values());
              saveLocalRegistros(nextList);
              return nextList;
            });
          }
        } else {
          // Initial bootstrap for clean devices (both localStorage and IndexedDB cache empty): fetch full collection
          const fullSnap = await getDocs(regCol);
          if (!isCancelled) {
            const list: Registro[] = [];
            fullSnap.forEach((docSnap) => {
              const docData = normalizeRegistroData(docSnap.data(), docSnap.id);
              if (isValidDC(docData.DC)) {
                list.push(docData);
              } else {
                // Purge phantom/blank document from Firestore
                deleteDoc(doc(db, 'registros', docSnap.id)).catch(console.warn);
              }
            });
            if (list.length > 0) {
              setRegistros(list);
              saveLocalRegistros(list);
            }
          }
        }

        if (!isCancelled) {
          setIsRealtimeConnected(true);
          setRealtimeStatus('connected');
          setLastSyncTimestamp(Date.now());
          setLoadingRegistros(false);
          setError(null);
        }
      } catch (err: any) {
        if (!isCancelled) {
          checkQuotaError(err);
          console.warn('Erro na sincronização inicial:', err?.message);
          setLoadingRegistros(false);
        }
      }

      // 1.3 Lightweight Real-Time Listener (Google Sheets Style):
      // Listens ONLY to documents updated from this session start onwards.
      // Idle cost = 0 reads! Every saved DC emits only 1 document read to other connected peers.
      const sessionStartIso = new Date(Date.now() - 2 * 60 * 1000).toISOString();
      try {
        const liveQuery = query(regCol, where('_updatedAt', '>=', sessionStartIso));
        unsubDelta = onSnapshot(
          liveQuery,
          (snapshot) => {
            if (isCancelled) return;
            const changes = snapshot.docChanges();
            if (changes.length === 0) return;

            setRegistros((prev) => {
              const docMap = new Map<string, Registro>();
              for (const r of prev) {
                if (isValidDC(r.DC)) {
                  const key = r._id || getSafeDocId(r.DC);
                  docMap.set(key, r);
                }
              }

              for (const change of changes) {
                const docId = change.doc.id;
                if (change.type === 'removed') {
                  docMap.delete(docId);
                } else {
                  const docData = normalizeRegistroData(change.doc.data(), docId);
                  if (isValidDC(docData.DC)) {
                    docMap.set(docId, docData);
                  } else {
                    docMap.delete(docId);
                  }
                }
              }

              const nextList = Array.from(docMap.values());
              saveLocalRegistros(nextList);
              return nextList;
            });

            setIsRealtimeConnected(true);
            setRealtimeStatus('connected');
            setLastSyncTimestamp(Date.now());
          },
          (err) => {
            if (!isCancelled) {
              checkQuotaError(err);
              console.warn('Realtime delta listener aviso:', err?.message);
            }
          }
        );
      } catch (e: any) {
        console.warn('Erro ao configurar listener delta:', e?.message);
      }
    };

    initSync();

    // 1.4 Background Polling: light safety check every 3 minutes (zero impact if no changes)
    const pollInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        const lastSync = lastSyncTimestamp ? new Date(lastSyncTimestamp).toISOString() : '';
        if (lastSync) {
          getDocs(query(regCol, where('_updatedAt', '>', lastSync)))
            .then((snap) => {
              if (!snap.empty) {
                setRegistros((prev) => {
                  const docMap = new Map<string, Registro>();
                  for (const r of prev) {
                    const key = r._id || getSafeDocId(r.DC);
                    docMap.set(key, r);
                  }
                  snap.forEach((docSnap) => {
                    docMap.set(docSnap.id, normalizeRegistroData(docSnap.data(), docSnap.id));
                  });
                  const nextList = Array.from(docMap.values());
                  saveLocalRegistros(nextList);
                  return nextList;
                });
                setLastSyncTimestamp(Date.now());
              }
            })
            .catch(() => {});
        }
      }
    }, 3 * 60 * 1000);

    return () => {
      isCancelled = true;
      clearInterval(pollInterval);
      if (unsubDelta) unsubDelta();
    };
  }, [user]);

  // Manual refresh fallback (optional force sync)
  const refreshRegistros = useCallback(async () => {
    if (!user) return;
    setLoadingRegistros(true);
    setRealtimeStatus('syncing');

    if (isFirebaseConfigured) {
      try {
        const regCol = collection(db, 'registros');
        const snapshot = await getDocs(regCol);
        const list: Registro[] = [];
        snapshot.forEach((docSnap) => {
          list.push(normalizeRegistroData(docSnap.data(), docSnap.id));
        });
        if (list.length > 0) {
          setRegistros(list);
          saveLocalRegistros(list);
        }
        setIsRealtimeConnected(true);
        setRealtimeStatus('connected');
        setLastSyncTimestamp(Date.now());
      } catch (err: any) {
        checkQuotaError(err);
        console.warn('Erro ao forçar refresh registros:', err);
      }
    }
    setLoadingRegistros(false);
  }, [user]);

  // Load local audit history cache on session startup
  useEffect(() => {
    if (!user) {
      setHistoricoEdicoes([]);
      return;
    }
    const cachedHist = getLocalStoredHistorico();
    if (cachedHist.length > 0) {
      setHistoricoEdicoes(cachedHist);
    }
  }, [user]);

  // Fetch full audit history on-demand for a single specific DC (no arbitrary 100-item cap)
  const fetchHistoricoForDC = useCallback(
    async (dc: string): Promise<HistoricoEdicaoItem[]> => {
      if (!dc) return [];
      const rawTargetDC = String(dc).trim();
      const cleanedTargetDC = cleanDC(rawTargetDC) || rawTargetDC;
      const targetUpper = cleanedTargetDC.toUpperCase();

      const combinedLocal = deduplicateHistorico([
        ...historicoEdicoesRef.current,
        ...getLocalStoredHistorico(),
      ]);
      const localCached = combinedLocal.filter((item) => {
        const itemRaw = String(item.dc || '').trim();
        const itemCleaned = cleanDC(itemRaw) || itemRaw;
        return (
          itemCleaned.toUpperCase() === targetUpper ||
          itemRaw.toUpperCase() === rawTargetDC.toUpperCase()
        );
      });

      if (!isFirebaseConfigured) {
        return localCached.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      }

      try {
        const histCol = collection(db, 'historico_edicoes');
        const queryValues = Array.from(new Set([rawTargetDC, cleanedTargetDC].filter(Boolean)));
        const remoteItems: HistoricoEdicaoItem[] = [];

        for (const qVal of queryValues) {
          const q = query(histCol, where('dc', '==', qVal));
          const snap = await getDocs(q);
          snap.forEach((d) => {
            const docData = d.data() as any;
            remoteItems.push({ id: d.id, ...docData } as HistoricoEdicaoItem);
          });
        }

        const merged = deduplicateHistorico([...remoteItems, ...localCached]);
        merged.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        return merged;
      } catch (err: any) {
        checkQuotaError(err);
        console.warn('Consulta histórico sob demanda DC:', dc, err?.message);
        return localCached.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      }
    },
    []
  );

  // On-demand export for general audit report (only executes when requested by ADM)
  const exportarAuditoriaGeral = useCallback(async (limite = 5000) => {
    if (!checkIsAdmin()) {
      throw new Error('Acesso restrito: Apenas administradores possuem permissão para exportar o relatório de auditoria.');
    }

    const cached = getLocalStoredHistorico();
    if (!isFirebaseConfigured) {
      exportarRelatorioHistoricoParaExcel(cached, 'VTAL_Relatorio_Auditoria_Edicoes');
      return;
    }

    try {
      const histCol = collection(db, 'historico_edicoes');
      let snap;
      try {
        const q = query(histCol, orderBy('timestamp', 'desc'), limit(limite));
        snap = await getDocs(q);
      } catch (queryErr) {
        const q = query(histCol, limit(limite));
        snap = await getDocs(q);
      }

      const remoteList: HistoricoEdicaoItem[] = [];
      snap.forEach((docSnap) => {
        const docData = docSnap.data() as any;
        remoteList.push({ id: docSnap.id, ...docData } as HistoricoEdicaoItem);
      });

      const merged = deduplicateHistorico([...remoteList, ...cached]);
      merged.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      exportarRelatorioHistoricoParaExcel(merged, 'VTAL_Relatorio_Auditoria_Edicoes');
    } catch (err: any) {
      checkQuotaError(err);
      console.warn('Erro ao exportar auditoria sob demanda:', err?.message);
      exportarRelatorioHistoricoParaExcel(cached, 'VTAL_Relatorio_Auditoria_Edicoes');
    }
  }, [checkIsAdmin]);

  // Routine to archive and purge edit history (diasRetencao = 0 means purge ALL, or > 0 for retention)
  const arquivarELimparHistorico = useCallback(
    async (diasRetencao = 0): Promise<{ exportados: number; removidos: number }> => {
      if (!checkIsAdmin()) {
        throw new Error('Acesso restrito: Apenas administradores possuem permissão para arquivar o histórico de auditoria.');
      }

      const hasRetention = typeof diasRetencao === 'number' && diasRetencao > 0;
      const cutoffTimestamp = hasRetention ? Date.now() - diasRetencao * 24 * 60 * 60 * 1000 : Infinity;
      const cached = getLocalStoredHistorico();
      const targetCachedItems = hasRetention
        ? cached.filter((item) => (item.timestamp || 0) < cutoffTimestamp)
        : [...cached];

      let remoteItems: HistoricoEdicaoItem[] = [];
      let totalDeletedFirestore = 0;

      if (isFirebaseConfigured) {
        try {
          const histCol = collection(db, 'historico_edicoes');
          const q = hasRetention
            ? query(histCol, where('timestamp', '<', cutoffTimestamp))
            : query(histCol);
          const snap = await getDocs(q);
          snap.forEach((docSnap) => {
            remoteItems.push({ id: docSnap.id, ...docSnap.data() } as HistoricoEdicaoItem);
          });

          // Delete from Firestore in batches of 200
          const BATCH_SIZE = 200;
          for (let i = 0; i < snap.docs.length; i += BATCH_SIZE) {
            const chunk = snap.docs.slice(i, i + BATCH_SIZE);
            const batch = writeBatch(db);
            chunk.forEach((d) => batch.delete(d.ref));
            await commitBatchWithTimeout(batch, 20000, 'limpeza de histórico');
            totalDeletedFirestore += chunk.length;
          }
        } catch (err: any) {
          checkQuotaError(err);
          console.warn('Erro ao arquivar/limpar histórico remoto:', err?.message);
        }
      }

      // 1. Export Excel backup of all items to be purged if any exist
      const allItemsToPurge = deduplicateHistorico([...remoteItems, ...targetCachedItems]);
      if (allItemsToPurge.length > 0) {
        const fileName = hasRetention
          ? `VTAL_Backup_Auditoria_Arquivada_${diasRetencao}d_${new Date().toLocaleDateString('sv')}`
          : `VTAL_Backup_Auditoria_Completo_${new Date().toLocaleDateString('sv')}`;
        exportarRelatorioHistoricoParaExcel(allItemsToPurge, fileName);
      }

      // 2. Purge from local cache and state
      const remainingItems = hasRetention
        ? cached.filter((item) => (item.timestamp || 0) >= cutoffTimestamp)
        : [];
      setHistoricoEdicoes(remainingItems);
      saveLocalHistorico(remainingItems);

      const totalRemoved = Math.max(
        totalDeletedFirestore,
        remoteItems.length,
        targetCachedItems.length
      );

      return {
        exportados: allItemsToPurge.length,
        removidos: totalRemoved,
      };
    },
    [checkIsAdmin]
  );

  // 2. Subscribe to metadata/importInfo and trigger refresh if a new import happens
  const lastImportTimestampRef = React.useRef<string | null>(null);

  useEffect(() => {
    if (!user) {
      setLastImportInfo(null);
      return;
    }
    const metaDocRef = doc(db, 'metadata', 'importInfo');
    const unsubMeta = onSnapshot(
      metaDocRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as ImportMetadata;
          setLastImportInfo(data);
          if (data.dataHora) {
            if (lastImportTimestampRef.current && lastImportTimestampRef.current !== data.dataHora) {
              // Remote import detected from another session: refresh records
              refreshRegistros();
            }
            lastImportTimestampRef.current = data.dataHora;
          }
        }
      },
      (err) => {
        checkQuotaError(err);
        console.warn('Erro ao ler metadata de importação:', err?.message);
      }
    );
    return () => unsubMeta();
  }, [user, refreshRegistros]);

  // 3. Subscribe to segmentacoes
  useEffect(() => {
    if (!user) {
      setLoadingSegmentacoes(false);
      return;
    }

    const segCol = collection(db, 'segmentacoes');
    const unsub = onSnapshot(
      segCol,
      async (snapshot) => {
        if (snapshot.empty) {
          // Initialize default segmentations if not created in Firestore yet
          if (isAdmin) {
            try {
              const batch = writeBatch(db);
              (Object.keys(DEFAULT_SEGMENTATIONS) as SegmentacaoKey[]).forEach((key) => {
                const docRef = doc(db, 'segmentacoes', key);
                batch.set(docRef, {
                  id: key,
                  nome: key,
                  opcoes: DEFAULT_SEGMENTATIONS[key],
                });
              });
              await batch.commit();
            } catch (e: any) {
              checkQuotaError(e);
              console.warn('Erro ao inicializar segmentações:', e?.message);
            }
          }
          setSegmentacoes(DEFAULT_SEGMENTATIONS);
        } else {
          const segData: Partial<Record<SegmentacaoKey, string[]>> = {};
          snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            if (data && Array.isArray(data.opcoes)) {
              segData[docSnap.id as SegmentacaoKey] = data.opcoes;
            }
          });
          const rawResp = segData['Resp.Medição'] || segData['Resp.Medição (Sul)'];
          if (rawResp) {
            segData['Resp.Medição'] = rawResp;
            segData['Resp.Medição (Sul)'] = rawResp;
          }
          setSegmentacoes((prev) => ({
            ...DEFAULT_SEGMENTATIONS,
            ...segData,
          }));
        }
        setLoadingSegmentacoes(false);
      },
      (err) => {
        checkQuotaError(err);
        console.warn('Snapshot segmentacoes erro:', err?.message);
        setLoadingSegmentacoes(false);
      }
    );

    return () => unsub();
  }, [user, isAdmin]);

  // 3.1 Subscribe to segmentacoes_vivo (Starts empty as requested in requirement 5)
  useEffect(() => {
    if (!user) {
      setLoadingSegmentacoesVivo(false);
      return;
    }

    try {
      const localSeg = localStorage.getItem(LOCAL_STORAGE_SEG_VIVO_KEY);
      if (localSeg) {
        setSegmentacoesVivo(JSON.parse(localSeg));
      }
    } catch (e) {}

    const segVivoCol = collection(db, 'segmentacoes_vivo');
    const unsub = onSnapshot(
      segVivoCol,
      (snapshot) => {
        const segData: Record<SegmentacaoVivoKey, string[]> = {
          'STATUS IMPL': [],
          'PENDENCIA': [],
          'RESPONSÁVEL PENDENCIA': [],
          'RESPONSÁVEL MEDIÇÃO': [],
        };
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data && Array.isArray(data.opcoes)) {
            const k = docSnap.id as SegmentacaoVivoKey;
            if (k in segData) {
              segData[k] = data.opcoes;
            }
          }
        });
        setSegmentacoesVivo(segData);
        try {
          localStorage.setItem(LOCAL_STORAGE_SEG_VIVO_KEY, JSON.stringify(segData));
        } catch (e) {}
        setLoadingSegmentacoesVivo(false);
      },
      (err) => {
        console.warn('Snapshot segmentacoes_vivo erro:', err?.message);
        setLoadingSegmentacoesVivo(false);
      }
    );

    return () => unsub();
  }, [user]);

  // 3.2 Subscribe to metadata_vivo/importInfo
  const lastImportTimestampVivoRef = React.useRef<string | null>(null);

  useEffect(() => {
    if (!user) {
      setLastImportInfoVivo(null);
      return;
    }
    const metaDocRef = doc(db, 'metadata_vivo', 'importInfo');
    const unsubMeta = onSnapshot(
      metaDocRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as ImportMetadata & { importVersion?: string };
          setLastImportInfoVivo(data);
          const incomingVersion = data.importVersion || data.dataHora || '';
          if (incomingVersion) {
            if (
              lastImportTimestampVivoRef.current &&
              lastImportTimestampVivoRef.current !== incomingVersion
            ) {
              // Outra sessão executou importação VIVO: remove os removedIds do estado local
              // sem reler a coleção inteira (novos/alterados chegam pelo liveQuery da sessão)
              const removedIds = Array.isArray(data.removedIds) ? data.removedIds : [];
              if (removedIds.length > 0) {
                const removedSet = new Set(removedIds);
                setRegistrosVivo((prev) =>
                  prev.filter((r) => {
                    const docId = r._id || getSafeVivoDocId(r.ID);
                    return !removedSet.has(docId);
                  })
                );
              }
              try {
                localStorage.setItem('vivo_loaded_import_version', incomingVersion);
                localStorage.setItem('vivo_last_sync_timestamp', new Date().toISOString());
              } catch {}
            }
            lastImportTimestampVivoRef.current = incomingVersion;
          }
        }
      },
      (err) => {
        console.warn('Erro ao ler metadata de importação VIVO:', err?.message);
      }
    );
    return () => unsubMeta();
  }, [user]);

  // 4. Update single registro Bloco 2 with reliable audit logging
  const updateRegistroBloco2 = async (dc: string, bloco2: Partial<RegistroBloco2>) => {
    if (!dc) return;
    const rawDc = String(dc).trim();
    const canonicalDc = cleanDC(rawDc) || rawDc;
    const dcUpper = canonicalDc.toUpperCase();

    // 1) Find existing record robustly (normalized DC match in local state)
    let existingItem: Record<string, any> | undefined = registros.find((r) => {
      const rClean = cleanDC(r.DC) || String(r.DC || '').trim();
      return rClean.toUpperCase() === dcUpper || String(r.DC || '').trim().toUpperCase() === rawDc.toUpperCase();
    });

    const docId = existingItem?._id || getSafeDocId(canonicalDc);
    const docRef = doc(db, 'registros', docId);

    // 2) Fallback: if not found in local state, read directly from Firestore so we never skip history logging
    if (!existingItem && isFirebaseConfigured) {
      try {
        const remoteSnap = await getDoc(docRef);
        if (remoteSnap.exists()) {
          existingItem = { ...remoteSnap.data(), _id: remoteSnap.id };
        }
      } catch (fetchErr: any) {
        console.warn('Não foi possível consultar estado anterior no Firestore antes de salvar:', fetchErr?.message);
      }
    }

    const baseline: Record<string, any> = existingItem || {};
    const displayDc = existingItem?.DC ? String(existingItem.DC).trim() : canonicalDc;

    const nowDate = new Date();
    const nowTs = nowDate.getTime();
    const nowIso = nowDate.toISOString();
    const formattedNow = nowDate.toLocaleString('pt-BR');
    const uName = profile?.name || user?.displayName || user?.email || 'Usuário';
    const uEmail = user?.email || '';

    const updatePayload: Record<string, any> = sanitizeRecord({
      ...bloco2,
      _updatedAt: nowIso,
      _updatedBy: uEmail,
    });

    // 3) Compute normalized diffs for EVERY editable key passed (never skip logging)
    const logItems: HistoricoEdicaoItem[] = [];
    let logSeq = 0;

    Object.keys(bloco2).forEach((k) => {
      if (k.startsWith('_')) return;
      const rawOld = baseline[k];
      const rawNew = (bloco2 as any)[k];

      const normOld = normalizeFieldValueForDiff(rawOld, k);
      const normNew = normalizeFieldValueForDiff(rawNew, k);

      if (normOld !== normNew) {
        const logId = generateUniqueHistoricoId(docId, nowTs, logSeq++);
        logItems.push({
          id: logId,
          dc: displayDc,
          userEmail: uEmail,
          userName: uName,
          usuario: uEmail ? `${uName} (${uEmail})` : uName,
          usuarioNome: uName,
          colunaEditada: k,
          coluna: k,
          valorAnterior: formatFieldValueForLog(rawOld),
          valorNovo: formatFieldValueForLog(rawNew),
          dataHora: formattedNow,
          timestamp: nowTs,
          origem: 'manual',
        });
      }
    });

    // 4) Persist local audit history immediately so it is never lost on slow/offline/timed-out writes
    if (logItems.length > 0) {
      setHistoricoEdicoes((prev) => {
        const next = deduplicateHistorico([...logItems, ...prev]);
        saveLocalHistorico(next);
        return next;
      });
    }

    // 5) Atomic batch update in Firestore: record update + all history audit logs
    if (isFirebaseConfigured) {
      try {
        const batch = writeBatch(db);
        batch.set(docRef, updatePayload, { merge: true });

        if (logItems.length > 0) {
          for (const logItem of logItems) {
            const histRef = doc(db, 'historico_edicoes', logItem.id!);
            batch.set(histRef, sanitizeRecord(logItem));
          }
        }

        await commitBatchWithTimeout(batch, 20000, 'atualização de registro e histórico');
      } catch (e: any) {
        checkQuotaError(e);
        console.warn('Erro ao salvar no Firestore via batch:', e?.message);
        throw e;
      }
    }

    // 6) Optimistic local state & cache update (using normalized DC match)
    setRegistros((prev) => {
      const next = prev.map((item) => {
        const itemClean = cleanDC(item.DC) || String(item.DC || '').trim();
        const isMatch =
          itemClean.toUpperCase() === dcUpper ||
          String(item.DC || '').trim().toUpperCase() === rawDc.toUpperCase();
        return isMatch
          ? {
              ...item,
              ...bloco2,
              _updatedAt: updatePayload._updatedAt,
              _updatedBy: updatePayload._updatedBy,
            }
          : item;
      });
      saveLocalRegistros(next);
      return next;
    });
  };

  // 5. Manage Segmentations
  const syncSegState = (prev: Record<SegmentacaoKey, string[]>, key: SegmentacaoKey, opts: string[]) => {
    const next = { ...prev, [key]: opts };
    if (key === 'Resp.Medição (Sul)') next['Resp.Medição'] = opts;
    if (key === 'Resp.Medição') next['Resp.Medição (Sul)'] = opts;
    return next;
  };

  const addSegmentacaoOpcao = async (segKey: SegmentacaoKey, novaOpcao: string) => {
    const limpa = novaOpcao.trim().toUpperCase();
    if (!limpa) return;
    const opcoesAtuais = segmentacoes[segKey] || [];
    if (opcoesAtuais.includes(limpa)) return;

    const novasOpcoes = [...opcoesAtuais, limpa];
    const docRef = doc(db, 'segmentacoes', segKey);
    await setDoc(docRef, { id: segKey, nome: segKey, opcoes: novasOpcoes }, { merge: true });
    setSegmentacoes((prev) => syncSegState(prev, segKey, novasOpcoes));
  };

  const addMultiplasSegmentacaoOpcoes = async (segKey: SegmentacaoKey, novasOpcoes: string[]) => {
    const opcoesAtuais = [...(segmentacoes[segKey] || [])];
    const setExistente = new Set(opcoesAtuais.map((o) => o.trim().toUpperCase()));

    novasOpcoes.forEach((item) => {
      const limpa = item.trim().toUpperCase();
      if (limpa && !setExistente.has(limpa)) {
        opcoesAtuais.push(limpa);
        setExistente.add(limpa);
      }
    });

    const docRef = doc(db, 'segmentacoes', segKey);
    await setDoc(docRef, { id: segKey, nome: segKey, opcoes: opcoesAtuais }, { merge: true });
    setSegmentacoes((prev) => syncSegState(prev, segKey, opcoesAtuais));
  };

  const editSegmentacaoOpcao = async (segKey: SegmentacaoKey, index: number, novoValor: string) => {
    const limpa = novoValor.trim().toUpperCase();
    if (!limpa) return;
    const opcoesAtuais = [...(segmentacoes[segKey] || [])];
    opcoesAtuais[index] = limpa;

    const docRef = doc(db, 'segmentacoes', segKey);
    await setDoc(docRef, { id: segKey, nome: segKey, opcoes: opcoesAtuais }, { merge: true });
    setSegmentacoes((prev) => syncSegState(prev, segKey, opcoesAtuais));
  };

  const removeSegmentacaoOpcao = async (segKey: SegmentacaoKey, index: number) => {
    const opcoesAtuais = (segmentacoes[segKey] || []).filter((_, i) => i !== index);
    const docRef = doc(db, 'segmentacoes', segKey);
    await setDoc(docRef, { id: segKey, nome: segKey, opcoes: opcoesAtuais }, { merge: true });
    setSegmentacoes((prev) => syncSegState(prev, segKey, opcoesAtuais));
  };

  const limparSegmentacao = async (segKey: SegmentacaoKey) => {
    const docRef = doc(db, 'segmentacoes', segKey);
    await setDoc(docRef, { id: segKey, nome: segKey, opcoes: [] }, { merge: true });
    setSegmentacoes((prev) => syncSegState(prev, segKey, []));
  };

  const reorderSegmentacaoOpcoes = async (segKey: SegmentacaoKey, novasOpcoes: string[]) => {
    const docRef = doc(db, 'segmentacoes', segKey);
    await setDoc(docRef, { id: segKey, nome: segKey, opcoes: novasOpcoes }, { merge: true });
    setSegmentacoes((prev) => syncSegState(prev, segKey, novasOpcoes));
  };

  const restaurarSegmentacoesPadrao = async () => {
    const batch = writeBatch(db);
    (Object.keys(DEFAULT_SEGMENTATIONS) as SegmentacaoKey[]).forEach((key) => {
      const docRef = doc(db, 'segmentacoes', key);
      batch.set(docRef, { id: key, nome: key, opcoes: DEFAULT_SEGMENTATIONS[key] });
    });
    await batch.commit();
    setSegmentacoes(DEFAULT_SEGMENTATIONS);
  };

  // Helper to extract a field from a row using aliases
  const extractRowField = (row: Record<string, any>, canonicalKey: string): string => {
    if (row[canonicalKey] !== undefined && row[canonicalKey] !== null) {
      return String(row[canonicalKey]).trim();
    }
    // Direct alias handling for REG
    if (canonicalKey === 'REG') {
      const regResolved = getRegistroRegional(row);
      if (regResolved) return regResolved;
    }
    // Direct alias handling for Plan. Estruturante / Backlog/Input?
    if (canonicalKey === 'Plan. Estruturante' || canonicalKey === 'Backlog/Input?') {
      const planVal =
        row['Plan. Estruturante'] ??
        row['Plan Estruturante'] ??
        row['Planejamento Estruturante'] ??
        row['Backlog/Input?'] ??
        row['Backlog/Input'] ??
        row['BACKLOG/INPUT?'];
      if (planVal !== undefined && planVal !== null) {
        return String(planVal).trim();
      }
    }
    // Direct alias handling for TIPO (Carteira)
    if (canonicalKey === 'TIPO (Carteira)' || canonicalKey === 'TIPO (Cateira)') {
      const cartVal =
        row['TIPO (Carteira)'] ??
        row['TIPO (Cateira)'] ??
        row['TIPO (CARTEIRA)'] ??
        row['Tipo (Carteira)'] ??
        row['Carteira'] ??
        row['CARTEIRA'];
      if (cartVal !== undefined && cartVal !== null) {
        return String(cartVal).trim();
      }
    }
    // Direct alias handling for Tipo de DC
    if (canonicalKey === 'Tipo de DC') {
      const tdcVal =
        row['Tipo de DC'] ??
        row['Tipo DC'] ??
        row['TIPO DE DC'] ??
        row['TIPO DC'];
      if (tdcVal !== undefined && tdcVal !== null) {
        return String(tdcVal).trim();
      }
    }
    // Direct alias handling for Mês Input
    if (canonicalKey === 'Mês Input') {
      const miVal =
        row['Mês Input'] ??
        row['Mes Input'] ??
        row['MES INPUT'] ??
        row['MÊS INPUT'];
      if (miVal !== undefined && miVal !== null) {
        return String(miVal).trim();
      }
    }
    // Direct alias handling for R$ Produção BI.
    if (canonicalKey === 'R$ Produção BI.') {
      const prodVal =
        row['R$ Produção BI.'] ??
        row['R$ Produção BI'] ??
        row['R$ Producao BI.'] ??
        row['R$ Producao BI'] ??
        row['Produção BI.'] ??
        row['Produção BI'] ??
        row['Producao BI'];
      if (prodVal !== undefined && prodVal !== null) {
        return String(prodVal).trim();
      }
    }
    // Search by key aliases in row
    for (const key of Object.keys(row)) {
      const matched = matchCanonicalColumn(key);
      if (matched === canonicalKey && row[key] !== undefined && row[key] !== null) {
        return String(row[key]).trim();
      }
    }
    return '';
  };

  // 6. Analisar Importação Padrão (Base Matriz)
  const analisarImportacaoPadrao = (
    planilhaLinhas: Record<string, any>[],
    detectedColumns?: string[]
  ): ImportPadraoDiff => {
    // 2) Atualização dos registros da matriz:
    // O sistema só pode atualizar os registros da matriz quando identificar corretamente TODAS as colunas de Leitura da aba "Registros".
    const colsInFile = new Set<string>();
    if (detectedColumns && detectedColumns.length > 0) {
      detectedColumns.forEach((c) => colsInFile.add(c));
    }
    planilhaLinhas.forEach((linha) => {
      Object.keys(linha).forEach((k) => {
        if (k === '_rowNumber') return;
        const matched = matchCanonicalColumn(k);
        if (matched) colsInFile.add(matched);
      });
    });

    const checkMatriz = verificarColunasLeituraMatriz(Array.from(colsInFile));
    if (!checkMatriz.todasPresentes) {
      throw new Error(
        `Não é possível atualizar os registros da matriz: todas as 26 colunas de Leitura da aba "Registros" devem ser identificadas na planilha com os nomes corretos. A atualização é tudo ou nada. Colunas ausentes ou com nome divergente:\n• ${checkMatriz.ausentes.join(
          '\n• '
        )}`
      );
    }

    const dcMapAtual = new Map<string, Registro>();
    registros.forEach((r) => {
      const cleaned = cleanDC(r.DC);
      if (cleaned) {
        dcMapAtual.set(cleaned.toUpperCase(), r);
      }
    });

    const novas: RegistroBloco1[] = [];
    const atualizadas: {
      dc: string;
      antigoBloco1: Partial<RegistroBloco1>;
      novoBloco1: RegistroBloco1;
      bloco2Existente: RegistroBloco2;
    }[] = [];
    let inalteradas = 0;

    const planDcsEncontradas = new Set<string>();

    planilhaLinhas.forEach((linha) => {
      const rawDc = extractRowField(linha, 'DC');
      const dcVal = cleanDC(rawDc);
      if (!dcVal) return;

      const dcUpper = dcVal.toUpperCase();
      planDcsEncontradas.add(dcUpper);

      // Extract only Bloco 1 fields
      const bloco1: RegistroBloco1 = {
        'DC': dcVal,
        'REG': getRegistroRegional(linha) || extractRowField(linha, 'REG') || 'RSUL',
        'TIPO (Carteira)': extractRowField(linha, 'TIPO (Carteira)') || extractRowField(linha, 'TIPO (Cateira)'),
        'Tipo de DC': extractRowField(linha, 'Tipo de DC'),
        'DR': extractRowField(linha, 'DR'),
        'Seq': extractRowField(linha, 'Seq'),
        'Dc Simulação': extractRowField(linha, 'Dc Simulação'),
        'Orçamento': extractRowField(linha, 'Orçamento'),
        'Status Med. Parcial': extractRowField(linha, 'Status Med. Parcial'),
        'Valor Parcial R$': extractRowField(linha, 'Valor Parcial R$'),
        'Status Med. Final': extractRowField(linha, 'Status Med. Final'),
        'Valor Final R$': extractRowField(linha, 'Valor Final R$'),
        'Pedido': extractRowField(linha, 'Pedido'),
        'Valor Faturado': extractRowField(linha, 'Valor Faturado'),
        'Saldo': extractRowField(linha, 'Saldo'),
        'Tempo': extractRowField(linha, 'Tempo'),
        'AGING': extractRowField(linha, 'AGING'),
        'Data Status': extractRowField(linha, 'Data Status'),
        'UF': extractRowField(linha, 'UF').toUpperCase(),
        'Localidade': extractRowField(linha, 'Localidade'),
        'Tipo de Projeto': extractRowField(linha, 'Tipo de Projeto'),
        'Descricao': extractRowField(linha, 'Descricao'),
        'Status da DC (Atual)': extractRowField(linha, 'Status da DC (Atual)'),
        'Plan. Estruturante': extractRowField(linha, 'Plan. Estruturante') || extractRowField(linha, 'Backlog/Input?'),
        'Mês Input': extractRowField(linha, 'Mês Input'),
        'R$ Produção BI.': extractRowField(linha, 'R$ Produção BI.') || '0,00',
      };

      if (dcMapAtual.has(dcUpper)) {
        const existente = dcMapAtual.get(dcUpper)!;
        // Só inclui para gravação se algum campo do Bloco 1 realmente mudou
        if (!hasBloco1Changed(existente, bloco1, BLOCO_1_KEYS)) {
          inalteradas += 1;
          return;
        }

        // Bloco 2 is carefully preserved
        const bloco2: RegistroBloco2 = {
          'Status Informe (Campo)': existente['Status Informe (Campo)'] || '',
          'Resp.Medição': existente['Resp.Medição'] || '',
          'Pendência (Implantação)': existente['Pendência (Implantação)'] || '',
          'Pendência (Celula Sap)': existente['Pendência (Celula Sap)'] || '',
          'Pendência (Projetos)': existente['Pendência (Projetos)'] || '',
          'Data Previsão Entrega (Implantação)': existente['Data Previsão Entrega (Implantação)'] || '',
          'Data Previsão Entrega (Celula SAP)': existente['Data Previsão Entrega (Celula SAP)'] || '',
          'Data Previsão Entrega (Projeto)': existente['Data Previsão Entrega (Projeto)'] || '',
          'Data Previsão Entrega (Asbuilt)': existente['Data Previsão Entrega (Asbuilt)'] || '',
          'Data Previsão Entrega (Medição)': existente['Data Previsão Entrega (Medição)'] || '',
          'Responsavel': existente['Responsavel'] || '',
          'Data Tratativa': existente['Data Tratativa'] || '',
          'OBS (Medição)': existente['OBS (Medição)'] || '',
        };

        atualizadas.push({
          dc: existente.DC || dcVal,
          antigoBloco1: existente,
          novoBloco1: bloco1,
          bloco2Existente: bloco2,
        });
      } else {
        novas.push(bloco1);
      }
    });

    // Removidas: DCs que existem no DB mas NÃO vieram na nova planilha, ou documentos sem DC válida
    const removidas: Registro[] = [];
    registros.forEach((r) => {
      const cleaned = cleanDC(r.DC);
      if (cleaned) {
        if (!planDcsEncontradas.has(cleaned.toUpperCase())) {
          removidas.push(r);
        }
      } else {
        // Documento sem DC válida (fantasma/linha em branco) é automaticamente marcado para remoção e exclusão do Firestore
        removidas.push(r);
      }
    });

    return {
      novas,
      removidas,
      atualizadas,
      inalteradas,
    };
  };

  // 7. Executar Importação Padrão no Firestore
  const executarImportacaoPadrao = async (
    diff: ImportPadraoDiff,
    onProgress?: (porcentagem: number, etapa: string) => void
  ) => {
    const totalOps = diff.novas.length + diff.removidas.length + diff.atualizadas.length;
    let completedOps = 0;

    const reportProgress = (msg: string) => {
      const pct = totalOps > 0 ? Math.round((completedOps / totalOps) * 100) : 100;
      onProgress?.(pct, msg);
    };

    reportProgress('Iniciando processamento da base de dados...');

    // 1. Compute updated records map
    const updatedMap = new Map<string, Registro>();
    registros.forEach((r) => {
      const cleaned = cleanDC(r.DC);
      if (cleaned) updatedMap.set(cleaned.toUpperCase(), r);
    });

    diff.removidas.forEach((r) => {
      const cleaned = cleanDC(r.DC);
      if (cleaned) updatedMap.delete(cleaned.toUpperCase());
    });

    diff.novas.forEach((n, idx) => {
      const dcUpper = String(n.DC).trim().toUpperCase();
      const docId = getSafeDocId(n.DC, idx);
      updatedMap.set(dcUpper, {
        ...n,
        'Status Informe (Campo)': '',
        'Resp.Medição': '',
        'Pendência (Implantação)': '',
        'Pendência (Celula Sap)': '',
        'Pendência (Projetos)': '',
        'Data Previsão Entrega (Implantação)': '',
        'Data Previsão Entrega (Celula SAP)': '',
        'Data Previsão Entrega (Projeto)': '',
        'Data Previsão Entrega (Asbuilt)': '',
        'Data Previsão Entrega (Medição)': '',
        'Responsavel': '',
        'Data Tratativa': '',
        'OBS (Medição)': '',
        _id: docId,
        _updatedAt: new Date().toISOString(),
        _updatedBy: user?.email || 'Importação Padrão',
      });
    });

    diff.atualizadas.forEach((a) => {
      const dcUpper = String(a.dc).trim().toUpperCase();
      const existing = updatedMap.get(dcUpper) || ({} as Registro);
      updatedMap.set(dcUpper, {
        ...existing,
        ...a.novoBloco1,
        _updatedAt: new Date().toISOString(),
        _updatedBy: user?.email || 'Importação Padrão',
      });
    });

    const finalRegistros = Array.from(updatedMap.values());
    setRegistros(finalRegistros);
    saveLocalRegistros(finalRegistros);

    // 2. Prepare metadata
    const now = new Date();
    const formattedDate = `${now.toLocaleDateString('pt-BR')} às ${now.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
    const metaInfo: ImportMetadata = {
      dataHora: now.toISOString(),
      dataHoraFormatada: formattedDate,
      totalRegistros: diff.novas.length + diff.atualizadas.length + (diff.inalteradas || 0),
      tipo: 'padrao',
      usuario: user?.email || 'Administrador',
      novas: diff.novas.length,
      atualizadas: diff.atualizadas.length,
      inalteradas: diff.inalteradas || 0,
      removidas: diff.removidas.length,
    };
    setLastImportInfo(metaInfo);
    try {
      localStorage.setItem(LOCAL_STORAGE_META_KEY, JSON.stringify(metaInfo));
    } catch (e) {}

    // 3. If Firebase is configured, sync to Firestore
    if (isFirebaseConfigured) {
      const BATCH_SIZE = 200;
      const numBatchesRemovidas = diff.removidas.length > 0 ? Math.ceil(diff.removidas.length / BATCH_SIZE) : 0;
      const numBatchesNovas = diff.novas.length > 0 ? Math.ceil(diff.novas.length / BATCH_SIZE) : 0;
      const numBatchesAtualizadas = diff.atualizadas.length > 0 ? Math.ceil(diff.atualizadas.length / BATCH_SIZE) : 0;
      const totalBatches = numBatchesRemovidas + numBatchesNovas + numBatchesAtualizadas;

      let successBatches = 0;
      let failedBatches = 0;
      let lastBatchError: any = null;

      // Delete removed records
      if (diff.removidas.length > 0) {
        reportProgress(`Removendo ${diff.removidas.length} registros no Firestore...`);
        for (let i = 0; i < diff.removidas.length; i += BATCH_SIZE) {
          const chunk = diff.removidas.slice(i, i + BATCH_SIZE);
          const batch = writeBatch(db);
          chunk.forEach((item, idx) => {
            const docId = item._id || getSafeDocId(item.DC, i + idx);
            const docRef = doc(db, 'registros', docId);
            batch.delete(docRef);
          });
          try {
            await commitBatchWithTimeout(batch, 30000, 'exclusão de registros removidos');
            successBatches++;
          } catch (err: any) {
            failedBatches++;
            lastBatchError = err;
            console.error('Falha de gravação no Firestore (exclusão lote):', err);
          }
          completedOps += chunk.length;
          reportProgress(`Excluindo registros... (${completedOps}/${totalOps})`);
        }
      }

      // Insert new records
      if (diff.novas.length > 0) {
        reportProgress(`Gravando ${diff.novas.length} novos registros no Firestore...`);
        for (let i = 0; i < diff.novas.length; i += BATCH_SIZE) {
          const chunk = diff.novas.slice(i, i + BATCH_SIZE);
          const batch = writeBatch(db);
          chunk.forEach((item, idx) => {
            const docId = getSafeDocId(item.DC, i + idx);
            const docRef = doc(db, 'registros', docId);
            const fullDoc: Registro = sanitizeRecord({
              ...item,
              'Status Informe (Campo)': '',
              'Resp.Medição': '',
              'Pendência (Implantação)': '',
              'Pendência (Celula Sap)': '',
              'Pendência (Projetos)': '',
              'Data Previsão Entrega (Implantação)': '',
              'Data Previsão Entrega (Celula SAP)': '',
              'Data Previsão Entrega (Projeto)': '',
              'Data Previsão Entrega (Asbuilt)': '',
              'Data Previsão Entrega (Medição)': '',
              'Responsavel': '',
              'Data Tratativa': '',
              'OBS (Medição)': '',
              _updatedAt: new Date().toISOString(),
              _updatedBy: user?.email || 'Importação Padrão',
            });
            batch.set(docRef, fullDoc);
          });
          try {
            await commitBatchWithTimeout(batch, 30000, 'inserção de novos registros');
            successBatches++;
          } catch (err: any) {
            failedBatches++;
            lastBatchError = err;
            console.error('Falha de gravação no Firestore (inserção lote):', err);
          }
          completedOps += chunk.length;
          reportProgress(`Gravando novos registros... (${completedOps}/${totalOps})`);
        }
      }

      // Update existing records
      if (diff.atualizadas.length > 0) {
        reportProgress(`Atualizando ${diff.atualizadas.length} registros no Firestore...`);
        for (let i = 0; i < diff.atualizadas.length; i += BATCH_SIZE) {
          const chunk = diff.atualizadas.slice(i, i + BATCH_SIZE);
          const batch = writeBatch(db);
          chunk.forEach((item, idx) => {
            const docId = getSafeDocId(item.dc, i + idx);
            const docRef = doc(db, 'registros', docId);
            const updateData = sanitizeRecord({
              ...item.novoBloco1,
              _updatedAt: new Date().toISOString(),
              _updatedBy: user?.email || 'Importação Padrão',
            });
            batch.set(docRef, updateData, { merge: true });
          });
          try {
            await commitBatchWithTimeout(batch, 30000, 'atualização de base matriz');
            successBatches++;
          } catch (err: any) {
            failedBatches++;
            lastBatchError = err;
            console.error('Falha de gravação no Firestore (atualização lote):', err);
          }
          completedOps += chunk.length;
          reportProgress(`Atualizando base matriz... (${completedOps}/${totalOps})`);
        }
      }

      // Se algum lote falhou no Firestore, interrompe e lança o erro real
      if (failedBatches > 0) {
        throw createBatchError(
          lastBatchError,
          successBatches,
          failedBatches,
          totalBatches,
          'importação padrão da base matriz'
        );
      }

      try {
        await setDoc(doc(db, 'metadata', 'importInfo'), metaInfo, { merge: true });
      } catch (e) {
        console.warn('Erro ao gravar metadados no Firestore:', e);
      }
    } else {
      // Local fallback progress simulation
      reportProgress('Processando e salvando registros localmente...');
      completedOps = totalOps;
    }

    reportProgress('Finalizando sincronização...');
    onProgress?.(100, 'Importação concluída com sucesso!');
  };

  // 8. Executar Importação Massiva Dinâmica (Reconhece DC e QUALQUER coluna alterada)
  const executarImportacaoMassiva = async (
    planilhaLinhas: Record<string, any>[],
    onProgress?: (porcentagem: number, etapa: string) => void
  ): Promise<ImportMassivaResult> => {
    if (!isAdminRef.current) {
      throw new Error(
        'Você precisa de privilégios de Administrador para confirmar a importação massiva no banco de dados.'
      );
    }

    // 1) Validação das colunas segmentadas na importação massiva
    const divergencias = validarColunasSegmentadas(planilhaLinhas, segmentacoes);
    if (divergencias.length > 0) {
      const primeiroErro = divergencias[0];
      const detalhe = `Linha ${primeiroErro.linha} | Coluna: "${primeiroErro.coluna}" | Valor informado: "${primeiroErro.valorInformado}" — ${primeiroErro.mensagem}${
        primeiroErro.sugestao ? ` (Sugestão: "${primeiroErro.sugestao}")` : ''
      }`;
      throw new Error(
        `Importação massiva bloqueada: foram encontradas ${divergencias.length} divergência(s) com a aba "Segmentação". Nenhum dado foi gravado.\nExemplo: ${detalhe}`
      );
    }

    // 2) Atualização dos registros da matriz na massiva:
    // O sistema só pode atualizar os registros da matriz quando identificar corretamente TODAS as colunas de Leitura da aba "Registros".
    const columnsInFile = new Set<string>();
    planilhaLinhas.forEach((linha) => {
      Object.keys(linha).forEach((k) => {
        if (k === '_rowNumber') return;
        const canonical = matchCanonicalColumn(k);
        if (canonical && canonical !== 'DC') {
          columnsInFile.add(canonical);
        }
      });
    });

    const matrizColsInFile = Array.from(columnsInFile).filter((col) =>
      (BLOCO_1_KEYS as string[]).includes(col)
    );

    if (matrizColsInFile.length > 0) {
      const checkMatriz = verificarColunasLeituraMatriz(['DC', ...Array.from(columnsInFile)]);
      if (!checkMatriz.todasPresentes) {
        throw new Error(
          `Não é possível atualizar os registros da matriz: todas as 26 colunas de Leitura da aba "Registros" devem ser identificadas na planilha com os nomes corretos. A atualização é tudo ou nada. Colunas de Leitura ausentes ou com nome divergente:\n• ${checkMatriz.ausentes.join(
            '\n• '
          )}`
        );
      }
    }

    const dcMapAtual = new Map<string, Registro>();
    registros.forEach((r) => {
      const cleaned = cleanDC(r.DC) || String(r.DC || '').trim();
      if (cleaned) {
        dcMapAtual.set(cleaned.toUpperCase(), r);
      }
    });

    // Track evolving record values in case the same DC appears multiple times in one file
    const evolvingMap = new Map<string, Record<string, any>>();
    dcMapAtual.forEach((val, key) => {
      evolvingMap.set(key, { ...val });
    });

    const notFoundRows: { dc: string; rowData: any }[] = [];
    const validUpdates: { dc: string; docId: string; campos: Record<string, any> }[] = [];
    const columnsDetected = new Set<string>();
    const massivaLogItems: HistoricoEdicaoItem[] = [];

    const importNow = new Date();
    const importTs = importNow.getTime();
    const importDataHora = importNow.toLocaleString('pt-BR');
    const importUserName = profile?.name || user?.displayName || user?.email || 'Administrador';
    const importUserEmail = user?.email || '';
    let massivaLogSeq = 0;

    planilhaLinhas.forEach((linha) => {
      const rawDc = extractRowField(linha, 'DC');
      const dcVal = cleanDC(rawDc) || rawDc;
      if (!dcVal) return;

      const dcUpper = dcVal.toUpperCase();
      const registroExistente = dcMapAtual.get(dcUpper);

      if (!registroExistente) {
        notFoundRows.push({ dc: dcVal, rowData: linha });
      } else {
        const docId = registroExistente._id || getSafeDocId(registroExistente.DC || dcVal);
        const displayDc = String(registroExistente.DC || dcVal).trim();
        const prevState = evolvingMap.get(dcUpper) || registroExistente;
        const camposParaAtualizar: Record<string, any> = {};

        // Iterate through all columns in the uploaded row
        Object.keys(linha).forEach((rawKey) => {
          if (rawKey === '_rowNumber') return;
          const canonical = matchCanonicalColumn(rawKey);
          if (canonical && canonical !== 'DC') {
            columnsDetected.add(canonical);
            const val = linha[rawKey];
            if (val !== undefined && val !== null) {
              const strVal = typeof val === 'string' ? val.trim() : String(val).trim();

              // Se a coluna for uma das 6 com segmentação:
              if ((COLUNAS_SEGMENTADAS_MASSIVA as readonly string[]).includes(canonical)) {
                // Célula vazia: não altera o preenchimento existente daquele campo
                if (!strVal) return;
                // Valor divergente: não deve alterar o preenchimento existente
                const opcoesValidas = getOpcoesSegmentacaoParaColuna(
                  canonical as ColunaSegmentadaMassiva,
                  segmentacoes
                );
                if (!opcoesValidas.includes(strVal)) return;
              }

              camposParaAtualizar[canonical] = strVal;

              // Registrar no histórico APENAS campos que realmente mudaram
              const rawOld = (prevState as any)[canonical];
              const normOld = normalizeFieldValueForDiff(rawOld, canonical);
              const normNew = normalizeFieldValueForDiff(strVal, canonical);

              if (normOld !== normNew) {
                massivaLogItems.push({
                  id: generateUniqueHistoricoId(docId, importTs, massivaLogSeq++),
                  dc: displayDc,
                  userEmail: importUserEmail,
                  userName: importUserName,
                  usuario: importUserEmail ? `${importUserName} (${importUserEmail})` : importUserName,
                  usuarioNome: importUserName,
                  colunaEditada: canonical,
                  coluna: canonical,
                  valorAnterior: formatFieldValueForLog(rawOld),
                  valorNovo: formatFieldValueForLog(strVal),
                  dataHora: importDataHora,
                  timestamp: importTs,
                  origem: 'massiva',
                });
              }
            }
          }
        });

        if (Object.keys(camposParaAtualizar).length > 0) {
          evolvingMap.set(dcUpper, { ...prevState, ...camposParaAtualizar });
          validUpdates.push({
            dc: displayDc,
            docId,
            campos: camposParaAtualizar,
          });
        }
      }
    });

    const totalOps = validUpdates.length + massivaLogItems.length;
    let completedOps = 0;

    const reportProgress = (msg: string) => {
      const pct = totalOps > 0 ? Math.min(99, Math.round((completedOps / totalOps) * 100)) : 100;
      onProgress?.(pct, msg);
    };

    reportProgress('Processando atualizações massivas...');

    // Optimistically update local state & cache (merge all updates per DC in order)
    const mergedUpdatesByDc = new Map<string, Record<string, any>>();
    validUpdates.forEach((u) => {
      const k = (cleanDC(u.dc) || u.dc).toUpperCase();
      mergedUpdatesByDc.set(k, { ...(mergedUpdatesByDc.get(k) || {}), ...u.campos });
    });

    const updatedList = registros.map((item) => {
      const dcKey = (cleanDC(item.DC) || String(item.DC || '').trim()).toUpperCase();
      const foundCampos = mergedUpdatesByDc.get(dcKey);
      if (foundCampos) {
        return { ...item, ...foundCampos };
      }
      return item;
    });

    setRegistros(updatedList);
    saveLocalRegistros(updatedList);

    // Save metadata
    const now = new Date();
    const formattedDate = `${now.toLocaleDateString('pt-BR')} às ${now.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
    const metaInfo: ImportMetadata = {
      dataHora: now.toISOString(),
      dataHoraFormatada: formattedDate,
      totalRegistros: registros.length,
      tipo: 'massiva',
      usuario: user?.email || 'Administrador',
      atualizadas: validUpdates.length,
    };
    setLastImportInfo(metaInfo);
    try {
      localStorage.setItem(LOCAL_STORAGE_META_KEY, JSON.stringify(metaInfo));
    } catch (e) {}

    let historyWarning: string | null = null;
    let historyLoggedCount = massivaLogItems.length;

    // If Firebase is configured, sync updated records to Firestore first
    if (isFirebaseConfigured && validUpdates.length > 0) {
      const BATCH_SIZE = 200;
      const totalBatches = Math.ceil(validUpdates.length / BATCH_SIZE);
      let successBatches = 0;
      let failedBatches = 0;
      let lastBatchError: any = null;

      for (let i = 0; i < validUpdates.length; i += BATCH_SIZE) {
        const chunk = validUpdates.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((item) => {
          const docRef = doc(db, 'registros', item.docId);
          const payload = sanitizeRecord({
            ...item.campos,
            _updatedAt: new Date().toISOString(),
            _updatedBy: user?.email || 'Importação Massiva',
          });
          batch.set(docRef, payload, { merge: true });
        });
        try {
          await commitBatchWithTimeout(batch, 30000, 'atualização massiva de registros');
          successBatches++;
        } catch (e: any) {
          failedBatches++;
          lastBatchError = e;
          console.error('Falha de gravação no Firestore (lote massivo):', e);
        }
        completedOps += chunk.length;
        reportProgress(`Gravando registros... (${Math.min(completedOps, validUpdates.length)}/${validUpdates.length})`);
      }

      if (failedBatches > 0) {
        throw createBatchError(
          lastBatchError,
          successBatches,
          failedBatches,
          totalBatches,
          'importação massiva de registros'
        );
      }

      try {
        await setDoc(doc(db, 'metadata', 'importInfo'), metaInfo, { merge: true });
      } catch (e) {
        console.warn('Erro ao gravar metadados de importação massiva:', e);
      }
    }

    // Save mass import history logs to local state/cache immediately
    if (massivaLogItems.length > 0) {
      setHistoricoEdicoes((prev) => {
        const next = deduplicateHistorico([...massivaLogItems, ...prev]);
        saveLocalHistorico(next);
        return next;
      });
    }

    // Write mass import history logs to Firestore in batches of 420 operations
    // If any history batch fails, DO NOT undo the import — warn the user clearly.
    if (isFirebaseConfigured && massivaLogItems.length > 0) {
      const HIST_BATCH_SIZE = 420;
      let histSuccessCount = 0;
      let histFailedBatches = 0;
      let histFailedItems = 0;

      for (let i = 0; i < massivaLogItems.length; i += HIST_BATCH_SIZE) {
        const chunk = massivaLogItems.slice(i, i + HIST_BATCH_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((logItem) => {
          const histRef = doc(db, 'historico_edicoes', logItem.id!);
          batch.set(histRef, sanitizeRecord(logItem));
        });

        try {
          await commitBatchWithTimeout(batch, 30000, 'gravação de histórico da importação massiva');
          histSuccessCount += chunk.length;
        } catch (histErr: any) {
          checkQuotaError(histErr);
          histFailedBatches++;
          histFailedItems += chunk.length;
          console.warn('Falha ao gravar lote de histórico da importação massiva:', histErr?.message || histErr);
        }
        completedOps += chunk.length;
        reportProgress(
          `Gravando histórico de auditoria... (${Math.min(i + chunk.length, massivaLogItems.length)}/${massivaLogItems.length})`
        );
      }

      historyLoggedCount = histSuccessCount;
      if (histFailedBatches > 0) {
        historyWarning = `Os registros foram atualizados com sucesso, porém ${histFailedBatches} lote(s) do histórico (${histFailedItems} de ${massivaLogItems.length} alterações) falharam ao gravar no Firestore. As alterações permanecem no cache local deste navegador.`;
      }
    }

    reportProgress('Atualizando lista...');
    onProgress?.(100, 'Importação massiva concluída com sucesso!');

    return {
      totalRows: planilhaLinhas.length,
      updatedRows: validUpdates.length,
      notFoundRows,
      updatedColumns: Array.from(columnsDetected),
      historyLoggedCount,
      historyWarning,
    };
  };

  // 9. Popular Dados de Exemplo (Seed inicial de demonstração)
  const popularDadosExemplo = async () => {
    const amostras: Registro[] = [
      {
        'DC': 'DC-904120',
        'REG': 'SUL',
        'TIPO (Carteira)': 'FTTH EXPANSÃO',
        'DR': 'PR',
        'Seq': '1',
        'Dc Simulação': 'SIM-904120',
        'Orçamento': 'ORC-2024-001',
        'Status Med. Parcial': 'APROVADA',
        'Valor Parcial R$': '18.450,00',
        'Status Med. Final': 'EM ANÁLISE',
        'Valor Final R$': '42.300,00',
        'Pedido': 'PED-904120',
        'Valor Faturado': '18.450,00',
        'Saldo': '23.850,00',
        'Tempo': '45',
        'AGING': '12',
        'Data Status': '28/08/2024',
        'UF': 'PR',
        'Localidade': 'CURITIBA',
        'Tipo de Projeto': 'EXPANSÃO PON',
        'Descricao': 'IMPLANTAÇÃO REDE ÓPTICA BAIRRO BATEL - ETAPA 2',
        'Status da DC (Atual)': 'EM ANDAMENTO',
        'Plan. Estruturante': 'INPUT',
        'Status Informe (Campo)': 'EM EXECUÇÃO',
        'Resp.Medição': 'PATRICK',
        'Pendência (Implantação)': 'OK',
        'Pendência (Celula Sap)': 'OK',
        'Pendência (Projetos)': 'OK',
        'Data Previsão Entrega (Implantação)': '05/09/2024',
        'Data Previsão Entrega (Celula SAP)': '08/09/2024',
        'Data Previsão Entrega (Projeto)': '10/09/2024',
        'Data Previsão Entrega (Asbuilt)': '12/09/2024',
        'Data Previsão Entrega (Medição)': '15/09/2024',
        'Responsavel': 'MEDIÇÃO',
        'Data Tratativa': '30/08/2024',
        'OBS (Medição)': 'Obra em ritmo acelerado. Medição parcial liberada.',
      },
      {
        'DC': 'DC-904121',
        'REG': 'SUL',
        'TIPO (Carteira)': 'REDE PRIMÁRIA',
        'DR': 'SC',
        'Seq': '2',
        'Dc Simulação': 'SIM-904121',
        'Orçamento': 'ORC-2024-002',
        'Status Med. Parcial': 'PENDENTE',
        'Valor Parcial R$': '8.200,00',
        'Status Med. Final': 'NÃO INICIADA',
        'Valor Final R$': '26.800,00',
        'Pedido': 'PED-904121',
        'Valor Faturado': '0,00',
        'Saldo': '26.800,00',
        'Tempo': '62',
        'AGING': '25',
        'Data Status': '20/08/2024',
        'UF': 'SC',
        'Localidade': 'JOINVILLE',
        'Tipo de Projeto': 'ANEL ÓPTICO',
        'Descricao': 'LANÇAMENTO DE CABO 72 FO TRECHO ZONA INDUSTRIAL',
        'Status da DC (Atual)': 'PENDÊNCIA DOC',
        'Plan. Estruturante': 'BACKLOG',
        'Status Informe (Campo)': 'PARALISADA',
        'Resp.Medição': 'SHEILA',
        'Pendência (Implantação)': 'FOTOS',
        'Pendência (Celula Sap)': 'BAIXA PARCIAL',
        'Pendência (Projetos)': 'ASBUILT',
        'Data Previsão Entrega (Implantação)': '14/09/2024',
        'Data Previsão Entrega (Celula SAP)': '16/09/2024',
        'Data Previsão Entrega (Projeto)': '18/09/2024',
        'Data Previsão Entrega (Asbuilt)': '20/09/2024',
        'Data Previsão Entrega (Medição)': '22/09/2024',
        'Responsavel': 'IMPLANTAÇÃO',
        'Data Tratativa': '29/08/2024',
        'OBS (Medição)': 'Aguardando envio das fotos de campo e atualização do As-Built.',
      },
      {
        'DC': 'DC-904122',
        'REG': 'SUL',
        'TIPO (Carteira)': 'FTTH SOBRADA',
        'DR': 'RS',
        'Seq': '3',
        'Dc Simulação': 'SIM-904122',
        'Orçamento': 'ORC-2024-003',
        'Status Med. Parcial': 'APROVADA',
        'Valor Parcial R$': '12.000,00',
        'Status Med. Final': 'APROVADA',
        'Valor Final R$': '15.500,00',
        'Pedido': 'PED-904122',
        'Valor Faturado': '27.500,00',
        'Saldo': '0,00',
        'Tempo': '30',
        'AGING': '5',
        'Data Status': '30/08/2024',
        'UF': 'RS',
        'Localidade': 'PORTO ALEGRE',
        'Tipo de Projeto': 'CONEXÃO B2B',
        'Descricao': 'ATENDIMENTO DEDICADO POLO TECNOLÓGICO',
        'Status da DC (Atual)': 'CONCLUÍDA',
        'Plan. Estruturante': 'INPUT',
        'Status Informe (Campo)': 'CONCLUÍDO',
        'Resp.Medição': 'LEANDRO',
        'Pendência (Implantação)': 'OK',
        'Pendência (Celula Sap)': 'OK',
        'Pendência (Projetos)': 'OK',
        'Data Previsão Entrega (Implantação)': '01/09/2024',
        'Data Previsão Entrega (Celula SAP)': '01/09/2024',
        'Data Previsão Entrega (Projeto)': '02/09/2024',
        'Data Previsão Entrega (Asbuilt)': '03/09/2024',
        'Data Previsão Entrega (Medição)': '05/09/2024',
        'Responsavel': 'FINALIZADO',
        'Data Tratativa': '30/08/2024',
        'OBS (Medição)': 'Documentação completa e medição final deferida.',
      },
      {
        'DC': 'DC-904123',
        'REG': 'SUDESTE',
        'TIPO (Carteira)': 'FTTA CONDOMÍNIO',
        'DR': 'SP',
        'Seq': '4',
        'Dc Simulação': 'SIM-904123',
        'Orçamento': 'ORC-2024-004',
        'Status Med. Parcial': 'NÃO APLICÁVEL',
        'Valor Parcial R$': '0,00',
        'Status Med. Final': 'PENDENTE',
        'Valor Final R$': '34.900,00',
        'Pedido': 'PED-904123',
        'Valor Faturado': '0,00',
        'Saldo': '34.900,00',
        'Tempo': '80',
        'AGING': '40',
        'Data Status': '15/08/2024',
        'UF': 'SP',
        'Localidade': 'CAMPINAS',
        'Tipo de Projeto': 'FTTA VERTICAL',
        'Descricao': 'PASSAGEM DE CABO PRUMADA EDIFÍCIO HORIZONTE',
        'Status da DC (Atual)': 'AGUARDANDO SAP',
        'Plan. Estruturante': 'BACKLOG',
        'Status Informe (Campo)': 'EM EXECUÇÃO',
        'Resp.Medição': 'MARIANA',
        'Pendência (Implantação)': 'VALIDAÇÃO APP DE OBRAS',
        'Pendência (Celula Sap)': 'TRATATIVA SAP HANNA',
        'Pendência (Projetos)': 'CADASTRO NETWIN',
        'Data Previsão Entrega (Implantação)': '20/09/2024',
        'Data Previsão Entrega (Celula SAP)': '22/09/2024',
        'Data Previsão Entrega (Projeto)': '25/09/2024',
        'Data Previsão Entrega (Asbuilt)': '26/09/2024',
        'Data Previsão Entrega (Medição)': '28/09/2024',
        'Responsavel': 'CELULA SAP',
        'Data Tratativa': '31/08/2024',
        'OBS (Medição)': 'Reserva de material travada no SAP Hanna.',
      },
      {
        'DC': 'DC-904124',
        'REG': 'SUL',
        'TIPO (Carteira)': 'INFRAESTRUTURA',
        'DR': 'PR',
        'Seq': '5',
        'Dc Simulação': 'SIM-904124',
        'Orçamento': 'ORC-2024-005',
        'Status Med. Parcial': 'APROVADA',
        'Valor Parcial R$': '5.400,00',
        'Status Med. Final': 'NÃO INICIADA',
        'Valor Final R$': '19.200,00',
        'Pedido': 'PED-904124',
        'Valor Faturado': '5.400,00',
        'Saldo': '19.200,00',
        'Tempo': '22',
        'AGING': '8',
        'Data Status': '25/08/2024',
        'UF': 'PR',
        'Localidade': 'LONDRINA',
        'Tipo de Projeto': 'ADEQUAÇÃO DE POSTEAMENTO',
        'Descricao': 'SUBSTITUIÇÃO DE BRAÇADEIRAS E ESPALHAMENTO DE CABO',
        'Status da DC (Atual)': 'EM ANDAMENTO',
        'Plan. Estruturante': 'INPUT',
        'Status Informe (Campo)': 'EM EXECUÇÃO',
        'Resp.Medição': 'VAGNER',
        'Pendência (Implantação)': 'DIARIO/TESTE',
        'Pendência (Celula Sap)': 'OK',
        'Pendência (Projetos)': 'OK',
        'Data Previsão Entrega (Implantação)': '05/09/2024',
        'Data Previsão Entrega (Celula SAP)': '06/09/2024',
        'Data Previsão Entrega (Projeto)': '08/09/2024',
        'Data Previsão Entrega (Asbuilt)': '10/09/2024',
        'Data Previsão Entrega (Medição)': '12/09/2024',
        'Responsavel': 'PROJETO',
        'Data Tratativa': '27/08/2024',
        'OBS (Medição)': 'Diário de obras recebido, pendente teste OTDR.',
      },
    ];

    const finalAmostras = amostras.map((item) => ({
      ...sanitizeRecord(item),
      _id: getSafeDocId(item.DC),
      _updatedAt: new Date().toISOString(),
      _updatedBy: 'Seed Inicial',
    }));

    setRegistros(finalAmostras);
    saveLocalRegistros(finalAmostras);

    const now = new Date();
    const formattedDate = `${now.toLocaleDateString('pt-BR')} às ${now.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
    const metaInfo: ImportMetadata = {
      dataHora: now.toISOString(),
      dataHoraFormatada: formattedDate,
      totalRegistros: amostras.length,
      tipo: 'padrao',
      usuario: 'Demonstração Inicial',
    };
    setLastImportInfo(metaInfo);
    try {
      localStorage.setItem(LOCAL_STORAGE_META_KEY, JSON.stringify(metaInfo));
    } catch (e) {}

    if (isFirebaseConfigured) {
      try {
        const batch = writeBatch(db);
        finalAmostras.forEach((item) => {
          const docRef = doc(db, 'registros', item._id);
          batch.set(docRef, item);
        });
        await commitBatchWithTimeout(batch, 15000, 'popular dados de exemplo');
        await setDoc(doc(db, 'metadata', 'importInfo'), metaInfo, { merge: true });
      } catch (e) {
        console.warn('Aviso ao sincronizar dados de exemplo no Firestore:', e);
      }
    }
  };

  // 10. Migração única de nomes de campos legados (TIPO (Cateira) -> TIPO (Carteira), Backlog/Input? -> Plan. Estruturante)
  const migrarNomesDeCampos = async (
    onProgress?: (processados: number, total: number) => void
  ): Promise<{ migrados: number; jaOk: number; total: number; erro?: string }> => {
    if (!isFirebaseConfigured) {
      return { migrados: 0, jaOk: 0, total: 0, erro: 'Firebase não está configurado.' };
    }

    try {
      const regCol = collection(db, 'registros');
      const snapshot = await getDocs(regCol);
      const total = snapshot.size;

      const toMigrateDocs: { docId: string; payload: Record<string, any> }[] = [];
      let jaOkCount = 0;

      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        let needsMigration = false;
        const payload: Record<string, any> = {
          _updatedAt: new Date().toISOString(),
          _updatedBy: user?.email || 'Migração ADM',
        };

        if (data['TIPO (Cateira)'] !== undefined) {
          needsMigration = true;
          if (data['TIPO (Carteira)'] === undefined || data['TIPO (Carteira)'] === '') {
            payload['TIPO (Carteira)'] = data['TIPO (Cateira)'];
          }
          payload['TIPO (Cateira)'] = deleteField();
        }

        if (data['Backlog/Input?'] !== undefined) {
          needsMigration = true;
          if (data['Plan. Estruturante'] === undefined || data['Plan. Estruturante'] === '') {
            payload['Plan. Estruturante'] = data['Backlog/Input?'];
          }
          payload['Backlog/Input?'] = deleteField();
        }

        if (needsMigration) {
          toMigrateDocs.push({ docId: docSnap.id, payload });
        } else {
          jaOkCount++;
        }
      });

      if (toMigrateDocs.length === 0) {
        return { migrados: 0, jaOk: jaOkCount, total };
      }

      const BATCH_SIZE = 200;
      let processed = 0;
      for (let i = 0; i < toMigrateDocs.length; i += BATCH_SIZE) {
        const slice = toMigrateDocs.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);
        for (const item of slice) {
          const docRef = doc(db, 'registros', item.docId);
          batch.set(docRef, item.payload, { merge: true });
        }
        await commitBatchWithTimeout(batch, 35000, `migração lote ${Math.floor(i / BATCH_SIZE) + 1}`);
        processed += slice.length;
        onProgress?.(processed, toMigrateDocs.length);
      }

      await refreshRegistros();
      return {
        migrados: toMigrateDocs.length,
        jaOk: jaOkCount,
        total,
      };
    } catch (err: any) {
      console.error('Erro na migração de campos:', err);
      return {
        migrados: 0,
        jaOk: 0,
        total: 0,
        erro: err.message || 'Erro inesperado ao executar migração no Firestore.',
      };
    }
  };

  /* =========================================================================
     VIVO IMPLEMENTATIONS: SYNC, SEGMENTATIONS, EDITS & IMPORTS
     ========================================================================= */

  // VIVO: start real-time sync with robust version check, count verification, and IndexedDB cache
  const startVivoSync = useCallback(async () => {
    if (!user || isVivoSyncStartedRef.current) return;
    isVivoSyncStartedRef.current = true;
    setLoadingRegistrosVivo(true);

    clearLegacyLocalRegistrosVivo();

    if (!isFirebaseConfigured) {
      setLoadingRegistrosVivo(false);
      return;
    }

    const vivoCol = collection(db, 'registros_vivo');

    try {
      // 1. Obter versão e exclusões no servidor (metadata_vivo/importInfo)
      let serverVersion = '';
      let serverRemovedIds: string[] = [];
      try {
        const metaDoc = await getDoc(doc(db, 'metadata_vivo', 'importInfo'));
        if (metaDoc.exists()) {
          const mData = metaDoc.data() as any;
          serverVersion = mData.importVersion || mData.dataHora || '';
          serverRemovedIds = Array.isArray(mData.removedIds) ? mData.removedIds : [];
          setLastImportInfoVivo(mData);
        }
      } catch (e) {
        console.warn('Aviso ao consultar metadata_vivo:', e);
      }

      const localVersion = typeof window !== 'undefined' ? localStorage.getItem('vivo_loaded_import_version') : null;
      const lastSync = typeof window !== 'undefined' ? localStorage.getItem('vivo_last_sync_timestamp') : null;
      const lastSyncMs = lastSync ? new Date(lastSync).getTime() : NaN;
      const hasValidLastSync = Number.isFinite(lastSyncMs);

      const hydrateFromCache = async (): Promise<RegistroVivo[]> => {
        if (registrosVivoRef.current.length > 0) {
          return registrosVivoRef.current;
        }
        try {
          const cacheSnap = await getDocsFromCache(vivoCol);
          const cachedList: RegistroVivo[] = [];
          cacheSnap.forEach((d) => {
            const docData = normalizeRegistroVivoData(d.data(), d.id);
            if (isValidVivoID(docData.ID)) {
              cachedList.push(docData);
            }
          });
          return cachedList;
        } catch (cacheErr: any) {
          console.warn('Aviso ao ler cache persistente VIVO (getDocsFromCache):', cacheErr?.message);
          return [];
        }
      };

      const loadFullFromServer = async () => {
        const fullSnap = await getDocs(vivoCol);
        let list: RegistroVivo[] = [];
        fullSnap.forEach((docSnap) => {
          const docData = normalizeRegistroVivoData(docSnap.data(), docSnap.id);
          if (isValidVivoID(docData.ID)) {
            list.push(docData);
          }
        });

        // Checagem de contagem com getCountFromServer apenas quando o cache estava vazio;
        // se divergir, faz a recarga completa uma única vez.
        if (!hasCheckedVivoCountRef.current) {
          hasCheckedVivoCountRef.current = true;
          try {
            const countSnap = await getCountFromServer(vivoCol);
            const serverCount = countSnap.data().count;
            if (serverCount !== list.length) {
              const retrySnap = await getDocs(vivoCol);
              list = [];
              retrySnap.forEach((docSnap) => {
                const docData = normalizeRegistroVivoData(docSnap.data(), docSnap.id);
                if (isValidVivoID(docData.ID)) {
                  list.push(docData);
                }
              });
            }
          } catch (cntErr) {
            console.warn('Aviso ao checar getCountFromServer VIVO:', cntErr);
          }
        }

        if (serverVersion) {
          try {
            localStorage.setItem('vivo_loaded_import_version', serverVersion);
          } catch {}
        }
        try {
          localStorage.setItem('vivo_last_sync_timestamp', new Date().toISOString());
        } catch {}

        // Aplicar o resultado ao estado uma única vez ao fim da carga
        setRegistrosVivo(list);
      };

      // 2. Se não há sincronização prévia, faz carga completa inicial uma única vez
      if (!hasValidLastSync) {
        await loadFullFromServer();
      } else {
        // Hidrata a partir da memória ou do cache persistente do Firestore (sem getDocs no servidor)
        const cachedList = await hydrateFromCache();

        if (cachedList.length === 0) {
          // Cache persistente veio vazio: faz carga completa no servidor + conferência getCountFromServer
          await loadFullFromServer();
        } else {
          const docMap = new Map<string, RegistroVivo>();
          cachedList.forEach((r) => {
            if (isValidVivoID(r.ID)) {
              docMap.set(r._id || getSafeVivoDocId(r.ID), r);
            }
          });

          const versionChanged = Boolean(serverVersion && localVersion !== serverVersion);

          if (versionChanged) {
            // Versão mudou: não faz carga completa; remove removedIds e aplica delta (_updatedAt > cutoff)
            serverRemovedIds.forEach((removedId) => {
              docMap.delete(removedId);
            });
            const cutoff = new Date(lastSyncMs - 5 * 60 * 1000).toISOString();
            const deltaQuery = query(vivoCol, where('_updatedAt', '>', cutoff));
            const deltaSnap = await getDocs(deltaQuery);
            deltaSnap.forEach((docSnap) => {
              const docData = normalizeRegistroVivoData(docSnap.data(), docSnap.id);
              if (isValidVivoID(docData.ID)) {
                docMap.set(docSnap.id, docData);
              }
            });
            try {
              localStorage.setItem('vivo_loaded_import_version', serverVersion);
            } catch {}
          } else {
            // Versão idêntica: aplica apenas a query delta (_updatedAt >= cutoff, margem de 5 min)
            const cutoff = new Date(lastSyncMs - 5 * 60 * 1000).toISOString();
            const deltaQuery = query(vivoCol, where('_updatedAt', '>=', cutoff));
            const deltaSnap = await getDocs(deltaQuery);
            deltaSnap.forEach((docSnap) => {
              const docData = normalizeRegistroVivoData(docSnap.data(), docSnap.id);
              if (isValidVivoID(docData.ID)) {
                docMap.set(docSnap.id, docData);
              }
            });
            if (serverVersion && !localVersion) {
              try {
                localStorage.setItem('vivo_loaded_import_version', serverVersion);
              } catch {}
            }
          }

          try {
            localStorage.setItem('vivo_last_sync_timestamp', new Date().toISOString());
          } catch {}

          // Aplicar o resultado ao estado uma única vez ao fim da carga
          setRegistrosVivo(Array.from(docMap.values()));
        }
      }
    } catch (err: any) {
      console.warn('Erro na carga inicial VIVO:', err?.message);
    } finally {
      setLoadingRegistrosVivo(false);
    }

    // Attach single shared live listener (mesma lógica da V.TAL, escuta alterações da sessão)
    const sessionStartIso = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    try {
      const liveQuery = query(vivoCol, where('_updatedAt', '>=', sessionStartIso));
      const unsub = onSnapshot(
        liveQuery,
        (snapshot) => {
          const changes = snapshot.docChanges();
          if (changes.length === 0) return;

          setRegistrosVivo((prev) => {
            const docMap = new Map<string, RegistroVivo>();
            for (const r of prev) {
              if (isValidVivoID(r.ID)) {
                const key = r._id || getSafeVivoDocId(r.ID);
                docMap.set(key, r);
              }
            }
            for (const change of changes) {
              const docId = change.doc.id;
              if (change.type === 'removed') {
                docMap.delete(docId);
              } else {
                const docData = normalizeRegistroVivoData(change.doc.data(), docId);
                if (isValidVivoID(docData.ID)) {
                  docMap.set(docId, docData);
                } else {
                  docMap.delete(docId);
                }
              }
            }
            return Array.from(docMap.values());
          });
        },
        (err) => {
          console.warn('Aviso no listener VIVO:', err?.message);
        }
      );
      vivoUnsubListenerRef.current = unsub;
    } catch (e: any) {
      console.warn('Erro ao abrir listener VIVO:', e?.message);
    }
  }, [user]);

  const stopVivoSync = useCallback(() => {
    if (vivoUnsubListenerRef.current) {
      vivoUnsubListenerRef.current();
      vivoUnsubListenerRef.current = null;
    }
    isVivoSyncStartedRef.current = false;
  }, []);

  const subscribeVivoData = useCallback(() => {
    startVivoSync();
    return () => {
      // Listener compartilhado único permanece ativo durante toda a sessão (não desconecta ao alternar abas)
    };
  }, [startVivoSync]);

  // Iniciar sincronização da VIVO em segundo plano logo após o login (como a V.TAL)
  useEffect(() => {
    if (!user) {
      setRegistrosVivo([]);
      setLoadingRegistrosVivo(false);
      stopVivoSync();
      hasCheckedVivoCountRef.current = false;
      return;
    }
    startVivoSync();
  }, [user, startVivoSync, stopVivoSync]);

  const refreshRegistrosVivo = useCallback(async () => {
    if (!user || !isFirebaseConfigured) return;
    setLoadingRegistrosVivo(true);
    try {
      const snap = await getDocs(collection(db, 'registros_vivo'));
      const list: RegistroVivo[] = [];
      snap.forEach((d) => {
        const docData = normalizeRegistroVivoData(d.data(), d.id);
        if (isValidVivoID(docData.ID)) {
          list.push(docData);
        }
      });
      setRegistrosVivo(list);
      saveLocalRegistrosVivo(list);
    } catch (e: any) {
      console.warn('Erro ao atualizar base VIVO:', e?.message);
    } finally {
      setLoadingRegistrosVivo(false);
    }
  }, [user]);

  // VIVO: update single field (NO edit history)
  const updateRegistroVivoBloco2 = async (id: string, bloco2: Partial<RegistroVivoBloco2>) => {
    if (!id) return;
    const docId = getSafeVivoDocId(id);
    const docRef = doc(db, 'registros_vivo', docId);
    const updatePayload: Record<string, any> = sanitizeRecord({
      ...bloco2,
      _updatedAt: new Date().toISOString(),
      _updatedBy: user?.email || '',
    });

    setRegistrosVivo((prev) => {
      const idx = prev.findIndex((r) => r.ID === id || r._id === docId);
      if (idx !== -1) {
        const updated = [...prev];
        updated[idx] = {
          ...updated[idx],
          ...bloco2,
          _updatedAt: updatePayload._updatedAt,
          _updatedBy: updatePayload._updatedBy,
        };
        saveLocalRegistrosVivo(updated);
        return updated;
      }
      return prev;
    });

    if (isFirebaseConfigured) {
      try {
        await setDoc(docRef, updatePayload, { merge: true });
      } catch (err: any) {
        console.error('Erro ao atualizar registro VIVO:', err);
        throw err;
      }
    }
  };

  // VIVO Segmentações
  const addSegmentacaoVivoOpcao = async (segKey: SegmentacaoVivoKey, novaOpcao: string) => {
    if (!novaOpcao.trim()) return;
    const cleanOpt = novaOpcao.trim().toUpperCase();
    const current = segmentacoesVivo[segKey] || [];
    if (current.includes(cleanOpt)) return;
    const updated = [...current, cleanOpt];

    setSegmentacoesVivo((prev) => {
      const next = { ...prev, [segKey]: updated };
      try {
        localStorage.setItem(LOCAL_STORAGE_SEG_VIVO_KEY, JSON.stringify(next));
      } catch (e) {}
      return next;
    });

    if (isFirebaseConfigured) {
      await setDoc(doc(db, 'segmentacoes_vivo', segKey), {
        id: segKey,
        nome: segKey,
        opcoes: updated,
      });
    }
  };

  const addMultiplasSegmentacaoVivoOpcoes = async (segKey: SegmentacaoVivoKey, novasOpcoes: string[]) => {
    if (!novasOpcoes || novasOpcoes.length === 0) return;
    const current = segmentacoesVivo[segKey] || [];
    const setOpcoes = new Set(current);
    novasOpcoes.forEach((opt) => {
      const clean = String(opt || '').trim().toUpperCase();
      if (clean) setOpcoes.add(clean);
    });
    const updated = Array.from(setOpcoes);

    setSegmentacoesVivo((prev) => {
      const next = { ...prev, [segKey]: updated };
      try {
        localStorage.setItem(LOCAL_STORAGE_SEG_VIVO_KEY, JSON.stringify(next));
      } catch (e) {}
      return next;
    });

    if (isFirebaseConfigured) {
      await setDoc(doc(db, 'segmentacoes_vivo', segKey), {
        id: segKey,
        nome: segKey,
        opcoes: updated,
      });
    }
  };

  const editSegmentacaoVivoOpcao = async (segKey: SegmentacaoVivoKey, index: number, novoValor: string) => {
    const current = segmentacoesVivo[segKey] || [];
    if (index < 0 || index >= current.length) return;
    const cleanVal = novoValor.trim().toUpperCase();
    const updated = [...current];
    updated[index] = cleanVal;

    setSegmentacoesVivo((prev) => {
      const next = { ...prev, [segKey]: updated };
      try {
        localStorage.setItem(LOCAL_STORAGE_SEG_VIVO_KEY, JSON.stringify(next));
      } catch (e) {}
      return next;
    });

    if (isFirebaseConfigured) {
      await setDoc(doc(db, 'segmentacoes_vivo', segKey), {
        id: segKey,
        nome: segKey,
        opcoes: updated,
      });
    }
  };

  const removeSegmentacaoVivoOpcao = async (segKey: SegmentacaoVivoKey, index: number) => {
    const current = segmentacoesVivo[segKey] || [];
    if (index < 0 || index >= current.length) return;
    const updated = current.filter((_, i) => i !== index);

    setSegmentacoesVivo((prev) => {
      const next = { ...prev, [segKey]: updated };
      try {
        localStorage.setItem(LOCAL_STORAGE_SEG_VIVO_KEY, JSON.stringify(next));
      } catch (e) {}
      return next;
    });

    if (isFirebaseConfigured) {
      await setDoc(doc(db, 'segmentacoes_vivo', segKey), {
        id: segKey,
        nome: segKey,
        opcoes: updated,
      });
    }
  };

  const limparSegmentacaoVivo = async (segKey: SegmentacaoVivoKey) => {
    setSegmentacoesVivo((prev) => {
      const next = { ...prev, [segKey]: [] };
      try {
        localStorage.setItem(LOCAL_STORAGE_SEG_VIVO_KEY, JSON.stringify(next));
      } catch (e) {}
      return next;
    });

    if (isFirebaseConfigured) {
      await setDoc(doc(db, 'segmentacoes_vivo', segKey), {
        id: segKey,
        nome: segKey,
        opcoes: [],
      });
    }
  };

  const reorderSegmentacaoVivoOpcoes = async (segKey: SegmentacaoVivoKey, novasOpcoes: string[]) => {
    setSegmentacoesVivo((prev) => {
      const next = { ...prev, [segKey]: novasOpcoes };
      try {
        localStorage.setItem(LOCAL_STORAGE_SEG_VIVO_KEY, JSON.stringify(next));
      } catch (e) {}
      return next;
    });

    if (isFirebaseConfigured) {
      await setDoc(doc(db, 'segmentacoes_vivo', segKey), {
        id: segKey,
        nome: segKey,
        opcoes: novasOpcoes,
      });
    }
  };

  // VIVO: Analisar Importação Padrão
  const analisarImportacaoPadraoVivo = (
    planilhaLinhas: Record<string, any>[],
    detectedColumns?: string[]
  ): ImportPadraoVivoDiff => {
    const colsInFile = new Set<string>();
    if (detectedColumns && detectedColumns.length > 0) {
      detectedColumns.forEach((c) => colsInFile.add(c));
    }
    planilhaLinhas.forEach((linha) => {
      Object.keys(linha).forEach((k) => {
        if (k === '_rowNumber') return;
        const matched = matchCanonicalVivoColumn(k);
        if (matched) colsInFile.add(matched);
      });
    });

    const checkMatriz = verificarColunasLeituraMatrizVivo(Array.from(colsInFile));
    if (!checkMatriz.todasPresentes) {
      throw new Error(
        `Não é possível atualizar a Base Matriz VIVO: todas as 22 colunas de Leitura devem ser identificadas na planilha com os nomes corretos. A atualização é tudo ou nada. Colunas ausentes ou com nome divergente:\n• ${checkMatriz.ausentes.join(
          '\n• '
        )}`
      );
    }

    const idMapAtual = new Map<string, RegistroVivo>();
    registrosVivo.forEach((r) => {
      const cleaned = cleanVivoID(r.ID);
      if (cleaned) {
        idMapAtual.set(cleaned.toUpperCase(), r);
      }
    });

    const novas: RegistroVivoBloco1[] = [];
    const atualizadas: {
      id: string;
      antigoBloco1: Partial<RegistroVivoBloco1>;
      novoBloco1: RegistroVivoBloco1;
      bloco2Existente: RegistroVivoBloco2;
    }[] = [];
    let inalteradas = 0;

    const planIdsEncontrados = new Set<string>();

    const extractVivoField = (row: Record<string, any>, key: string): string => {
      if (row[key] !== undefined && row[key] !== null) return String(row[key]).trim();
      for (const k of Object.keys(row)) {
        const m = matchCanonicalVivoColumn(k);
        if (m === key && row[k] !== undefined && row[k] !== null) {
          return String(row[k]).trim();
        }
      }
      return '';
    };

    // Deduplica em memória mantendo a última ocorrência de cada ID antes de montar novas/atualizadas
    const lastRowMap = new Map<string, { row: Record<string, any>; idVal: string }>();
    planilhaLinhas.forEach((linha) => {
      const rawId = extractVivoField(linha, 'ID');
      const idVal = cleanVivoID(rawId);
      if (!idVal) return;
      lastRowMap.set(idVal.toUpperCase(), { row: linha, idVal });
    });

    Array.from(lastRowMap.values()).forEach(({ row: linha, idVal }) => {
      const idUpper = idVal.toUpperCase();
      planIdsEncontrados.add(idUpper);

      const bloco1: RegistroVivoBloco1 = {
        'REF': extractVivoField(linha, 'REF'),
        'Tipo': extractVivoField(linha, 'Tipo'),
        'REG': extractVivoField(linha, 'REG') || 'RCO',
        'UF': extractVivoField(linha, 'UF').toUpperCase(),
        'Localidade': extractVivoField(linha, 'Localidade'),
        'ID': idVal,
        'Ano': extractVivoField(linha, 'Ano'),
        'Pedido': extractVivoField(linha, 'Pedido'),
        'Desc.': extractVivoField(linha, 'Desc.'),
        'Status Draft': extractVivoField(linha, 'Status Draft'),
        'Tipo de Projeto': extractVivoField(linha, 'Tipo de Projeto'),
        'Contrato': extractVivoField(linha, 'Contrato'),
        'Data Status': extractVivoField(linha, 'Data Status'),
        'Faixa Status': extractVivoField(linha, 'Faixa Status'),
        'Status Medição Final': extractVivoField(linha, 'Status Medição Final'),
        'Data Medição': extractVivoField(linha, 'Data Medição'),
        'Faixa Medição': extractVivoField(linha, 'Faixa Medição'),
        'OSP ORÇAMENTO': extractVivoField(linha, 'OSP ORÇAMENTO') || '0,00',
        'OSP MEDIDO': extractVivoField(linha, 'OSP MEDIDO') || '0,00',
        'Faturado': extractVivoField(linha, 'Faturado') || '0,00',
        'Produção Bi R$': extractVivoField(linha, 'Produção Bi R$') || '0,00',
        'Mês Input': extractVivoField(linha, 'Mês Input'),
      };

      if (idMapAtual.has(idUpper)) {
        const existente = idMapAtual.get(idUpper)!;
        // Só inclui para gravação se algum campo do Bloco 1 realmente mudou
        if (!hasBloco1Changed(existente, bloco1, VIVO_BLOCO_1_KEYS)) {
          inalteradas += 1;
          return;
        }

        const bloco2: RegistroVivoBloco2 = {
          'STATUS IMPL': existente['STATUS IMPL'] || '',
          'PENDENCIA': existente['PENDENCIA'] || '',
          'RESPONSÁVEL PENDENCIA': existente['RESPONSÁVEL PENDENCIA'] || '',
          'PRAZO DE MEDIÇÃO': existente['PRAZO DE MEDIÇÃO'] || '',
          'PRAZO PROJETO': existente['PRAZO PROJETO'] || '',
          'RESPONSÁVEL MEDIÇÃO': existente['RESPONSÁVEL MEDIÇÃO'] || '',
          'OBS MEDIÇÃO': existente['OBS MEDIÇÃO'] || '',
          'DATA TRATATIVA': existente['DATA TRATATIVA'] || '',
          'ID NOVO/ANTIGO': existente['ID NOVO/ANTIGO'] || '',
        };
        atualizadas.push({
          id: existente.ID || idVal,
          antigoBloco1: existente,
          novoBloco1: bloco1,
          bloco2Existente: bloco2,
        });
      } else {
        novas.push(bloco1);
      }
    });

    const removidas: RegistroVivo[] = [];
    registrosVivo.forEach((r) => {
      const cleaned = cleanVivoID(r.ID);
      if (cleaned) {
        if (!planIdsEncontrados.has(cleaned.toUpperCase())) {
          removidas.push(r);
        }
      } else {
        removidas.push(r);
      }
    });

    return {
      novas,
      removidas,
      atualizadas,
      inalteradas,
    };
  };

  // VIVO: Executar Importação Padrão
  const executarImportacaoPadraoVivo = async (
    diff: ImportPadraoVivoDiff,
    onProgress?: (porcentagem: number, etapa: string) => void
  ): Promise<ExecutarImportacaoVivoResult> => {
    if (!checkIsAdmin()) {
      throw new Error('Acesso restrito: Apenas administradores possuem permissão para importar planilhas.');
    }

    const agoraIso = new Date().toISOString();
    const currentUserEmail = user?.email || auth?.currentUser?.email || 'admin';
    const vivoCol = collection(db, 'registros_vivo');

    const totalOps = diff.novas.length + diff.atualizadas.length + diff.removidas.length;
    let completedOps = 0;

    const BATCH_SIZE = 400;
    const ops: Array<{ type: 'set' | 'delete'; docId: string; data?: any }> = [];

    diff.novas.forEach((nova) => {
      const docId = getSafeVivoDocId(nova.ID);
      ops.push({
        type: 'set',
        docId,
        data: sanitizeRecord({
          ...nova,
          'STATUS IMPL': '',
          'PENDENCIA': '',
          'RESPONSÁVEL PENDENCIA': '',
          'PRAZO DE MEDIÇÃO': '',
          'PRAZO PROJETO': '',
          'RESPONSÁVEL MEDIÇÃO': '',
          'OBS MEDIÇÃO': '',
          'DATA TRATATIVA': '',
          'ID NOVO/ANTIGO': '',
          _updatedAt: agoraIso,
          _updatedBy: currentUserEmail,
        }),
      });
    });

    diff.atualizadas.forEach((item) => {
      const docId = getSafeVivoDocId(item.id);
      ops.push({
        type: 'set',
        docId,
        data: sanitizeRecord({
          ...item.novoBloco1,
          ...item.bloco2Existente,
          _updatedAt: agoraIso,
          _updatedBy: currentUserEmail,
        }),
      });
    });

    const removedIds: string[] = [];
    diff.removidas.forEach((r) => {
      const docId = r._id || getSafeVivoDocId(r.ID);
      removedIds.push(docId);
      ops.push({
        type: 'delete',
        docId,
      });
    });

    const expectedTotalNoBanco =
      diff.novas.length + diff.atualizadas.length + (diff.inalteradas || 0);
    let totalNoBanco = expectedTotalNoBanco;
    const missingIds: string[] = [];

    if (isFirebaseConfigured) {
      for (let i = 0; i < ops.length; i += BATCH_SIZE) {
        const chunk = ops.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((op) => {
          const docRef = doc(vivoCol, op.docId);
          if (op.type === 'set') {
            batch.set(docRef, op.data, { merge: true });
          } else {
            batch.delete(docRef);
          }
        });
        await commitBatchWithTimeout(batch, 30000, `importação padrão VIVO lote ${Math.floor(i / BATCH_SIZE) + 1}`);
        completedOps += chunk.length;
        const pct = totalOps > 0 ? Math.round((completedOps / totalOps) * 90) : 90;
        onProgress?.(pct, `Gravando registros VIVO no banco (${completedOps} de ${totalOps})...`);
      }

      // Grava metadata_vivo/importInfo com importVersion e removedIds (para sync delta nos clientes)
      const metaPayload: ImportMetadata & { importVersion: string; removedIds: string[] } = {
        dataHora: agoraIso,
        dataHoraFormatada: new Date().toLocaleString('pt-BR'),
        importVersion: agoraIso,
        totalRegistros: expectedTotalNoBanco,
        tipo: 'padrao',
        usuario: currentUserEmail,
        novas: diff.novas.length,
        atualizadas: diff.atualizadas.length,
        inalteradas: diff.inalteradas || 0,
        removidas: diff.removidas.length,
        removedIds,
      };
      await setDoc(doc(db, 'metadata_vivo', 'importInfo'), metaPayload);
      setLastImportInfoVivo(metaPayload as any);

      try {
        localStorage.setItem('vivo_loaded_import_version', agoraIso);
        localStorage.setItem('vivo_last_sync_timestamp', agoraIso);
      } catch {}

      // 1c) Conferência depois de gravar com getCountFromServer
      try {
        const countSnap = await getCountFromServer(vivoCol);
        totalNoBanco = countSnap.data().count;

        if (totalNoBanco !== expectedTotalNoBanco) {
          onProgress?.(95, 'Conferindo integridade da base gravada no Firestore...');
          const allIdsToVerify = [
            ...diff.novas.map((n) => n.ID),
            ...diff.atualizadas.map((a) => a.id),
          ];

          const CHUNK = 50;
          for (let i = 0; i < allIdsToVerify.length; i += CHUNK) {
            const chunk = allIdsToVerify.slice(i, i + CHUNK);
            const snaps = await Promise.all(
              chunk.map((id) => getDoc(doc(vivoCol, getSafeVivoDocId(id))))
            );
            snaps.forEach((s, idx) => {
              if (!s.exists()) {
                missingIds.push(chunk[idx]);
              }
            });
          }
        }
      } catch (cntErr) {
        console.warn('Aviso na conferência getCountFromServer:', cntErr);
      }
    }

    setRegistrosVivo((prev) => {
      const docMap = new Map<string, RegistroVivo>();
      prev.forEach((r) => {
        const k = r._id || getSafeVivoDocId(r.ID);
        docMap.set(k, r);
      });
      diff.removidas.forEach((r) => {
        const k = r._id || getSafeVivoDocId(r.ID);
        docMap.delete(k);
      });
      diff.atualizadas.forEach((item) => {
        const k = getSafeVivoDocId(item.id);
        docMap.set(k, {
          _id: k,
          ...item.novoBloco1,
          ...item.bloco2Existente,
          _updatedAt: agoraIso,
          _updatedBy: currentUserEmail,
        });
      });
      diff.novas.forEach((nova) => {
        const k = getSafeVivoDocId(nova.ID);
        docMap.set(k, {
          _id: k,
          ...nova,
          'STATUS IMPL': '',
          'PENDENCIA': '',
          'RESPONSÁVEL PENDENCIA': '',
          'PRAZO DE MEDIÇÃO': '',
          'PRAZO PROJETO': '',
          'RESPONSÁVEL MEDIÇÃO': '',
          'OBS MEDIÇÃO': '',
          'DATA TRATATIVA': '',
          'ID NOVO/ANTIGO': '',
          _updatedAt: agoraIso,
          _updatedBy: currentUserEmail,
        });
      });
      const nextList = Array.from(docMap.values());
      return nextList;
    });

    onProgress?.(100, 'Importação da Base Matriz VIVO concluída com sucesso!');

    return {
      totalGravadas: diff.novas.length + diff.atualizadas.length,
      totalNoBanco,
      divergenciaCount: Math.abs(totalNoBanco - expectedTotalNoBanco),
      missingIds,
    };
  };

  // VIVO: Executar Importação Massiva
  const executarImportacaoMassivaVivo = async (
    planilhaLinhas: Record<string, any>[],
    onProgress?: (porcentagem: number, etapa: string) => void
  ): Promise<ImportMassivaResult> => {
    if (!checkIsAdmin()) {
      throw new Error('Acesso restrito: Apenas administradores possuem permissão para importar planilhas.');
    }

    const divergencias = validarColunasSegmentadasVivo(planilhaLinhas, segmentacoesVivo);
    if (divergencias.length > 0) {
      const detalhes = divergencias
        .map(
          (d) =>
            `• Linha ${d.linha}: Coluna "${d.coluna}" — Valor "${d.valorInformado}" (${d.mensagem}${
              d.sugestao ? ` — Sugestão: "${d.sugestao}"` : ''
            })`
        )
        .join('\n');
      throw new Error(
        `Importação bloqueada: Foram encontradas ${divergencias.length} divergências com a aba Segmentação da VIVO. Corrija os valores na planilha para prosseguir:\n\n${detalhes}`
      );
    }

    // Validação tudo-ou-nada caso colunas de Leitura da Base Matriz VIVO apareçam na massiva
    const colsInMassivaFile = new Set<string>();
    planilhaLinhas.forEach((linha) => {
      Object.keys(linha).forEach((k) => {
        if (k === '_rowNumber') return;
        const matched = matchCanonicalVivoColumn(k);
        if (matched && matched !== 'ID') {
          colsInMassivaFile.add(matched);
        }
      });
    });

    const matrizColsInMassiva = Array.from(colsInMassivaFile).filter((col) =>
      (VIVO_BLOCO_1_KEYS as string[]).includes(col)
    );
    if (matrizColsInMassiva.length > 0) {
      const checkMatriz = verificarColunasLeituraMatrizVivo(['ID', ...Array.from(colsInMassivaFile)]);
      if (!checkMatriz.todasPresentes) {
        throw new Error(
          `Não é possível atualizar os registros da matriz VIVO: todas as 22 colunas de Leitura devem ser identificadas na planilha com os nomes corretos. A atualização é tudo ou nada. Colunas ausentes ou com nome divergente:\n• ${checkMatriz.ausentes.join(
            '\n• '
          )}`
        );
      }
    }

    const idMap = new Map<string, RegistroVivo>();
    registrosVivo.forEach((r) => {
      const clean = cleanVivoID(r.ID);
      if (clean) idMap.set(clean.toUpperCase(), r);
    });

    const notFoundRows: { dc: string; rowData: any }[] = [];
    const rowsToUpdate: { id: string; rowData: any; changes: Partial<RegistroVivoBloco2> }[] = [];
    const affectedCols = new Set<string>();

    const agoraIso = new Date().toISOString();
    const currentUserEmail = user?.email || auth?.currentUser?.email || 'admin';

    const extractVivoField = (row: Record<string, any>, key: string): string => {
      if (row[key] !== undefined && row[key] !== null) return String(row[key]).trim();
      for (const k of Object.keys(row)) {
        const m = matchCanonicalVivoColumn(k);
        if (m === key && row[k] !== undefined && row[k] !== null) {
          return String(row[k]).trim();
        }
      }
      return '';
    };

    planilhaLinhas.forEach((linha) => {
      const rawId = extractVivoField(linha, 'ID');
      const idVal = cleanVivoID(rawId);
      if (!idVal) return;

      const existing = idMap.get(idVal.toUpperCase());
      if (!existing) {
        notFoundRows.push({ dc: idVal, rowData: linha });
        return;
      }

      const changes: Partial<RegistroVivoBloco2> = {};
      let hasChanges = false;

      VIVO_BLOCO_2_KEYS.forEach((colKey) => {
        let valInRow: any = undefined;
        for (const k of Object.keys(linha)) {
          if (k === '_rowNumber') continue;
          const matched = matchCanonicalVivoColumn(k);
          if (matched === colKey || k.trim().toLowerCase() === colKey.toLowerCase()) {
            valInRow = linha[k];
            break;
          }
        }

        if (valInRow !== undefined && valInRow !== null) {
          const strVal = String(valInRow).trim();
          const oldVal = (existing as any)[colKey] || '';
          if (strVal !== oldVal) {
            (changes as any)[colKey] = strVal;
            hasChanges = true;
            affectedCols.add(colKey);
          }
        }
      });

      if (hasChanges) {
        rowsToUpdate.push({ id: existing.ID, rowData: linha, changes });
      }
    });

    if (rowsToUpdate.length > 0 && isFirebaseConfigured) {
      const vivoCol = collection(db, 'registros_vivo');
      const BATCH_SIZE = 400;

      for (let i = 0; i < rowsToUpdate.length; i += BATCH_SIZE) {
        const chunk = rowsToUpdate.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((item) => {
          const docId = getSafeVivoDocId(item.id);
          const docRef = doc(vivoCol, docId);
          batch.set(
            docRef,
            sanitizeRecord({
              ...item.changes,
              _updatedAt: agoraIso,
              _updatedBy: currentUserEmail,
            }),
            { merge: true }
          );
        });
        await commitBatchWithTimeout(batch, 30000, `importação massiva VIVO lote ${Math.floor(i / BATCH_SIZE) + 1}`);
        const pct = Math.round(((i + chunk.length) / rowsToUpdate.length) * 100);
        onProgress?.(pct, `Atualizando registros VIVO (${i + chunk.length} de ${rowsToUpdate.length})...`);
      }
    }

    setRegistrosVivo((prev) => {
      const updateMap = new Map<string, Partial<RegistroVivoBloco2>>();
      rowsToUpdate.forEach((item) => updateMap.set(item.id.toUpperCase(), item.changes));

      const next = prev.map((r) => {
        const changes = updateMap.get(r.ID.toUpperCase());
        if (changes) {
          return {
            ...r,
            ...changes,
            _updatedAt: agoraIso,
            _updatedBy: currentUserEmail,
          };
        }
        return r;
      });
      saveLocalRegistrosVivo(next);
      return next;
    });

    return {
      totalRows: planilhaLinhas.length,
      updatedRows: rowsToUpdate.length,
      notFoundRows,
      updatedColumns: Array.from(affectedCols),
    };
  };

  return (
    <DataContext.Provider
      value={{
        registros,
        segmentacoes,
        lastImportInfo,
        historicoEdicoes,
        loadingRegistros,
        loadingSegmentacoes,
        isRealtimeConnected,
        realtimeStatus,
        lastSyncTimestamp,
        quotaExhausted,
        quotaErrorMessage,
        error,
        clearQuotaError,
        refreshRegistros,
        migrarNomesDeCampos,
        fetchHistoricoForDC,
        exportarAuditoriaGeral,
        arquivarELimparHistorico,
        updateRegistroBloco2,
        addSegmentacaoOpcao,
        addMultiplasSegmentacaoOpcoes,
        editSegmentacaoOpcao,
        removeSegmentacaoOpcao,
        limparSegmentacao,
        reorderSegmentacaoOpcoes,
        restaurarSegmentacoesPadrao,
        analisarImportacaoPadrao,
        executarImportacaoPadrao,
        executarImportacaoMassiva,
        popularDadosExemplo,

        // VIVO
        registrosVivo,
        loadingRegistrosVivo,
        segmentacoesVivo,
        loadingSegmentacoesVivo,
        lastImportInfoVivo,
        subscribeVivoData,
        refreshRegistrosVivo,
        updateRegistroVivoBloco2,
        addSegmentacaoVivoOpcao,
        addMultiplasSegmentacaoVivoOpcoes,
        editSegmentacaoVivoOpcao,
        removeSegmentacaoVivoOpcao,
        limparSegmentacaoVivo,
        reorderSegmentacaoVivoOpcoes,
        analisarImportacaoPadraoVivo,
        executarImportacaoPadraoVivo,
        executarImportacaoMassivaVivo,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
};
