import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

// Only use local AI credentials if the process has no provider override.
const env = new URL('./.env', import.meta.url);
const override = ['LLM_API_BASE', 'LLM_API_KEY', 'GROQ_API_KEY'].some((key) => process.env[key] !== undefined);
if (!override && existsSync(env)) {
  loadEnvFile(env);
}
