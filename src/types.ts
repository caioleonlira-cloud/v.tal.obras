export interface RegistroBloco1 {
  'DC': string;
  'REG': string;
  'TIPO (Carteira)': string;
  'Tipo de DC'?: string;
  'DR': string;
  'Seq': string;
  'Dc Simulação': string;
  'Orçamento': string;
  'Status Med. Parcial': string;
  'Valor Parcial R$': string;
  'Status Med. Final': string;
  'Valor Final R$': string;
  'Pedido'?: string;
  'Valor Faturado'?: string;
  'Saldo'?: string;
  'Tempo': string;
  'AGING': string;
  'Data Status': string;
  'UF': string;
  'Localidade': string;
  'Tipo de Projeto': string;
  'Descricao': string;
  'Status da DC (Atual)': string;
  'Plan. Estruturante': string;
  'Mês Input'?: string;
  'R$ Produção BI.'?: string | number;
}

export interface RegistroBloco2 {
  'Status Informe (Campo)': string;
  'Resp.Medição': string;
  'Pendência (Implantação)': string;
  'Pendência (Celula Sap)': string;
  'Pendência (Projetos)': string;
  'Data Previsão Entrega (Implantação)': string;
  'Data Previsão Entrega (Celula SAP)': string;
  'Data Previsão Entrega (Projeto)': string;
  'Data Previsão Entrega (Asbuilt)': string;
  'Data Previsão Entrega (Medição)': string;
  'Responsavel': string;
  'Data Tratativa': string;
  'OBS (Medição)': string;
}

export interface Registro extends RegistroBloco1, RegistroBloco2 {
  _id?: string;
  _updatedAt?: string;
  _updatedBy?: string;
}

export interface ImportMetadata {
  dataHora: string;
  dataHoraFormatada: string;
  totalRegistros: number;
  tipo?: 'padrao' | 'massiva';
  usuario?: string;
  novas?: number;
  atualizadas?: number;
  inalteradas?: number;
  removidas?: number;
  removedIds?: string[];
}

export type HistoricoOrigem = 'manual' | 'massiva';

export interface HistoricoEdicaoItem {
  id?: string;
  dc: string;
  userEmail?: string;
  userName?: string;
  usuario?: string;
  usuarioNome?: string;
  colunaEditada?: string;
  coluna?: string;
  valorAnterior: string;
  valorNovo: string;
  dataHora: string;
  timestamp?: number;
  origem?: HistoricoOrigem;
}

export type UserRole = 'ADM' | 'PADRAO';

export interface UserProfile {
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  status: 'active' | 'inactive';
  password?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type SegmentacaoKey =
  | 'STATUS DE OBRA'
  | 'IMPLANTAÇÃO'
  | 'CELULA SAP'
  | 'PROJETOS'
  | 'Resp.Medição (Sul)'
  | 'Resp.Medição'
  | 'RESP.';

export interface Segmentacao {
  id: SegmentacaoKey;
  nome: string;
  opcoes: string[];
}

export const BLOCO_1_KEYS: (keyof RegistroBloco1)[] = [
  'DC',
  'REG',
  'TIPO (Carteira)',
  'Tipo de DC',
  'DR',
  'Seq',
  'Dc Simulação',
  'Orçamento',
  'Status Med. Parcial',
  'Valor Parcial R$',
  'Status Med. Final',
  'Valor Final R$',
  'Pedido',
  'Valor Faturado',
  'Saldo',
  'Tempo',
  'AGING',
  'Data Status',
  'UF',
  'Localidade',
  'Tipo de Projeto',
  'Descricao',
  'Status da DC (Atual)',
  'Plan. Estruturante',
  'Mês Input',
  'R$ Produção BI.',
];

export const BLOCO_2_KEYS: (keyof RegistroBloco2)[] = [
  'Status Informe (Campo)',
  'Resp.Medição',
  'Pendência (Implantação)',
  'Pendência (Celula Sap)',
  'Pendência (Projetos)',
  'Data Previsão Entrega (Implantação)',
  'Data Previsão Entrega (Celula SAP)',
  'Data Previsão Entrega (Projeto)',
  'Data Previsão Entrega (Asbuilt)',
  'Data Previsão Entrega (Medição)',
  'Responsavel',
  'Data Tratativa',
  'OBS (Medição)',
];

export const ALL_COLUMNS = [...BLOCO_1_KEYS, ...BLOCO_2_KEYS];

export const BLOCO_2_SEGMENTATION_MAP: Record<string, SegmentacaoKey | 'date' | 'text'> = {
  'Status Informe (Campo)': 'STATUS DE OBRA',
  'Resp.Medição': 'Resp.Medição (Sul)',
  'Pendência (Implantação)': 'IMPLANTAÇÃO',
  'Pendência (Celula Sap)': 'CELULA SAP',
  'Pendência (Projetos)': 'PROJETOS',
  'Data Previsão Entrega (Implantação)': 'date',
  'Data Previsão Entrega (Celula SAP)': 'date',
  'Data Previsão Entrega (Projeto)': 'date',
  'Data Previsão Entrega (Asbuilt)': 'date',
  'Data Previsão Entrega (Medição)': 'date',
  'Responsavel': 'RESP.',
  'Data Tratativa': 'date',
  'OBS (Medição)': 'text',
};

/**
 * Colunas que possuem validação estrita contra a aba Segmentação na Importação Massiva.
 * Somente estas 6 colunas são validadas contra a Segmentação.
 */
export const COLUNAS_SEGMENTADAS_MASSIVA = [
  'Status Informe (Campo)',
  'Resp.Medição',
  'Pendência (Implantação)',
  'Pendência (Celula Sap)',
  'Pendência (Projetos)',
  'Responsavel',
] as const;

export type ColunaSegmentadaMassiva = (typeof COLUNAS_SEGMENTADAS_MASSIVA)[number];

export const MAPA_COLUNA_SEGMENTACAO_KEY: Record<ColunaSegmentadaMassiva, SegmentacaoKey[]> = {
  'Status Informe (Campo)': ['STATUS DE OBRA'],
  'Resp.Medição': ['Resp.Medição (Sul)', 'Resp.Medição'],
  'Pendência (Implantação)': ['IMPLANTAÇÃO'],
  'Pendência (Celula Sap)': ['CELULA SAP'],
  'Pendência (Projetos)': ['PROJETOS'],
  'Responsavel': ['RESP.'],
};

export interface SegmentacaoDivergencia {
  linha: number;
  coluna: string;
  valorInformado: string;
  mensagem: string;
  sugestao?: string | null;
}


export const DEFAULT_SEGMENTATIONS: Record<SegmentacaoKey, string[]> = {
  'STATUS DE OBRA': [
    'AVALIAR',
    'CANCELADA',
    'APENAS PROJETO',
    'NÃO INICIADO',
    'EM EXECUÇÃO',
    'PARALISADA',
    'CONCLUÍDO',
    'DC DE MATERIAL',
  ],
  'IMPLANTAÇÃO': [
    'OK',
    'N/A',
    'TODAS EVIDÊNCIAS',
    'FOTOS',
    'DIARIO',
    'TESTE',
    'PLANILHA DE POTÊNCIA',
    'FOTOS/PLANILHA DE POTÊNCIA',
    'FOTOS/DIARIO',
    'FOTOS/TESTE',
    'DIARIO/TESTE',
    'DIARIO/PLANILHA DE POTÊNCIA',
    'TESTE/PLANILHA DE POTÊNCIA',
    'VALIDAÇÃO APP DE OBRAS',
    'OK - CARTA DE OCORRENCIA',
    'AGUARD. DE ACORDO FECHAMENTO',
    'DOCUMENTAÇÃO',
    'IMPLANTAÇÃO - GESTECH',
  ],
  'CELULA SAP': [
    'OK',
    'N/A',
    'APORTE DE VERBA',
    'BAIXA DE CABO',
    'BAIXA PARCIAL',
    'EXCLUSÃO DE CABO',
    'LIMPEZA',
    'MATERIAL SEM ESTOQUE',
    'SEM BAIXA',
    'AG. RETORNO GESTECH',
    'TRATATIVA SAP HANNA',
    'VALIDAÇÃO CELULA CCM',
    'AJUSTE DE RESERVA',
    'BAIXA EM BOLSÃO',
    'MAT. NO DEPOSITO - NA BAIXA V.TAL',
  ],
  'PROJETOS': [
    'OK',
    'N/A',
    'TODAS EVIDÊNCIAS',
    'ASBUILT',
    'ICOF/ICAB',
    'CADASTRO GEOPLEX',
    'FALTA ANEXO (DOC)',
    'CADASTRO NETWIN',
    'NETWIN',
    'ORÇAMENTO',
    'PROJETO',
    'ORÇAMENTO/PROJETO',
    'ASBUILT/ICOF ICAB',
    'CONTR. COMPLEMENTAR',
  ],
  'Resp.Medição (Sul)': [
    'PATRICK',
    'SHEILA',
    'LEANDRO',
    'MARIANA',
    'VAGNER',
    'EVERTON',
    'ADRIELLI',
    'DOUGLAS',
    'BRUNO',
    'ERICA',
    'PETERSON',
    'WESLEY',
  ],
  'Resp.Medição': [
    'PATRICK',
    'SHEILA',
    'LEANDRO',
    'MARIANA',
    'VAGNER',
    'EVERTON',
    'ADRIELLI',
    'DOUGLAS',
    'BRUNO',
    'ERICA',
    'PETERSON',
    'WESLEY',
  ],
  'RESP.': [
    'IMPLANTAÇÃO',
    'IMPLANTAÇÃO - GESTECH',
    'PROJETO',
    'MEDIÇÃO',
    'CELULA SAP',
    'FINALIZADO',
    'ASBUILT',
    'GERENCIA',
    'PROJETO - V.TAL',
    'EST. DE EXECUÇÃO',
    'V.TAL - DOC ENTREGUE',
    'V.TAL - PENDENCIAS',
    'V.TAL - ACEITE DE SERV.',
    'V.TAL/CELULA SAP',
    'OPERAÇÃO/MANUT.',
    'MEDIÇÃO - BOLSÃO',
  ],
};

export const INITIAL_ADMIN_EMAIL = 'caio.lira@telemontrms.com.br';
export const ADMIN_EMAILS: string[] = [
  'caio.lira@telemontrms.com.br',
  'caioleonlira@gmail.com',
];

export function isSystemAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return ADMIN_EMAILS.some((adminEmail) => adminEmail.toLowerCase() === clean);
}

export function getRegistroCarteira(r: Partial<Registro> | any): string {
  if (!r) return '';
  return (
    r['TIPO (Carteira)'] ||
    r['TIPO (Cateira)'] ||
    r['TIPO (CARTEIRA)'] ||
    r['Tipo (Carteira)'] ||
    r['CARTEIRA'] ||
    r['Carteira'] ||
    ''
  ).trim();
}

export function getRegistroPlanEstruturante(r: Partial<Registro> | any): string {
  if (!r) return '';
  return (
    r['Plan. Estruturante'] ||
    r['Backlog/Input?'] ||
    r['Backlog/Input'] ||
    r['Plan Estruturante'] ||
    ''
  ).trim();
}

export function getRegistroTipoDC(r: Partial<Registro> | any): string {
  if (!r) return '';
  return (r['Tipo de DC'] || r['Tipo DC'] || '').trim();
}

export function getRegistroMesInput(r: Partial<Registro> | any): string {
  if (!r) return '';
  return (r['Mês Input'] || r['Mes Input'] || '').trim();
}

export function getRegistroProducaoBI(r: Partial<Registro> | any): string {
  if (!r) return '0,00';
  const val =
    r['R$ Produção BI.'] ??
    r['R$ Produção BI'] ??
    r['R$ Producao BI.'] ??
    r['R$ Producao BI'] ??
    r['Produção BI.'] ??
    r['Produção BI'] ??
    r['Producao BI'];
  if (val === undefined || val === null || val === '') return '0,00';
  return String(val).trim();
}

export function getRegistroRegional(r: Partial<Registro> | any): string {
  if (!r) return '';

  // 1. Direct field REG and known aliases
  const rawReg = (
    r.REG ??
    r.Regional ??
    r.REGIONAL ??
    r.Reg ??
    r.reg ??
    r.Regiao ??
    r.REGIAO ??
    r['REGIONAL / UF'] ??
    r['REGIONAL/UF'] ??
    r['REG/UF'] ??
    r['Regional UF'] ??
    ''
  )
    .toString()
    .trim()
    .toUpperCase();

  if (
    rawReg &&
    rawReg !== 'SEM REGIONAL' &&
    rawReg !== '-' &&
    rawReg !== '—' &&
    rawReg !== 'N/D' &&
    rawReg !== 'N/A' &&
    rawReg !== 'UNDEFINED' &&
    rawReg !== 'NULL'
  ) {
    if (rawReg === 'RSUL' || rawReg === 'SUL' || rawReg.includes('RSUL')) return 'RSUL';
    if (
      rawReg === 'RMG' ||
      rawReg === 'MG' ||
      rawReg.includes('RMG') ||
      rawReg === 'MINAS' ||
      rawReg === 'MINAS GERAIS'
    )
      return 'RMG';
    if (
      rawReg === 'RCO' ||
      rawReg === 'CO' ||
      rawReg.includes('RCO') ||
      rawReg === 'CENTRO OESTE' ||
      rawReg === 'CENTRO-OESTE'
    )
      return 'RCO';
    if (rawReg === 'RNE' || rawReg === 'NE' || rawReg.includes('RNE')) return 'RNE';
    if (rawReg.startsWith('R') && rawReg.length <= 5) return rawReg;
    return rawReg;
  }

  // 2. Check DR (Diretoria Regional)
  const rawDr = (
    r.DR ??
    r['Diretoria Regional'] ??
    r['DIR REGIONAL'] ??
    r['Diretoria'] ??
    ''
  )
    .toString()
    .trim()
    .toUpperCase();

  if (rawDr) {
    if (['RSUL', 'SUL', 'PR', 'SC', 'RS'].includes(rawDr) || rawDr.includes('SUL')) return 'RSUL';
    if (['RMG', 'MG', 'MINAS', 'MINAS GERAIS'].includes(rawDr) || rawDr.includes('MINAS')) return 'RMG';
    if (['RCO', 'CO', 'GO', 'DF', 'MT', 'MS', 'CENTRO OESTE', 'CENTRO-OESTE'].includes(rawDr) || rawDr.includes('CENTRO')) return 'RCO';
    if (['RNE', 'NE', 'BA', 'PE', 'CE'].includes(rawDr) || rawDr.includes('NORDESTE')) return 'RNE';
    if (rawDr.startsWith('R') && rawDr.length <= 5) return rawDr;
  }

  // 3. Check UF (Estado)
  const rawUf = (r.UF ?? '').toString().trim().toUpperCase();
  if (rawUf) {
    if (['PR', 'SC', 'RS'].includes(rawUf)) return 'RSUL';
    if (['MG'].includes(rawUf)) return 'RMG';
    if (['GO', 'DF', 'MT', 'MS', 'TO', 'RO', 'AC', 'PA', 'AM', 'AP', 'RR'].includes(rawUf)) return 'RCO';
    if (['BA', 'PE', 'CE', 'RN', 'PB', 'AL', 'SE', 'PI', 'MA'].includes(rawUf)) return 'RNE';
    if (['RJ', 'ES'].includes(rawUf)) return 'RJ/ES';
    if (['SP'].includes(rawUf)) return 'SP';
  }

  // 4. Check Localidade / Município / Descrição
  const loc = (r.Localidade ?? r.Descricao ?? '').toString().toUpperCase();
  if (loc) {
    if (
      loc.includes('BELO HORIZONTE') ||
      loc.includes('CONTAGEM') ||
      loc.includes('UBERLANDIA') ||
      loc.includes('JUIZ DE FORA') ||
      loc.includes('BETIM') ||
      loc.includes('MONTES CLAROS') ||
      loc.includes('UBERABA')
    ) {
      return 'RMG';
    }
    if (
      loc.includes('CURITIBA') ||
      loc.includes('LONDRINA') ||
      loc.includes('MARINGA') ||
      loc.includes('PORTO ALEGRE') ||
      loc.includes('FLORIANOPOLIS') ||
      loc.includes('JOINVILLE') ||
      loc.includes('CAXIAS DO SUL') ||
      loc.includes('BLUMENAU') ||
      loc.includes('CASCAVEL') ||
      loc.includes('FOZ DO IGUACU')
    ) {
      return 'RSUL';
    }
    if (
      loc.includes('GOIANIA') ||
      loc.includes('BRASILIA') ||
      loc.includes('CUIABA') ||
      loc.includes('CAMPO GRANDE') ||
      loc.includes('ANAPOLIS') ||
      loc.includes('PALMAS') ||
      loc.includes('PORTO VELHO') ||
      loc.includes('RIO BRANCO')
    ) {
      return 'RCO';
    }
  }

  // 5. Check DC identifier or simulation prefix
  const dcStr = `${r.DC || ''} ${r['Dc Simulação'] || ''}`.toUpperCase();
  if (dcStr) {
    if (dcStr.includes('PR') || dcStr.includes('RS') || dcStr.includes('SC') || dcStr.includes('SUL')) return 'RSUL';
    if (dcStr.includes('MG') || dcStr.includes('MINAS')) return 'RMG';
    if (dcStr.includes('GO') || dcStr.includes('DF') || dcStr.includes('MT') || dcStr.includes('MS') || dcStr.includes('RCO')) return 'RCO';
  }

  return '';
}

/**
 * Normaliza o valor do campo Responsável.
 * Valores vazios, nulos, traços, "Não Atribuído", "SEM RESPONSÁVEL", etc. são convertidos para "(EM BRANCO)".
 */
export function normalizeResponsavel(resp?: string | null): string {
  if (!resp) return '(EM BRANCO)';
  const trimmed = resp.trim();
  const upper = trimmed.toUpperCase();
  if (
    !trimmed ||
    trimmed === '-' ||
    trimmed === '—' ||
    upper === 'NÃO ATRIBUÍDO' ||
    upper === 'NAO ATRIBUIDO' ||
    upper === 'NÃO ATRIBUIDO' ||
    upper === 'NAO ATRIBUÍDO' ||
    upper === 'SEM RESPONSÁVEL' ||
    upper === 'SEM RESPONSAVEL' ||
    upper === 'N/D' ||
    upper === 'N/A' ||
    upper === '(EM BRANCO)' ||
    upper === 'EM BRANCO'
  ) {
    return '(EM BRANCO)';
  }
  return trimmed;
}

/**
 * Ordena responsáveis em ordem alfabética (pt-BR), mantendo "(EM BRANCO)" sempre na última posição.
 */
export function sortResponsaveis(a: string, b: string): number {
  const isBlankA = a === '(EM BRANCO)';
  const isBlankB = b === '(EM BRANCO)';
  if (isBlankA && !isBlankB) return 1;
  if (!isBlankA && isBlankB) return -1;
  return a.localeCompare(b, 'pt-BR');
}

export interface RegistrosFilterPayload {
  searchDC?: string;
  regional?: string[];
  uf?: string[];
  carteira?: string[];
  tipoDC?: string[];
  aging?: string[];
  statusAtual?: string[];
  statusInforme?: string[];
  responsavel?: string[];
  respMedicao?: string[];
  tipoProjeto?: string[];
  statusMedParcial?: string[];
  statusMedFinal?: string[];
  mesInput?: string[];
  backlogInput?: string[];
  onlyWithParcial?: boolean;
  onlyWithFinal?: boolean;
  onlyWithMedido?: boolean;
  onlyWithFaturado?: boolean;
  onlyWithSaldo?: boolean;
  sortBy?: string;
  sortDirection?: 'asc' | 'desc';
}

export type NavTabType =
  | 'dashboard'
  | 'registros'
  | 'registros_vivo'
  | 'importacao'
  | 'segmentacoes'
  | 'usuarios';

export interface RegistroVivoBloco1 {
  'REF': string;
  'Tipo': string;
  'REG': string;
  'UF': string;
  'Localidade': string;
  'ID': string;
  'Ano': string;
  'Pedido': string;
  'Desc.': string;
  'Status Draft': string;
  'Tipo de Projeto': string;
  'Contrato': string;
  'Data Status': string;
  'Faixa Status': string;
  'Status Medição Final': string;
  'Data Medição': string;
  'Faixa Medição': string;
  'OSP ORÇAMENTO': string | number;
  'OSP MEDIDO': string | number;
  'Faturado': string | number;
  'Produção Bi R$': string | number;
  'Mês Input': string;
}

export interface RegistroVivoBloco2 {
  'STATUS IMPL': string;
  'PENDENCIA': string;
  'RESPONSÁVEL PENDENCIA': string;
  'PRAZO DE MEDIÇÃO': string;
  'PRAZO PROJETO': string;
  'RESPONSÁVEL MEDIÇÃO': string;
  'OBS MEDIÇÃO': string;
  'DATA TRATATIVA': string;
  'ID NOVO/ANTIGO': string;
}

export interface RegistroVivo extends RegistroVivoBloco1, RegistroVivoBloco2 {
  _id?: string;
  _updatedAt?: string;
  _updatedBy?: string;
}

export const VIVO_BLOCO_1_KEYS: (keyof RegistroVivoBloco1)[] = [
  'REF',
  'Tipo',
  'REG',
  'UF',
  'Localidade',
  'ID',
  'Ano',
  'Pedido',
  'Desc.',
  'Status Draft',
  'Tipo de Projeto',
  'Contrato',
  'Data Status',
  'Faixa Status',
  'Status Medição Final',
  'Data Medição',
  'Faixa Medição',
  'OSP ORÇAMENTO',
  'OSP MEDIDO',
  'Faturado',
  'Produção Bi R$',
  'Mês Input',
];

export const VIVO_BLOCO_2_KEYS: (keyof RegistroVivoBloco2)[] = [
  'STATUS IMPL',
  'PENDENCIA',
  'RESPONSÁVEL PENDENCIA',
  'PRAZO DE MEDIÇÃO',
  'PRAZO PROJETO',
  'RESPONSÁVEL MEDIÇÃO',
  'OBS MEDIÇÃO',
  'DATA TRATATIVA',
  'ID NOVO/ANTIGO',
];

export const VIVO_ALL_COLUMNS = [...VIVO_BLOCO_1_KEYS, ...VIVO_BLOCO_2_KEYS];

export type SegmentacaoVivoKey =
  | 'STATUS IMPL'
  | 'PENDENCIA'
  | 'RESPONSÁVEL PENDENCIA'
  | 'RESPONSÁVEL MEDIÇÃO';

export const VIVO_SEGMENTATION_KEYS: SegmentacaoVivoKey[] = [
  'STATUS IMPL',
  'PENDENCIA',
  'RESPONSÁVEL PENDENCIA',
  'RESPONSÁVEL MEDIÇÃO',
];

export const COLUNAS_SEGMENTADAS_MASSIVA_VIVO = [
  'STATUS IMPL',
  'PENDENCIA',
  'RESPONSÁVEL PENDENCIA',
  'RESPONSÁVEL MEDIÇÃO',
] as const;

export type ColunaSegmentadaMassivaVivo = (typeof COLUNAS_SEGMENTADAS_MASSIVA_VIVO)[number];

export const MAPA_COLUNA_SEGMENTACAO_KEY_VIVO: Record<ColunaSegmentadaMassivaVivo, SegmentacaoVivoKey> = {
  'STATUS IMPL': 'STATUS IMPL',
  'PENDENCIA': 'PENDENCIA',
  'RESPONSÁVEL PENDENCIA': 'RESPONSÁVEL PENDENCIA',
  'RESPONSÁVEL MEDIÇÃO': 'RESPONSÁVEL MEDIÇÃO',
};

export const DEFAULT_VIVO_SEGMENTATIONS: Record<SegmentacaoVivoKey, string[]> = {
  'STATUS IMPL': [],
  'PENDENCIA': [],
  'RESPONSÁVEL PENDENCIA': [],
  'RESPONSÁVEL MEDIÇÃO': [],
};

export const VIVO_BLANK_LABEL = '(Em branco)';

export function isVivoBlank(val?: string | null): boolean {
  if (val === undefined || val === null) return true;
  const s = String(val).trim();
  return (
    !s ||
    s === '-' ||
    s === '—' ||
    s === '–' ||
    s === VIVO_BLANK_LABEL ||
    s.toUpperCase() === '(EM BRANCO)' ||
    s.toUpperCase() === 'EM BRANCO'
  );
}

export function getVivoDisplayOrBlank(val?: string | null): string {
  if (isVivoBlank(val)) return VIVO_BLANK_LABEL;
  return String(val).trim();
}

export const VIVO_HEAD_RESPONSAVEIS = [
  'AVALIAR',
  'MED. DRAFT APROV.',
  'MED. OK - AG. DRAFT APROV.',
  'MED. SEM DRAFT APROV.',
  'CÉLULA SAP',
  'IMPLANTAÇÃO',
  'PROJETO',
  'VIVO',
  'VIVO - ACEITE DRAFT',
  'VIVO - ENTREGUE',
  'ID CANCELADO',
] as const;

export const VIVO_TAIL_RESPONSAVEIS = [
  'FINANCEIRO',
  'FINALIZADO',
] as const;

function getVivoRespCanonicalKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.\-_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

const VIVO_HEAD_PRIORITY_MAP = new Map<string, number>(
  VIVO_HEAD_RESPONSAVEIS.map((item, idx) => [getVivoRespCanonicalKey(item), idx])
);

const VIVO_TAIL_PRIORITY_MAP = new Map<string, number>(
  VIVO_TAIL_RESPONSAVEIS.map((item, idx) => [getVivoRespCanonicalKey(item), idx])
);

export function sortVivoResponsaveis(a: string, b: string): number {
  const isBlankA = a === VIVO_BLANK_LABEL || isVivoBlank(a);
  const isBlankB = b === VIVO_BLANK_LABEL || isVivoBlank(b);
  if (isBlankA && isBlankB) return 0;
  if (isBlankA) return 1;
  if (isBlankB) return -1;

  const keyA = getVivoRespCanonicalKey(a);
  const keyB = getVivoRespCanonicalKey(b);

  const headIdxA = VIVO_HEAD_PRIORITY_MAP.get(keyA) ?? -1;
  const headIdxB = VIVO_HEAD_PRIORITY_MAP.get(keyB) ?? -1;

  const tailIdxA = VIVO_TAIL_PRIORITY_MAP.get(keyA) ?? -1;
  const tailIdxB = VIVO_TAIL_PRIORITY_MAP.get(keyB) ?? -1;

  const rankA = headIdxA !== -1 ? headIdxA : tailIdxA !== -1 ? 1000 + tailIdxA : 500;
  const rankB = headIdxB !== -1 ? headIdxB : tailIdxB !== -1 ? 1000 + tailIdxB : 500;

  if (rankA !== rankB) {
    return rankA - rankB;
  }

  if (headIdxA !== -1) return headIdxA - headIdxB;
  if (tailIdxA !== -1) return tailIdxA - tailIdxB;

  return a.localeCompare(b, 'pt-BR');
}

export interface RegistrosVivoFilterPayload {
  searchID?: string;
  ref?: string[];
  tipo?: string[];
  ano?: string[];
  mesInput?: string[];
  reg?: string[];
  regional?: string[];
  uf?: string[];
  statusDraft?: string[];
  statusMedFinal?: string[];
  statusImpl?: string[];
  respPendencia?: string[];
  respMedicao?: string[];
  sortBy?: string;
  sortDirection?: 'asc' | 'desc';
}

export function cleanVivoID(raw: any): string {
  if (raw === undefined || raw === null) return '';
  const str = String(raw)
    .replace(/[\u200B-\u200D\uFEFF\u00A0\r\n\t]/g, '')
    .trim();
  if (
    !str ||
    str === '-' ||
    str === '—' ||
    str === '–' ||
    str.toLowerCase() === 'null' ||
    str.toLowerCase() === 'undefined' ||
    str.toLowerCase() === 'n/a'
  ) {
    return '';
  }
  return str;
}

export function isValidVivoID(raw: any): boolean {
  return cleanVivoID(raw).length > 0;
}

export function getShortVivoHash(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c64e6d;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36).slice(0, 6);
}

export function getSafeVivoDocId(id: string, fallbackIdx?: number): string {
  const raw = String(id || '').trim();
  const cleaned = raw
    .replace(/[\/\\]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_\-\.]/g, '_');

  if (!cleaned || cleaned === '.' || cleaned === '..' || cleaned.startsWith('__')) {
    return `vivo_${fallbackIdx ?? Date.now()}_${getShortVivoHash(raw || String(fallbackIdx ?? ''))}`;
  }

  // Se o ID teve caracteres trocados por "_" ou outros caracteres não seguros,
  // acrescentar ao nome um sufixo curto fixo (hash) derivado do ID original.
  // IDs já seguros (cleaned === raw) mantêm o nome atual para não alterar documentos existentes.
  if (cleaned !== raw) {
    return `${cleaned}_${getShortVivoHash(raw)}`;
  }

  return cleaned;
}


