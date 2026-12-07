import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowUp, Loader2, LogIn, Sparkles, Square, X } from 'lucide-react';
import AriaMessage from './AriaMessage';
import { isUrduScript, MAX_MESSAGE_LENGTH as MAX_LENGTH, SUGGESTIONS } from './ariaUtils';

function Notice({ notice, onDismiss }) {
  if (!notice) return null;
  const isAuth = notice.type === 'auth';
  return (
    <div className={`mx-3 mt-3 flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${isAuth
      ? 'border-blue-200 bg-blue-50 text-blue-800'
      : 'border-amber-200 bg-amber-50 text-amber-800'}`}
    >
      {isAuth ? <LogIn className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
      <div className="flex-1">
        <p>{notice.message}</p>
        {isAuth && <Link to="/login" className="mt-1 inline-block font-semibold underline">Go to login</Link>}
      </div>
      {notice.type === 'error' && (
        <button type="button" onClick={onDismiss} className="rounded p-0.5 hover:bg-amber-100" title="Dismiss"><X className="h-3.5 w-3.5" /></button>
      )}
    </div>
  );
}

function EmptyState({ onPick, compact, companyName }) {
  return (
    <div className={`flex flex-col items-center px-4 text-center ${compact ? 'pt-6' : 'pt-16'}`}>
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-md">
        <Sparkles className="h-6 w-6" />
      </div>
      <h2 className={`mt-3 font-semibold text-slate-900 ${compact ? 'text-base' : 'text-xl'}`}>
        Hi, I&apos;m Aria
      </h2>
      <p className={`mt-1 max-w-md text-slate-500 ${compact ? 'text-xs' : 'text-sm'}`}>
        Your accounting assistant{companyName ? ` for ${companyName}` : ''}. Ask about your invoices, customers, sales and
        reports — in English, <span className="whitespace-nowrap">Roman Urdu or <bdi lang="ur">اردو</bdi>.</span>
      </p>
      <div className={`mt-5 grid w-full gap-2 ${compact ? 'grid-cols-1' : 'max-w-2xl grid-cols-1 sm:grid-cols-2'}`}>
        {SUGGESTIONS.map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={() => onPick(s.text)}
            dir="auto"
            className={`rounded-lg border border-slate-200 bg-white px-3 py-2 text-start text-slate-700 shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50 ${compact ? 'text-xs' : 'text-sm'} ${isUrduScript(s.label) ? 'aria-urdu' : ''}`}
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function AriaChatPanel({ chat, compact = false, autoFocus = false }) {
  const { messages, isStreaming, notice, send, stop, retry, loadingConversation, dismissNotice } = chat;
  const [input, setInput] = useState('');
  const scrollRef = useRef(null);
  const textareaRef = useRef(null);
  const stickToBottom = useRef(true);
  const companyName = (() => {
    try { return JSON.parse(localStorage.getItem('user') || '{}').company_name || ''; } catch { return ''; }
  })();
  const blocked = notice?.type === 'auth' || notice?.type === 'config';

  // Keep the view pinned to the newest message unless the user scrolled up to read.
  const onScroll = () => {
    const el = scrollRef.current;
    if (el) stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  // Auto-grow the textarea.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, compact ? 120 : 180)}px`;
  }, [input, compact]);

  useEffect(() => {
    if (autoFocus) textareaRef.current?.focus();
  }, [autoFocus]);

  const submit = (text = input) => {
    const value = text.trim();
    if (!value || isStreaming || blocked || value.length > MAX_LENGTH) return;
    stickToBottom.current = true;
    send(value);
    setInput('');
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const tooLong = input.length > MAX_LENGTH;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white">
      <Notice notice={notice} onDismiss={dismissNotice} />

      <div ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto">
        {loadingConversation ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading conversation…
          </div>
        ) : messages.length === 0 ? (
          <EmptyState onPick={submit} compact={compact} companyName={companyName} />
        ) : (
          <div className={`mx-auto space-y-5 ${compact ? 'px-3 py-4' : 'max-w-3xl px-4 py-6'}`}>
            {messages.map((m) => (
              <AriaMessage key={m.id} message={m} compact={compact} onRetry={isStreaming ? undefined : retry} />
            ))}
          </div>
        )}
      </div>

      <div className={`border-t border-slate-100 bg-white ${compact ? 'p-2.5' : 'px-4 pb-4 pt-3'}`}>
        <div className={`mx-auto ${compact ? '' : 'max-w-3xl'}`}>
          <div className={`flex items-end gap-2 rounded-xl border bg-white px-3 py-2 shadow-sm transition-colors focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 ${tooLong ? 'border-red-300' : 'border-slate-300'}`}>
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              dir="auto"
              disabled={blocked}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={blocked ? 'Aria is unavailable' : 'Ask Aria about your business…'}
              className={`max-h-48 min-h-[24px] flex-1 resize-none bg-transparent py-0.5 text-sm text-slate-800 outline-none placeholder:text-slate-400 disabled:cursor-not-allowed ${isUrduScript(input) ? 'aria-urdu' : ''}`}
              aria-label="Message Aria"
            />
            {isStreaming ? (
              <button
                type="button"
                onClick={stop}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-white hover:bg-slate-700"
                title="Stop generating"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => submit()}
                disabled={!input.trim() || blocked || tooLong}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                title="Send (Enter)"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="mt-1.5 flex items-center justify-between px-1 text-[10.5px] text-slate-400">
            <span>Aria reads your live books. It can make mistakes — double-check important figures.</span>
            {input.length > MAX_LENGTH - 500 && (
              <span className={tooLong ? 'font-medium text-red-500' : ''}>{input.length}/{MAX_LENGTH}</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
