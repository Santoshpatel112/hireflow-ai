import mammoth from 'mammoth';
import pdfParse from 'pdf-parse';
import { AppError } from '../../utils/errors';

export interface TextSegment {
  pageNumber: number | null;
  text: string;
}

export interface TextChunk {
  chunkIndex: number;
  pageNumber: number | null;
  text: string;
}

function cleanText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractTextSegments(
  buffer: Buffer,
  kind: 'pdf' | 'docx' | 'txt',
): Promise<TextSegment[]> {
  if (kind === 'txt') {
    const cleaned = cleanText(buffer.toString('utf8'));
    if (!cleaned) {
      throw new AppError(400, 'FILE_ERROR', 'Text document contains no readable text');
    }
    return [{ pageNumber: null, text: cleaned }];
  }

  if (kind === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    const cleaned = cleanText(result.value);
    if (!cleaned) {
      throw new AppError(400, 'FILE_ERROR', 'DOCX document contains no extractable text');
    }
    return [{ pageNumber: null, text: cleaned }];
  }

  const pageSegments: TextSegment[] = [];
  let pageCounter = 0;

  await pdfParse(buffer, {
    pagerender: async (pageData) => {
      pageCounter += 1;
      const textContent = await pageData.getTextContent();
      const strings = (textContent.items as Array<{ str?: string }>).map(
        (item) => item.str ?? '',
      );
      const pageText = cleanText(strings.join(' '));
      if (pageText) {
        pageSegments.push({ pageNumber: pageCounter, text: pageText });
      }
      return pageText;
    },
  });

  if (pageSegments.length === 0) {
    const fallback = await pdfParse(buffer);
    const cleaned = cleanText(fallback.text);
    if (!cleaned) {
      throw new AppError(400, 'FILE_ERROR', 'PDF document contains no extractable text');
    }
    return [{ pageNumber: 1, text: cleaned }];
  }

  return pageSegments;
}

export function chunkTextSegments(
  segments: TextSegment[],
  chunkSize = 1400,
  overlap = 200,
): TextChunk[] {
  const chunks: TextChunk[] = [];
  let chunkIndex = 0;

  for (const segment of segments) {
    const text = segment.text;
    if (text.length <= chunkSize) {
      chunks.push({
        chunkIndex: chunkIndex++,
        pageNumber: segment.pageNumber,
        text,
      });
      continue;
    }

    let start = 0;
    while (start < text.length) {
      let end = Math.min(start + chunkSize, text.length);
      if (end < text.length) {
        const lastSpace = text.lastIndexOf(' ', end);
        if (lastSpace > start + Math.floor(chunkSize * 0.6)) {
          end = lastSpace;
        }
      }
      const slice = text.slice(start, end).trim();
      if (slice) {
        chunks.push({
          chunkIndex: chunkIndex++,
          pageNumber: segment.pageNumber,
          text: slice,
        });
      }
      if (end >= text.length) break;
      start = Math.max(0, end - overlap);
    }
  }

  return chunks;
}
