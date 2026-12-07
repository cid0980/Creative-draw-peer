/* @refresh reload */
import { render } from 'solid-js/web';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import App from './App';

// Register auto-updating PWA Service Worker
registerSW({ immediate: true });

const root = document.getElementById('root');

if (!root) {
  throw new Error('Root element #root not found');
}

render(() => <App />, root);
