import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Menu, Plus, Sparkles, X } from 'lucide-react';
import useAriaChat from '@/components/aria/useAriaChat';
import AriaChatPanel from '@/components/aria/AriaChatPanel';
import ConversationList from '@/components/aria/ConversationList';
import { isUrduScript } from '@/components/aria/ariaUtils';

/** Full-page Aria chat with conversation history (the home screen, inside AriaHome). */
export default function AriaPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [historyOpen, setHistoryOpen] = useState(false);
  const chat = useAriaChat({ initialConversationId: searchParams.get('c') });

  // Keep ?c=<conversation id> in the address bar so the chat can be bookmarked or reloaded.
  // The id is only removed when a conversation that was open goes away (new chat / deleted / not found).
  const previousIdRef = useRef(null);
  useEffect(() => {
    const current = searchParams.get('c');
    if (chat.conversationId && chat.conversationId !== current) {
      setSearchParams({ c: chat.conversationId }, { replace: true });
    } else if (!chat.conversationId && previousIdRef.current && current) {
      setSearchParams({}, { replace: true });
    }
    previousIdRef.current = chat.conversationId;
  }, [chat.conversationId, searchParams, setSearchParams]);

  const startNewChat = () => {
    chat.newChat();
    setSearchParams({}, { replace: true });
    setHistoryOpen(false);
  };

  const sidebar = (
    <div className="flex h-full flex-col gap-3 p-3">
      <button
        type="button"
        onClick={startNewChat}
        className="flex items-center justify-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
      >
        <Plus className="h-4 w-4" /> New chat
      </button>
      <ConversationList
        conversations={chat.conversations}
        activeId={chat.conversationId}
        loading={chat.conversationsLoading}
        disabled={chat.isStreaming}
        onOpen={(id) => { chat.openConversation(id); setHistoryOpen(false); }}
        onRename={chat.renameConversation}
        onDelete={chat.deleteConversation}
      />
    </div>
  );

  return (
    <div className="flex h-full min-h-[420px] overflow-hidden rounded-lg border border-slate-200 bg-white">
      {/* History sidebar (desktop) */}
      <aside className="hidden w-72 shrink-0 border-e border-slate-200 bg-slate-50 md:block">{sidebar}</aside>

      {/* History drawer (mobile) */}
      {historyOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setHistoryOpen(false)} />
          <aside className="absolute inset-y-0 start-0 w-72 bg-slate-50 shadow-xl">
            <div className="flex justify-end p-2">
              <button type="button" onClick={() => setHistoryOpen(false)} className="rounded p-1 hover:bg-slate-200"><X className="h-5 w-5" /></button>
            </div>
            {sidebar}
          </aside>
        </div>
      )}

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-2.5">
          <button type="button" onClick={() => setHistoryOpen(true)} className="rounded p-1.5 text-slate-600 hover:bg-slate-100 md:hidden" title="Chat history">
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className={`truncate text-sm font-semibold text-slate-900 ${isUrduScript(chat.title) ? 'aria-urdu' : ''}`} dir="auto">
              {chat.conversationId ? chat.title : 'Aria — AI assistant'}
            </h1>
            <p className="text-[11px] text-slate-500">
              Live answers from your books · English, Roman Urdu, اردو
            </p>
          </div>
          {chat.status?.model && <span className="hidden rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500 lg:inline">Gemini · {chat.status.model}</span>}
        </header>
        <AriaChatPanel chat={chat} autoFocus />
      </section>
    </div>
  );
}
