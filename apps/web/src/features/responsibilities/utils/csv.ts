import { roles } from '@/lib/api/endpoints/responsibilities';
import { roleValue, type MatrixRow } from './matrix';

function cell(value: string) {
  const safe =
    /^[\s\p{Cc}]*[=+@\-＝＋＠－]/u.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function matrixCsv(
  rows: MatrixRow[],
  headers: string[],
  labels: Parameters<typeof roleValue>[2],
) {
  const lines = rows.map((row) => {
    const { project, issue } = row;
    return [
      project.ref + ' · ' + project.name,
      issue.identifier + ' · ' + issue.title,
      issue.status,
      issue.initiative?.title ?? '',
      project.config.framework,
      ...roles.map((role) => roleValue(row, role, labels)),
    ];
  });
  return '\uFEFF' + [headers, ...lines].map((line) => line.map(cell).join(',')).join('\r\n');
}

export function downloadMatrix(csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'responsibilities.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
