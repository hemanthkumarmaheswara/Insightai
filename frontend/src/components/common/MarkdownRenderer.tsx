import React, { useState } from 'react';
import { Copy, Check, Terminal } from 'lucide-react';

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content, className = '' }) => {
  const [copiedCodeIdx, setCopiedCodeIdx] = useState<number | null>(null);

  const handleCopyCode = (code: string, idx: number) => {
    navigator.clipboard.writeText(code);
    setCopiedCodeIdx(idx);
    setTimeout(() => setCopiedCodeIdx(null), 2000);
  };

  // Render inline formatting (bold, italic, inline code)
  const renderInline = (text: string): React.ReactNode => {
    // Split by inline code first: `code`
    const parts = text.split(/(`[^`]+`)/g);

    return parts.map((part, pIdx) => {
      if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
        return (
          <code
            key={pIdx}
            className="px-1.5 py-0.5 mx-0.5 text-xs font-mono bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60 rounded"
          >
            {part.slice(1, -1)}
          </code>
        );
      }

      // Handle bold **bold**
      const boldParts = part.split(/(\*\*[^*]+\*\*)/g);
      return (
        <span key={pIdx}>
          {boldParts.map((bPart, bIdx) => {
            if (bPart.startsWith('**') && bPart.endsWith('**') && bPart.length >= 4) {
              return (
                <strong key={bIdx} className="font-semibold text-slate-900 dark:text-white">
                  {bPart.slice(2, -2)}
                </strong>
              );
            }
            // Handle italic *italic*
            const italicParts = bPart.split(/(\*[^*]+\*)/g);
            return (
              <span key={bIdx}>
                {italicParts.map((iPart, iIdx) => {
                  if (iPart.startsWith('*') && iPart.endsWith('*') && iPart.length >= 2) {
                    return (
                      <em key={iIdx} className="italic text-slate-700 dark:text-slate-300">
                        {iPart.slice(1, -1)}
                      </em>
                    );
                  }
                  return iPart;
                })}
              </span>
            );
          })}
        </span>
      );
    });
  };

  // Parse lines into blocks (tables, code blocks, headers, lists, paragraphs)
  const renderBlocks = (): React.ReactNode[] => {
    const rawLines = content.split('\n');
    const nodes: React.ReactNode[] = [];
    let lineIdx = 0;
    let codeBlockCount = 0;

    while (lineIdx < rawLines.length) {
      const line = rawLines[lineIdx];

      // 1. Fenced Code Block
      if (line.trim().startsWith('```')) {
        const langMatch = line.trim().match(/^```(\w+)?/);
        const language = langMatch && langMatch[1] ? langMatch[1] : 'text';
        const codeLines: string[] = [];
        lineIdx++;

        while (lineIdx < rawLines.length && !rawLines[lineIdx].trim().startsWith('```')) {
          codeLines.push(rawLines[lineIdx]);
          lineIdx++;
        }
        lineIdx++; // skip closing ```

        const fullCode = codeLines.join('\n');
        const currentIdx = codeBlockCount++;

        nodes.push(
          <div
            key={`code_${lineIdx}`}
            className="my-3 rounded-xl overflow-hidden border border-slate-700 bg-slate-950 text-slate-100 shadow-sm"
          >
            <div className="flex items-center justify-between px-3.5 py-1.5 bg-slate-900 border-b border-slate-800 text-[11px] font-mono text-slate-400">
              <span className="flex items-center gap-1.5">
                <Terminal className="w-3 h-3 text-purple-400" />
                {language.toUpperCase()}
              </span>
              <button
                onClick={() => handleCopyCode(fullCode, currentIdx)}
                className="flex items-center gap-1 hover:text-white transition-colors cursor-pointer"
                title="Copy code"
              >
                {copiedCodeIdx === currentIdx ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-3.5 text-xs font-mono overflow-x-auto leading-relaxed text-slate-200">
              <code>{fullCode}</code>
            </pre>
          </div>
        );
        continue;
      }

      // 2. Table Block (| Header | Header |)
      if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
        const tableLines: string[] = [];
        while (
          lineIdx < rawLines.length &&
          rawLines[lineIdx].trim().startsWith('|') &&
          rawLines[lineIdx].trim().endsWith('|')
        ) {
          tableLines.push(rawLines[lineIdx].trim());
          lineIdx++;
        }

        if (tableLines.length >= 2) {
          const parseRow = (rowStr: string) =>
            rowStr
              .split('|')
              .slice(1, -1)
              .map((cell) => cell.trim());

          const headerRow = parseRow(tableLines[0]);
          // Check if second row is separator |---|---|
          const hasSeparator = tableLines[1].includes('---');
          const dataRows = (hasSeparator ? tableLines.slice(2) : tableLines.slice(1)).map(parseRow);

          nodes.push(
            <div
              key={`table_${lineIdx}`}
              className="my-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700/80 shadow-sm"
            >
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700">
                    {headerRow.map((hCell, hIdx) => (
                      <th key={hIdx} className="px-3.5 py-2.5 font-semibold text-slate-800 dark:text-slate-200">
                        {renderInline(hCell)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 bg-white dark:bg-slate-900/40">
                  {dataRows.map((rCells, rIdx) => (
                    <tr
                      key={rIdx}
                      className={rIdx % 2 === 0 ? 'bg-transparent' : 'bg-slate-50/50 dark:bg-slate-800/30'}
                    >
                      {rCells.map((cCell, cIdx) => (
                        <td key={cIdx} className="px-3.5 py-2 text-slate-700 dark:text-slate-300">
                          {renderInline(cCell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
          continue;
        }
      }

      // 3. Headers (# ## ### ####)
      if (line.startsWith('#')) {
        const headerLevelMatch = line.match(/^(#{1,4})\s+(.+)$/);
        if (headerLevelMatch) {
          const level = headerLevelMatch[1].length;
          const text = headerLevelMatch[2];
          lineIdx++;

          if (level === 1) {
            nodes.push(
              <h1
                key={`h1_${lineIdx}`}
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-4 mb-2 pb-1 border-b border-slate-200 dark:border-slate-800"
              >
                {renderInline(text)}
              </h1>
            );
          } else if (level === 2) {
            nodes.push(
              <h2
                key={`h2_${lineIdx}`}
                className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 mt-3.5 mb-1.5"
              >
                {renderInline(text)}
              </h2>
            );
          } else if (level === 3) {
            nodes.push(
              <h3
                key={`h3_${lineIdx}`}
                className="text-xs sm:text-sm font-semibold text-purple-700 dark:text-purple-300 mt-3 mb-1"
              >
                {renderInline(text)}
              </h3>
            );
          } else {
            nodes.push(
              <h4
                key={`h4_${lineIdx}`}
                className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-2 mb-1"
              >
                {renderInline(text)}
              </h4>
            );
          }
          continue;
        }
      }

      // 4. Blockquotes (> quote)
      if (line.trim().startsWith('>')) {
        const quoteLines: string[] = [];
        while (lineIdx < rawLines.length && rawLines[lineIdx].trim().startsWith('>')) {
          quoteLines.push(rawLines[lineIdx].replace(/^>\s?/, ''));
          lineIdx++;
        }
        nodes.push(
          <blockquote
            key={`quote_${lineIdx}`}
            className="my-2.5 pl-3.5 border-l-3 border-purple-500 bg-purple-50/40 dark:bg-purple-950/20 py-1.5 text-xs text-slate-700 dark:text-slate-300 rounded-r-lg"
          >
            {quoteLines.map((qLine, qIdx) => (
              <p key={qIdx} className="my-0.5 leading-relaxed">
                {renderInline(qLine)}
              </p>
            ))}
          </blockquote>
        );
        continue;
      }

      // 5. Unordered Lists (* or -)
      if (line.trim().match(/^[-*•]\s+/)) {
        const listItems: string[] = [];
        while (lineIdx < rawLines.length && rawLines[lineIdx].trim().match(/^[-*•]\s+/)) {
          listItems.push(rawLines[lineIdx].trim().replace(/^[-*•]\s+/, ''));
          lineIdx++;
        }
        nodes.push(
          <ul key={`ul_${lineIdx}`} className="my-2 space-y-1 pl-4 list-disc text-xs sm:text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            {listItems.map((item, iIdx) => (
              <li key={iIdx} className="pl-1">
                {renderInline(item)}
              </li>
            ))}
          </ul>
        );
        continue;
      }

      // 6. Ordered Lists (1. 2.)
      if (line.trim().match(/^\d+\.\s+/)) {
        const listItems: string[] = [];
        while (lineIdx < rawLines.length && rawLines[lineIdx].trim().match(/^\d+\.\s+/)) {
          listItems.push(rawLines[lineIdx].trim().replace(/^\d+\.\s+/, ''));
          lineIdx++;
        }
        nodes.push(
          <ol key={`ol_${lineIdx}`} className="my-2 space-y-1 pl-4 list-decimal text-xs sm:text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            {listItems.map((item, iIdx) => (
              <li key={iIdx} className="pl-1">
                {renderInline(item)}
              </li>
            ))}
          </ol>
        );
        continue;
      }

      // 7. Empty line spacer
      if (!line.trim()) {
        lineIdx++;
        continue;
      }

      // 8. Standard Paragraph
      nodes.push(
        <p key={`p_${lineIdx}`} className="my-1.5 text-xs sm:text-sm leading-relaxed text-slate-800 dark:text-slate-200">
          {renderInline(line)}
        </p>
      );
      lineIdx++;
    }

    return nodes;
  };

  return <div className={`markdown-content space-y-1 ${className}`}>{renderBlocks()}</div>;
};

