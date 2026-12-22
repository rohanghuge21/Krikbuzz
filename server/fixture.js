import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

// Never use the developer's database, broker or provider credentials in checks.
export async function startFixture() {
  const child = spawn(process.execPath, [fileURLToPath(new URL('./index.js', import.meta.url))], {
    env: {
      ...process.env, PORT: '0', DB_PATH: ':memory:', REDIS_URL: '', ADMIN_PASSWORD: '',
      JWT_SECRET: '', GROQ_API_KEY: '', LLM_API_KEY: '', LLM_API_BASE: '', TRUST_PROXY_HOPS: '0',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const exited = once(child, 'exit');
  async function stop() {
    if (child.exitCode == null && child.signalCode == null) child.kill();
    await exited;
  }
  try {
    const [data] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(20000) });
    const base = data.toString().match(/http:\/\/localhost:\d+/)?.[0];
    if (!base) throw Error('Missing test server URL');
    return { base, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}
