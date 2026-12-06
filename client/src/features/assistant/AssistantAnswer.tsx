import { Fragment, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { StructuredSource, UserRole } from '@/types/domain';
import { formatDateTime } from '@/lib/utils';

function isListLine(line: string): boolean {
  return /^\s*(?:[-*+]|\d+[.)])\s+/.test(line);
}

function isTableLine(line: string): boolean {
  return /^\s*\|.*\|\s*$/.test(line);
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim());
}

function renderInline(text: string): ReactNode[] {
  return text.split(/(\*\*.+?\*\*|`.+?`|\*.+?\*)/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={index} className="rounded bg-[var(--bg-surface-subtle)] px-1 py-0.5">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}

export function AssistantAnswer({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? '';
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const Heading = heading[1]?.length === 1 ? 'h2' : 'h3';
      blocks.push(
        <Heading key={`heading-${index}`} className="font-bold text-[var(--text-primary)]">
          {renderInline(heading[2] ?? '')}
        </Heading>,
      );
      index += 1;
      continue;
    }

    if (isTableLine(line) && isTableLine(lines[index + 1] ?? '')) {
      const header = parseTableRow(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && isTableLine(lines[index] ?? '')) {
        rows.push(parseTableRow(lines[index] ?? ''));
        index += 1;
      }
      blocks.push(
        <div key={`table-${index}`} className="overflow-x-auto">
          <table className="min-w-full border-collapse text-left text-xs">
            <thead>
              <tr>
                {header.map((cell, cellIndex) => (
                  <th
                    key={cellIndex}
                    className="border-b border-[var(--border-hairline)] px-2 py-1.5 font-bold"
                  >
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td
                      key={cellIndex}
                      className="border-b border-[var(--border-hairline)] px-2 py-1.5"
                    >
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (isListLine(line)) {
      const listItems: string[] = [];
      while (index < lines.length && isListLine(lines[index] ?? '')) {
        listItems.push((lines[index] ?? '').replace(/^\s*(?:[-*+]|\d+[.)])\s+/, ''));
        index += 1;
      }
      blocks.push(
        <ul key={`list-${index}`} className="list-disc space-y-1 pl-5">
          {listItems.map((item, itemIndex) => (
            <li key={itemIndex}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    const paragraph = [line.trim()];
    index += 1;
    while (
      index < lines.length &&
      lines[index]?.trim() &&
      !/^#{1,3}\s/.test(lines[index] ?? '') &&
      !isListLine(lines[index] ?? '') &&
      !isTableLine(lines[index] ?? '')
    ) {
      paragraph.push((lines[index] ?? '').trim());
      index += 1;
    }
    blocks.push(
      <p key={`paragraph-${index}`} className="whitespace-pre-wrap">
        {paragraph.map((part, partIndex) => (
          <Fragment key={partIndex}>
            {partIndex > 0 && ' '}
            {renderInline(part)}
          </Fragment>
        ))}
      </p>,
    );
  }

  return <div className="space-y-2 text-sm leading-relaxed">{blocks}</div>;
}

function sourceHref(source: StructuredSource, role: UserRole): string | undefined {
  if (source.type === 'job') {
    return role === 'USER' ? `/explore-jobs/${source.recordId}` : `/jobs/${source.recordId}`;
  }
  if (source.type === 'application' && role === 'USER') return '/my-applications';
  if (source.type === 'candidate' && role === 'ADMIN') {
    return `/candidates/${source.recordId}`;
  }
  if (source.type === 'pipeline' && role === 'ADMIN') return '/pipeline';
  if (source.type === 'document' && role === 'ADMIN') return '/documents';
  return undefined;
}

function displaySourceValue(source: StructuredSource): string {
  if (Array.isArray(source.value)) return source.value.join(', ');
  if (typeof source.value !== 'string') return String(source.value);
  if (/^(appliedAt|createdAt|interviewDate)$/.test(source.field ?? '')) {
    return formatDateTime(source.value);
  }
  return source.value;
}

export function AssistantEvidence({
  sources,
  role,
}: {
  sources: StructuredSource[];
  role: UserRole;
}) {
  const groups = new Map<string, StructuredSource[]>();
  for (const source of sources) {
    const key = `${source.type}:${source.recordId}`;
    groups.set(key, [...(groups.get(key) ?? []), source]);
  }

  if (groups.size === 0) return null;

  return (
    <div className="mt-3 space-y-2 border-t border-[var(--border-hairline)] pt-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
        Verified sources
      </p>
      {[...groups.entries()].map(([key, group]) => {
        const source = group[0];
        if (!source) return null;
        const href = sourceHref(source, role);
        const heading = (
          <span className="font-semibold text-[#D32A43]">
            {source.type === 'application' ? 'Application · ' : ''}
            {source.label}
          </span>
        );

        return (
          <div
            key={key}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-xs"
          >
            <div className="flex items-start gap-2">
              {source.type === 'document' && (
                <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D32A43]" />
              )}
              {href ? (
                <Link to={href} className="min-w-0 hover:underline">
                  {heading}
                </Link>
              ) : (
                <span className="min-w-0">{heading}</span>
              )}
              {source.pageNumber != null && (
                <span className="shrink-0 text-[var(--text-muted)]">
                  Page {source.pageNumber}
                </span>
              )}
            </div>
            {source.type === 'document' ? (
              source.excerpt && (
                <blockquote className="mt-2 border-l-2 border-[#D32A43]/40 pl-2 italic text-[var(--text-secondary)]">
                  {source.excerpt}
                </blockquote>
              )
            ) : (
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                {group.map((fact) =>
                  fact.field && fact.value !== undefined ? (
                    <Fragment key={`${fact.field}:${String(fact.value)}`}>
                      <dt className="text-[var(--text-muted)]">{fact.field}</dt>
                      <dd className="break-words text-[var(--text-primary)]">
                        {displaySourceValue(fact)}
                      </dd>
                    </Fragment>
                  ) : null,
                )}
              </dl>
            )}
          </div>
        );
      })}
    </div>
  );
}
