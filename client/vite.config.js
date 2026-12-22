import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const target = process.env.API_TARGET || 'http://localhost:4100';
const proxy = { '/api': target, '/ws': { target, ws: true } };
const allow = ['./', '../shared/'].map((dir) => fileURLToPath(new URL(dir, import.meta.url)));
export default defineConfig({ plugins: [react()], server: { proxy, fs: { allow } }, preview: { proxy } });
