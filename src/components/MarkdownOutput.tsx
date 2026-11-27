import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';

interface MarkdownOutputProps {
  markdown: string;
  viewMode: 'rendered' | 'raw';
  isStreaming: boolean;
}

function CodeBlock({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const match = /language-([^\s]+)/.exec(className || '');
  const lang = match?.[1] || 'text';
  const codeText = String(children).replace(/\n$/, '');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-lg border border-slate-800/90 bg-[#06080d] shadow-inner">
      <div className="flex items-center justify-between border-b border-slate-800/80 bg-[#0d111a] px-3 py-1.5">
        <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-400">
          {lang}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          title="Copy code block"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 text-[12.5px] leading-relaxed text-slate-200">
        <code className={className}>{codeText}</code>
      </pre>
    </div>
  );
}

export function MarkdownOutput({ markdown, viewMode, isStreaming }: MarkdownOutputProps) {
  if (viewMode === 'raw') {
    return (
      <pre className="whitespace-pre-wrap break-words rounded-xl border border-slate-800/80 bg-[#06080d] p-4 font-mono text-[12.5px] leading-relaxed text-slate-200">
        {markdown}
        {isStreaming && (
          <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-sky-400 align-middle" />
        )}
      </pre>
    );
  }

  return (
    <div className="vb-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          pre({ children }) {
            return <>{children}</>;
          },
          code({ className, children, ...props }) {
            const isBlock =
              Boolean(className?.startsWith('language-')) ||
              String(children).includes('\n');
            if (isBlock) {
              return <CodeBlock className={className}>{children}</CodeBlock>;
            }
            return (
              <code className={className} {...props}>
                {children}
              </code>
            );
          },
          table({ children }) {
            return (
              <div className="my-3 overflow-x-auto rounded-lg border border-slate-800/90">
                <table className="!my-0 !border-0">{children}</table>
              </div>
            );
          },
        }}
      >
        {markdown}
      </ReactMarkdown>
      {isStreaming && (
        <span className="ml-1 inline-block h-4 w-1.5 animate-pulse rounded-xs bg-sky-400 align-middle" />
      )}
    </div>
  );
}
