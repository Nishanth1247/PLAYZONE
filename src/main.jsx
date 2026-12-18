import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';

if (import.meta.env.DEV) {
  import('./lib/supabaseClient.js')
    .then(({ verifySupabaseConnection }) => verifySupabaseConnection())
    .catch((err) => {
      console.warn('[Supabase] Dev connectivity check skipped:', err?.message || err);
    });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
