// In-app drafting: streams a Claude reply as plain text.
// Needs two Vercel environment variables: ANTHROPIC_API_KEY (from console.anthropic.com)
// and APP_KEY (a private passphrase the phone sends, so strangers can't spend the credit).
import Anthropic from '@anthropic-ai/sdk';

export const config = { maxDuration: 120 };

const MAX_PROMPT = 40000; // characters
const LIMITS = { letter: 1500, answer: 900, follow: 400 };

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const same = (a, b) => { if (!a || !b || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

export async function POST(request) {
  if (!process.env.APP_KEY || !same(request.headers.get('x-app-key') || '', process.env.APP_KEY)) return json(401, { error: 'not_allowed' });
  if (!process.env.ANTHROPIC_API_KEY) return json(503, { error: 'no_api_key' });
  let body; try { body = await request.json(); } catch { return json(400, { error: 'bad_request' }); }
  const prompt = String(body.prompt || '');
  const kind = LIMITS[body.kind] ? body.kind : 'answer';
  if (!prompt || prompt.length > MAX_PROMPT) return json(400, { error: 'bad_prompt' });

  const client = new Anthropic();
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      try {
        const s = client.beta.messages.stream({
          model: 'claude-opus-5-5',
          max_tokens: 4000 + LIMITS[kind] * 2,
          output_config: { effort: kind === 'letter' ? 'medium' : 'low' },
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          messages: [{ role: 'user', content: prompt }],
        });
        for await (const ev of s) {
          if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') ctrl.enqueue(enc.encode(ev.delta.text));
        }
        const final = await s.finalMessage();
        if (final.stop_reason === 'refusal') ctrl.enqueue(enc.encode('\n\n[Claude declined this one. Try rewording the question.]'));
      } catch (e) {
        const msg = e instanceof Anthropic.RateLimitError ? 'Claude is busy, try again in a minute.'
          : e instanceof Anthropic.AuthenticationError ? 'The Anthropic key is not valid.'
          : e instanceof Anthropic.APIError && e.status === 400 && /credit/i.test(e.message) ? 'Your Anthropic credit has run out.'
          : 'Could not draft right now.';
        ctrl.enqueue(enc.encode('\n\n[' + msg + ']'));
      }
      ctrl.close();
    },
  });
  return new Response(stream, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
}
