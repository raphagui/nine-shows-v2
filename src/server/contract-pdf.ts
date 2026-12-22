import { formatCents, formatCivilDate, todaySaoPaulo } from '@/domain/commercial';

function formatDurationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return `${h}h${String(m).padStart(2, '0')}`;
  if (h) return `${h}h`;
  return `${m} min`;
}
import {
  buildContractDocumentSections,
  type CommercialContractSnapshot,
  type ContractClause,
} from '@/domain/contracts';

// Gerador PDF 1.4 determinístico sem dependências externas (padrão E5 artist-pdf.mjs).
// Usa Helvetica + WinAnsiEncoding com escapes octais ASCII para preservar acentos em pt-BR
// e manter offsets exatos em bytes na tabela xref.

const WIN_ANSI_MAP: Record<string, number> = {
  '€': 128,
  '‚': 130,
  '„': 132,
  '…': 133,
  '†': 134,
  '‡': 135,
  '‰': 137,
  '‹': 139,
  '‘': 145,
  '’': 146,
  '“': 147,
  '”': 148,
  '•': 149,
  '–': 150,
  '—': 151,
  '™': 153,
  '›': 155,
  '·': 183,
};

function pdfLiteral(text: string): string {
  const normalized = String(text ?? '').normalize('NFC');
  let out = '(';
  for (const ch of normalized) {
    const code = WIN_ANSI_MAP[ch] ?? ch.codePointAt(0) ?? 32;
    if (code < 32 || code > 255) {
      out += ' ';
    } else if (code >= 127) {
      out += '\\' + code.toString(8).padStart(3, '0');
    } else if (ch === '(' || ch === ')' || ch === '\\') {
      out += '\\' + ch;
    } else {
      out += ch;
    }
  }
  return out + ')';
}

const RGB = {
  ink: '0.09 0.12 0.10',
  green: '0.02 0.32 0.21',
  muted: '0.32 0.37 0.34',
  amberText: '0.48 0.28 0.02',
  amberBg: '0.99 0.96 0.89',
  amberBorder: '0.86 0.68 0.28',
  panelBg: '0.96 0.97 0.96',
  line: '0.82 0.85 0.83',
} as const;

type ColorKey = keyof typeof RGB;

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN_L = 44;
const MARGIN_R = 44;
const CONTENT_W = PAGE_W - MARGIN_L - MARGIN_R; // 507 pt

const WATERMARK_TEXT =
  'MINUTA SINTÉTICA DE ENSAIO · SEM VALIDADE CONTRATUAL · REVISÃO JURÍDICA PENDENTE';

function wrapParagraph(text: string, maxChars: number): string[] {
  const paragraphs = String(text ?? '').split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (!current) {
        if (word.length <= maxChars) {
          current = word;
        } else {
          for (let i = 0; i < word.length; i += maxChars) {
            const chunk = word.slice(i, i + maxChars);
            if (i + maxChars < word.length) lines.push(chunk);
            else current = chunk;
          }
        }
      } else if (current.length + 1 + word.length <= maxChars) {
        current += ' ' + word;
      } else {
        lines.push(current);
        if (word.length <= maxChars) {
          current = word;
        } else {
          current = '';
          for (let i = 0; i < word.length; i += maxChars) {
            const chunk = word.slice(i, i + maxChars);
            if (i + maxChars < word.length) lines.push(chunk);
            else current = chunk;
          }
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines.length ? lines : [''];
}

function moneyLabel(centsStr: string | null): string {
  if (!centsStr) return 'A combinar';
  return formatCents(BigInt(centsStr)).replace(/\u00a0/g, ' ');
}

function percentLabel(unitsStr: string | null): string {
  if (!unitsStr) return '';
  const n = Number(unitsStr) / 10000;
  return `${n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
}

export type ContractPdfMeta = Readonly<{
  versionNumber: number;
  templateName: string | null;
  templateVersionNumber: number | null;
  issuedAtIso: string;
}>;

export function buildContractPdf(
  snapshot: CommercialContractSnapshot,
  clauses: readonly ContractClause[],
  meta: ContractPdfMeta,
): Buffer {
  const pages: string[][] = [];
  let page: string[] = [];
  let y = 730;

  const cmdText = (
    target: string[],
    text: string,
    x: number,
    baseline: number,
    size: number,
    bold: boolean,
    color: ColorKey,
  ) => {
    target.push(
      `BT /${bold ? 'B' : 'R'} ${size} Tf ${RGB[color]} rg 1 0 0 1 ${x} ${baseline} Tm ${pdfLiteral(text)} Tj ET`,
    );
  };

  const drawRect = (
    target: string[],
    x: number,
    bottomY: number,
    w: number,
    h: number,
    fill: ColorKey,
    stroke?: ColorKey,
  ) => {
    target.push(`${RGB[fill]} rg ${x} ${bottomY} ${w} ${h} re f`);
    if (stroke) {
      target.push(`0.6 w ${RGB[stroke]} RG ${x} ${bottomY} ${w} ${h} re S`);
    }
  };

  const drawLine = (target: string[], x1: number, y1: number, x2: number, y2: number, color: ColorKey = 'line') => {
    target.push(`0.6 w ${RGB[color]} RG ${x1} ${y1} m ${x2} ${y2} l S`);
  };

  const startPage = (subtitle = 'MINUTA CONTRATUAL DE APRESENTAÇÃO ARTÍSTICA') => {
    page = [];
    pages.push(page);
    // Faixa superior Nine
    page.push(`${RGB.green} rg 0 ${PAGE_H - 14} ${PAGE_W} 14 re f`);
    cmdText(page, 'nine. SHOWS', MARGIN_L, PAGE_H - 42, 18, true, 'green');
    cmdText(page, `${subtitle} · v${meta.versionNumber}`, MARGIN_L + 135, PAGE_H - 39, 9.5, true, 'muted');
    // Tarja obrigatória de minuta sintética de ensaio
    drawRect(page, MARGIN_L, PAGE_H - 72, CONTENT_W, 20, 'amberBg', 'amberBorder');
    cmdText(page, WATERMARK_TEXT, MARGIN_L + 10, PAGE_H - 65, 8, true, 'amberText');
    y = PAGE_H - 96;
  };

  const ensureSpace = (needed: number, subtitle?: string) => {
    if (y - needed < 66) startPage(subtitle);
  };

  const writeText = (
    text: string,
    opts: { size?: number; bold?: boolean; color?: ColorKey; x?: number; maxWidth?: number; gap?: number } = {},
  ) => {
    const size = opts.size ?? 9.5;
    const bold = opts.bold ?? false;
    const color = opts.color ?? 'ink';
    const x = opts.x ?? MARGIN_L;
    const maxWidth = opts.maxWidth ?? CONTENT_W - (x - MARGIN_L);
    const charWidth = size * (bold ? 0.56 : 0.52);
    const maxChars = Math.max(18, Math.floor(maxWidth / charWidth));
    const lines = wrapParagraph(text, maxChars);
    const lineHeight = size + 4;
    for (const line of lines) {
      ensureSpace(lineHeight);
      if (line) cmdText(page, line, x, y, size, bold, color);
      y -= lineHeight;
    }
    if (opts.gap) y -= opts.gap;
  };

  const writeHeading = (title: string) => {
    ensureSpace(36);
    y -= 6;
    drawLine(page, MARGIN_L, y + 11, MARGIN_L + CONTENT_W, y + 11, 'line');
    cmdText(page, title, MARGIN_L, y - 3, 11, true, 'green');
    y -= 20;
  };

  startPage();

  // Título e metadados do documento
  const primaryTitle =
    snapshot.shows.length > 1
      ? `Pacote de ${snapshot.shows.length} apresentações · ${snapshot.shows[0]?.title ?? 'Acordo comercial'}`
      : snapshot.shows[0]?.title ?? 'Apresentação artística';
  writeText('INSTRUMENTO PARTICULAR DE PRESTAÇÃO DE SERVIÇOS ARTÍSTICOS', {
    size: 13,
    bold: true,
    color: 'ink',
    gap: 2,
  });
  writeText(primaryTitle, { size: 10.5, bold: true, color: 'green', gap: 2 });
  const tplLine = meta.templateName
    ? `Modelo base: ${meta.templateName}${meta.templateVersionNumber ? ` (v${meta.templateVersionNumber})` : ''} · `
    : '';
  writeText(
    `${tplLine}Versão emitida: v${meta.versionNumber} · Emitido em ${formatCivilDate(todaySaoPaulo(new Date(meta.issuedAtIso)))} · Acordo ${snapshot.dealId.slice(0, 8)}`,
    { size: 8.5, color: 'muted', gap: 10 },
  );

  // Quadro de partes
  writeHeading('IDENTIFICAÇÃO DAS PARTES');
  const clientDoc = [snapshot.client.documentType, snapshot.client.documentNumber].filter(Boolean).join(' ');
  const clientContact = [snapshot.client.phone, snapshot.client.email].filter(Boolean).join(' · ');
  const issuerPrimary = snapshot.issuer?.legalName || snapshot.companyName;
  const issuerExtras = [
    snapshot.issuer?.tradeName && snapshot.issuer.tradeName !== issuerPrimary ? `Nome fantasia: ${snapshot.issuer.tradeName}` : null,
    snapshot.issuer?.documentLabel,
    snapshot.issuer?.phone,
    snapshot.issuer?.email,
  ].filter(Boolean).join(' · ');
  writeText(
    `CONTRATADA: ${issuerPrimary}${issuerExtras ? ` · ${issuerExtras}` : ''} (representação comercial da apresentação artística).`,
    { gap: snapshot.issuer?.address ? 2 : 4 },
  );
  if (snapshot.issuer?.address) {
    writeText(`Endereço da contratada: ${snapshot.issuer.address}`, { size: 8.8, color: 'muted', gap: 4 });
  }
  writeText(
    `CONTRATANTE: ${snapshot.client.name}${clientDoc ? ` · ${clientDoc}` : ''}${clientContact ? ` · ${clientContact}` : ''}`,
    { gap: 2 },
  );
  if (snapshot.client.address) {
    writeText(`Endereço da contratante: ${snapshot.client.address}`, { size: 9, color: 'muted', gap: 6 });
  } else {
    y -= 4;
  }

  // Quadro das apresentações
  writeHeading(snapshot.shows.length > 1 ? 'QUADRO DAS APRESENTAÇÕES' : 'QUADRO DA APRESENTAÇÃO');
  for (const [idx, s] of snapshot.shows.entries()) {
    ensureSpace(58);
    const boxTop = y + 8;
    const datePart = s.commercialDate ? formatCivilDate(s.commercialDate) : 'Data a definir';
    const timePart = s.clockTime
      ? `${s.clockTime}${s.overnight ? ` (madrugada D+1 · ${formatCivilDate(s.effectiveDate)})` : ''}`
      : 'Horário a definir';
    const durPart = s.durationMinutes ? formatDurationLabel(s.durationMinutes) : 'Duração a definir';
    const valPart = snapshot.priceMode === 'INDIVIDUAL' || snapshot.shows.length === 1 ? moneyLabel(s.valueCents) : 'Incluso no pacote';

    drawRect(page, MARGIN_L, boxTop - 48, CONTENT_W, 48, 'panelBg', 'line');
    cmdText(
      page,
      `${snapshot.shows.length > 1 ? `${idx + 1}. ` : ''}${s.artistName} — ${s.title}`,
      MARGIN_L + 10,
      boxTop - 15,
      10,
      true,
      'ink',
    );
    cmdText(
      page,
      `Data e horário: ${datePart} · ${timePart} · ${durPart}`,
      MARGIN_L + 10,
      boxTop - 29,
      8.8,
      false,
      'ink',
    );
    cmdText(
      page,
      `Local: ${s.venueLabel || 'Local a definir'} · Valor: ${valPart}`,
      MARGIN_L + 10,
      boxTop - 42,
      8.8,
      false,
      'muted',
    );
    y = boxTop - 56;
  }

  // Quadro comercial e parcelas
  writeHeading('QUADRO COMERCIAL E PARCELAMENTO');
  writeText(
    `Valor total acordado: ${moneyLabel(snapshot.totalCents)} (${snapshot.priceMode === 'PACKAGE' && snapshot.shows.length > 1 ? 'preço de pacote' : 'acordo comercial'})`,
    { bold: true, gap: 4 },
  );
  if (snapshot.installments.length > 0) {
    for (const inst of snapshot.installments) {
      const pct = percentLabel(inst.percentUnits);
      const due = inst.dueDate ? formatCivilDate(inst.dueDate) : 'Vencimento a definir';
      writeText(
        `Parcela ${inst.position}: ${moneyLabel(inst.amountCents)}${pct ? ` (${pct})` : ''} · Vencimento: ${due}`,
        { size: 9, x: MARGIN_L + 8, gap: 2 },
      );
    }
  } else {
    writeText('Parcelamento não discriminado no quadro comercial até o momento.', {
      size: 9,
      color: 'muted',
      x: MARGIN_L + 8,
      gap: 2,
    });
  }
  if (snapshot.terms) {
    y -= 2;
    writeText(`Observações comerciais registradas: ${snapshot.terms}`, { size: 9, color: 'muted', gap: 4 });
  }

  // Cláusulas ordenadas semanticamente (R4 + H94-02 anexos independentes)
  const { sections, annex, hospitalityAnnex } = buildContractDocumentSections(clauses);
  for (const sec of sections) {
    writeHeading(`${sec.number}. ${sec.title.toUpperCase()}`);
    for (const cl of sec.clauses) {
      ensureSpace(34);
      writeText(`${cl.number} ${cl.title}`, { size: 9.8, bold: true, color: 'ink', gap: 1 });
      writeText(cl.body, { size: 9.2, color: 'ink', gap: 6 });
    }
    if (sec.referencesRiderAnnex || sec.referencesHospitalityAnnex) {
      const refParts: string[] = [];
      if (sec.referencesRiderAnnex) refParts.push('Anexo A · Rider técnico');
      if (sec.referencesHospitalityAnnex) refParts.push('Anexo B · Rider de camarim');
      writeText(
        `Nota técnica: os requisitos específicos constam em ${refParts.join(' e ')}, parte integrante deste instrumento.`,
        { size: 8.8, bold: true, color: 'muted', gap: 6 },
      );
    }
  }

  // Bloco de assinaturas (mantido íntegro na página)
  ensureSpace(115);
  y -= 10;
  drawLine(page, MARGIN_L, y + 6, MARGIN_L + CONTENT_W, y + 6, 'line');
  y -= 10;
  writeText(
    'E, por estarem assim ajustadas, as partes firmam o presente instrumento. A mera emissão desta minuta não confirma a apresentação sem a assinatura das partes ou confirmação de sinal conforme regras da organização.',
    { size: 8.8, color: 'muted', gap: 16 },
  );
  writeText('Local e data: ______________________________________________, ____ de ________________ de 20____.', {
    size: 9.2,
    gap: 28,
  });

  const sigY = y;
  drawLine(page, MARGIN_L, sigY, MARGIN_L + 225, sigY, 'ink');
  drawLine(page, MARGIN_L + 275, sigY, MARGIN_L + CONTENT_W, sigY, 'ink');
  cmdText(page, 'CONTRATADA', MARGIN_L, sigY - 13, 8.5, true, 'ink');
  cmdText(page, snapshot.companyName.slice(0, 38), MARGIN_L, sigY - 24, 8.5, false, 'muted');
  cmdText(page, 'CONTRATANTE', MARGIN_L + 275, sigY - 13, 8.5, true, 'ink');
  cmdText(page, snapshot.client.name.slice(0, 38), MARGIN_L + 275, sigY - 24, 8.5, false, 'muted');

  // Anexo A · Rider técnico em página própria após assinaturas (fiel à R4)
  if (annex) {
    startPage('ANEXO A · RIDER TÉCNICO');
    writeText('ANEXO A · RIDER TÉCNICO', { size: 13, bold: true, color: 'green', gap: 4 });
    writeText(`Parte integrante da minuta contratual v${meta.versionNumber} · ${primaryTitle}`, {
      size: 9,
      color: 'muted',
      gap: 10,
    });
    for (const cl of annex.clauses) {
      ensureSpace(34, 'ANEXO A · RIDER TÉCNICO');
      writeText(`${cl.number} ${cl.title}`, { size: 10, bold: true, color: 'ink', gap: 2 });
      writeText(cl.body, { size: 9.2, color: 'ink', gap: 8 });
    }
  }

  // Anexo B · Rider de camarim independente em página própria (H94-02)
  if (hospitalityAnnex) {
    startPage('ANEXO B · RIDER DE CAMARIM');
    writeText('ANEXO B · RIDER DE CAMARIM', { size: 13, bold: true, color: 'green', gap: 4 });
    writeText(`Parte integrante da minuta contratual v${meta.versionNumber} · ${primaryTitle}`, {
      size: 9,
      color: 'muted',
      gap: 10,
    });
    for (const cl of hospitalityAnnex.clauses) {
      ensureSpace(34, 'ANEXO B · RIDER DE CAMARIM');
      writeText(`${cl.number} ${cl.title}`, { size: 10, bold: true, color: 'ink', gap: 2 });
      writeText(cl.body, { size: 9.2, color: 'ink', gap: 8 });
    }
  }

  // Rodapé com contagem exata de páginas (Página X de Y)
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    drawLine(p, MARGIN_L, 42, MARGIN_L + CONTENT_W, 42, 'line');
    cmdText(
      p,
      'Nine Shows 2.0 · Minuta sintética de ensaio · Não substitui assinatura ou confirmação comercial',
      MARGIN_L,
      29,
      8,
      false,
      'muted',
    );
    cmdText(p, `Página ${idx + 1} de ${totalPages}`, PAGE_W - MARGIN_R - 64, 29, 8, true, 'muted');
  });

  // Monta estrutura PDF 1.4 determinística (sem CreationDate dinâmico fora dos metadados da versão)
  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  const kids: string[] = [];
  for (const commands of pages) {
    const pageObjId = objects.length + 1;
    const stream = commands.join('\n') + '\n';
    const streamBytes = Buffer.byteLength(stream, 'latin1');
    kids.push(`${pageObjId} 0 R`);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /R 3 0 R /B 4 0 R >> >> /Contents ${pageObjId + 1} 0 R >>`,
      `<< /Length ${streamBytes} >>\nstream\n${stream}endstream`,
    );
  }
  objects[1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.join(' ')}] >>`;

  let data = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(Buffer.byteLength(data, 'latin1'));
    data += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = Buffer.byteLength(data, 'latin1');
  data +=
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('') +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  return Buffer.from(data, 'latin1');
}
