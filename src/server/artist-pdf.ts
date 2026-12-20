import { formatCents, formatCivilDate, todaySaoPaulo } from '@/domain/commercial';
import { formatRateUnits } from '@/domain/finance';

// PDF 1.4 determinístico sem dependências externas (adaptado de E5 prototype/src/artist-pdf.mjs).
// Escopo estrito: APENAS os dados do próprio Show fechado do Artista.
// INVARIANTE DE PRIVACIDADE: NUNCA inclui chaves Pix de terceiros, nem dados de outros artistas ou equipes.

const WIN_ANSI_EXTRA: Record<string, number> = {
  '\u2013': 150, // –
  '\u2014': 151, // —
  '\u2019': 146, // ’
  '\u201c': 147, // “
  '\u201d': 148, // ”
  '\u2026': 133, // …
  '\u20ac': 128, // €
};

function pdfLiteral(text: string): string {
  return (
    '(' +
    Array.from(String(text).normalize('NFC'), ch => {
      const code = WIN_ANSI_EXTRA[ch] ?? ch.codePointAt(0) ?? 32;
      if (code < 32 || code > 255) return ' ';
      if (code >= 127) return '\\' + code.toString(8).padStart(3, '0');
      return '()\\'.includes(ch) ? '\\' + ch : ch;
    }).join('') +
    ')'
  );
}

const RGB = {
  ink: '0.10 0.12 0.11',
  green: '0.02 0.32 0.21',
  muted: '0.28 0.33 0.30',
} as const;

export type ArtistStatementPdfInput = Readonly<{
  teamName?: string;
  ownsEconomics?: boolean;
  outgoingCents?: bigint;
  inboundCents?: bigint;
  custodyCents?: bigint;
  otherCostsCents?: bigint;
  closureId: string;
  showId: string;
  version: number;
  closedAtIso: string;
  artistName: string;
  showTitle: string;
  commercialDate: string | null;
  canceled?: boolean;
  refundedCents?: bigint;
  finesReceivedCents?: bigint;
  finesPaidCents?: bigint;
  coverageCents?: bigint;
  grossCents: bigint;
  baseFeeCents: bigint;
  logisticsBudgetCents: bigint | null;
  costCents: bigint;
  feeCents: bigint;
  commissionCents: bigint;
  teamFeeCents: bigint;
  resultCents: bigint;
  receivedCents: bigint;
  ownShareCents: bigint;
  ownShareUnits: bigint | null;
  receipts: readonly { date: string; amountCents: bigint }[];
  costs: readonly { name: string; amountCents: bigint }[];
  ownPayments: readonly { date: string; amountCents: bigint }[];
}>;

export function buildArtistStatementPdf(doc: ArtistStatementPdfInput): Buffer {
  const pages: string[][] = [];
  let y = 735;
  let page: string[] = [];

  const print = (text: string, x: number, baseline: number, size: number, bold: boolean, color: keyof typeof RGB) => {
    page.push(
      `BT /${bold ? 'B' : 'R'} ${size} Tf ${RGB[color]} rg 1 0 0 1 ${x} ${baseline} Tm ${pdfLiteral(text)} Tj ET`,
    );
  };

  function startPage() {
    page = [];
    pages.push(page);
    y = 735;
    page.push('0.02 0.32 0.21 rg 0 826 595 16 re f');
    print('nine.  SHOWS', 44, 782, 22, true, 'green');
    print('DEMONSTRATIVO DO ARTISTA', 315, 785, 11, true, 'muted');
    print('Ambiente sintético · demonstrativo individual', 44, 29, 9, false, 'muted');
  }

  function wrapParts(text: string, maxChars: number): string[] {
    const clean = String(text || '').trim();
    if (!clean) return [''];
    const re = new RegExp(`.{1,${Math.max(12, maxChars)}}(?:\\s|$)|.{1,${Math.max(12, maxChars)}}`, 'gu');
    return clean.match(re) ?? [clean];
  }

  function line(text: string, size = 11, bold = false, color: keyof typeof RGB = 'ink') {
    const parts = wrapParts(text, Math.floor(498 / size));
    for (const part of parts) {
      if (y < 65) startPage();
      print(part.trim(), 44, y, size, bold, color);
      y -= size + 6;
    }
  }

  function amountRow(caption: string, amountCents: bigint, bold = false) {
    const size = 11;
    const parts = wrapParts(caption, Math.floor(315 / size));
    if (parts.length < 8 && y - parts.length * 16 < 58) startPage();
    const value = formatCents(amountCents).replaceAll('\u00a0', ' ');
    const valueWidth =
      Array.from(value, c => (c === 'R' ? 0.722 : '., -'.includes(c) ? 0.278 : 0.556)).reduce((a, b) => a + b, 0) *
      size;
    parts.forEach((part, idx) => {
      if (y < 65) startPage();
      print(part.trim(), 44, y, size, bold, 'ink');
      if (idx === 0) print(value, Math.max(360, 550 - valueWidth), y, size, bold, 'ink');
      y -= 16;
    });
  }

  function section(title: string) {
    if (y < 115) startPage();
    else y -= 9;
    line(title, 13, true, 'green');
  }

  startPage();
  line(doc.artistName, 22, true);
  line(doc.showTitle, 16, true);
  line(
    `Apresentação em ${formatCivilDate(doc.commercialDate)} · Fechamento v${doc.version}${doc.canceled ? ' · CANCELADO' : ''}`,
  );
  line(`Emitido em ${formatCivilDate(todaySaoPaulo(new Date(doc.closedAtIso)))} · Show ${doc.showId}`, 9, false, 'muted');
  line(`Fechamento ${doc.closureId}`, 9, false, 'muted');
  if (doc.teamName) line(`Equipe responsável pelo demonstrativo · ${doc.teamName}`, 10, true);

  section('Recebimentos atribuídos ao Show');
  for (const r of doc.receipts) amountRow(formatCivilDate(r.date), r.amountCents);
  if (doc.refundedCents && doc.refundedCents > 0n) amountRow('Devoluções ao contratante', -doc.refundedCents);
  if (doc.finesReceivedCents && doc.finesReceivedCents > 0n) amountRow('Multa recebida', doc.finesReceivedCents);
  if (doc.finesPaidCents && doc.finesPaidCents > 0n) amountRow('Multa paga', -doc.finesPaidCents);
  amountRow('Total líquido atribuído', doc.receivedCents, true);

  if (doc.inboundCents) amountRow('Repasse recebido', doc.inboundCents);
  if (doc.outgoingCents) amountRow('Repasse enviado', -doc.outgoingCents);
  if (doc.custodyCents !== undefined) amountRow('Custódia após repasses, antes de pagamentos', doc.custodyCents);
  section('Apuração individual');
  if (doc.ownsEconomics === false) line('Preço de referência. Comissão e resultado apurados na equipe de origem.', 9);
  const summaryRows: Array<[string, bigint | null]> = [
    [doc.canceled ? 'Base líquida da resolução' : 'Preço do Show', doc.grossCents],
    ['Cachê original', doc.baseFeeCents],
    ['Verba logística acordada', doc.logisticsBudgetCents],
    ['Custos efetivos quitados', doc.costCents],
    ['Custos de outras equipes', doc.otherCostsCents || null],
    ['Fee Nine Shows', doc.feeCents],
    ['Comissão', doc.commissionCents],
    ['Taxa Nine Shows', doc.teamFeeCents > 0n ? doc.teamFeeCents : null],
    ['Resultado da carreira', doc.resultCents],
    ['Cobertura de déficit registrada', doc.coverageCents && doc.coverageCents > 0n ? doc.coverageCents : null],
  ];
  for (const [label, val] of summaryRows) {
    if (val !== null) amountRow(label, val, label === 'Resultado da carreira');
  }

  if (doc.costs.length > 0) {
    section('Custos do Show');
    for (const c of doc.costs) amountRow(c.name, c.amountCents);
  }

  section('Divisão da carreira e quitação');
  const shareSuffix = doc.ownShareUnits === null ? '' : ` (${formatRateUnits(doc.ownShareUnits)}%)`;
  amountRow(`Participação própria${shareSuffix}`, doc.ownShareCents, true);
  const otherShares = doc.resultCents > 0n ? doc.resultCents - doc.ownShareCents : 0n;
  amountRow('Outras participações', otherShares);
  for (const p of doc.ownPayments) amountRow(`Pagamento em ${formatCivilDate(p.date)}`, p.amountCents);
  const paidOwn = doc.ownPayments.reduce((acc, p) => acc + p.amountCents, 0n);
  const remainingOwn = doc.ownShareCents > paidOwn ? doc.ownShareCents - paidOwn : 0n;
  amountRow('Saldo individual a pagar', remainingOwn, true);

  // Rodapé Página X de Y em todas as páginas
  const totalPages = pages.length;
  pages.forEach((cmds, idx) => {
    cmds.push(
      `BT /R 9 Tf ${RGB.muted} rg 1 0 0 1 468 29 Tm ${pdfLiteral(`Página ${idx + 1} de ${totalPages}`)} Tj ET`,
    );
  });

  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  const kids: string[] = [];
  for (const cmds of pages) {
    const pageObjId = objects.length + 1;
    const stream = cmds.join('\n') + '\n';
    kids.push(`${pageObjId} 0 R`);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /R 3 0 R /B 4 0 R >> >> /Contents ${pageObjId + 1} 0 R >>`,
      `<< /Length ${Buffer.byteLength(stream, 'ascii')} >>\nstream\n${stream}endstream`,
    );
  }
  objects[1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.join(' ')}] >>`;

  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(Buffer.byteLength(body, 'ascii'));
    body += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(body, 'ascii');
  body +=
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(body, 'ascii');
}
