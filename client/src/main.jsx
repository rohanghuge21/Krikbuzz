import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(console.warn);

createRoot(document.getElementById('root')).render(<App />);
