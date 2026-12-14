import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Indicator } from './Indicator';
import './styles.css';

const isIndicator = window.location.hash === '#indicator';
if (isIndicator) document.body.classList.add('indicator');

const root = document.getElementById('root');
if (!root) throw new Error('missing #root');

createRoot(root).render(<StrictMode>{isIndicator ? <Indicator /> : <App />}</StrictMode>);
