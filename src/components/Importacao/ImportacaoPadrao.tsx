import React, { useState, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  useData,
  ExecutarImportacaoVivoResult,
  ImportPadraoDiff,
  ImportPadraoVivoDiff,
} from '../../context/DataContext';
import {
  readExcelFile,
  readCSVFileVivo,
  detectFileClient,
  downloadModeloImportacaoPadrao,
  downloadModeloImportacaoPadraoVivo,
  verificarColunasLeituraMatriz,
  verificarColunasLeituraMatrizVivo,
} from '../../utils/excel';
import {
  analisarPreImportacaoVivo,
  VivoPreImportReport,
} from '../../utils/csv';
import {
  RegistroBloco1,
  Registro,
  RegistroVivoBloco1,
  RegistroVivo,
} from '../../types';
import { isFirebaseConfigured, missingFirebaseEnvVars } from '../../lib/firebase';
import {
  UploadCloud,
  FileSpreadsheet,
  Download,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  RefreshCw,
  Layers,
  Search,
  Check,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

export const ImportacaoPadrao: React.FC = () => {
  const { isAdmin } = useAuth();
  const {
    analisarImportacaoPadrao,
    executarImportacaoPadrao,
    analisarImportacaoPadraoVivo,
    executarImportacaoPadraoVivo,
  } = useData();

  // File upload state
  const [file, setFile] = useState<File | null>(null);
  const [sheetName, setSheetName] = useState<string>('');
  const [loadingFile, setLoadingFile] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [detectedClient, setDetectedClient] = useState<'VTAL' | 'VIVO' | null>(null);

  // Analysis / Diff state for V.TAL
  const [diffVtal, setDiffVtal] = useState<ImportPadraoDiff | null>(null);

  // Analysis / Diff state for VIVO
  const [diffVivo, setDiffVivo] = useState<ImportPadraoVivoDiff | null>(null);

  // Pre-import report state for VIVO (integrity check)
  const [preImportReportVivo, setPreImportReportVivo] = useState<VivoPreImportReport | null>(null);
  const [execResultVivo, setExecResultVivo] = useState<ExecutarImportacaoVivoResult | null>(null);
  const [showIgnorados, setShowIgnorados] = useState(false);
  const [showRepetidos, setShowRepetidos] = useState(false);
  const [showColididos, setShowColididos] = useState(false);

  // Execution state
  const [executing, setExecuting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressStep, setProgressStep] = useState('');
  const [completed, setCompleted] = useState(false);

  // Preview tab state
  const [activePreviewTab, setActivePreviewTab] = useState<'novas' | 'atualizadas' | 'removidas'>('novas');
  const [previewSearch, setPreviewSearch] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;
    await processFile(selectedFile);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      await processFile(droppedFile);
    }
  };

  const processFile = async (selectedFile: File) => {
    setFile(selectedFile);
    setParseError(null);
    setDiffVtal(null);
    setDiffVivo(null);
    setPreImportReportVivo(null);
    setExecResultVivo(null);
    setShowIgnorados(false);
    setShowRepetidos(false);
    setShowColididos(false);
    setDetectedClient(null);
    setCompleted(false);
    setLoadingFile(true);

    try {
      // 1. Detect client automatically from file contents
      const client = await detectFileClient(selectedFile);
      if (client === 'UNKNOWN') {
        throw new Error(
          'Cliente não reconhecido. O arquivo CSV deve conter a coluna "DC" no cabeçalho (para base V.TAL) ou a coluna "ID" (para base VIVO).'
        );
      }
      setDetectedClient(client);

      if (client === 'VTAL') {
        const { sheetName: loadedSheet, data, detectedColumns: cols } = await readExcelFile(selectedFile);
        setSheetName(loadedSheet);

        if (data.length === 0) {
          throw new Error('A planilha selecionada está vazia.');
        }

        const checkMatriz = verificarColunasLeituraMatriz(cols);
        if (!checkMatriz.todasPresentes) {
          throw new Error(
            `Não é possível atualizar os registros da matriz V.TAL: todas as 26 colunas de Leitura da aba "Registro - (V.TAL OBRAS)" devem ser identificadas na planilha com os nomes corretos. A atualização é tudo ou nada. Colunas ausentes ou divergentes:\n• ${checkMatriz.ausentes.join(
              '\n• '
            )}`
          );
        }

        const resultDiff = analisarImportacaoPadrao(data, cols);
        setDiffVtal(resultDiff);

        if (resultDiff.novas.length > 0) {
          setActivePreviewTab('novas');
        } else if (resultDiff.atualizadas.length > 0) {
          setActivePreviewTab('atualizadas');
        } else if (resultDiff.removidas.length > 0) {
          setActivePreviewTab('removidas');
        }
      } else {
        // VIVO
        const { sheetName: loadedSheet, data, detectedColumns: cols } = await readCSVFileVivo(selectedFile);
        setSheetName(loadedSheet);

        if (data.length === 0) {
          throw new Error('A planilha selecionada da VIVO está vazia.');
        }

        const checkMatriz = verificarColunasLeituraMatrizVivo(cols);
        if (!checkMatriz.todasPresentes) {
          throw new Error(
            `Não é possível atualizar os registros da matriz VIVO: todas as 22 colunas de Leitura da aba "Registro - (VIVO OBRAS)" devem ser identificadas na planilha com os nomes corretos. A atualização é tudo ou nada. Colunas ausentes ou divergentes:\n• ${checkMatriz.ausentes.join(
              '\n• '
            )}`
          );
        }

        // 1a) Análise pré-importação e integridade VIVO
        const repVivo = analisarPreImportacaoVivo(data);
        setPreImportReportVivo(repVivo);

        // Deduplicar em memória antes de montar novas/atualizadas
        const resultDiff = analisarImportacaoPadraoVivo(repVivo.deduplicatedRows, cols);
        setDiffVivo(resultDiff);

        if (resultDiff.novas.length > 0) {
          setActivePreviewTab('novas');
        } else if (resultDiff.atualizadas.length > 0) {
          setActivePreviewTab('atualizadas');
        } else if (resultDiff.removidas.length > 0) {
          setActivePreviewTab('removidas');
        }
      }
    } catch (err: any) {
      setParseError(err.message || 'Erro ao processar planilha.');
    } finally {
      setLoadingFile(false);
    }
  };

  const handleExecute = async () => {
    if (!isAdmin) {
      setParseError('Você precisa de privilégios de Administrador para confirmar a importação no banco de dados.');
      return;
    }

    setExecuting(true);
    setProgress(0);
    setProgressStep('Iniciando...');

    try {
      if (detectedClient === 'VTAL' && diffVtal) {
        await executarImportacaoPadrao(diffVtal, (pct, msg) => {
          setProgress(pct);
          setProgressStep(msg);
        });
        setCompleted(true);
      } else if (detectedClient === 'VIVO' && diffVivo) {
        const resultVivo = await executarImportacaoPadraoVivo(diffVivo, (pct, msg) => {
          setProgress(pct);
          setProgressStep(msg);
        });
        setExecResultVivo(resultVivo);
        setCompleted(true);
      }
    } catch (err: any) {
      console.error('Erro detalhado durante importação padrão:', err);
      const codePart = err?.code ? `[${err.code}] ` : '';
      const fullMsg = err?.message || 'Erro de comunicação com o banco de dados.';
      setParseError(`${codePart}${fullMsg}`);
    } finally {
      setExecuting(false);
    }
  };

  const handleReset = () => {
    setFile(null);
    setDiffVtal(null);
    setDiffVivo(null);
    setPreImportReportVivo(null);
    setExecResultVivo(null);
    setShowIgnorados(false);
    setShowRepetidos(false);
    setShowColididos(false);
    setDetectedClient(null);
    setCompleted(false);
    setParseError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Preview counts & items
  const novasCount = detectedClient === 'VTAL' ? diffVtal?.novas.length || 0 : diffVivo?.novas.length || 0;
  const atualizadasCount = detectedClient === 'VTAL' ? diffVtal?.atualizadas.length || 0 : diffVivo?.atualizadas.length || 0;
  const inalteradasCount = detectedClient === 'VTAL' ? diffVtal?.inalteradas || 0 : diffVivo?.inalteradas || 0;
  const removidasCount = detectedClient === 'VTAL' ? diffVtal?.removidas.length || 0 : diffVivo?.removidas.length || 0;

  const filteredNovas = (
    detectedClient === 'VTAL' ? diffVtal?.novas || [] : diffVivo?.novas || []
  ).filter((item: any) => !previewSearch || JSON.stringify(item).toLowerCase().includes(previewSearch.toLowerCase()));

  const filteredAtualizadas = (
    detectedClient === 'VTAL' ? diffVtal?.atualizadas || [] : diffVivo?.atualizadas || []
  ).filter((item: any) => !previewSearch || JSON.stringify(item).toLowerCase().includes(previewSearch.toLowerCase()));

  const filteredRemovidas = (
    detectedClient === 'VTAL' ? diffVtal?.removidas || [] : diffVivo?.removidas || []
  ).filter((item: any) => !previewSearch || JSON.stringify(item).toLowerCase().includes(previewSearch.toLowerCase()));

  const hasDiff = !!(diffVtal || diffVivo);

  return (
    <div className="space-y-6">
      {/* Introduction and Template Download Banner */}
      <div className="bg-white p-5 rounded-2xl shadow-xs border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <Layers className="w-5 h-5 text-[#002855]" />
            <h3 className="text-base font-bold text-slate-900">
              Importação Padrão — Base Matriz (V.TAL e VIVO)
            </h3>
          </div>
          <p className="text-xs text-slate-600 mt-1 max-w-2xl">
            Sincroniza a base de obras. O sistema detecta automaticamente o cliente através do cabeçalho da planilha (coluna <strong>DC</strong> para V.TAL ou coluna <strong>ID</strong> para VIVO).
            <strong className="text-slate-800"> O Bloco 2 preenchido pela equipe nunca é sobrescrito.</strong>
          </p>
        </div>

        {/* Both template download buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={downloadModeloImportacaoPadrao}
            className="px-3.5 py-2.5 bg-[#002855] hover:bg-[#001e40] text-white rounded-xl text-xs font-bold border border-[#002855] shadow-xs transition-colors flex items-center space-x-1.5 cursor-pointer"
            title="Baixar modelo oficial V.TAL com as 26 colunas esperadas"
          >
            <Download className="w-4 h-4 text-cyan-300" />
            <span>Modelo Padrão — V.TAL</span>
          </button>

          <button
            onClick={downloadModeloImportacaoPadraoVivo}
            className="px-3.5 py-2.5 bg-[#002855] hover:bg-[#001e40] text-white rounded-xl text-xs font-bold border border-[#002855] shadow-xs transition-colors flex items-center space-x-1.5 cursor-pointer"
            title="Baixar modelo oficial VIVO com as 22 colunas esperadas"
          >
            <Download className="w-4 h-4 text-cyan-300" />
            <span>Modelo Padrão — VIVO</span>
          </button>
        </div>
      </div>

      {/* Template Instructions Card */}
      <div className="bg-gradient-to-r from-blue-50/70 to-slate-50 border border-blue-200/80 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-start space-x-3">
          <FileSpreadsheet className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold text-slate-900 block">
              Detecção Inteligente de Cliente
            </span>
            <span className="text-slate-600 mt-0.5 block leading-relaxed">
              Planilhas com coluna <strong>DC</strong> serão sincronizadas na base <strong>V.TAL OBRAS</strong> (26 colunas). Planilhas com coluna <strong>ID</strong> serão sincronizadas na base <strong>VIVO OBRAS</strong> (22 colunas). Baixe os modelos oficiais acima para conferir os cabeçalhos.
            </span>
          </div>
        </div>
      </div>

      {!isFirebaseConfigured && (
        <div className="p-4 bg-amber-50 border border-amber-300 rounded-2xl text-xs text-amber-900 flex items-start space-x-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h5 className="font-bold text-amber-950">Aviso: Variáveis de Conexão do Firebase Não Detectadas</h5>
            <p className="mt-0.5 text-amber-800 leading-relaxed">
              O aplicativo está operando com chaves temporárias de inicialização. Para gravar dados de forma persistente no Firestore,
              certifique-se de preencher as variáveis <code className="font-mono bg-amber-100 px-1 py-0.5 rounded text-[11px] font-semibold">{missingFirebaseEnvVars.join(', ') || 'VITE_FIREBASE_API_KEY'}</code> no ambiente de deploy.
            </p>
          </div>
        </div>
      )}

      {/* Upload Zone */}
      {!hasDiff && !completed && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className={`border-2 border-dashed rounded-2xl p-8 text-center transition-colors bg-white ${
            loadingFile
              ? 'border-cyan-400 bg-cyan-50/30'
              : 'border-slate-300 hover:border-[#002855] hover:bg-slate-50/50'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv, .xlsx, .xls"
            onChange={handleFileChange}
            className="hidden"
            id="file-upload-padrao"
          />

          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-[#002855]/5 border border-[#002855]/10 flex items-center justify-center text-[#002855]">
            {loadingFile ? (
              <RefreshCw className="w-7 h-7 animate-spin text-cyan-600" />
            ) : (
              <UploadCloud className="w-7 h-7" />
            )}
          </div>

          <h4 className="text-sm font-bold text-slate-800">
            {loadingFile ? 'Lendo e identificando cliente na planilha...' : 'Selecione ou arraste o arquivo CSV da Base Matriz (V.TAL ou VIVO)'}
          </h4>
          <p className="text-xs text-slate-500 mt-1">
            Reconhecimento automático: coluna &quot;DC&quot; direciona para V.TAL e coluna &quot;ID&quot; direciona para VIVO.
          </p>

          <div className="mt-5 flex justify-center gap-3">
            <label
              htmlFor="file-upload-padrao"
              className="px-5 py-2.5 bg-[#002855] hover:bg-[#001e40] text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer transition-colors inline-flex items-center space-x-2"
            >
              <FileSpreadsheet className="w-4 h-4 text-cyan-300" />
              <span>Escolher Arquivo no Computador</span>
            </label>
          </div>

          {parseError && (
            <div className="mt-5 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 max-w-lg mx-auto flex items-start space-x-2 text-left">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <span className="whitespace-pre-wrap">{parseError}</span>
            </div>
          )}
        </div>
      )}

      {/* Diff Analysis & Preview Screen */}
      {hasDiff && !completed && (
        <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden space-y-6 p-6">
          {/* Error Banner when execution or validation fails */}
          {parseError && (
            <div className="p-4 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-900 flex items-start justify-between space-x-2 animate-in fade-in duration-200">
              <div className="flex items-start space-x-3">
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <h5 className="font-bold text-rose-950">Falha na Gravação no Firestore</h5>
                  <p className="mt-1 font-mono text-xs bg-rose-100/80 p-2.5 rounded-lg border border-rose-200 text-rose-950 whitespace-pre-wrap">{parseError}</p>
                </div>
              </div>
              <button
                onClick={() => setParseError(null)}
                className="text-rose-400 hover:text-rose-700 p-1 rounded-md cursor-pointer"
                title="Fechar aviso"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Client Identification Banner */}
          <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/70 text-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm text-white bg-[#002855]">
                {detectedClient === 'VIVO' ? 'VIVO' : 'VTAL'}
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider block opacity-75">
                  Base Identificada Automaticamente
                </span>
                <h4 className="text-base font-extrabold">
                  {detectedClient === 'VIVO'
                    ? `Base VIVO OBRAS — ${novasCount + atualizadasCount + inalteradasCount} registros no arquivo`
                    : `Base V.TAL OBRAS — ${novasCount + atualizadasCount + inalteradasCount} registros no arquivo`}
                </h4>
              </div>
            </div>

            <div className="text-xs font-medium">
              Chave única: <strong className="font-mono">{detectedClient === 'VIVO' ? 'ID' : 'DC'}</strong>
            </div>
          </div>

          {/* 1a) Relatório antes de importar (VIVO) */}
          {detectedClient === 'VIVO' && preImportReportVivo && (
            <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 gap-2">
                <div className="flex items-center space-x-2">
                  <Layers className="w-5 h-5 text-[#002855]" />
                  <h4 className="text-sm font-extrabold text-slate-900">
                    Relatório de Integridade Pré-Importação (VIVO)
                  </h4>
                </div>
                <span className="text-[11px] font-semibold text-slate-500">
                  Deduplicação automática em memória (mantém a última linha de cada ID)
                </span>
              </div>

              {/* 5 Métricas Pré-Importação */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-3 bg-white rounded-xl border border-slate-200">
                  <span className="text-[11px] font-bold text-slate-500 uppercase block">Linhas Lidas</span>
                  <span className="text-lg font-black text-slate-800">{preImportReportVivo.totalLinhasLidas}</span>
                </div>

                <div
                  onClick={() => preImportReportVivo.linhasIgnoradas.length > 0 && setShowIgnorados(!showIgnorados)}
                  className={`p-3 rounded-xl border transition-all ${
                    preImportReportVivo.linhasIgnoradas.length > 0
                      ? 'bg-amber-50 border-amber-300 cursor-pointer hover:bg-amber-100/70'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-amber-800 uppercase block">Ignoradas (Vazio/Inválido)</span>
                    {preImportReportVivo.linhasIgnoradas.length > 0 && (
                      showIgnorados ? <ChevronUp className="w-3.5 h-3.5 text-amber-700" /> : <ChevronDown className="w-3.5 h-3.5 text-amber-700" />
                    )}
                  </div>
                  <span className="text-lg font-black text-amber-900">{preImportReportVivo.linhasIgnoradas.length}</span>
                </div>

                <div
                  onClick={() => preImportReportVivo.idsRepetidos.length > 0 && setShowRepetidos(!showRepetidos)}
                  className={`p-3 rounded-xl border transition-all ${
                    preImportReportVivo.idsRepetidos.length > 0
                      ? 'bg-rose-50 border-rose-300 cursor-pointer hover:bg-rose-100/70'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-rose-800 uppercase block">IDs Repetidos</span>
                    {preImportReportVivo.idsRepetidos.length > 0 && (
                      showRepetidos ? <ChevronUp className="w-3.5 h-3.5 text-rose-700" /> : <ChevronDown className="w-3.5 h-3.5 text-rose-700" />
                    )}
                  </div>
                  <span className="text-lg font-black text-rose-900">{preImportReportVivo.idsRepetidos.length}</span>
                </div>

                <div
                  onClick={() => preImportReportVivo.idsColididos.length > 0 && setShowColididos(!showColididos)}
                  className={`p-3 rounded-xl border transition-all ${
                    preImportReportVivo.idsColididos.length > 0
                      ? 'bg-purple-50 border-purple-300 cursor-pointer hover:bg-purple-100/70'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-purple-800 uppercase block">IDs Colididos (Doc)</span>
                    {preImportReportVivo.idsColididos.length > 0 && (
                      showColididos ? <ChevronUp className="w-3.5 h-3.5 text-purple-700" /> : <ChevronDown className="w-3.5 h-3.5 text-purple-700" />
                    )}
                  </div>
                  <span className="text-lg font-black text-purple-900">{preImportReportVivo.idsColididos.length}</span>
                </div>

                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-300">
                  <span className="text-[11px] font-bold text-emerald-800 uppercase block">IDs Únicos a Gravar</span>
                  <span className="text-lg font-black text-emerald-900">{preImportReportVivo.totalIdsUnicosAGravar}</span>
                </div>
              </div>

              {/* Alerta de IDs Repetidos ou Colididos com opções Cancelar / Continuar */}
              {(preImportReportVivo.idsRepetidos.length > 0 || preImportReportVivo.idsColididos.length > 0) && (
                <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start space-x-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold block">
                        Atenção: A planilha contém {preImportReportVivo.idsRepetidos.length} ID(s) repetido(s) e/ou {preImportReportVivo.idsColididos.length} colisão(ões) de identificador.
                      </span>
                      <span className="text-amber-800 mt-0.5 block leading-relaxed">
                        O sistema deduplicou os dados em memória mantendo a última linha de cada ID para que os totais e metadados reflitam com exatidão os {preImportReportVivo.totalIdsUnicosAGravar} IDs únicos que serão persistidos.
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0 self-end sm:self-auto">
                    <button
                      onClick={handleReset}
                      className="px-3 py-1.5 bg-white border border-amber-300 hover:bg-amber-100/60 text-amber-950 font-bold rounded-lg text-xs transition-colors cursor-pointer"
                    >
                      Cancelar importação
                    </button>
                    <span className="px-3 py-1.5 bg-emerald-700 text-white font-bold rounded-lg text-xs flex items-center space-x-1 shadow-2xs">
                      <Check className="w-3.5 h-3.5" />
                      <span>Continuar (mantém última linha)</span>
                    </span>
                  </div>
                </div>
              )}

              {/* Tabela de Linhas Ignoradas */}
              {showIgnorados && preImportReportVivo.linhasIgnoradas.length > 0 && (
                <div className="bg-white border border-amber-200 rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-950">
                      Linhas Ignoradas por ID Vazio ou Inválido ({preImportReportVivo.linhasIgnoradas.length})
                    </span>
                    <button onClick={() => setShowIgnorados(false)} className="text-slate-400 hover:text-slate-700">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-amber-50 sticky top-0 text-amber-900">
                        <tr>
                          <th className="py-1.5 px-3 font-bold w-28">Linha Planilha</th>
                          <th className="py-1.5 px-3 font-bold">ID Informado</th>
                          <th className="py-1.5 px-3 font-bold">Motivo do Descarte</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {preImportReportVivo.linhasIgnoradas.map((item, idx) => (
                          <tr key={idx} className="hover:bg-amber-50/40">
                            <td className="py-1.5 px-3 font-mono font-bold text-amber-900">Linha {item.linha}</td>
                            <td className="py-1.5 px-3 font-mono text-slate-700">&quot;{item.idOriginal}&quot;</td>
                            <td className="py-1.5 px-3 text-slate-600">{item.motivo}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Tabela de IDs Repetidos */}
              {showRepetidos && preImportReportVivo.idsRepetidos.length > 0 && (
                <div className="bg-white border border-rose-200 rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-rose-950">
                      IDs Repetidos na Planilha ({preImportReportVivo.idsRepetidos.length})
                    </span>
                    <button onClick={() => setShowRepetidos(false)} className="text-slate-400 hover:text-slate-700">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-rose-50 sticky top-0 text-rose-900">
                        <tr>
                          <th className="py-1.5 px-3 font-bold w-28">Linha Atual</th>
                          <th className="py-1.5 px-3 font-bold">ID Repetido</th>
                          <th className="py-1.5 px-3 font-bold">Primeira Ocorrência</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {preImportReportVivo.idsRepetidos.map((item, idx) => (
                          <tr key={idx} className="hover:bg-rose-50/40">
                            <td className="py-1.5 px-3 font-mono font-bold text-rose-900">Linha {item.linha}</td>
                            <td className="py-1.5 px-3 font-mono font-bold text-slate-800">{item.id}</td>
                            <td className="py-1.5 px-3 text-slate-600">Linha {item.primeiraLinha}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Tabela de IDs Colididos */}
              {showColididos && preImportReportVivo.idsColididos.length > 0 && (
                <div className="bg-white border border-purple-200 rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-purple-950">
                      IDs Diferentes com Mesmo Nome de Documento ({preImportReportVivo.idsColididos.length})
                    </span>
                    <button onClick={() => setShowColididos(false)} className="text-slate-400 hover:text-slate-700">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-purple-50 sticky top-0 text-purple-900">
                        <tr>
                          <th className="py-1.5 px-3 font-bold w-28">Linha Planilha</th>
                          <th className="py-1.5 px-3 font-bold">ID Informado</th>
                          <th className="py-1.5 px-3 font-bold">Documento Sanitizado</th>
                          <th className="py-1.5 px-3 font-bold">Conflito com</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {preImportReportVivo.idsColididos.map((item, idx) => (
                          <tr key={idx} className="hover:bg-purple-50/40">
                            <td className="py-1.5 px-3 font-mono font-bold text-purple-900">Linha {item.linha}</td>
                            <td className="py-1.5 px-3 font-mono font-bold text-slate-800">{item.id}</td>
                            <td className="py-1.5 px-3 font-mono text-slate-500">{item.docId}</td>
                            <td className="py-1.5 px-3 text-slate-700">
                              Linha {item.linhaConflitante} ({item.idConflitante})
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Header & File Info */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 gap-3">
            <div>
              <span className="text-xs font-bold text-cyan-700 uppercase tracking-wide">
                Prévia da Importação
              </span>
              <h4 className="text-base font-extrabold text-slate-900">
                Arquivo: {file?.name} (Aba: {sheetName})
              </h4>
              <p className="text-xs text-slate-500">
                Revise as alterações identificadas antes de aplicar no banco de dados.
              </p>
            </div>

            <button
              onClick={handleReset}
              disabled={executing}
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 self-start sm:self-auto cursor-pointer"
            >
              Trocar de Arquivo
            </button>
          </div>

          {/* 4 Metric Cards: Novas, Alteradas, Inalteradas e Removidas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Novas */}
            <div
              onClick={() => setActivePreviewTab('novas')}
              className={`p-4 rounded-xl border cursor-pointer transition-all ${
                activePreviewTab === 'novas'
                  ? 'bg-emerald-50 border-emerald-400 ring-2 ring-emerald-400/20'
                  : 'bg-slate-50 border-slate-200 hover:bg-slate-100/80'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-800 flex items-center space-x-1.5">
                  <Plus className="w-4 h-4 text-emerald-600" />
                  <span>Obras Novas</span>
                </span>
                <span className="text-lg font-extrabold text-emerald-700">
                  {novasCount}
                </span>
              </div>
              <p className="text-[11px] text-emerald-600 mt-1">
                Cadastradas com o Bloco 2 vazio para posterior acompanhamento.
              </p>
            </div>

            {/* Alteradas */}
            <div
              onClick={() => setActivePreviewTab('atualizadas')}
              className={`p-4 rounded-xl border cursor-pointer transition-all ${
                activePreviewTab === 'atualizadas'
                  ? 'bg-blue-50 border-blue-400 ring-2 ring-blue-400/20'
                  : 'bg-slate-50 border-slate-200 hover:bg-slate-100/80'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-blue-800 flex items-center space-x-1.5">
                  <RefreshCw className="w-4 h-4 text-blue-600" />
                  <span>Obras Alteradas</span>
                </span>
                <span className="text-lg font-extrabold text-blue-700">
                  {atualizadasCount}
                </span>
              </div>
              <p className="text-[11px] text-blue-600 mt-1">
                Somente registros com mudança no Bloco 1. O Bloco 2 permanece intacto.
              </p>
            </div>

            {/* Inalteradas */}
            <div className="p-4 rounded-xl border bg-slate-50 border-slate-200">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 flex items-center space-x-1.5">
                  <CheckCircle2 className="w-4 h-4 text-slate-500" />
                  <span>Obras Inalteradas</span>
                </span>
                <span className="text-lg font-extrabold text-slate-700">
                  {inalteradasCount}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Sem alteração no Bloco 1 — não serão regravadas no banco.
              </p>
            </div>

            {/* Removidas */}
            <div
              onClick={() => setActivePreviewTab('removidas')}
              className={`p-4 rounded-xl border cursor-pointer transition-all ${
                activePreviewTab === 'removidas'
                  ? 'bg-red-50 border-red-400 ring-2 ring-red-400/20'
                  : 'bg-slate-50 border-slate-200 hover:bg-slate-100/80'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-red-800 flex items-center space-x-1.5">
                  <Trash2 className="w-4 h-4 text-red-600" />
                  <span>Obras Removidas</span>
                </span>
                <span className="text-lg font-extrabold text-red-700">
                  {removidasCount}
                </span>
              </div>
              <p className="text-[11px] text-red-600 mt-1">
                Presentes no banco, mas ausentes na nova planilha.
              </p>
            </div>
          </div>

          {/* Search inside preview */}
          <div className="flex items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Filtrar nesta lista de prévia..."
                value={previewSearch}
                onChange={(e) => setPreviewSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#002855]"
              />
            </div>

            <span className="text-xs text-slate-500 font-medium">
              Aba ativa:{' '}
              <strong className="text-slate-800 uppercase">
                {activePreviewTab === 'novas' && `Novas (${filteredNovas.length})`}
                {activePreviewTab === 'atualizadas' && `Atualizadas (${filteredAtualizadas.length})`}
                {activePreviewTab === 'removidas' && `Removidas (${filteredRemovidas.length})`}
              </strong>
            </span>
          </div>

          {/* Table Preview */}
          <div className="border border-slate-200 rounded-xl overflow-x-auto max-h-72">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 text-slate-700 sticky top-0">
                <tr>
                  <th className="py-2 px-3 font-bold">{detectedClient === 'VIVO' ? 'ID' : 'DC'}</th>
                  {detectedClient === 'VIVO' && <th className="py-2 px-3 font-bold">Tipo</th>}
                  <th className="py-2 px-3 font-bold">UF</th>
                  <th className="py-2 px-3 font-bold">Localidade</th>
                  <th className="py-2 px-3 font-bold">Tipo de Projeto</th>
                  <th className="py-2 px-3 font-bold">
                    {detectedClient === 'VIVO' ? 'Status Medição Final' : 'Status da DC (Atual)'}
                  </th>
                  <th className="py-2 px-3 font-bold">
                    {detectedClient === 'VIVO' ? 'OSP ORÇAMENTO' : 'Valor Final R$'}
                  </th>
                  <th className="py-2 px-3 font-bold">Descrição</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activePreviewTab === 'novas' &&
                  filteredNovas.slice(0, 50).map((r: any, i: number) => {
                    const idVal = detectedClient === 'VIVO' ? r.ID : r.DC;
                    const descVal = detectedClient === 'VIVO' ? r['Desc.'] : r.Descricao;
                    const statusVal = detectedClient === 'VIVO' ? r['Status Medição Final'] : r['Status da DC (Atual)'];
                    const valorVal = detectedClient === 'VIVO' ? r['OSP ORÇAMENTO'] : r['Valor Final R$'];
                    return (
                      <tr key={`nova_${idVal || i}_${i}`} className="hover:bg-emerald-50/40">
                        <td className="py-2 px-3 font-bold text-emerald-800 font-mono">{idVal}</td>
                        {detectedClient === 'VIVO' && <td className="py-2 px-3">{r.Tipo || '—'}</td>}
                        <td className="py-2 px-3">{r.UF}</td>
                        <td className="py-2 px-3">{r.Localidade}</td>
                        <td className="py-2 px-3">{r['Tipo de Projeto']}</td>
                        <td className="py-2 px-3">{statusVal}</td>
                        <td className="py-2 px-3 font-mono">{valorVal}</td>
                        <td className="py-2 px-3 truncate max-w-xs">{descVal}</td>
                      </tr>
                    );
                  })}

                {activePreviewTab === 'atualizadas' &&
                  filteredAtualizadas.slice(0, 50).map((r: any, i: number) => {
                    const idVal = detectedClient === 'VIVO' ? r.id : r.dc;
                    const novo = r.novoBloco1 || {};
                    const descVal = detectedClient === 'VIVO' ? novo['Desc.'] : novo.Descricao;
                    const statusVal = detectedClient === 'VIVO' ? novo['Status Medição Final'] : novo['Status da DC (Atual)'];
                    const valorVal = detectedClient === 'VIVO' ? novo['OSP ORÇAMENTO'] : novo['Valor Final R$'];
                    return (
                      <tr key={`atual_${idVal || i}_${i}`} className="hover:bg-blue-50/40">
                        <td className="py-2 px-3 font-bold text-blue-800 font-mono">{idVal}</td>
                        {detectedClient === 'VIVO' && <td className="py-2 px-3">{novo.Tipo || '—'}</td>}
                        <td className="py-2 px-3">{novo.UF}</td>
                        <td className="py-2 px-3">{novo.Localidade}</td>
                        <td className="py-2 px-3">{novo['Tipo de Projeto']}</td>
                        <td className="py-2 px-3">{statusVal}</td>
                        <td className="py-2 px-3 font-mono">{valorVal}</td>
                        <td className="py-2 px-3 truncate max-w-xs">{descVal}</td>
                      </tr>
                    );
                  })}

                {activePreviewTab === 'removidas' &&
                  filteredRemovidas.slice(0, 50).map((r: any, i: number) => {
                    const idVal = detectedClient === 'VIVO' ? r.ID : r.DC;
                    const descVal = detectedClient === 'VIVO' ? r['Desc.'] : r.Descricao;
                    const statusVal = detectedClient === 'VIVO' ? r['Status Medição Final'] : r['Status da DC (Atual)'];
                    const valorVal = detectedClient === 'VIVO' ? r['OSP ORÇAMENTO'] : r['Valor Final R$'];
                    return (
                      <tr key={`rem_${idVal || i}_${i}`} className="hover:bg-red-50/40">
                        <td className="py-2 px-3 font-bold text-red-800 font-mono">{idVal}</td>
                        {detectedClient === 'VIVO' && <td className="py-2 px-3">{r.Tipo || '—'}</td>}
                        <td className="py-2 px-3">{r.UF}</td>
                        <td className="py-2 px-3">{r.Localidade}</td>
                        <td className="py-2 px-3">{r['Tipo de Projeto']}</td>
                        <td className="py-2 px-3">{statusVal}</td>
                        <td className="py-2 px-3 font-mono">{valorVal}</td>
                        <td className="py-2 px-3 truncate max-w-xs">{descVal}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>

          {/* Execution Progress Bar */}
          {executing && (
            <div className="space-y-2 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="flex justify-between text-xs font-bold text-slate-800">
                <span>{progressStep}</span>
                <span>{progress}%</span>
              </div>
              <div className="w-full bg-slate-200 rounded-full h-2.5 overflow-hidden">
                <div
                  className="h-2.5 rounded-full transition-all duration-300 bg-[#002855]"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Action Footer */}
          <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center space-x-2 text-xs text-slate-600">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              <span>
                Ao confirmar, a coleção <strong className="font-mono">{detectedClient === 'VIVO' ? 'registros_vivo' : 'registros'}</strong> será sincronizada no Firestore.
              </span>
            </div>

            <div className="flex items-center space-x-3">
              <button
                onClick={handleReset}
                disabled={executing}
                className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Cancelar
              </button>

              <button
                id="btn-confirm-import-padrao"
                onClick={handleExecute}
                disabled={executing}
                className="px-5 py-2.5 text-white rounded-lg text-xs font-bold shadow-sm transition-colors flex items-center space-x-2 cursor-pointer disabled:opacity-50 bg-[#002855] hover:bg-[#001e40]"
              >
                {executing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-cyan-300" />
                    <span>Gravando no Firestore...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>Confirmar e Gravar na Base {detectedClient === 'VIVO' ? 'VIVO' : 'V.TAL'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Success State */}
      {completed && (
        <div className="bg-white p-8 rounded-2xl shadow-xs border border-emerald-200 text-center space-y-6">
          <div className="w-16 h-16 rounded-full bg-emerald-100 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9" />
          </div>

          <div>
            <h4 className="text-lg font-extrabold text-slate-900">
              Importação da Base Matriz {detectedClient === 'VIVO' ? 'VIVO' : 'V.TAL'} Concluída com Sucesso!
            </h4>
            <p className="text-xs text-slate-600 max-w-md mx-auto mt-1">
              Os dados foram sincronizados no Firestore. Todas as alterações já estão disponíveis na aba{' '}
              <strong>{detectedClient === 'VIVO' ? 'Registro - (VIVO OBRAS)' : 'Registro - (V.TAL OBRAS)'}</strong>.
            </p>
          </div>

          {/* Resumo da Importação: Novas, Alteradas, Inalteradas e Removidas */}
          <div className="max-w-2xl mx-auto grid grid-cols-2 sm:grid-cols-4 gap-3 text-left">
            <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-200">
              <span className="text-[10px] font-bold text-emerald-700 uppercase block">Novas</span>
              <span className="text-base font-extrabold text-emerald-800">{novasCount}</span>
            </div>
            <div className="bg-blue-50 p-3 rounded-xl border border-blue-200">
              <span className="text-[10px] font-bold text-blue-700 uppercase block">Alteradas</span>
              <span className="text-base font-extrabold text-blue-800">{atualizadasCount}</span>
            </div>
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
              <span className="text-[10px] font-bold text-slate-600 uppercase block">Inalteradas</span>
              <span className="text-base font-extrabold text-slate-800">{inalteradasCount}</span>
            </div>
            <div className="bg-red-50 p-3 rounded-xl border border-red-200">
              <span className="text-[10px] font-bold text-red-700 uppercase block">Removidas</span>
              <span className="text-base font-extrabold text-red-800">{removidasCount}</span>
            </div>
          </div>

          {/* 1c) Conferência pós-gravação para VIVO: linhas na planilha | gravadas | ignoradas | no banco */}
          {detectedClient === 'VIVO' && (
            <div className="space-y-4 max-w-2xl mx-auto text-left">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <span className="text-xs font-bold text-slate-700 uppercase block">
                  Conferência de Gravação e Integridade (Firestore)
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-white p-3 rounded-lg border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-500 uppercase block">Linhas na Planilha</span>
                    <span className="text-base font-extrabold text-slate-900">
                      {preImportReportVivo?.totalLinhasLidas ?? (novasCount + atualizadasCount + inalteradasCount)}
                    </span>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-emerald-200">
                    <span className="text-[10px] font-bold text-emerald-700 uppercase block">Gravadas</span>
                    <span className="text-base font-extrabold text-emerald-800">
                      {execResultVivo?.totalGravadas ?? (novasCount + atualizadasCount)}
                    </span>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-amber-200">
                    <span className="text-[10px] font-bold text-amber-700 uppercase block">Ignoradas</span>
                    <span className="text-base font-extrabold text-amber-800">
                      {preImportReportVivo?.linhasIgnoradas.length ?? 0}
                    </span>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-blue-200">
                    <span className="text-[10px] font-bold text-blue-700 uppercase block">No Banco (Total)</span>
                    <span className="text-base font-extrabold text-blue-900">
                      {execResultVivo?.totalNoBanco ?? (novasCount + atualizadasCount + inalteradasCount)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Alerta de Divergência caso contagem no banco difira do esperado */}
              {execResultVivo && execResultVivo.divergenciaCount > 0 && (
                <div className="p-4 bg-rose-50 border border-rose-300 rounded-xl space-y-3">
                  <div className="flex items-start space-x-2.5">
                    <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <h5 className="text-xs font-bold text-rose-950">
                        Alerta de Divergência na Contagem do Banco de Dados
                      </h5>
                      <p className="text-[11px] text-rose-800 mt-0.5">
                        A contagem no servidor ({execResultVivo.totalNoBanco}) divergiu da quantidade esperada ({novasCount + atualizadasCount + inalteradasCount}). Diferença de {execResultVivo.divergenciaCount} registro(s).
                      </p>
                    </div>
                  </div>

                  {execResultVivo.missingIds && execResultVivo.missingIds.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-[11px] font-bold text-rose-900 block">
                        IDs não localizados após a gravação ({execResultVivo.missingIds.length}):
                      </span>
                      <div className="max-h-32 overflow-y-auto bg-white border border-rose-200 rounded-lg p-2 font-mono text-[11px] text-rose-950">
                        {execResultVivo.missingIds.map((id, i) => (
                          <div key={i} className="py-0.5">• {id}</div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="pt-2 flex justify-center gap-3">
            <button
              onClick={handleReset}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-bold transition-colors cursor-pointer"
            >
              Fazer Nova Importação
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
