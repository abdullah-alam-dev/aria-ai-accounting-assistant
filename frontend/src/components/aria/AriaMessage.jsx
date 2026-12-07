import React, { memo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Link } from 'react-router-dom';
import { AlertCircle, Check, Copy, Loader2, RotateCcw, Sparkles, Square } from 'lucide-react';
import { isUrduScript } from './ariaUtils';

const markdownComponents = {
  p: ({ children }) => <p className="mb-2 last:mb-0 leading-relaxed">{children}</p>,
  ul: ({ children }) => <ul className="mb-2 last:mb-0 list-disc ps-5 space-y-1">{children}</ul>,
  ol: ({ children }) => <ol className="mb-2 last:mb-0 list-decimal ps-5 space-y-1">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  h1: ({ children }) => <h3 className="mt-3 mb-2 text-base font-semibold text-slate-900">{children}</h3>,
  h2: ({ children }) => <h3 className="mt-3 mb-2 text-base font-semibold text-slate-900">{children}</h3>,
  h3: ({ children }) => <h4 className="mt-3 mb-1.5 text-sm font-semibold text-slate-900">{children}</h4>,
  h4: ({ children }) => <h4 className="mt-2 mb-1 text-sm font-semibold text-slate-900">{children}</h4>,
  strong: ({ children }) => <strong className="font-semibold text-slate-900">{children}</strong>,
  hr: () => <hr className="my-3 border-slate-200" />,
  blockquote: ({ children }) => <blockquote className="my-2 border-s-4 border-blue-200 ps-3 text-slate-600">{children}</blockquote>,
  code: ({ children, className }) => (className
    ? <code className={`${className} block`}>{children}</code>
    : <code className="rounded bg-slate-100 px-1 py-0.5 text-[0.85em] text-slate-800" dir="ltr">{children}</code>),
  pre: ({ children }) => <pre className="my-2 overflow-x-auto rounded-md bg-slate-900 p-3 text-xs text-slate-100" dir="ltr">{children}</pre>,
  a: ({ href = '', children }) => (href.startsWith('/')
    ? <Link to={href} className="text-blue-600 underline underline-offset-2 hover:text-blue-700">{children}</Link>
    : <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline underline-offset-2 hover:text-blue-700">{children}</a>),
  table: ({ children }) => (
    <div className="my-2 overflow-x-auto rounded-md border border-slate-200">
      <table className="w-full border-collapse text-xs">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-slate-50">{children}</thead>,
  th: ({ children }) => <th className="whitespace-nowrap border-b border-slate-200 px-2.5 py-1.5 text-start font-semibold text-slate-700">{children}</th>,
  td: ({ children }) => <td className="whitespace-nowrap border-b border-slate-100 px-2.5 py-1.5 align-top text-slate-700">{children}</td>,
};

const ToolChips = ({ tools, active }) => (
  <div className="mb-2 flex flex-wrap gap-1.5">
    {tools.map((tool, index) => {
      const running = active && index === tools.length - 1;
      return (
        <span
          key={tool.label}
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${running
            ? 'border-blue-200 bg-blue-50 text-blue-700'
            : 'border-slate-200 bg-slate-50 text-slate-500'}`}
        >
          {running ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
          {tool.label}
        </span>
      );
    })}
  </div>
);

const TypingDots = () => (
  <span className="inline-flex items-center gap-1 py-1" aria-label="Aria is thinking">
    {[0, 150, 300].map((delay) => (
      <span key={delay} className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${delay}ms` }} />
    ))}
  </span>
);

function AriaMessage({ message, onRetry, compact = false }) {
  const [copied, setCopied] = useState(false);
  const urdu = isUrduScript(message.content);
  const textClass = `${compact ? 'text-[13px]' : 'text-sm'} ${urdu ? 'aria-urdu' : ''}`;

  if (message.role === 'user') {
    return (
      <div className="flex justify-end" data-role="user">
        <div
          dir={urdu ? 'rtl' : 'auto'}
          className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-ee-sm bg-blue-600 px-3.5 py-2 text-white ${textClass}`}
        >
          {message.content}
        </div>
      </div>
    );
  }

  const busy = message.status === 'thinking' || message.status === 'streaming';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard not available */ }
  };

  return (
    <div className="flex items-start gap-2.5" data-role="assistant" data-status={message.status}>
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm">
        <Sparkles className="h-3.5 w-3.5" />
      </div>
      <div className="min-w-0 flex-1">
        {message.tools?.length > 0 && <ToolChips tools={message.tools} active={message.status === 'thinking'} />}

        {message.content ? (
          <div dir={urdu ? 'rtl' : 'auto'} className={`break-words text-slate-700 ${textClass}`}>
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
              {message.content}
            </ReactMarkdown>
            {message.status === 'streaming' && <span className="ms-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-blue-500 align-middle" />}
          </div>
        ) : (
          busy && <TypingDots />
        )}

        {message.status === 'stopped' && (
          <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-400">
            <Square className="h-3 w-3" /> {message.content ? 'Stopped' : 'Stopped before Aria answered'}
          </p>
        )}

        {message.status === 'error' && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-700">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span className="flex-1">{message.error}</span>
            {onRetry && (
              <button
                type="button"
                onClick={() => onRetry(message.id)}
                className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2 py-0.5 font-medium hover:bg-red-100"
              >
                <RotateCcw className="h-3 w-3" /> Try again
              </button>
            )}
          </div>
        )}

        {!busy && message.content && message.status !== 'error' && (
          <div className="mt-1 flex items-center gap-1">
            <button
              type="button"
              onClick={copy}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              title="Copy answer"
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(AriaMessage);
