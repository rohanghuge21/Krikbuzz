import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const target = process.env.API_TARGET || 'http://localhost:4100';
const proxy = { '/api': target, '/ws': { target, ws: true } };
export default defineConfig({ plugins: [react()], server: { proxy }, preview: { proxy } });
