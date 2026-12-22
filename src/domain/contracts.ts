// Regras puras de Contratos R4 (D01-CON-01 V54–V59, blob 59b247b0ee05f290eaed5a0b55be1192871b5139).
// Sem persistência, sem assinatura automática e sem confirmação comercial por mera emissão.

export type ContractEventKind =
  | 'COMERCIAL'
  | 'PRIVADO'
  | 'FORMATURA'
  | 'FESTIVAL'
  | 'CORPORATIVO'
  | 'CASAMENTO';

export type ContractTopicKey =
  | 'OBJECT'
  | 'PRICE'
  | 'BUYER'
  | 'ARTIST'
  | 'TECH'
  | 'RIGHTS'
  | 'CANCEL'
  | 'FINAL'
  | 'RIDER'
  | 'HOSPITALITY_RIDER';

export type ContractClause = Readonly<{
  key: string;
  group: ContractTopicKey;
  title: string;
  body: string;
}>;

export const CONTRACT_TOPICS: ReadonlyArray<readonly [ContractTopicKey, string]> = [
  ['OBJECT', 'Objeto e apresentação'],
  ['PRICE', 'Preço e pagamento'],
  ['BUYER', 'Obrigações da contratante'],
  ['ARTIST', 'Obrigações da contratada'],
  ['TECH', 'Estrutura, logística e horários'],
  ['RIGHTS', 'Imagem, divulgação e exclusividade'],
  ['CANCEL', 'Cancelamento e remarcação'],
  ['FINAL', 'Disposições gerais'],
  ['RIDER', 'Anexo A · Rider técnico'],
  ['HOSPITALITY_RIDER', 'Anexo B · Rider de camarim'],
];

const TOPIC_INDEX = new Map<ContractTopicKey, number>(CONTRACT_TOPICS.map(([k], i) => [k, i]));

export function topicLabel(key: ContractTopicKey): string {
  return CONTRACT_TOPICS.find(([k]) => k === key)?.[1] ?? 'Disposições gerais';
}

export function topicOrder(key: ContractTopicKey): number {
  return TOPIC_INDEX.get(key) ?? 7;
}

export function normalizeClauseKey(text: string): string {
  return String(text ?? '')
    .trim()
    .toLocaleLowerCase('pt-BR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function makeClause(group: ContractTopicKey, title: string, body: string, key?: string): ContractClause {
  const cleanTitle = title.trim();
  const cleanBody = body.trim();
  return {
    group,
    title: cleanTitle,
    body: cleanBody,
    key: (key && key.trim()) || normalizeClauseKey(cleanTitle),
  };
}

export function sortClauses(items: readonly ContractClause[]): ContractClause[] {
  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => topicOrder(a.item.group) - topicOrder(b.item.group) || a.idx - b.idx)
    .map(x => x.item);
}

export function hasDuplicateClause(
  items: readonly ContractClause[],
  title: string,
  key?: string | null,
  skipIndex = -1,
): boolean {
  const normTitle = normalizeClauseKey(title);
  const normKey = key ? normalizeClauseKey(key) : '';
  return items.some((x, i) => {
    if (i === skipIndex) return false;
    return normalizeClauseKey(x.title) === normTitle || (Boolean(normKey) && normalizeClauseKey(x.key) === normKey);
  });
}

export function validateClauses(items: readonly ContractClause[]): string | null {
  if (!items.length) return 'Inclua ao menos uma condição no contrato.';
  if (items.length > 60) return 'Limite de 60 condições excedido.';
  for (let i = 0; i < items.length; i++) {
    const c = items[i];
    if (!TOPIC_INDEX.has(c.group)) return 'Assunto contratual inválido.';
    if (!c.title.trim() || c.title.trim().length > 160) return 'Informe o título de cada condição (até 160 caracteres).';
    if (!c.body.trim() || c.body.trim().length > 4000) return 'Informe o texto de cada condição (até 4000 caracteres).';
    if (hasDuplicateClause(items, c.title, c.key, i)) {
      return `Já existe uma condição com o título "${c.title.trim()}".`;
    }
  }
  return null;
}

// ============================================================================
// Base comum + 6 modelos contextuais + biblioteca de 21 cláusulas (Contratos R4)
// Textos sintéticos de ensaio; revisão jurídica brasileira pendente antes de uso real.
// ============================================================================

export const COMMON_CONTRACT_CLAUSES: readonly ContractClause[] = [
  makeClause(
    'OBJECT',
    'Objeto',
    'A CONTRATADA compromete-se a realizar a apresentação artística identificada no quadro deste instrumento, nas condições de data, local, horário e duração ali indicadas. Alterações desses dados dependem de acordo entre as partes.',
  ),
  makeClause(
    'PRICE',
    'Preço e pagamento',
    'A CONTRATANTE pagará à CONTRATADA o valor total indicado no quadro comercial, observados os valores e vencimentos discriminados no quadro de parcelas. Alterações das condições de pagamento deverão ser acordadas entre as partes e documentadas.',
  ),
  makeClause(
    'BUYER',
    'Condições para realização',
    'A CONTRATANTE compromete-se a disponibilizar o local e as condições de realização que assumir expressamente neste instrumento, bem como informar previamente à CONTRATADA restrições de acesso, programação ou funcionamento relevantes à apresentação.',
  ),
  makeClause(
    'ARTIST',
    'Realização da apresentação',
    'A CONTRATADA compromete-se a providenciar a apresentação do artista indicado, observando a duração contratada e as condições acordadas, e a comunicar à CONTRATANTE fatos que possam afetar sua realização.',
  ),
  makeClause(
    'TECH',
    'Organização técnica e logística',
    'As partes alinharão previamente a estrutura, os horários de montagem e as responsabilidades de logística aplicáveis, conforme as condições expressamente acordadas. Não se presume contratação de serviços adicionais não especificados.',
  ),
  makeClause(
    'CANCEL',
    'Cancelamento e remarcação',
    'A parte que solicitar cancelamento ou remarcação deverá comunicar a outra. A possibilidade de nova data dependerá de disponibilidade e acordo. As consequências econômicas observarão as condições expressamente pactuadas e a legislação aplicável, sem presunção de multa ou retenção.',
  ),
  makeClause(
    'FINAL',
    'Comunicações e alterações',
    'As partes utilizarão os canais de contato informados para comunicações relativas à apresentação. Alterações das condições contratuais deverão ser registradas de forma que permita identificar seu conteúdo e o aceite das partes.',
  ),
  makeClause(
    'FINAL',
    'Solução de divergências',
    'As partes buscarão solução consensual para divergências decorrentes deste instrumento, preservados os direitos e meios de solução previstos na legislação aplicável.',
  ),
];

export const CONTEXTUAL_CONTRACT_CLAUSES: Record<ContractEventKind, readonly ContractClause[]> = {
  COMERCIAL: [
    makeClause(
      'BUYER',
      'Operação do estabelecimento',
      'A organização do estabelecimento informará previamente as condições de funcionamento, acesso do público e restrições locais, providenciando as autorizações e medidas de segurança que lhe couberem para a realização do evento.',
    ),
    makeClause(
      'RIGHTS',
      'Divulgação do evento',
      'A divulgação da apresentação deverá respeitar os materiais e autorizações de uso de imagem e marca acordados com a CONTRATADA, sem sugerir participação ou patrocínio não contratado.',
    ),
  ],
  PRIVADO: [
    makeClause(
      'BUYER',
      'Responsável adulto',
      'A contratação é assumida pela pessoa adulta identificada como CONTRATANTE. A participação do aniversariante, familiares ou convidados não cria, por si só, obrigação de pagamento para essas pessoas.',
    ),
    makeClause(
      'OBJECT',
      'Programação da festa',
      'O horário da apresentação deverá ser compatibilizado com a programação da festa. Alterações e eventual extensão de duração dependem de alinhamento e disponibilidade.',
    ),
    makeClause(
      'RIGHTS',
      'Imagem e privacidade',
      'O registro e divulgação de imagens deverão respeitar as autorizações pertinentes e a privacidade dos participantes, especialmente quando envolverem crianças e adolescentes.',
    ),
  ],
  FORMATURA: [
    makeClause(
      'BUYER',
      'Responsável contratual',
      'A pessoa ou empresa identificada como CONTRATANTE declara atuar em nome próprio ou com poderes suficientes para a representação indicada. A participação em comissão de formatura não implica responsabilidade automática dos demais alunos ou membros.',
    ),
    makeClause(
      'TECH',
      'Programação do baile',
      'A organização informará a programação do baile, os horários de acesso e montagem e as necessidades de integração com outros fornecedores, respeitando a duração contratada da apresentação.',
    ),
  ],
  FESTIVAL: [
    makeClause(
      'TECH',
      'Programação do festival',
      'A organização coordenará a programação de artistas, a janela de montagem, a passagem de som quando pactuada e a circulação da equipe. Alterações da janela da apresentação serão alinhadas entre as partes, sem presumir disponibilidade irrestrita.',
    ),
    makeClause(
      'BUYER',
      'Produção compartilhada',
      'A CONTRATANTE identificará o responsável pela produção do evento e as condições de acesso e de infraestrutura que assumiu. Responsabilidades de outros artistas e fornecedores não são transferidas à CONTRATADA por mera participação no festival.',
    ),
  ],
  CORPORATIVO: [
    makeClause(
      'OBJECT',
      'Finalidade do evento corporativo',
      'A apresentação destina-se ao evento institucional identificado no quadro. Participações promocionais, gravações publicitárias ou outras ações distintas da apresentação somente integram o objeto se expressamente acordadas.',
    ),
    makeClause(
      'BUYER',
      'Credenciamento e acesso',
      'A organização informará previamente os procedimentos de credenciamento, acesso e segurança aplicáveis à equipe artística.',
    ),
    makeClause(
      'RIGHTS',
      'Uso institucional de imagem',
      'A utilização de imagem, voz ou gravação do artista para comunicação institucional ou publicitária dependerá da autorização e das condições específicas acordadas.',
    ),
  ],
  CASAMENTO: [
    makeClause(
      'OBJECT',
      'Programação da celebração',
      'A apresentação integra a programação da celebração identificada no quadro. A organização comunicará a sequência da cerimônia e recepção quando ela interferir nos horários contratados; alterações dependem de alinhamento e disponibilidade.',
    ),
    makeClause(
      'TECH',
      'Integração com fornecedores',
      'A CONTRATANTE indicará o contato responsável pela coordenação da celebração e informará as condições de montagem, acesso e interação com outros fornecedores, conforme as responsabilidades combinadas.',
    ),
    makeClause(
      'RIGHTS',
      'Imagem e privacidade',
      'A captação e divulgação de imagens da celebração observarão as autorizações e a privacidade dos participantes, sem conceder autorização publicitária implícita.',
    ),
  ],
};

export type DefaultTemplateSeed = Readonly<{
  slug: string;
  name: string;
  eventKind: ContractEventKind;
  hint: string;
  extras: readonly string[];
  clauses: readonly ContractClause[];
}>;

export const EVENT_KIND_META: Record<
  ContractEventKind,
  { slug: string; name: string; hint: string; extras: readonly string[] }
> = {
  COMERCIAL: {
    slug: 'padrao-show-comercial',
    name: 'Show comercial',
    hint: 'Casas de eventos, clubes e apresentações comerciais.',
    extras: ['Rider técnico', 'Passagem de som', 'Logística', 'Divulgação', 'Acesso ao palco', 'Atraso e horários'],
  },
  PRIVADO: {
    slug: 'padrao-festa-privada',
    name: 'Festa de 15 anos / aniversário',
    hint: 'Festas familiares e eventos particulares.',
    extras: ['Cronograma da festa', 'Imagem e privacidade', 'Responsável adulto', 'Remarcação', 'Acesso ao local', 'Duração adicional'],
  },
  FORMATURA: {
    slug: 'padrao-formatura',
    name: 'Formatura',
    hint: 'Baile, comissão ou empresa responsável pelo evento.',
    extras: ['Responsável contratual', 'Cronograma da festa', 'Passagem de som', 'Rider técnico', 'Atraso e horários', 'Remarcação'],
  },
  FESTIVAL: {
    slug: 'padrao-festival',
    name: 'Festival / evento coletivo',
    hint: 'Programação com apresentações e produção compartilhada.',
    extras: ['Passagem de som', 'Rider técnico', 'Logística', 'Acesso ao palco', 'Divulgação', 'Atraso e horários'],
  },
  CORPORATIVO: {
    slug: 'padrao-corporativo',
    name: 'Evento corporativo',
    hint: 'Confraternizações, convenções e eventos de marcas.',
    extras: ['Imagem e privacidade', 'Divulgação', 'Emissão fiscal', 'Acesso ao local', 'Cronograma da festa', 'Logística'],
  },
  CASAMENTO: {
    slug: 'padrao-casamento',
    name: 'Casamento / celebração',
    hint: 'Cerimônia, recepção e programação da festa.',
    extras: ['Cronograma da festa', 'Imagem e privacidade', 'Remarcação', 'Duração adicional', 'Acesso ao local', 'Rider técnico'],
  },
};

export const DEFAULT_CONTRACT_TEMPLATES: readonly DefaultTemplateSeed[] = (
  ['COMERCIAL', 'PRIVADO', 'FORMATURA', 'FESTIVAL', 'CORPORATIVO', 'CASAMENTO'] as const
).map(eventKind => {
  const meta = EVENT_KIND_META[eventKind];
  return {
    slug: meta.slug,
    name: meta.name,
    eventKind,
    hint: meta.hint,
    extras: meta.extras,
    clauses: sortClauses([...COMMON_CONTRACT_CLAUSES, ...CONTEXTUAL_CONTRACT_CLAUSES[eventKind]]),
  };
});

export type ContractLibraryItem = ContractClause & Readonly<{ category: string }>;

const RAW_LIBRARY: ReadonlyArray<readonly [string, string, ContractTopicKey, string]> = [
  [
    'Rider técnico',
    'Produção',
    'RIDER',
    'Requisitos técnicos específicos: descrever a estrutura efetivamente acordada ou identificar o rider anexado, sua versão e as adaptações aceitas pelas partes. Nenhum equipamento ou obrigação adicional é presumido neste ensaio.',
  ],
  [
    'Rider de camarim',
    'Produção',
    'HOSPITALITY_RIDER',
    'Requisitos de camarim e hospitalidade efetivamente acordados entre as partes. Nenhum item adicional é presumido além do descrito expressamente neste anexo.',
  ],
  [
    'Passagem de som',
    'Produção',
    'TECH',
    'A passagem de som, quando acordada, será realizada no horário combinado com a produção do evento, respeitadas as condições técnicas da apresentação.',
  ],
  [
    'Logística',
    'Produção',
    'TECH',
    'Transporte, hospedagem e alimentação serão de responsabilidade da parte indicada no acordo comercial. Detalhes e exceções devem constar neste documento quando aplicáveis.',
  ],
  [
    'Acesso ao palco',
    'Produção',
    'TECH',
    'As condições de acesso, montagem e circulação da equipe serão alinhadas com a produção do evento antes da apresentação.',
  ],
  [
    'Acesso ao local',
    'Produção',
    'TECH',
    'O acesso da equipe ao local será combinado previamente com o responsável pelo evento, considerando montagem, deslocamento e programação.',
  ],
  [
    'Cronograma da festa',
    'Apresentação',
    'TECH',
    'A apresentação seguirá o horário e a duração do quadro do show. Ajustes na programação da cerimônia ou festa serão alinhados entre as partes.',
  ],
  [
    'Atraso e horários',
    'Apresentação',
    'TECH',
    'Eventuais alterações de horário ou atrasos deverão ser comunicados à outra parte para avaliação e alinhamento das condições da apresentação.',
  ],
  [
    'Duração adicional',
    'Apresentação',
    'TECH',
    'A duração contratada é a indicada no quadro da apresentação. Qualquer extensão dependerá de disponibilidade e de condições acordadas entre as partes.',
  ],
  [
    'Exclusividade',
    'Apresentação',
    'RIGHTS',
    'Se houver exclusividade, o período, a área de abrangência e as condições efetivamente negociadas deverão ser especificados neste documento.',
  ],
  [
    'Divulgação',
    'Imagem',
    'RIGHTS',
    'A divulgação do evento utilizará materiais e informações previamente alinhados entre as partes, respeitando a autorização de uso da imagem e da marca.',
  ],
  [
    'Uso de imagem',
    'Imagem',
    'RIGHTS',
    'O uso de imagem, voz e gravações será limitado às finalidades e condições expressamente autorizadas pelas partes.',
  ],
  [
    'Imagem e privacidade',
    'Imagem',
    'RIGHTS',
    'O registro e a divulgação de imagens observarão as autorizações pertinentes e a privacidade dos participantes, inclusive crianças e adolescentes.',
  ],
  [
    'Gravação e transmissão',
    'Imagem',
    'RIGHTS',
    'A gravação, transmissão ou exploração da apresentação dependerá das autorizações e condições específicas acordadas entre as partes.',
  ],
  [
    'Responsável adulto',
    'Contratante',
    'BUYER',
    'O contratante indicado neste documento será a pessoa adulta responsável pela contratação. A identificação de outros participantes não cria obrigação de pagamento por si só.',
  ],
  [
    'Responsável contratual',
    'Contratante',
    'BUYER',
    'A pessoa ou empresa indicada como contratante deverá possuir os poderes necessários para assumir as obrigações acordadas. A participação em uma comissão não implica responsabilidade automática dos demais integrantes.',
  ],
  [
    'Emissão fiscal',
    'Pagamento',
    'PRICE',
    'Os dados necessários à emissão dos documentos fiscais serão confirmados com a parte responsável, conforme a operação efetivamente realizada.',
  ],
  [
    'Condições de pagamento adicionais',
    'Pagamento',
    'PRICE',
    'Condições adicionais de pagamento, quando negociadas, deverão corresponder ao acordo comercial e ser conferidas antes da assinatura.',
  ],
  [
    'Remarcação',
    'Imprevistos',
    'CANCEL',
    'Uma eventual remarcação será avaliada pelas partes considerando disponibilidade, condições negociadas e regras aplicáveis ao caso.',
  ],
  [
    'Imprevistos e força maior',
    'Imprevistos',
    'CANCEL',
    'Na ocorrência de fato que impeça a realização da apresentação, as partes deverão comunicar a situação e avaliar as medidas cabíveis conforme o acordo e a legislação aplicável.',
  ],
  [
    'Cancelamento específico',
    'Imprevistos',
    'CANCEL',
    'Os critérios de cancelamento, devolução e eventual retenção deverão corresponder ao que foi efetivamente negociado e à legislação aplicável.',
  ],
  [
    'Segurança e estrutura do evento',
    'Produção',
    'TECH',
    'As condições de segurança e estrutura necessárias à realização da apresentação serão alinhadas com a organização do evento conforme as responsabilidades acordadas.',
  ],
];

export const CONTRACT_CLAUSE_LIBRARY: readonly ContractLibraryItem[] = RAW_LIBRARY.map(
  ([title, category, group, body]) => ({
    ...makeClause(group, title, body),
    category,
  }),
);

export function contractReviewItems(snapshot: CommercialContractSnapshot, source?: {
  partialAddress: boolean; missingDocumentCountry: boolean;
}): string[] {
  const items: string[] = [];
  if (!snapshot.client.documentNumber) items.push('Documento do contratante, se aplicável');
  else {
    if (!snapshot.client.documentType) items.push('Tipo do documento do contratante, se aplicável');
    if (source?.missingDocumentCountry) items.push('País de emissão do documento, se aplicável');
  }
  if (!snapshot.client.address) items.push('Endereço do contratante, se aplicável');
  else if (source?.partialAddress) items.push('Endereço parcial do contratante. Confira logradouro e cidade, se aplicáveis.');
  if (snapshot.totalCents === null) items.push('Valor do acordo');
  if (!snapshot.terms && !snapshot.installments.length) items.push('Condições de pagamento');
  for (const installment of snapshot.installments) {
    if (!installment.dueDate) items.push(`Vencimento da parcela ${installment.position}`);
  }
  for (const show of snapshot.shows) {
    const missing = [
      !show.commercialDate && 'data', !show.clockTime && 'horário',
      (!show.venueLabel || show.venueLabel === 'Local a definir') && 'local',
      snapshot.priceMode === 'INDIVIDUAL' && show.valueCents === null && 'valor',
    ].filter(Boolean);
    if (missing.length) items.push(`${show.artistName} · ${show.title} — ${missing.join(', ')}`);
  }
  return items;
}

export type CommercialContractSnapshot = Readonly<{
  companyName: string;
  issuer?: {
    legalName: string | null;
    tradeName: string | null;
    documentLabel: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
  };
  dealId: string;
  priceMode: 'PACKAGE' | 'INDIVIDUAL';
  totalCents: string | null;
  terms: string | null;
  client: {
    id: string;
    name: string;
    documentType: string | null;
    documentNumber: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
  };
  shows: ReadonlyArray<{
    id: string;
    artistName: string;
    title: string;
    commercialDate: string | null;
    clockTime: string | null;
    overnight: boolean;
    effectiveDate: string | null;
    durationMinutes: number | null;
    venueLabel: string;
    valueCents: string | null;
    riderTitle: string | null;
    riderText: string | null;
    hospitalityRiderTitle?: string | null;
    hospitalityRiderText?: string | null;
    exclusivitySummary: string | null;
    soundcheckSummary: string | null;
    rehearsalSummary: string | null;
  }>;
  installments: ReadonlyArray<{
    position: number;
    amountCents: string | null;
    percentUnits: string | null;
    dueDate: string | null;
  }>;
}>;

// Constrói os grupos semânticos numerados e Anexos independentes (A: Rider técnico, B: Rider de camarim).
export function buildContractDocumentSections(clauses: readonly ContractClause[]) {
  const sorted = sortClauses(clauses);
  const regularTopics = CONTRACT_TOPICS.filter(
    ([k]) => k !== 'RIDER' && k !== 'HOSPITALITY_RIDER' && (sorted.some(c => c.group === k) || k === 'OBJECT' || k === 'PRICE'),
  );
  const riderClauses = sorted.filter(c => c.group === 'RIDER');
  const hospitalityClauses = sorted.filter(c => c.group === 'HOSPITALITY_RIDER');
  const hasRider = riderClauses.length > 0;
  const hasHospitality = hospitalityClauses.length > 0;
  const sections = regularTopics.map(([key, title], idx) => ({
    number: idx + 1,
    key,
    title,
    clauses: sorted
      .filter(c => c.group === key)
      .map((clause, j) => ({
        number: `${idx + 1}.${j + 1}`,
        ...clause,
      })),
    referencesRiderAnnex: key === 'TECH' && hasRider,
    referencesHospitalityAnnex: key === 'TECH' && hasHospitality,
  }));
  const annex = hasRider
    ? {
        title: 'Anexo A · Rider técnico',
        clauses: riderClauses.map((clause, j) => ({
          number: `A.${j + 1}`,
          ...clause,
        })),
      }
    : null;
  const hospitalityAnnex = hasHospitality
    ? {
        title: 'Anexo B · Rider de camarim',
        clauses: hospitalityClauses.map((clause, j) => ({
          number: `B.${j + 1}`,
          ...clause,
        })),
      }
    : null;
  return { sections, annex, hospitalityAnnex };
}

// Reaproveita riders (técnico e camarim independentes) / exclusividade / passagem de som sem inventar obrigações.
export function enrichClausesWithShowConditions(
  baseClauses: readonly ContractClause[],
  shows: CommercialContractSnapshot['shows'],
): ContractClause[] {
  const result = [...baseClauses];
  const riders = shows
    .filter(s => s.riderTitle || s.riderText)
    .map(s => `${s.artistName} — ${s.riderTitle ?? 'Rider técnico'}${s.riderText ? `\n${s.riderText}` : ''}`);
  if (riders.length > 0 && !result.some(c => c.group === 'RIDER')) {
    result.push(
      makeClause(
        'RIDER',
        'Rider técnico',
        riders.join('\n\n'),
        normalizeClauseKey('Rider técnico'),
      ),
    );
  }
  const hospitalityRiders = shows
    .filter(s => s.hospitalityRiderTitle || s.hospitalityRiderText)
    .map(s => `${s.artistName} — ${s.hospitalityRiderTitle ?? 'Rider de camarim'}${s.hospitalityRiderText ? `\n${s.hospitalityRiderText}` : ''}`);
  if (hospitalityRiders.length > 0 && !result.some(c => c.group === 'HOSPITALITY_RIDER')) {
    result.push(
      makeClause(
        'HOSPITALITY_RIDER',
        'Rider de camarim',
        hospitalityRiders.join('\n\n'),
        normalizeClauseKey('Rider de camarim'),
      ),
    );
  }
  const exclusivities = shows
    .filter(s => s.exclusivitySummary)
    .map(s => `${s.artistName}: ${s.exclusivitySummary}`);
  if (exclusivities.length > 0 && !hasDuplicateClause(result, 'Exclusividade', 'exclusividade')) {
    result.push(
      makeClause(
        'RIGHTS',
        'Exclusividade',
        `Condições de exclusividade registradas na negociação: ${exclusivities.join('; ')}.`,
        normalizeClauseKey('Exclusividade'),
      ),
    );
  }
  const soundchecks = shows
    .filter(s => s.soundcheckSummary)
    .map(s => `${s.artistName}: ${s.soundcheckSummary}`);
  if (soundchecks.length > 0 && !hasDuplicateClause(result, 'Passagem de som', 'passagem de som')) {
    result.push(
      makeClause(
        'TECH',
        'Passagem de som',
        `Passagem de som registrada na negociação: ${soundchecks.join('; ')}.`,
        normalizeClauseKey('Passagem de som'),
      ),
    );
  }
  return sortClauses(result);
}

// Sugestão contextual leve pelo título do evento (sem presumir obrigação jurídica).
export function suggestEventKind(shows: readonly { title: string }[]): ContractEventKind {
  const text = normalizeClauseKey(shows.map(s => s.title).join(' '));
  if (shows.length > 1 || text.includes('festival') || text.includes('circuito')) return 'FESTIVAL';
  if (text.includes('casamento') || text.includes('bodas')) return 'CASAMENTO';
  if (text.includes('formatura') || text.includes('baile')) return 'FORMATURA';
  if (text.includes('corporat') || text.includes('convencao') || text.includes('empresa')) return 'CORPORATIVO';
  if (text.includes('15 anos') || text.includes('aniversario') || text.includes('debutante')) return 'PRIVADO';
  return 'COMERCIAL';
}
