import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './account.js'; // first: coming back from Google changes the address
import App from './App.jsx';
import '@fontsource-variable/plus-jakarta-sans/wght.css';
import './styles.css';

// Handy for support/debugging: which deploy is this tab running?
window.__SPLITBOX_BUILD__ = __BUILD_ID__;

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
