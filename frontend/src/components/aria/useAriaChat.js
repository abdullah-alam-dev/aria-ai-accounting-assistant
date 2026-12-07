import { useCallback, useEffect, useRef, useState } from 'react';
import { ariaApi, AriaApiError, isLoggedIn, streamChat } from '@/lib/ariaApi';

let localId = 0;
const nextId = () => `local-${Date.now()}-${(localId += 1)}`;

/**
 * State and actions for an Aria chat: messages, streaming, stop, and conversation history.
 * @param {{ initialConversationId?: string|null }} options
 */
export default function useAriaChat({ initialConversationId = null } = {}) {
  const [messages, setMessages] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [title, setTitle] = useState('New chat');
  const [conversations, setConversations] = useState([]);
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [notice, setNotice] = useState(null); // { type: 'auth'|'config'|'error', message }
  const [status, setStatus] = useState(null);

  const abortRef = useRef(null);
  const streamingIdRef = useRef(null);
  const conversationIdRef = useRef(null);
  conversationIdRef.current = conversationId;

  const handleApiError = useCallback((error) => {
    if (error instanceof AriaApiError && error.status === 401) {
      setNotice({ type: 'auth', message: 'Your session has expired. Please log in again to use Aria.' });
    } else if (error instanceof AriaApiError && error.code === 'AI_NOT_CONFIGURED') {
      setNotice({ type: 'config', message: error.message });
    }
  }, []);

  const updateMessage = useCallback((id, patch) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...(typeof patch === 'function' ? patch(m) : patch) } : m)));
  }, []);

  // ---- Conversations -------------------------------------------------------
  const refreshConversations = useCallback(async () => {
    if (!isLoggedIn()) return;
    setConversationsLoading(true);
    try {
      setConversations(await ariaApi.listConversations());
    } catch (error) {
      handleApiError(error);
    } finally {
      setConversationsLoading(false);
    }
  }, [handleApiError]);

  const openConversation = useCallback(async (id) => {
    if (!id || isStreaming) return;
    setLoadingConversation(true);
    try {
      const data = await ariaApi.getConversation(id);
      setConversationId(data.id);
      setTitle(data.title);
      setMessages(data.messages.map((m) => ({
        id: `db-${m.id}`,
        role: m.role,
        content: m.content,
        status: m.meta?.stopped ? 'stopped' : 'done',
        tools: [],
      })));
    } catch (error) {
      handleApiError(error);
      if (error.status === 404) {
        setConversationId(null);
        setMessages([]);
      }
    } finally {
      setLoadingConversation(false);
    }
  }, [handleApiError, isStreaming]);

  const newChat = useCallback(() => {
    if (isStreaming) abortRef.current?.abort();
    setConversationId(null);
    setTitle('New chat');
    setMessages([]);
  }, [isStreaming]);

  const renameConversation = useCallback(async (id, newTitle) => {
    const clean = newTitle.trim();
    if (!clean) return;
    try {
      const updated = await ariaApi.renameConversation(id, clean);
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title: updated.title } : c)));
      if (id === conversationIdRef.current) setTitle(updated.title);
    } catch (error) {
      handleApiError(error);
      setNotice({ type: 'error', message: error.message });
    }
  }, [handleApiError]);

  const deleteConversation = useCallback(async (id) => {
    try {
      await ariaApi.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (id === conversationIdRef.current) {
        setConversationId(null);
        setTitle('New chat');
        setMessages([]);
      }
    } catch (error) {
      handleApiError(error);
      setNotice({ type: 'error', message: error.message });
    }
  }, [handleApiError]);

  // ---- Sending ---------------------------------------------------------------
  const send = useCallback(async (text) => {
    const message = String(text || '').trim();
    if (!message || isStreaming) return;
    if (!isLoggedIn()) {
      setNotice({ type: 'auth', message: 'Please log in to chat with Aria.' });
      return;
    }

    const assistantId = nextId();
    streamingIdRef.current = assistantId;
    setMessages((prev) => [
      ...prev,
      { id: nextId(), role: 'user', content: message, status: 'done' },
      { id: assistantId, role: 'assistant', content: '', status: 'thinking', tools: [] },
    ]);
    setIsStreaming(true);
    setNotice((n) => (n?.type === 'error' ? null : n));

    const controller = new AbortController();
    abortRef.current = controller;
    let finished = false;

    try {
      await streamChat(
        { message, conversationId: conversationIdRef.current, signal: controller.signal },
        {
          onMeta: (meta) => {
            setConversationId(meta.conversation_id);
            conversationIdRef.current = meta.conversation_id;
            setTitle(meta.title);
            if (meta.is_new) {
              setConversations((prev) => [
                { id: meta.conversation_id, title: meta.title, updated_at: new Date().toISOString(), message_count: 1 },
                ...prev.filter((c) => c.id !== meta.conversation_id),
              ]);
            }
          },
          onTool: (tool) => updateMessage(assistantId, (m) => ({
            tools: m.tools.some((t) => t.label === tool.label) ? m.tools : [...m.tools, tool],
          })),
          onToken: ({ text: chunk }) => updateMessage(assistantId, (m) => ({ content: m.content + chunk, status: 'streaming' })),
          // The AI service failed mid-answer; the answer is being written again from the start.
          onReset: () => updateMessage(assistantId, { content: '', status: 'thinking' }),
          onTitle: ({ conversation_id: id, title: newTitle }) => {
            if (id === conversationIdRef.current) setTitle(newTitle);
            setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title: newTitle } : c)));
          },
          onDone: () => {
            finished = true;
            updateMessage(assistantId, { status: 'done' });
          },
          onError: (err) => {
            finished = true;
            updateMessage(assistantId, (m) => ({ status: 'error', error: err.message, partial: Boolean(m.content) }));
          },
        },
      );
      if (controller.signal.aborted) {
        updateMessage(assistantId, { status: 'stopped' });
      } else if (!finished) {
        updateMessage(assistantId, (m) => ({
          status: 'error', error: 'The connection to Aria was interrupted. Please try again.', partial: Boolean(m.content),
        }));
      }
    } catch (error) {
      handleApiError(error);
      updateMessage(assistantId, (m) => ({ status: 'error', error: error.message, partial: Boolean(m.content) }));
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
      streamingIdRef.current = null;
      const id = conversationIdRef.current;
      if (id) {
        setConversations((prev) => {
          const current = prev.find((c) => c.id === id);
          return current ? [{ ...current, updated_at: new Date().toISOString() }, ...prev.filter((c) => c.id !== id)] : prev;
        });
      }
    }
  }, [handleApiError, isStreaming, updateMessage]);

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  /** Re-sends the user message that produced a failed answer. */
  const retry = useCallback((assistantMessageId) => {
    const index = messages.findIndex((m) => m.id === assistantMessageId);
    const userMessage = [...messages.slice(0, index)].reverse().find((m) => m.role === 'user');
    if (!userMessage) return;
    setMessages((prev) => prev.filter((m) => m.id !== assistantMessageId && m.id !== userMessage.id));
    send(userMessage.content);
  }, [messages, send]);

  // ---- Initial load ------------------------------------------------------------
  useEffect(() => {
    if (!isLoggedIn()) {
      setNotice({ type: 'auth', message: 'Please log in to chat with Aria.' });
      return undefined;
    }
    let cancelled = false;
    ariaApi.status()
      .then((s) => {
        if (cancelled) return;
        setStatus(s);
        if (!s.enabled) {
          setNotice({ type: 'config', message: 'Aria is not available on this server yet: no Gemini API key is configured (GEMINI_API_KEY).' });
        }
      })
      .catch((error) => {
        if (cancelled) return;
        handleApiError(error);
        if (error.status === 0) setNotice({ type: 'error', message: error.message });
      });
    refreshConversations();
    return () => { cancelled = true; };
  }, [handleApiError, refreshConversations]);

  useEffect(() => {
    if (initialConversationId && initialConversationId !== conversationIdRef.current) {
      openConversation(initialConversationId);
    }
    // Only when the requested conversation changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialConversationId]);

  // Abort any running stream when the component using the hook unmounts.
  useEffect(() => () => abortRef.current?.abort(), []);

  return {
    messages,
    conversationId,
    title,
    conversations,
    conversationsLoading,
    loadingConversation,
    isStreaming,
    notice,
    status,
    send,
    stop,
    retry,
    newChat,
    openConversation,
    renameConversation,
    deleteConversation,
    refreshConversations,
    dismissNotice: () => setNotice(null),
  };
}
