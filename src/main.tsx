import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import './styles/index.css';

const container = document.getElementById('root');
if (!container) throw new Error('KnightScope could not find its root element.');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

