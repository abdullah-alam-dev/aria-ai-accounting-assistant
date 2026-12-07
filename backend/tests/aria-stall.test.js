// Aria's stall detection: a model that sends nothing is abandoned and the
// next model answers. (Own file so the short timeout applies only here.)
import { it, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.ARIA_FIRST_CHUNK_TIMEOUT_MS = '200';
process.env.GEMINI_API_KEY = 'test-key';
process.env.GEMINI_MODEL = 'test-stall-1';
process.env.GEMINI_FALLBACK_MODELS = 'test-stall-2';
const { runAgent } = await import('../services/aria/geminiClient.js');

const originalFetch = globalThis.fetch;
after(() => { globalThis.fetch = originalFetch; });

it('abandons a model that stays silent and answers with the fallback', async () => {
  globalThis.fetch = async (url, { signal }) => {
    if (url.includes('test-stall-1')) {
      // Headers arrive, then the body never sends a byte (until aborted).
      const body = new ReadableStream({
        start(controller) { signal.addEventListener('abort', () => controller.error(signal.reason)); },
      });
      return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    }
    const chunk = { candidates: [{ content: { role: 'model', parts: [{ text: 'Hello from the fallback.' }] }, finishReason: 'STOP' }] };
    return new Response(`data: ${JSON.stringify(chunk)}\n\n`, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  };

  const started = Date.now();
  const result = await runAgent({
    systemInstruction: 'test',
    contents: [{ role: 'user', parts: [{ text: 'Hi' }] }],
    tools: [],
    executeTool: async () => ({}),
    onText: () => {},
  });
  assert.equal(result.text, 'Hello from the fallback.');
  assert.equal(result.model, 'test-stall-2');
  assert.ok(Date.now() - started < 5000);
});
