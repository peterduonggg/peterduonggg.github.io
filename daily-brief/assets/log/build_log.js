// Build the Word episode log (SKILL.md section 11) from log_data.json and the script.
// Usage: node build_log.js log_data.json script.txt episode-log-YYYY-MM-DD.docx
// Needs the "docx" package: run `npm install` once in this folder (see package.json).
// Data format: see log_data.example.json (the October 9, 2026 episode).
const fs = require('fs');
const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell,
        WidthType, LevelFormat, AlignmentType, ShadingType } = require('docx');

const d = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const script = fs.readFileSync(process.argv[3], 'utf8').trim().split(/\n\n+/);
const out = process.argv[4];

const P = (text, opts = {}) => new Paragraph({ children: [new TextRun({ text, ...opts })], spacing: { after: 120 } });
const H = (text, level) => new Paragraph({ text, heading: level, spacing: { before: 240, after: 120 } });
const B = (label, value) => new Paragraph({
  numbering: { reference: 'bullets', level: 0 },
  children: label ? [new TextRun({ text: label + ': ', bold: true }), new TextRun(value)] : [new TextRun(value)],
});
const Sub = (text) => new Paragraph({ children: [new TextRun({ text, bold: true })], spacing: { before: 160, after: 60 } });

function table(rows, total) {
  const widths = [5000, 2000, 2360];
  const row = (cells, bold, shade) => new TableRow({ children: cells.map((c, i) => new TableCell({
    width: { size: widths[i], type: WidthType.DXA },
    shading: shade ? { type: ShadingType.CLEAR, fill: 'E7ECF2' } : undefined,
    children: [new Paragraph({ children: [new TextRun({ text: String(c), bold })] })],
  })) });
  return new Table({
    width: { size: widths.reduce((a, b) => a + b), type: WidthType.DXA },
    columnWidths: widths,
    rows: [row(['', 'Minutes', 'Share'], true, true), ...rows.map(r => row(r)), row(['Total', total, '100%'], true)],
  });
}

const kids = [];
kids.push(new Paragraph({ text: d.title, heading: HeadingLevel.HEADING_1 }));
kids.push(P(d.summary));
d.facts.forEach(([k, v]) => kids.push(B(k, v)));

if (d.overview) {
  kids.push(H('Executive Overview (from the report)', HeadingLevel.HEADING_2));
  kids.push(P(d.overview));
}
if (d.all_day && d.all_day.length) {
  kids.push(H('All-day events', HeadingLevel.HEADING_2));
  d.all_day.forEach(x => kids.push(B(null, x)));
}

kids.push(H(`Meetings (${d.meetings.length})`, HeadingLevel.HEADING_2));
d.meetings.forEach((m, i) => {
  kids.push(H(`${i + 1}. ${m.title} · ${m.category}`, HeadingLevel.HEADING_3));
  m.facts.forEach(([k, v]) => kids.push(B(k, v)));
  // Report days carry these lists; a calendar day leaves them out (missing, not empty).
  const list = (name, xs) => { if (xs && xs.length) { kids.push(Sub(name)); xs.forEach(x => kids.push(B(null, x))); } };
  list('Prior meeting highlights', m.prior);
  list('Open items from previous meeting', m.open);
  list('Talking points', m.tp);
  list('Questions to ask', m.q);
  list('Risks', m.r);
  if (m.ai) { kids.push(Sub('AI brief')); kids.push(P(m.ai)); }
  if (m.agenda) {
    kids.push(Sub('Agenda: ' + m.agenda.name));
    if (m.agenda.free) kids.push(P(m.agenda.free));
    (m.agenda.fields || []).forEach(([k, v]) => kids.push(B(k, v)));
    if (m.agenda.review) { kids.push(B('Required review', '')); m.agenda.review.forEach(x => kids.push(new Paragraph({ numbering: { reference: 'bullets', level: 1 }, children: [new TextRun(x)] }))); }
    if (m.agenda.outcome) kids.push(B('Required outcome', m.agenda.outcome));
    if (m.agenda.cut) kids.push(P('The agenda is cut off in the source after this point.', { italics: true }));
  }
});

kids.push(H('Scheduled time by category', HeadingLevel.HEADING_2));
kids.push(table(d.by_category, d.total));
kids.push(P(''));
kids.push(Sub('By relationship'));
kids.push(table(d.by_relationship, d.total));
kids.push(P(d.time_note, { italics: true }));

kids.push(H('Lead story', HeadingLevel.HEADING_2));
kids.push(P(d.lead));

kids.push(H('Script (as sent to ElevenLabs)', HeadingLevel.HEADING_2));
script.forEach(p => kids.push(P(p)));

kids.push(H('Pronunciation notes', HeadingLevel.HEADING_2));
d.pron.forEach(([k, v]) => kids.push(B(k, v)));

kids.push(H('Parsing notes', HeadingLevel.HEADING_2));
d.parsing.forEach(x => kids.push(B(null, x)));

const doc = new Document({
  styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
  numbering: { config: [{ reference: 'bullets', levels: [
    { level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
    { level: 1, format: LevelFormat.BULLET, text: '◦', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1440, hanging: 360 } } } },
  ] }] },
  sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 } } }, children: kids }],
});
Packer.toBuffer(doc).then(b => { fs.writeFileSync(out, b); console.log('wrote', out, b.length); });
