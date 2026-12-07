// Client for the Aria AI assistant API (backend: /api/v1/aria).
const BASE_URL = `${String(import.meta.env.VITE_BASE_URL || '').trim().replace(/\/$/, '')}/aria`;

export class AriaApiError extends Error {
  constructor(message, { status = 0, code = 'ERROR' } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const getToken = () => localStorage.getItem('auth_token');

const authHeaders = () => {
  const token = getToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

const friendlyStatusMessage = (status, fallback) => {
  if (status === 401) return 'Your session has expired. Please log in again.';
  if (status === 0) return 'Cannot reach the Aria server. Make sure the backend is running.';
  return fallback;
};

const request = async (path, options = {}) => {
  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, { ...options, headers: { ...authHeaders(), ...options.headers } });
  } catch {
    throw new AriaApiError(friendlyStatusMessage(0), { status: 0, code: 'NETWORK' });
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.success === false) {
    throw new AriaApiError(friendlyStatusMessage(response.status, body.error || `Request failed (${response.status})`), {
      status: response.status,
      code: body.code || (response.status === 401 ? 'UNAUTHORIZED' : 'ERROR'),
    });
  }
  return body.data;
};

export const isLoggedIn = () => Boolean(getToken());

export const ariaApi = {
  status: () => request('/status'),
  listConversations: () => request('/conversations'),
  getConversation: (id) => request(`/conversations/${id}`),
  renameConversation: (id, title) => request(`/conversations/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) }),
  deleteConversation: (id) => request(`/conversations/${id}`, { method: 'DELETE' }),
  deleteAllConversations: () => request('/conversations', { method: 'DELETE' }),
};

/**
 * Sends a message and streams Aria's answer.
 * @param {{message:string, conversationId?:string|null, signal?:AbortSignal}} params
 * @param {{onMeta?, onTool?, onToken?, onReset?, onTitle?, onDone?, onError?}} handlers
 */
export const streamChat = async ({ message, conversationId, signal }, handlers = {}) => {
  let response;
  try {
    response = await fetch(`${BASE_URL}/chat`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ message, conversation_id: conversationId || undefined }),
      signal,
    });
  } catch {
    if (signal?.aborted) return;
    throw new AriaApiError(friendlyStatusMessage(0), { status: 0, code: 'NETWORK' });
  }

  if (!response.ok || !response.headers.get('content-type')?.includes('text/event-stream')) {
    const body = await response.json().catch(() => ({}));
    throw new AriaApiError(friendlyStatusMessage(response.status, body.error || `Request failed (${response.status})`), {
      status: response.status,
      code: body.code || (response.status === 401 ? 'UNAUTHORIZED' : 'ERROR'),
    });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const dispatch = (block) => {
    let event = 'message';
    const dataLines = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }
    if (!dataLines.length) return; // heartbeat comment
    const data = JSON.parse(dataLines.join('\n'));
    const handler = {
      meta: handlers.onMeta, tool: handlers.onTool, status: handlers.onTool, token: handlers.onToken, reset: handlers.onReset,
      title: handlers.onTitle, done: handlers.onDone, error: handlers.onError,
    }[event];
    handler?.(data);
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      let boundary;
      while ((boundary = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        dispatch(block);
      }
    }
    if (buffer.trim()) dispatch(buffer);
  } catch {
    if (signal?.aborted) return;
    throw new AriaApiError('The connection to Aria was interrupted. Please try again.', { code: 'STREAM_INTERRUPTED' });
  }
};
