import { zipSync, strToU8 } from 'fflate';
import { POT_ID } from '../pot.js';

// A minimal .xlsx: real numbers and dates, so sums and sorting work. Text goes in as inline
// strings, which Excel never runs as formulas (a title like "=1+1" stays text).
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const esc = (s) => String(s)
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const col = (i) => (i >= 26 ? col(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

// Cell helpers: styles are indexes into cellXfs below
const head = (v) => ({ v, s: 1 });
const money = (minor) => ({ v: minor / 100, s: 2 });
const boldMoney = (minor) => ({ v: minor / 100, s: 4 });
const date = (iso) => (iso ? { v: Math.round(Date.parse(`${iso}T00:00:00Z`) / 864e5) + 25569, s: 3 } : ''); // Excel day number

function sheet(rows, widths, freeze) {
  const cell = (c, x, y) => {
    if (c === '' || c == null) return '';
    const { v, s = 0 } = typeof c === 'object' ? c : { v: c };
    const ref = `${col(x)}${y + 1}`;
    return typeof v === 'number'
      ? `<c r="${ref}" s="${s}"><v>${v}</v></c>`
      : `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  };
  const pane = freeze ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r, y) => `<row r="${y + 1}">${r.map((c, x) => cell(c, x, y)).join('')}</row>`).join('')}</sheetData></worksheet>`;
}

export function xlsxBytes(r) {
  const cur = r.currency.trim();
  const amount = cur ? `Amount (${cur})` : 'Amount';
  const balanceRow = (p) => [p.name, money(p.paid), money(p.share), money(p.payments), boldMoney(p.balance)];
  const sharing = r.people.filter((p) => p.id !== POT_ID); // the common pot pays but never shares
  const unit = cur ? ` (${cur})` : '';
  const sheets = [
    ['Summary', sheet([
      [head(r.name)],
      [`Total spent${unit}`, boldMoney(r.total)],
      ...(r.budget ? [
        [`Budget${unit}`, money(r.budget.budget)],
        [`${r.budget.over ? 'Over budget by' : 'Left in budget'}${unit}`, boldMoney(r.budget.left)],
      ] : []),
      [],
      ['Person', 'Paid', 'Share', 'Payments', 'Balance'].map(head),
      ...r.people.map(balanceRow),
      [],
      ...(r.shared.length ? [['Shared balances', 'Paid', 'Share', 'Payments', 'Balance'].map(head), ...r.shared.map(balanceRow), []] : []),
      ['To settle up'].map(head),
      ...(r.settlements.length
        ? [['From', 'To', 'Amount'].map(head), ...r.settlements.map((s) => [s.from, s.to, money(s.amount)])]
        : [['Everyone is settled up']]),
      [],
      ['Spending by category', 'Amount', 'Expenses'].map(head),
      ...r.categories.map((c) => [c.label, money(c.amount), c.count]),
    ], [24, 16, 14, 14, 14])],
    ['Expenses', sheet([
      ['Date', 'Expense', 'Category', 'Paid by', amount, ...sharing.map((p) => `${p.name}'s share`)].map(head),
      ...r.expenses.map((e) => [date(e.date), e.title, e.category, e.paidByFull, money(e.amount), ...sharing.map((p) => (e.shares[p.id] ? money(e.shares[p.id]) : ''))]),
      ['', head('Total'), '', '', boldMoney(r.total), ...sharing.map((p) => boldMoney(p.share))],
    ], [12, 34, 15, 16, 15, ...sharing.map(() => 15)], true)],
    ['Payments', sheet([
      ['Date', 'From', 'To', amount, 'Note'].map(head),
      ...r.payments.map((p) => [date(p.date), p.from, p.to, money(p.amount), p.note]),
    ], [12, 18, 18, 15, 28], true)],
    ...(r.items.length ? [['Bill items', sheet([
      ['Date', 'Expense', 'Item', amount, 'Who had it'].map(head),
      ...r.items.map((i) => [date(i.date), i.expense, i.item, money(i.amount), i.who]),
    ], [12, 28, 28, 15, 30], true)]] : []),
  ];
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const pkg = 'http://schemas.openxmlformats.org/package/2006';
  const ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const files = {
    '[Content_Types].xml': `${xml}<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${ct}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${ct}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${ct}.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${xml}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${xml}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${sheets.map(([n], i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${xml}<Relationships xmlns="${pkg}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId9" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    // 0 plain · 1 bold · 2 money · 3 date · 4 bold money
    'xl/styles.xml': `${xml}<styleSheet xmlns="${main}"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="4" applyNumberFormat="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="4" fontId="1" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  };
  sheets.forEach(([, s], i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = s; });
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}

export const makeXlsx = async (report) => new Blob([xlsxBytes(report)], { type: TYPE });
