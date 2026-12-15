export interface ParsedStatement {
  description: string | null;
  inputFormat: string | null;
  outputFormat: string | null;
  examplesMarkdown: string | null;
  constraintsMarkdown: string | null;
  extraSections: Array<{ title: string; body: string }>;
  isStructured: boolean;
}

const SECTION_KIND_PATTERNS: Array<{
  kind: 'description' | 'input' | 'output' | 'examples' | 'constraints';
  pattern: RegExp;
}> = [
  { kind: 'description', pattern: /^(mô tả|đề bài|yêu cầu|description)$/i },
  { kind: 'input', pattern: /^(input|đầu vào|dữ liệu vào)$/i },
  { kind: 'output', pattern: /^(output|đầu ra|kết quả|dữ liệu ra)$/i },
  { kind: 'examples', pattern: /^(ví dụ|ví dụ minh họa|examples?)$/i },
  { kind: 'constraints', pattern: /^(ràng buộc|giới hạn|constraints?)$/i },
];

/**
 * Splits structured markdown problem statements (`## Mô tả`, `## Input`, `## Output`, `## Ví dụ`, `## Ràng buộc`)
 * while ignoring headings inside fenced code blocks.
 */
export function parseStatementSections(markdown: string): ParsedStatement {
  const result: ParsedStatement = {
    description: null,
    inputFormat: null,
    outputFormat: null,
    examplesMarkdown: null,
    constraintsMarkdown: null,
    extraSections: [],
    isStructured: false,
  };

  const normalized = (markdown || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return result;

  const lines = normalized.split('\n');
  const sections: Array<{ title: string | null; lines: string[] }> = [];
  let current: { title: string | null; lines: string[] } = { title: null, lines: [] };
  let fenceMarker: string | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    const fenceMatch = /^(```+|~~~+)/.exec(trimmed);
    if (fenceMatch) {
      const markerChar = fenceMatch[1][0];
      if (!fenceMarker) {
        fenceMarker = markerChar;
      } else if (fenceMarker === markerChar) {
        fenceMarker = null;
      }
    }

    if (!fenceMarker) {
      const headingMatch = /^##\s+(.+?)\s*$/.exec(trimmed);
      if (headingMatch) {
        if (current.title !== null || current.lines.some((entry) => entry.trim().length > 0)) {
          sections.push(current);
        }
        current = { title: headingMatch[1], lines: [] };
        continue;
      }
    }

    current.lines.push(line);
  }

  if (current.title !== null || current.lines.some((entry) => entry.trim().length > 0)) {
    sections.push(current);
  }

  const namedSections = sections.filter((section) => section.title !== null);
  if (namedSections.length === 0) {
    return result;
  }

  for (const section of sections) {
    const body = section.lines.join('\n').trim();
    if (!body) continue;

    if (section.title === null) {
      result.description = result.description ? `${result.description}\n\n${body}` : body;
      continue;
    }

    const matched = SECTION_KIND_PATTERNS.find((entry) => entry.pattern.test(section.title!.trim()));
    if (!matched) {
      result.extraSections.push({ title: section.title, body });
      continue;
    }

    result.isStructured = true;
    if (matched.kind === 'description') {
      result.description = result.description ? `${result.description}\n\n${body}` : body;
    } else if (matched.kind === 'input') {
      result.inputFormat = body;
    } else if (matched.kind === 'output') {
      result.outputFormat = body;
    } else if (matched.kind === 'examples') {
      result.examplesMarkdown = body;
    } else if (matched.kind === 'constraints') {
      result.constraintsMarkdown = body;
    }
  }

  return result;
}
