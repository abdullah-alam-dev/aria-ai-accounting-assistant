// Aria AI assistant — HTTP handlers.
// POST /chat streams the answer with Server-Sent Events:
//   event: meta   {conversation_id, title, is_new}
//   event: tool   {name, label}          (Aria is fetching data)
//   event: token  {text}                 (next piece of the answer)
//   event: reset  {}                     (discard the partial answer: the AI service failed mid-answer
//                                         and the answer is being written again by a fallback model)
//   event: status {label}                (e.g. the AI service is busy and Aria is about to retry)
//   event: title  {conversation_id, title}
//   event: done   {message_id, conversation_id, stopped}
//   event: error  {code, message}
import { runAgent, generateText, isGeminiConfigured, getModelChain, GeminiError } from '../services/aria/geminiClient.js';
import { toolDeclarations, executeTool, toolLabel, todayFor } from '../services/aria/ledgerTools.js';
import { initializeKnowledgeBase, searchKnowledgeBase, knowledgeBaseSize } from '../services/aria/knowledgeBase.js';
import { resolveLanguage } from '../services/aria/language.js';
import { buildSystemPrompt } from '../services/aria/prompt.js';
import * as store from '../services/aria/conversationStore.js';

const MAX_MESSAGE_LENGTH = 4000;
const HISTORY_MESSAGES = 20; // earlier messages sent to the model per turn
const TITLE_TIMEOUT_MS = 15_000;

// Writes a short conversation title for the first message. Runs in parallel
// with the answer, so it never delays it.
const generateTitle = (message, signal) =>
  generateText({
    systemInstruction: 'You name chat conversations. Reply with a short title only.',
    prompt:
      'Write a 2 to 6 word title naming the TOPIC of the message below, in the same language and script as the message ' +
      '(English, Roman Urdu or Urdu script). Do not repeat the message, do not answer it, no quotes, no question mark.\n' +
      'Examples: "Which invoices are overdue?" -> Overdue invoices; "pichle mahine ka profit kitna tha" -> Pichle mahine ka profit; ' +
      '"میں اپنے کسٹمر کو پیمنٹ ریمائنڈر کیسے بھیجوں؟" -> کسٹمر کو پیمنٹ ریمائنڈر\n\n' +
      `Message: ${message.slice(0, 500)}`,
    signal: AbortSignal.any([signal, AbortSignal.timeout(TITLE_TIMEOUT_MS)]),
  }).catch(() => null);
const RATE_LIMIT_PER_MINUTE = Number(process.env.ARIA_RATE_LIMIT_PER_MINUTE) || 20;

let tablesReady = false;
const activeConversations = new Set();
const requestLog = new Map(); // userId -> timestamps of recent chat requests

// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------
export const initAria = async () => {
  const chunks = initializeKnowledgeBase();
  try {
    await store.ensureAriaTables();
    tablesReady = true;
  } catch (error) {
    console.error(`[Aria] could not create conversation tables: ${error.message}`);
  }
  const status = isGeminiConfigured() ? `model ${getModelChain()[0]}` : 'GEMINI_API_KEY missing — chat disabled';
  console.log(`[Aria] ready: ${chunks} knowledge chunks, ${status}`);
};

const ensureReady = async () => {
  if (!tablesReady) {
    await store.ensureAriaTables();
    tablesReady = true;
  }
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const MESSAGES = {
  AI_NOT_CONFIGURED: {
    english: 'Aria is not available on this server yet: no Gemini API key is configured (GEMINI_API_KEY).',
  },
  AI_BAD_KEY: {
    english: 'Aria is not available right now: the AI service rejected the API key configured on this server.',
  },
  AI_RATE_LIMITED: {
    english: 'Aria is getting too many requests right now. Please wait a few seconds and try again.',
    roman_urdu: 'Aria ko is waqt bohat zyada requests mil rahi hain. Thori dair baad dobara koshish karein.',
    urdu: 'اس وقت Aria کو بہت زیادہ درخواستیں موصول ہو رہی ہیں۔ چند سیکنڈ بعد دوبارہ کوشش کریں۔',
  },
  AI_BUSY: {
    english: 'The AI service behind Aria is very busy right now. Please try again in a moment.',
    roman_urdu: 'Aria ki AI service is waqt bohat masroof hai. Thori dair baad dobara koshish karein.',
    urdu: 'اس وقت Aria کی اے آئی سروس بہت مصروف ہے۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔',
  },
  AI_UNREACHABLE: {
    english: 'Aria could not reach the AI service in time. Please try again.',
    roman_urdu: 'Aria waqt par AI service tak nahi pahunch saki. Dobara koshish karein.',
    urdu: 'Aria وقت پر اے آئی سروس تک نہیں پہنچ سکی۔ دوبارہ کوشش کریں۔',
  },
  AI_ERROR: {
    english: 'Aria could not finish this answer because of a problem with the AI service. Please try again.',
    roman_urdu: 'AI service mein masla aane ki wajah se Aria yeh jawab mukammal nahi kar saki. Dobara koshish karein.',
    urdu: 'اے آئی سروس میں مسئلے کی وجہ سے Aria یہ جواب مکمل نہیں کر سکی۔ دوبارہ کوشش کریں۔',
  },
  EMPTY: {
    english: "Sorry, I couldn't put together an answer for that. Could you rephrase your question?",
    roman_urdu: 'Maazrat, main is ka jawab tayyar nahi kar saki. Kya aap apna sawal doosre alfaaz mein pooch sakte hain?',
    urdu: 'معذرت، میں اس کا جواب تیار نہیں کر سکی۔ کیا آپ اپنا سوال دوسرے الفاظ میں پوچھ سکتے ہیں؟',
  },
};
const localized = (key, language) => MESSAGES[key]?.[language] || MESSAGES[key]?.english || MESSAGES.AI_ERROR.english;

const errorCodeOf = (error) => {
  if (!(error instanceof GeminiError)) return 'AI_ERROR';
  if (['AI_NOT_CONFIGURED', 'AI_BAD_KEY', 'AI_RATE_LIMITED'].includes(error.code)) return error.code;
  if ([500, 502, 503, 504].includes(error.status)) return 'AI_BUSY';
  if (['AI_TIMEOUT', 'AI_SLOW', 'AI_UNREACHABLE'].includes(error.code)) return 'AI_UNREACHABLE';
  return 'AI_ERROR';
};

const isRateLimited = (userId) => {
  const now = Date.now();
  const recent = (requestLog.get(userId) || []).filter((t) => now - t < 60_000);
  if (recent.length >= RATE_LIMIT_PER_MINUTE) {
    requestLog.set(userId, recent);
    return true;
  }
  recent.push(now);
  requestLog.set(userId, recent);
  return false;
};

/** Converts stored messages into Gemini "contents", merging consecutive messages from the same side. */
const toGeminiContents = (messages) => {
  const contents = [];
  for (const m of messages) {
    const role = m.role === 'assistant' ? 'model' : 'user';
    const text = String(m.content || '').trim();
    if (!text) continue;
    const last = contents[contents.length - 1];
    if (last?.role === role) last.parts[0].text += `\n\n${text}`;
    else contents.push({ role, parts: [{ text }] });
  }
  while (contents.length && contents[0].role !== 'user') contents.shift();
  return contents;
};

const stripTitle = (text) =>
  String(text || '').split('\n')[0].replace(/^["'*#«»\s]+|["'*.?!؟۔،,:«»\s]+$/gu, '').replace(/\s+/g, ' ').trim();
const comparable = (text) => stripTitle(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// A generated title, or (if generation failed or just echoed the question) the
// question itself, shortened and without its question mark.
export const cleanTitle = (raw, fallbackText) => {
  let title = stripTitle(raw);
  const echoed = title && comparable(title) === comparable(fallbackText);
  if (!title || echoed) title = stripTitle(fallbackText);
  if (title.length > 60) title = `${title.slice(0, 57).trimEnd()}…`;
  return title || store.DEFAULT_TITLE;
};

const sendJsonError = (res, status, code, message) => res.status(status).json({ success: false, code, error: message });

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------
export const getStatus = async (req, res) => {
  res.json({
    success: true,
    data: {
      enabled: isGeminiConfigured(),
      storage_ready: tablesReady,
      model: getModelChain()[0],
      knowledge_chunks: knowledgeBaseSize(),
      max_message_length: MAX_MESSAGE_LENGTH,
    },
  });
};

export const listConversations = async (req, res) => {
  try {
    await ensureReady();
    res.json({ success: true, data: await store.listConversations(req.user.id) });
  } catch (error) {
    console.error('[Aria] list conversations:', error.message);
    sendJsonError(res, 500, 'STORAGE_ERROR', 'Could not load conversations.');
  }
};

export const getConversation = async (req, res) => {
  try {
    await ensureReady();
    const conversation = await store.getConversation(req.user.id, req.params.id);
    if (!conversation) return sendJsonError(res, 404, 'NOT_FOUND', 'Conversation not found.');
    const messages = await store.getMessages(conversation.id);
    res.json({ success: true, data: { ...conversation, messages } });
  } catch (error) {
    console.error('[Aria] get conversation:', error.message);
    sendJsonError(res, 500, 'STORAGE_ERROR', 'Could not load the conversation.');
  }
};

export const renameConversation = async (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().replace(/\s+/g, ' ') : '';
  if (!title || title.length > 120) {
    return sendJsonError(res, 400, 'INVALID_TITLE', 'Title must be between 1 and 120 characters.');
  }
  try {
    await ensureReady();
    const conversation = await store.renameConversation(req.user.id, req.params.id, title);
    if (!conversation) return sendJsonError(res, 404, 'NOT_FOUND', 'Conversation not found.');
    res.json({ success: true, data: conversation });
  } catch (error) {
    console.error('[Aria] rename conversation:', error.message);
    sendJsonError(res, 500, 'STORAGE_ERROR', 'Could not rename the conversation.');
  }
};

export const deleteConversation = async (req, res) => {
  try {
    await ensureReady();
    const deleted = await store.deleteConversation(req.user.id, req.params.id);
    if (!deleted) return sendJsonError(res, 404, 'NOT_FOUND', 'Conversation not found.');
    res.json({ success: true, message: 'Conversation deleted.' });
  } catch (error) {
    console.error('[Aria] delete conversation:', error.message);
    sendJsonError(res, 500, 'STORAGE_ERROR', 'Could not delete the conversation.');
  }
};

export const deleteAllConversations = async (req, res) => {
  try {
    await ensureReady();
    const count = await store.deleteAllConversations(req.user.id);
    res.json({ success: true, data: { deleted: count } });
  } catch (error) {
    console.error('[Aria] delete all conversations:', error.message);
    sendJsonError(res, 500, 'STORAGE_ERROR', 'Could not delete conversations.');
  }
};

export const chat = async (req, res) => {
  const user = req.user;
  const rawMessage = req.body?.message;
  const message = typeof rawMessage === 'string' ? rawMessage.trim() : '';
  const requestedId = req.body?.conversation_id || null;

  // ---- Validation (plain JSON errors, before the stream starts) ----
  if (!message) return sendJsonError(res, 400, 'EMPTY_MESSAGE', 'Message cannot be empty.');
  if (message.length > MAX_MESSAGE_LENGTH) {
    return sendJsonError(res, 400, 'MESSAGE_TOO_LONG', `Message is too long (max ${MAX_MESSAGE_LENGTH} characters).`);
  }
  if (requestedId && !store.isValidConversationId(requestedId)) {
    return sendJsonError(res, 400, 'INVALID_CONVERSATION', 'Invalid conversation id.');
  }
  if (!isGeminiConfigured()) return sendJsonError(res, 503, 'AI_NOT_CONFIGURED', localized('AI_NOT_CONFIGURED'));
  if (isRateLimited(user.id)) {
    return sendJsonError(res, 429, 'TOO_MANY_REQUESTS', 'You are sending messages too quickly. Please wait a moment.');
  }

  let conversation;
  let history = [];
  try {
    await ensureReady();
    if (requestedId) {
      conversation = await store.getConversation(user.id, requestedId);
      if (!conversation) return sendJsonError(res, 404, 'NOT_FOUND', 'Conversation not found.');
      history = await store.getMessages(conversation.id, HISTORY_MESSAGES);
    } else {
      conversation = await store.createConversation(user.id);
    }
  } catch (error) {
    console.error('[Aria] storage error:', error.message);
    return sendJsonError(res, 500, 'STORAGE_ERROR', 'Aria could not access its conversation storage.');
  }

  if (activeConversations.has(conversation.id)) {
    return sendJsonError(res, 409, 'BUSY', 'Aria is still answering in this conversation. Wait for it to finish or stop it first.');
  }
  activeConversations.add(conversation.id);

  // ---- Start Server-Sent Events stream ----
  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  res.socket?.setNoDelay(true); // send each token at once (no Nagle batching)

  const abort = new AbortController();
  let clientGone = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientGone = true;
      abort.abort(new Error('Client disconnected'));
    }
  });
  const send = (event, data) => {
    if (!clientGone && !res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const heartbeat = setInterval(() => { if (!clientGone && !res.writableEnded) res.write(': ping\n\n'); }, 15_000);

  const previousUserMessages = history.filter((m) => m.role === 'user').map((m) => m.content);
  const language = resolveLanguage(message, previousUserMessages);
  let answer = '';
  let answerSaved = false;

  try {
    const needsTitle = conversation.title === store.DEFAULT_TITLE && !history.some((m) => m.role === 'assistant');
    const titlePromise = needsTitle && isGeminiConfigured() ? generateTitle(message, abort.signal) : null;
    await store.addMessage(conversation.id, 'user', message);
    send('meta', { conversation_id: conversation.id, title: conversation.title, is_new: !requestedId });

    const today = todayFor(user.timezone);
    const lastUserMessage = previousUserMessages[previousUserMessages.length - 1] || '';
    const helpExcerpts = searchKnowledgeBase(`${message} ${lastUserMessage}`, { limit: 3 });
    const systemInstruction = buildSystemPrompt({ user, today, language, helpExcerpts });
    const contents = toGeminiContents([...history, { role: 'user', content: message }]);
    const ctx = { userId: user.id, user, today };

    const result = await runAgent({
      systemInstruction,
      contents,
      tools: toolDeclarations,
      executeTool: (name, args) => executeTool(name, args, ctx),
      onToolCall: (name) => send('tool', { name, label: toolLabel(name) }),
      onText: (text) => { answer += text; send('token', { text }); },
      onReset: () => { answer = ''; send('reset', {}); },
      onWaiting: () => send('status', { label: 'The AI service is busy, retrying' }),
      signal: abort.signal,
    });

    if (!answer.trim()) {
      answer = localized('EMPTY', language);
      send('token', { text: answer });
    } else if (result.finishReason === 'MAX_TOKENS') {
      const note = '\n\n_(Answer was cut short because it was very long. Ask me to continue or narrow the question.)_';
      answer += note;
      send('token', { text: note });
    }

    const saved = await store.addMessage(conversation.id, 'assistant', answer, {
      language, model: result.model, tools: result.toolCalls.map((t) => t.name),
    });
    answerSaved = true;

    if (needsTitle) {
      try {
        const title = cleanTitle(await titlePromise, message);
        await store.renameConversation(user.id, conversation.id, title);
        send('title', { conversation_id: conversation.id, title });
      } catch (titleError) {
        if (!abort.signal.aborted) console.warn('[Aria] could not set title:', titleError.message);
      }
    }

    send('done', { message_id: saved.id, conversation_id: conversation.id, stopped: false });
  } catch (error) {
    if (clientGone || abort.signal.aborted) {
      // User pressed Stop (or closed the page): keep what was already written.
      if (answer.trim() && !answerSaved) {
        await store.addMessage(conversation.id, 'assistant', answer, { language, stopped: true }).catch(() => {});
      }
      // Give a stopped first conversation a readable title instead of "New chat".
      if (conversation.title === store.DEFAULT_TITLE && !history.length) {
        await store.renameConversation(user.id, conversation.id, cleanTitle(null, message)).catch(() => {});
      }
    } else {
      const code = errorCodeOf(error);
      console.error(`[Aria] chat failed (${code}):`, error.message);
      if (answer.trim() && !answerSaved) {
        await store.addMessage(conversation.id, 'assistant', answer, { language, incomplete: true }).catch(() => {});
      }
      send('error', { code, message: localized(code, language) });
    }
  } finally {
    clearInterval(heartbeat);
    activeConversations.delete(conversation.id);
    if (!res.writableEnded) res.end();
  }
};
