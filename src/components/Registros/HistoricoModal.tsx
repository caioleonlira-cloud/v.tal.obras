import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { HistoricoEdicaoItem } from '../../types';
import {
  History,
  X,
  Clock,
  User,
  FileSpreadsheet,
  RefreshCw,
  Filter,
  ChevronDown,
  Check,
  Layers,
} from 'lucide-react';
import { exportarRelatorioHistoricoParaExcel } from '../../utils/excel';
import { useData } from '../../context/DataContext';

interface HistoricoModalProps {
  dc: string;
  isOpen: boolean;
  onClose: () => void;
  historicoList?: HistoricoEdicaoItem[];
}

export const HistoricoModal: React.FC<HistoricoModalProps> = ({
  dc,
  isOpen,
  onClose,
  historicoList,
}) => {
  const { fetchHistoricoForDC } = useData();
  const [items, setItems] = useState<HistoricoEdicaoItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedColumns, setSelectedColumns] = useState<string[]>([]);
  const [isColumnFilterOpen, setIsColumnFilterOpen] = useState<boolean>(false);
  const filterDropdownRef = useRef<HTMLDivElement>(null);

  // Lock body scroll
  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen]);

  // Close column filter dropdown on outside click or Escape
  useEffect(() => {
    if (!isColumnFilterOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        filterDropdownRef.current &&
        e.target instanceof Node &&
        !filterDropdownRef.current.contains(e.target)
      ) {
        setIsColumnFilterOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsColumnFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isColumnFilterOpen]);

  useEffect(() => {
    let isMounted = true;
    if (isOpen && dc) {
      setLoading(true);
      setSelectedColumns([]);
      setIsColumnFilterOpen(false);
      fetchHistoricoForDC(dc)
        .then((fetched) => {
          if (!isMounted) return;
          if (historicoList && historicoList.length > 0) {
            const dcTarget = dc.toLowerCase().trim();
            const fromProp = historicoList.filter(
              (h) => (h.dc || '').toLowerCase().trim() === dcTarget
            );
            const seen = new Set<string>();
            const merged: HistoricoEdicaoItem[] = [];
            [...fetched, ...fromProp].forEach((item) => {
              const k =
                item.id ||
                `hist_${item.dc}_${item.colunaEditada || item.coluna}_${item.timestamp}_${item.valorAnterior}_${item.valorNovo}_${item.origem || 'manual'}`;
              if (!seen.has(k)) {
                seen.add(k);
                merged.push(item);
              }
            });
            merged.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
            setItems(merged);
          } else {
            setItems(fetched);
          }
        })
        .finally(() => {
          if (isMounted) setLoading(false);
        });
    } else {
      setItems([]);
      setSelectedColumns([]);
      setIsColumnFilterOpen(false);
      setLoading(false);
    }
    return () => {
      isMounted = false;
    };
  }, [isOpen, dc, fetchHistoricoForDC, historicoList]);

  // Build list of columns that actually have changes in this DC, with counts
  const columnOptions = useMemo(() => {
    const counts = new Map<string, number>();
    items.forEach((item) => {
      const colName = (item.colunaEditada || item.coluna || 'Outros').trim();
      counts.set(colName, (counts.get(colName) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }));
  }, [items]);

  // Filtered items preserving newest-first order
  const filteredItems = useMemo(() => {
    if (selectedColumns.length === 0) return items;
    const selectedSet = new Set(selectedColumns);
    return items.filter((item) => {
      const colName = (item.colunaEditada || item.coluna || 'Outros').trim();
      return selectedSet.has(colName);
    });
  }, [items, selectedColumns]);

  const toggleColumnSelection = (colName: string) => {
    setSelectedColumns((prev) =>
      prev.includes(colName) ? prev.filter((c) => c !== colName) : [...prev, colName]
    );
  };

  const handleSelectAllColumns = () => {
    setSelectedColumns([]);
  };

  const filterButtonLabel = useMemo(() => {
    if (selectedColumns.length === 0) return 'Todas as colunas';
    if (selectedColumns.length === 1) return selectedColumns[0];
    return `${selectedColumns.length} colunas selecionadas`;
  }, [selectedColumns]);

  if (!isOpen) return null;

  return createPortal(
    <div
      style={{ zIndex: 2000 }}
      className="fixed inset-0 z-[2000] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in"
    >
      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="bg-[#002855] px-5 py-4 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-white/10 rounded-xl">
              <History className="w-5 h-5 text-cyan-300" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                Histórico de Edições — DC {dc}
              </h3>
              <p className="text-[11px] text-slate-300">
                Auditoria de alterações realizadas pela equipe nesta obra (busca sob demanda)
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {!loading && filteredItems.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  exportarRelatorioHistoricoParaExcel(
                    filteredItems,
                    `VTAL_Historico_DC_${dc.replace(/[^a-zA-Z0-9]/g, '_')}`
                  )
                }
                className="px-2.5 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg text-xs font-semibold flex items-center space-x-1 transition-colors cursor-pointer shadow-2xs"
                title={
                  selectedColumns.length > 0
                    ? 'Exportar alterações filtradas desta DC para Excel'
                    : 'Exportar histórico desta DC para Excel'
                }
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Exportar</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filter Bar: Filtrar por coluna (multi-select) */}
        {!loading && items.length > 0 && (
          <div className="px-5 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center space-x-2 flex-wrap gap-y-1.5">
              <span className="text-[11px] font-bold text-slate-600 flex items-center space-x-1">
                <Filter className="w-3.5 h-3.5 text-[#002855]" />
                <span>Filtrar por coluna:</span>
              </span>

              <div ref={filterDropdownRef} className="relative">
                <button
                  type="button"
                  onClick={() => setIsColumnFilterOpen((prev) => !prev)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center space-x-2 transition-colors cursor-pointer ${
                    selectedColumns.length > 0
                      ? 'bg-blue-50 border-blue-300 text-[#002855]'
                      : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="max-w-[220px] truncate">{filterButtonLabel}</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700 text-[10px] font-bold tabular-nums">
                    {filteredItems.length}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-500 transition-transform ${
                      isColumnFilterOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isColumnFilterOpen && (
                  <div className="absolute left-0 mt-1.5 w-72 bg-white rounded-xl shadow-xl border border-slate-200 z-50 overflow-hidden">
                    <div className="p-1.5 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-1.5">
                        Colunas com alterações ({columnOptions.length})
                      </span>
                      {selectedColumns.length > 0 && (
                        <button
                          type="button"
                          onClick={handleSelectAllColumns}
                          className="text-[10px] font-bold text-blue-700 hover:text-blue-900 px-1.5 py-0.5 rounded hover:bg-blue-50 cursor-pointer"
                        >
                          Limpar
                        </button>
                      )}
                    </div>

                    <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
                      {/* Todas as colunas */}
                      <button
                        type="button"
                        onClick={handleSelectAllColumns}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                          selectedColumns.length === 0
                            ? 'bg-[#002855] text-white font-bold'
                            : 'text-slate-700 hover:bg-slate-100 font-semibold'
                        }`}
                      >
                        <span className="flex items-center space-x-2">
                          <span
                            className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                              selectedColumns.length === 0
                                ? 'bg-cyan-400 border-cyan-300 text-[#002855]'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {selectedColumns.length === 0 && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                          </span>
                          <span>Todas as colunas</span>
                        </span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-bold tabular-nums ${
                            selectedColumns.length === 0
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {items.length}
                        </span>
                      </button>

                      <div className="border-t border-slate-100 my-1" />

                      {/* Individual columns with counts */}
                      {columnOptions.map((col) => {
                        const isChecked = selectedColumns.includes(col.name);
                        return (
                          <button
                            key={col.name}
                            type="button"
                            onClick={() => toggleColumnSelection(col.name)}
                            className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                              isChecked
                                ? 'bg-blue-50 text-[#002855] font-semibold'
                                : 'text-slate-700 hover:bg-slate-50 font-medium'
                            }`}
                          >
                            <span className="flex items-center space-x-2 min-w-0 pr-2">
                              <span
                                className={`w-3.5 h-3.5 rounded shrink-0 flex items-center justify-center border ${
                                  isChecked
                                    ? 'bg-[#002855] border-[#002855] text-white'
                                    : 'border-slate-300 bg-white'
                                }`}
                              >
                                {isChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </span>
                              <span className="truncate" title={col.name}>
                                {col.name}
                              </span>
                            </span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-bold shrink-0 tabular-nums ${
                                isChecked
                                  ? 'bg-blue-200/80 text-blue-900'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {col.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {selectedColumns.length > 0 && (
                <button
                  type="button"
                  onClick={handleSelectAllColumns}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 underline cursor-pointer"
                >
                  Mostrar todas
                </button>
              )}
            </div>

            <span className="text-[11px] text-slate-500 font-medium tabular-nums">
              {selectedColumns.length > 0 ? (
                <>
                  Exibindo <strong className="text-slate-800">{filteredItems.length}</strong> de{' '}
                  <strong className="text-slate-800">{items.length}</strong> alterações
                </>
              ) : (
                <>
                  <strong className="text-slate-800">{items.length}</strong>{' '}
                  {items.length === 1 ? 'alteração exibida' : 'alterações exibidas'}
                </>
              )}
            </span>
          </div>
        )}

        {/* Content */}
        <div className="p-5 overflow-y-auto flex-1 space-y-3 bg-slate-50/50">
          {loading ? (
            <div className="py-14 text-center text-slate-500 bg-white rounded-xl border border-slate-200 p-6 flex flex-col items-center justify-center space-y-2">
              <RefreshCw className="w-6 h-6 animate-spin text-[#002855]" />
              <p className="font-semibold text-xs text-slate-700">
                Buscando histórico da obra DC {dc}...
              </p>
              <p className="text-[11px] text-slate-400">
                Consultando registros de auditoria otimizados sob demanda
              </p>
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center text-slate-500 bg-white rounded-xl border border-slate-200 p-6">
              <Clock className="w-8 h-8 mx-auto text-slate-300 mb-2" />
              <p className="font-semibold text-xs text-slate-700">
                Nenhuma alteração registrada para esta DC
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                As edições manuais e via importação massiva ficam registradas aqui automaticamente.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredItems.map((item, idx) => {
                const isMassiva = item.origem === 'massiva';
                const colLabel = item.colunaEditada || item.coluna || '—';
                const isCreatedSummary =
                  colLabel === 'Registro criado via importação massiva';

                return (
                  <div
                    key={`${item.id || 'hist'}_${idx}`}
                    className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 border-b border-slate-100 pb-2 flex-wrap">
                      <div className="flex items-center space-x-1.5 min-w-0">
                        <User className="w-3.5 h-3.5 text-[#002855] shrink-0" />
                        <strong className="text-slate-800 font-semibold truncate">
                          {item.userName || item.usuarioNome || item.userEmail || item.usuario || 'Usuário'}
                        </strong>
                        {item.userEmail && (
                          <span className="text-slate-400 truncate">({item.userEmail})</span>
                        )}
                      </div>
                      <div className="flex items-center space-x-1 text-slate-500 shrink-0">
                        <Clock className="w-3 h-3 text-slate-400" />
                        <span>{item.dataHora}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center flex-wrap gap-1.5">
                        <span className="text-[11px] font-bold text-slate-600">Coluna editada:</span>
                        <span className="inline-block px-2 py-0.5 bg-blue-50 text-blue-800 border border-blue-200 rounded font-semibold text-[11px]">
                          {colLabel}
                        </span>
                      </div>

                      {isMassiva && (
                        <span
                          className="inline-flex items-center space-x-1 px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-300 rounded font-bold text-[10px]"
                          title="Alteração realizada através da Importação Massiva"
                        >
                          <Layers className="w-3 h-3 text-amber-600" />
                          <span>Importação massiva</span>
                        </span>
                      )}
                    </div>

                    {isCreatedSummary ? (
                      <div className="bg-emerald-50/70 p-2.5 rounded-lg border border-emerald-200 text-[11px] text-emerald-800 font-semibold">
                        {item.valorNovo || 'Registro criado via importação massiva'}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-lg border border-slate-100 text-[11px]">
                        <div>
                          <span className="text-slate-400 block text-[10px] font-bold uppercase tracking-wider">
                            Valor Anterior
                          </span>
                          <span className="text-slate-600 line-through break-words">
                            {item.valorAnterior || '— (Vazio)'}
                          </span>
                        </div>
                        <div>
                          <span className="text-emerald-600 block text-[10px] font-bold uppercase tracking-wider">
                            Valor Novo
                          </span>
                          <span className="text-emerald-800 font-bold break-words">
                            {item.valorNovo || '— (Vazio)'}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 bg-white border-t border-slate-200 flex items-center justify-between text-xs shrink-0">
          <span className="text-[11px] text-slate-500">
            {selectedColumns.length > 0 ? (
              <>
                Mostrando <strong>{filteredItems.length}</strong> de <strong>{items.length}</strong>{' '}
                alterações registradas
              </>
            ) : (
              <>
                Total de alterações registradas: <strong>{items.length}</strong>
              </>
            )}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-[#002855] hover:bg-[#001e40] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
