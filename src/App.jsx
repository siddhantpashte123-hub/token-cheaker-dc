import React, { useEffect, useRef, useState } from 'react';
import { checkToken } from './utils/checker';
import { maskToken, maskValue, parseTokens } from './utils/tokens';
import { verifyEnvironmentSecurity } from './utils/security';
import { isUnlockedSession, setUnlockedSession, clearUnlockedSession } from './utils/access';
import LockScreen from './components/LockScreen.jsx';
import ProfilePanel from './components/ProfilePanel.jsx';
import Backdrop from './components/Backdrop.jsx';
import Icon from './components/Icon.jsx';

const CONCURRENCY = 3;

const fmtDate = (iso) => (iso
  ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  : 'Unknown');

function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Account objects exported/copied NEVER contain the raw token — only the
// fields Discord returned, which is what makes sharing results safe-ish.
function safeAccount(account) {
  const { avatar, ...safe } = account ?? {};
  return safe;
}

export default function App() {
  const [unlocked, setUnlocked] = useState(() => isUnlockedSession());
  const [mode, setMode] = useState('check'); // 'check' | 'profile'
  const [input, setInput] = useState('');
  const [fileTokens, setFileTokens] = useState([]);
  const [results, setResults] = useState([]); // { id, masked, outcome }
  const [visibility, setVisibility] = useState({});
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [filter, setFilter] = useState('all'); // all | valid | invalid
  const [sortValidFirst, setSortValidFirst] = useState(false);
  const [search, setSearch] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const abortRef = useRef(null);
  const idRef = useRef(0);
  const busyRef = useRef(false); // sync guard — state alone can't stop a same-tick double click

  // Transient toast messages (auto-dismiss).
  const [toasts, setToasts] = useState([]);
  const pushToast = (message, ok = true) => {
    const id = idRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, message, ok }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 2600);
  };

  useEffect(() => { verifyEnvironmentSecurity(); }, []);

  // Wipe sensitive state when the component unmounts.
  useEffect(() => () => {
    abortRef.current?.abort();
    setInput('');
    setFileTokens([]);
    setResults([]);
  }, []);

  const validCount = results.filter((r) => r.outcome.ok).length;
  const invalidCount = results.length - validCount;

  const stop = () => abortRef.current?.abort();

  const clearAll = () => {
    stop();
    setResults([]);
    setVisibility({});
    setInput('');
    setFileTokens([]);
    setProgress({ done: 0, total: 0 });
    pushToast('Cleared results and input');
  };

  async function check() {
    if (running || busyRef.current) return;
    busyRef.current = true;
    // Copy into a local array — never mutate React state while iterating.
    const tokens = fileTokens.length ? [...fileTokens] : parseTokens(input);
    if (!tokens.length) {
      setResults([{ id: -1, type: 'alert', masked: '', outcome: { ok: false, kind: 'empty' } }]);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setResults([]);
    setVisibility({});
    setProgress({ done: 0, total: tokens.length });

    const collected = [];
    let cursor = 0;
    let done = 0;

    const worker = async () => {
      while (!controller.signal.aborted) {
        const i = cursor++;
        if (i >= tokens.length) return;
        const token = tokens[i];
        const outcome = await checkToken(token, controller.signal);
        if (controller.signal.aborted) return;
        collected.push({ id: idRef.current++, masked: maskToken(token), outcome });
        // Best-effort wipe of our local copy.
        tokens[i] = null;
        done += 1;
        setProgress({ done, total: tokens.length });
        setResults([...collected]);
      }
    };

    try {
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, tokens.length) }, worker));
    } finally {
      tokens.fill(null);
      setFileTokens([]);
      setInput('');
      setRunning(false);
      abortRef.current = null;
      busyRef.current = false;
    }
  }

  const readFileTokens = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const tokens = parseTokens(String(event.target?.result || ''));
      setFileTokens(tokens);
      setInput(tokens.length ? `${tokens.length} token(s) loaded from file (hidden)` : '');
      if (tokens.length) pushToast(`Loaded ${tokens.length} token(s) from file`);
    };
    reader.readAsText(file);
  };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file later
    readFileTokens(file);
  };

  const onDropFile = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (running) return;
    readFileTokens(e.dataTransfer?.files?.[0]);
  };

  const copyText = async (text, label = 'Copied to clipboard') => {
    try {
      await navigator.clipboard.writeText(text);
      pushToast(label);
    } catch {
      pushToast('Copy failed — clipboard is blocked on this origin', false);
    }
  };

  const removeResult = (id) => setResults((prev) => prev.filter((r) => r.id !== id));

  const toggleVisibility = (id, field) =>
    setVisibility((p) => ({ ...p, [`${id}-${field}`]: !p[`${id}-${field}`] }));

  const exportJson = () => {
    const valid = results.filter((r) => r.outcome.ok).map((r) => safeAccount(r.outcome.account));
    download('discord-accounts.json', JSON.stringify(valid, null, 2), 'application/json');
  };

  const exportCsv = () => {
    const valid = results.filter((r) => r.outcome.ok).map((r) => r.outcome.account);
    const head = 'tag,username,id,email,verified,locale,phone,phoneLocked';
    const rows = valid.map((a) => [a.tag, a.username, a.id, a.email, a.verified, a.locale, a.phone, a.phoneLocked]
      .map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','));
    download('discord-accounts.csv', [head, ...rows].join('\n'), 'text/csv');
    pushToast(`Exported ${valid.length} account(s) — CSV`);
  };

  const visibleResults = results.filter((item) => {
    if (item.type === 'alert') return true;
    if (filter === 'valid' && !item.outcome.ok) return false;
    if (filter === 'invalid' && item.outcome.ok) return false;
    if (search) {
      const hay = `${item.outcome.account?.tag ?? ''} ${item.outcome.account?.id ?? ''} ${item.masked}`.toLowerCase();
      if (!hay.includes(search.toLowerCase())) return false;
    }
    return true;
  });

  if (sortValidFirst) {
    visibleResults.sort((a, b) => Number(b.outcome.ok ?? false) - Number(a.outcome.ok ?? false));
  }

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  const inputCount = fileTokens.length || parseTokens(input).length;

  const handleUnlock = () => { setUnlockedSession(); setUnlocked(true); };
  const handleLock = () => { stop(); clearUnlockedSession(); setUnlocked(false); };

  if (!unlocked) {
    return <LockScreen onUnlock={handleUnlock} />;
  }

  return (
    <div className="app-shell">
      <Backdrop />
      <header className="app-header">
        <div className="brand-row">
          <span className="brand-mark" aria-hidden="true">B</span>
          <div className="brand-text">
            <h1>BLUE</h1>
            <span className="brand-tag">Token Checker</span>
          </div>
        </div>
        <div className="header-right">
          <div className="header-stats">
            <span className="stat stat-valid"><strong>{validCount}</strong> valid</span>
            <span className="stat stat-invalid"><strong>{invalidCount}</strong> invalid</span>
          </div>
          <button className="lock-btn" onClick={handleLock} title="Lock tool again">
            <Icon name="lock" size={13} />
            <span>Lock</span>
          </button>
        </div>
      </header>

      <main className="container">
        <nav className="mode-tabs" role="tablist" aria-label="Tool mode">
          <button role="tab" aria-selected={mode === 'check'} className={`chip ${mode === 'check' ? 'active' : ''}`} onClick={() => setMode('check')}>
            <Icon name="shield" size={13} /> Checker
          </button>
          <button role="tab" aria-selected={mode === 'profile'} className={`chip ${mode === 'profile' ? 'active' : ''}`} onClick={() => setMode('profile')}>
            <Icon name="user" size={13} /> Profile
          </button>
        </nav>

        {mode === 'check' ? (
          <>
        <div className={`main${dragOver ? ' drag-over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); if (!running) setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDropFile}
        >
          <textarea
            className="input_main"
            placeholder={'Paste tokens here — one per line\nOr use "Load from File" (file tokens stay hidden)'}
            value={input}
            disabled={running}
            onChange={(e) => { setInput(e.target.value); setFileTokens([]); }}
          />
          <div className="input-meta">
            <span className="token-count">{inputCount} token(s) detected</span>
            <span className="drop-hint">or drop a .txt file here</span>
          </div>
          <div className="buttons">
            {running ? (
              <button className="default_button danger-btn" onClick={stop}>
                <Icon name="square" size={13} /> Stop
              </button>
            ) : (
              <button className="default_button" onClick={check}>
                Check Tokens <Icon name="arrow" size={14} />
              </button>
            )}
            <input type="file" id="file" accept=".txt,text/plain" className="hidden-input" onChange={handleFile} />
            <button className="default_button secondary" disabled={running}
              onClick={() => document.getElementById('file')?.click()}>
              <Icon name="file" size={13} /> Load from File
            </button>
            <button className="default_button secondary" disabled={running || (!input && !fileTokens.length)}
              onClick={() => { setInput(''); setFileTokens([]); }}>
              <Icon name="x" size={13} /> Clear Input
            </button>
          </div>
          {progress.total > 0 && (
            <div className="progress-wrap" aria-live="polite">
              <div className="progress-bar" style={{ width: `${pct}%` }} />
              <span>{Math.min(progress.done, progress.total)} / {progress.total} checked</span>
            </div>
          )}
        </div>

        {results.length > 0 && (
          <div className="toolbar">
            <div className="filter-buttons">
              {['all', 'valid', 'invalid'].map((f) => (
                <button key={f} className={`chip ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
                  {f[0].toUpperCase() + f.slice(1)}
                </button>
              ))}
              <button
                className={`chip ${sortValidFirst ? 'active' : ''}`}
                title="Sort valid accounts first"
                onClick={() => setSortValidFirst((v) => !v)}
              >
                Valid first
              </button>
            </div>
            <div className="search-wrap">
              <Icon name="search" size={14} />
              <input className="search-input" placeholder="Search tag / ID / token…"
                value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div className="toolbar-actions">
              <button className="chip" onClick={exportJson} disabled={!validCount}><Icon name="download" size={13} /> JSON</button>
              <button className="chip" onClick={exportCsv} disabled={!validCount}><Icon name="download" size={13} /> CSV</button>
              <button className="chip" onClick={() => copyText(JSON.stringify(
                results.filter((r) => r.outcome.ok).map((r) => safeAccount(r.outcome.account)), null, 2))}
                disabled={!validCount}>
                <Icon name="copy" size={13} /> Copy Valid
              </button>
              <button className="chip danger-chip" onClick={clearAll} disabled={running}><Icon name="trash" size={13} /> Clear</button>
            </div>
          </div>
        )}

        <section className="accounts-area">
          <div className="results">
            {results.length === 0 ? (
              <div className="no-results">Paste tokens to begin.</div>
            ) : visibleResults.length === 0 ? (
              <div className="no-results">Nothing matches this filter.</div>
            ) : (
              visibleResults.map((item) => {
                if (item.type === 'alert') {
                  return (
                    <div key={item.id} className="alert-card">
                      <span className="alert"><Icon name="alert" size={14} /> No tokens provided — paste tokens or load a .txt file first.</span>
                    </div>
                  );
                }

                const { outcome, masked, id } = item;
                const failed = !outcome.ok;

                return (
                  <div key={id} className="account-card" data-status={failed ? 'invalid' : 'valid'}>
                    <div className={`status-dot ${failed ? 'status-offline' : 'status-online'}`} />

                    {!outcome.ok ? (
                      <>
                        <div className="account-top">
                          <img className="account-avatar" src="https://cdn.discordapp.com/embed/avatars/0.png?size=256" alt="" />
                          <div className="account-info">
                            <div className="account-username">
                              {outcome.kind === 'rate-limited' ? 'Rate Limited'
                                : outcome.kind === 'error' ? 'Request Failed'
                                : 'Invalid Token'}
                            </div>
                            <div className="account-sub"><code className="token-code">{masked}</code></div>
                          </div>
                        </div>
                        <div className="badges">
                          <span className="badge status">Offline</span>
                          <span className="badge">{outcome.kind === 'rate-limited' ? '429 — try fewer tokens / wait and retry'
                            : outcome.kind === 'error' ? outcome.error
                            : `Rejected by Discord${outcome.status ? ` (${outcome.status})` : ''}`}</span>
                        </div>
                        <div className="card-buttons">
                          <button className="delete-btn" title="Remove" onClick={() => removeResult(id)}><Icon name="trash" size={15} /></button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="account-top">
                          <img className="account-avatar" src={outcome.account.avatar} alt="" style={outcome.account.accentColor ? { borderColor: `#${outcome.account.accentColor.toString(16).padStart(6, '0')}` } : undefined} />
                          <div className="account-info">
                            <div className="account-username">{outcome.account.tag}</div>
                            <div className="account-sub">{outcome.account.id}</div>
                          </div>
                        </div>
                        <div className="badges">
                          <span className="badge status">Online</span>
                          <span className="badge valid">Valid</span>
                          {outcome.account.phoneLocked === true && <span className="badge warn">Phone Locked</span>}
                          {outcome.account.phoneLocked === false && <span className="badge">Not Phone Locked</span>}
                        </div>
                        <ul className="list_group">
                          <li className="list_item"><strong>Token:</strong> <code className="token-code">{masked}</code></li>
                          <li className="list_item">
                            <strong>Email:</strong>
                            <span className="sensitive-field">
                              <span className="list_value">{visibility[`${id}-email`] ? outcome.account.email : maskValue(outcome.account.email)}</span>
                              <button className="eye-btn" title={visibility[`${id}-email`] ? 'Hide' : 'Show'}
                                onClick={() => toggleVisibility(id, 'email')}>
                                {visibility[`${id}-email`] ? <Icon name="eye-off" size={15} /> : <Icon name="eye" size={15} />}
                              </button>
                            </span>
                          </li>
                          <li className="list_item"><strong>Verified:</strong> <span className="list_value">{outcome.account.verified}</span></li>
                          <li className="list_item"><strong>Created:</strong> <span className="list_value">{fmtDate(outcome.account.createdAt)}</span></li>
                          <li className="list_item"><strong>Locale:</strong> <span className="list_value">{outcome.account.locale}</span></li>
                          <li className="list_item">
                            <strong>Phone:</strong>
                            <span className="sensitive-field">
                              <span className="list_value">{visibility[`${id}-phone`] ? outcome.account.phone : maskValue(outcome.account.phone)}</span>
                              <button className="eye-btn" title={visibility[`${id}-phone`] ? 'Hide' : 'Show'}
                                onClick={() => toggleVisibility(id, 'phone')}>
                                {visibility[`${id}-phone`] ? <Icon name="eye-off" size={15} /> : <Icon name="eye" size={15} />}
                              </button>
                            </span>
                          </li>
                          <li className="list_item">
                            <strong>Phone Locked:</strong>
                            <span className="list_value">
                              {outcome.account.phoneLocked === null ? 'Unknown' : outcome.account.phoneLocked ? 'Yes' : 'No'}
                            </span>
                          </li>
                        </ul>
                        <div className="card-buttons">
                          <button className="default_button compact" onClick={() => copyText(JSON.stringify(safeAccount(outcome.account), null, 2))}>
                            Copy
                          </button>
                          <button className="delete-btn" title="Remove" onClick={() => removeResult(id)}><Icon name="trash" size={15} /></button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
          </>
        ) : (
          <ProfilePanel />
        )}

        <p className="disclaimer">
          Only use tokens you own or are authorised to test — using someone
          else&apos;s token can violate Discord&apos;s Terms of Service. Tokens are kept
          in memory only, masked in the UI, never sent anywhere except Discord,
          and wiped on tab switch or lock. The Profile tab edits the real
          account behind the token (display name, status, presence) — same rule:
          your tokens only. Never paste tokens into a site you don&apos;t trust.
        </p>
      </main>

      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.ok ? 'ok' : 'err'}`}>
            <Icon name={t.ok ? 'check' : 'alert'} size={14} /> {t.message}
          </div>
        ))}
      </div>

      <footer className="site-footer">
        <div className="footer-row">
          <div className="footer-brand">
            <span className="brand-mark small" aria-hidden="true">B</span>
            <div>
              <div className="footer-name">BLUE</div>
              <div className="footer-dim">Best tools made by Blue · ©2026</div>
            </div>
          </div>
          <nav className="footer-links">
            <a href="https://github.com/siddhantpashte123-hub/token-cheaker-dc" target="_blank" rel="noreferrer">GitHub</a>
            <a href="#" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Back to top</a>
          </nav>
        </div>
        <div className="giant-word" aria-hidden="true">
          <span>B</span><span>L</span><span className="accent">U</span><span>E</span>
        </div>
      </footer>
    </div>
  );
}
