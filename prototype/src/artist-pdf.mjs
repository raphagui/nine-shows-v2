import { formatDate, money, percentText } from './domain.mjs';

// PDF 1.4, fontes padrão Helvetica/WinAnsi. Fluxos ASCII usam escapes octais
// para preservar acentos e manter os offsets da tabela xref em bytes.
const winAnsi = { '–': 150, '—': 151, '’': 146, '“': 147, '”': 148, '…': 133, '€': 128 };
function literal(text) {
  return (
    '(' +
    Array.from(String(text).normalize('NFC'), (c) => {
      const n = winAnsi[c] ?? c.codePointAt(0);
      if (n < 32 || n > 255) return ' ';
      if (n >= 127) return '\\' + n.toString(8).padStart(3, '0');
      return '()\\'.includes(c) ? '\\' + c : c;
    }).join('') +
    ')'
  );
}
const rgb = { ink: '0.10 0.12 0.11', green: '0.02 0.32 0.21', muted: '0.28 0.33 0.30' };
export function artistPdf(doc) {
  const pages = [];
  let y, page;
  const print = (text, x, baseline, size, bold, color) =>
    page.push(
      'BT /' +
        (bold ? 'B' : 'R') +
        ' ' +
        size +
        ' Tf ' +
        rgb[color] +
        ' rg 1 0 0 1 ' +
        x +
        ' ' +
        baseline +
        ' Tm ' +
        literal(text) +
        ' Tj ET',
    );
  function start() {
    page = [];
    pages.push(page);
    y = 735;
    page.push('0.02 0.32 0.21 rg 0 826 595 16 re f');
    print('nine.  SHOWS', 44, 782, 22, true, 'green');
    print('DEMONSTRATIVO DO ARTISTA', 315, 785, 11, true, 'muted');
    print('Laboratório · dados fictícios', 44, 29, 9, false, 'muted');
    print('Página ' + pages.length, 490, 29, 9, false, 'muted');
  }
  function line(text, size = 11, bold = false, color = 'ink') {
    const parts = String(text).match(
      new RegExp('.{1,' + Math.floor(498 / size) + '}(?:\\s|$)|.{1,' + Math.floor(498 / size) + '}', 'gu'),
    ) || [''];
    for (const part of parts) {
      if (y < 65) start();
      print(part.trim(), 44, y, size, bold, color);
      y -= size + 6;
    }
  }
  function amountRow(caption, amount, bold = false) {
    const size = 11,
      width = 315;
    const parts = String(caption).match(
      new RegExp('.{1,' + Math.floor(width / size) + '}(?:\\s|$)|.{1,' + Math.floor(width / size) + '}', 'gu'),
    ) || [''];
    if (parts.length < 8 && y - parts.length * 16 < 58) start();
    const value = money(amount).replaceAll('\u00a0', ' ');
    // Helvetica: cifras em 556/1000 em, separadores e espaço em 278/1000.
    const valueWidth =
      Array.from(value, (c) => (c === 'R' ? 0.722 : '., '.includes(c) ? 0.278 : 0.556)).reduce((a, b) => a + b, 0) *
      size;
    parts.forEach((part, i) => {
      if (y < 65) start();
      print(part.trim(), 44, y, size, bold, 'ink');
      if (!i) print(value, 550 - valueWidth, y, size, bold, 'ink');
      y -= 16;
    });
  }
  function section(text) {
    if (y < 115) start();
    else y -= 9;
    line(text, 13, true, 'green');
  }
  start();
  line(doc.artist, 22, true);
  line(doc.title, 16, true);
  line('Apresentação em ' + formatDate(doc.date) + ' · Fechamento v' + doc.version);
  line('Emitido em ' + formatDate(doc.at.slice(0, 10)) + ' · Show ' + doc.showId, 9, false, 'muted');
  line(doc.id, 9, false, 'muted');
  section('Recebimentos atribuídos ao Show');
  for (const r of doc.receipts) amountRow(formatDate(r.date), r.amount);
  amountRow('Total recebido', doc.received, true);
  section('Apuração individual');
  for (const [name, value] of [
    ['Preço do Show', doc.gross],
    ['Cachê original', doc.base],
    ['Verba logística acordada', doc.budget],
    ['Custos efetivos quitados', doc.cost],
    ['Fee Nine Shows', doc.fee],
    ['Comissão', doc.commission],
    ['Taxa Nine Shows', Number(doc.teamFeeDue) > 0 ? doc.teamFeeDue : null],
    ['Resultado da carreira', doc.result],
  ]) {
    if (value != null) amountRow(name, value, name === 'Resultado da carreira');
  }
  if (doc.costs.length) section('Custos do Show');
  for (const c of doc.costs) amountRow(c.name, c.amount);
  section('Divisão da carreira e quitação');
  amountRow('Participação própria' + (doc.share == null ? '' : ' (' + percentText(doc.share) + '%)'), doc.own, true);
  amountRow('Outras participações', BigInt(doc.result) - BigInt(doc.own));
  for (const p of doc.payments) amountRow('Pagamento em ' + formatDate(p.date), p.amount);
  amountRow('Saldo individual a pagar', 0, true);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  const kids = [];
  for (const commands of pages) {
    const id = objects.length + 1,
      stream = commands.join('\n') + '\n';
    kids.push(id + ' 0 R');
    objects.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /R 3 0 R /B 4 0 R >> >> /Contents ' +
        (id + 1) +
        ' 0 R >>',
      '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream',
    );
  }
  objects[1] = '<< /Type /Pages /Count ' + kids.length + ' /Kids [' + kids.join(' ') + '] >>';
  let data = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((obj, i) => {
    offsets.push(data.length);
    data += i + 1 + ' 0 obj\n' + obj + '\nendobj\n';
  });
  const xref = data.length;
  data +=
    'xref\n0 ' +
    (objects.length + 1) +
    '\n0000000000 65535 f \n' +
    offsets.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' +
    (objects.length + 1) +
    ' /Root 1 0 R >>\nstartxref\n' +
    xref +
    '\n%%EOF\n';
  return new TextEncoder().encode(data);
}
