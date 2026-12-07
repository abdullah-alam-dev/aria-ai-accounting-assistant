import React, { useMemo, useState } from 'react';
import { Check, Loader2, MessageSquare, Pencil, Search, Trash2, X } from 'lucide-react';
import { isUrduScript } from './ariaUtils';

const groupLabel = (dateString) => {
  if (!dateString) return 'Today';
  const date = new Date(dateString);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const days = Math.floor((startOfToday - date) / 86_400_000) + 1;
  if (date >= startOfToday) return 'Today';
  if (days <= 1) return 'Yesterday';
  if (days <= 7) return 'Previous 7 days';
  if (days <= 30) return 'Previous 30 days';
  return 'Older';
};

function ConversationItem({ conversation, active, onOpen, onRename, onDelete, disabled }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [draft, setDraft] = useState(conversation.title);
  const urdu = isUrduScript(conversation.title);

  const save = () => {
    const value = draft.trim();
    if (value && value !== conversation.title) onRename(conversation.id, value);
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="flex items-center gap-1 rounded-md bg-white px-2 py-1.5 ring-1 ring-blue-300">
        <input
          autoFocus
          value={draft}
          maxLength={120}
          dir="auto"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save();
            if (e.key === 'Escape') setEditing(false);
          }}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
        <button type="button" onClick={save} className="rounded p-0.5 text-green-600 hover:bg-green-50" title="Save"><Check className="h-4 w-4" /></button>
        <button type="button" onClick={() => setEditing(false)} className="rounded p-0.5 text-slate-500 hover:bg-slate-100" title="Cancel"><X className="h-4 w-4" /></button>
      </div>
    );
  }

  if (confirming) {
    return (
      <div className="flex items-center gap-2 rounded-md bg-red-50 px-2 py-1.5 text-xs text-red-700 ring-1 ring-red-200">
        <span className="flex-1">Delete this chat?</span>
        <button type="button" onClick={() => { setConfirming(false); onDelete(conversation.id); }} className="rounded bg-red-600 px-2 py-0.5 font-medium text-white hover:bg-red-700">Delete</button>
        <button type="button" onClick={() => setConfirming(false)} className="rounded px-1.5 py-0.5 hover:bg-red-100">Cancel</button>
      </div>
    );
  }

  return (
    <div
      className={`group flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors ${active
        ? 'bg-blue-50 text-blue-700'
        : 'text-slate-700 hover:bg-slate-100'} ${disabled ? 'opacity-60' : ''}`}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={() => onOpen(conversation.id)}
        className="flex min-w-0 flex-1 items-center gap-2 text-start disabled:cursor-not-allowed"
        title={conversation.title}
      >
        <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-60" />
        <span className={`truncate ${urdu ? 'aria-urdu text-[13px]' : ''}`} dir="auto">{conversation.title}</span>
      </button>
      {onRename && (
        <button type="button" onClick={() => { setDraft(conversation.title); setEditing(true); }} className="hidden rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-700 group-hover:block" title="Rename">
          <Pencil className="h-3.5 w-3.5" />
        </button>
      )}
      <button type="button" onClick={() => setConfirming(true)} className="hidden rounded p-0.5 text-slate-400 hover:bg-white hover:text-red-600 group-hover:block" title="Delete">
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export default function ConversationList({
  conversations, activeId, loading, onOpen, onRename, onDelete, disabled = false, searchable = true,
}) {
  const [query, setQuery] = useState('');
  const groups = useMemo(() => {
    const filtered = conversations.filter((c) => c.title.toLowerCase().includes(query.trim().toLowerCase()));
    const map = new Map();
    for (const c of filtered) {
      const label = groupLabel(c.updated_at || c.created_at);
      if (!map.has(label)) map.set(label, []);
      map.get(label).push(c);
    }
    return [...map.entries()];
  }, [conversations, query]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {searchable && conversations.length > 5 && (
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute start-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats"
            className="w-full rounded-md border border-slate-200 bg-white py-1.5 pe-2 ps-7 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
          />
        </div>
      )}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pe-1">
        {loading && !conversations.length && (
          <div className="flex items-center gap-2 px-2 py-3 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading chats…</div>
        )}
        {!loading && !conversations.length && (
          <p className="px-2 py-3 text-sm text-slate-500">No conversations yet. Ask Aria anything about your business to get started.</p>
        )}
        {conversations.length > 0 && !groups.length && <p className="px-2 py-3 text-sm text-slate-500">No chats match “{query}”.</p>}
        {groups.map(([label, items]) => (
          <div key={label}>
            <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
            <div className="space-y-0.5">
              {items.map((c) => (
                <ConversationItem
                  key={c.id}
                  conversation={c}
                  active={c.id === activeId}
                  onOpen={onOpen}
                  onRename={onRename}
                  onDelete={onDelete}
                  disabled={disabled}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
