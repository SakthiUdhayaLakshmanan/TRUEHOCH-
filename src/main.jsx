import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './styles.css';
import { configured } from './lib/supabase';
import { AppProvider } from './AppContext';
import App from './App';
import { initResponsiveTables } from './lib/responsiveTables';

initResponsiveTables();

function NotConfigured() {
  return (
    <div className="auth">
      <div className="card">
        <div className="logo">TRUEHOCH<small>Technologies · Leave Tracker</small></div>
        <h2>Setup needed</h2>
        <p className="mu">The app is not connected to Supabase yet. Create a <code>.env</code> file (copy <code>.env.example</code>) with
          <code> VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, or add them as Environment Variables in Vercel, then restart / redeploy.</p>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {configured ? (
      <BrowserRouter>
        <AppProvider><App /></AppProvider>
      </BrowserRouter>
    ) : <NotConfigured />}
  </StrictMode>,
);
