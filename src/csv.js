// CSV cells for exports that people open in spreadsheets. Applicant and funder text is untrusted: a text cell
// starting with = + - @ (or a tab or carriage return) would run as a formula, so it is prefixed with an
// apostrophe, the usual spreadsheet convention. Numbers are left as they are.
export function csvCell(v, { alwaysQuote = false } = {}) {
  let s = v == null ? '' : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return alwaysQuote || /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
