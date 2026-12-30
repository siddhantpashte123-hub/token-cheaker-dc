import React, { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { parseTokens } from '../utils/tokens';
import { loadProfile, applyProfile, describeApplyResults, PRESENCES } from '../utils/profile';

const PRESENCE_LABELS = {
  online: 'Online',
  idle: 'Idle',
  dnd: 'Do Not Disturb',
  invisible: 'Invisible',
};

const LOAD_ERROR_TEXT = {
  empty: 'Paste a token first.',
  'rate-limited': 'Rate limited by Discord — wait a moment and press Load again.',
  aborted: 'Stopped.',
};

export default function ProfilePanel() {
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [activeToken, setActiveToken] = useState(''); // token held in memory after load
  const [profile, setProfile] = useState(null); // { user, settings }
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const [displayName, setDisplayName] = useState('');
  const [statusText, setStatusText] = useState('');
  const [clearStatus, setClearStatus] = useState(false);
  const [presence, setPresence] = useState('');

  const [applying, setApplying] = useState(false);
  const [result, setResult] = useState(null);

  // Wipe every sensitive value from memory when the panel unmounts
  // (tab switch, Lock button, page close).
  useEffect(() => () => {
    setActiveToken('');
    setToken('');
    setProfile(null);
  }, []);

  const forget = () => {
    setActiveToken('');
    setToken('');
    setProfile(null);
    setLoadError(null);
    setResult(null);
    setDisplayName('');
    setStatusText('');
    setClearStatus(false);
    setPresence('');
  };

  const resetFields = () => {
    setDisplayName(profile?.user?.displayName ?? '');
    setStatusText(profile?.settings?.statusText ?? '');
    setClearStatus(false);
    setPresence('');
    setResult(null);
  };

  async function load() {
    const [one] = parseTokens(token);
    if (!one) {
      setLoadError({ kind: 'empty' });
      return;
    }
    setLoading(true);
    setLoadError(null);
    setProfile(null);
    setResult(null);
    try {
      const res = await loadProfile(one);
      if (res.ok) {
        setActiveToken(one);
        setProfile({ user: res.user, settings: res.settings });
        setDisplayName(res.user.displayName ?? '');
        setStatusText(res.settings?.statusText ?? '');
        setClearStatus(false);
        setPresence('');
        setToken(''); // never let the raw token linger in the visible field
      } else {
        setLoadError(res);
      }
    } finally {
      setLoading(false);
    }
  }

  async function applyChanges() {
    if (!activeToken || !profile || applying) return;
    setApplying(true);
    setResult(null);
    try {
      const res = await applyProfile(
        activeToken,
        profile,
        { displayName, statusText, clearStatus, presence },
      );

      if (res.kind === 'empty' || res.kind === 'validation' || res.kind === 'error') {
        setResult({
          ok: false,
          lines: [{
            ok: false,
            text: res.kind === 'empty'
              ? 'Nothing to change — every field already matches the account.'
              : res.error ?? 'Update failed.',
          }],
          captcha: false,
        });
        return;
      }
      if (res.kind === 'aborted') {
        setResult({ ok: false, lines: [{ ok: false, text: 'Stopped.' }], captcha: false });
        return;
      }

      // 'applied' or 'partial' — sync the form with the freshly loaded state
      // so the user sees exactly what the account looks like now.
      if (res.user) {
        setProfile({ user: res.user, settings: res.settings });
        setDisplayName(res.user.displayName ?? '');
        setStatusText(res.settings?.statusText ?? '');
        setClearStatus(false);
        setPresence('');
      }
      const report = res.results ?? {};
      setResult({
        ok: res.ok,
        lines: describeApplyResults(report),
        captcha: Boolean(report.name?.captcha || report.settings?.captcha),
      });
    } finally {
      setApplying(false);
    }
  }

  // Plain-language summary of exactly what Apply would change.
  let summary = '';
  if (profile && !profile.user.bot) {
    const parts = [];
    const nextName = displayName.trim();
    if (nextName && nextName !== (profile.user.displayName ?? '')) {
      parts.push(`display name → "${nextName}"`);
    }
    if (clearStatus) parts.push('custom status → removed');
    else {
      const t = statusText.trim();
      if (t && t !== (profile.settings?.statusText ?? '')) parts.push(`status → "${t}"`);
    }
    if (presence && presence !== profile.settings?.presence) {
      parts.push(`presence → ${PRESENCE_LABELS[presence]}`);
    }
    summary = parts.join('  ·  ');
  }

  const loadErrorMsg = loadError
    ? LOAD_ERROR_TEXT[loadError.kind]
      ?? (loadError.kind === 'invalid'
        ? `Token rejected by Discord${loadError.status ? ` (${loadError.status})` : ''}${loadError.error ? ` — ${loadError.error}` : ''}`
        : loadError.error ?? 'Request failed.')
    : null;

  return (
    <section className="profile-area">
      <div className="main">
        <div className="profile-token-row">
          <div className="profile-field">
            <Icon name="key" size={15} className="profile-key-icon" />
            <input
              className="profile-token-input"
              type={showToken ? 'text' : 'password'}
              placeholder="Paste one token"
              value={token}
              disabled={loading}
              autoComplete="off"
              spellCheck="false"
              onChange={(e) => setToken(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') load(); }}
            />
            <button
              type="button"
              className="profile-eye"
              title={showToken ? 'Hide token' : 'Show token'}
              onClick={() => setShowToken((v) => !v)}
            >
              <Icon name={showToken ? 'eye-off' : 'eye'} size={15} />
            </button>
          </div>
          <button className="default_button" onClick={load} disabled={loading || !token.trim()}>
            {loading ? <>Loading…</> : <>Load <Icon name="arrow" size={14} /></>}
          </button>
        </div>
        <p className="profile-hint">
          One token at a time. After Load the token clears from this field and
          stays in memory only until you switch tabs, lock, or press Forget token.
        </p>
      </div>

      {loadErrorMsg && (
        <div className="alert-card">
          <span className="alert"><Icon name="alert" size={14} /> {loadErrorMsg}</span>
        </div>
      )}

      {profile && (
        <div className="account-card" data-status="valid">
          <div className="account-top">
            <img className="account-avatar" src={profile.user.avatar} alt="" />
            <div className="account-info">
              <div className="account-username">{profile.user.tag}</div>
              <div className="account-sub">{profile.user.id}</div>
            </div>
          </div>
          <div className="badges">
            <span className="badge valid">Valid</span>
            {profile.user.bot
              ? <span className="badge warn">Bot token</span>
              : <span className="badge">{PRESENCE_LABELS[profile.settings?.presence] ?? 'Presence unknown'}</span>}
            {!profile.user.bot && profile.settings?.statusText && (
              <span className="badge status-text">Status: {profile.settings.statusText}</span>
            )}
            {!profile.user.bot && profile.settings === null && (
              <span className="badge warn">Settings unavailable — display name only</span>
            )}
          </div>

          {profile.user.bot ? (
            <p className="profile-note">
              <Icon name="alert" size={14} />
              Discord does not allow display-name or status edits on bot accounts.
            </p>
          ) : (
            <>
              <div className="profile-form">
                <div className="profile-row">
                  <label className="profile-label" htmlFor="pf-name">Display name</label>
                  <input
                    id="pf-name"
                    className="profile-input"
                    maxLength={32}
                    placeholder={profile.user.displayName ?? 'Not set'}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </div>

                <div className="profile-row">
                  <label className="profile-label" htmlFor="pf-status">Custom status</label>
                  <div className="profile-status-row">
                    <input
                      id="pf-status"
                      className="profile-input"
                      maxLength={128}
                      placeholder={profile.settings
                        ? (profile.settings.statusText ?? 'No status set')
                        : 'Unavailable'}
                      value={statusText}
                      disabled={!profile.settings}
                      onChange={(e) => { setStatusText(e.target.value); if (e.target.value) setClearStatus(false); }}
                    />
                    <button
                      type="button"
                      className={`chip ${clearStatus ? 'active' : ''}`}
                      disabled={!profile.settings}
                      onClick={() => setClearStatus((v) => !v)}
                      title="Remove the current custom status on Apply"
                    >
                      <Icon name="x" size={12} /> Clear status
                    </button>
                  </div>
                </div>

                <div className="profile-row">
                  <span className="profile-label">Presence</span>
                  <div className="presence-chips">
                    <button
                      type="button"
                      className={`chip ${presence === '' ? 'active' : ''}`}
                      disabled={!profile.settings}
                      onClick={() => setPresence('')}
                    >
                      Keep current
                    </button>
                    {PRESENCES.map((p) => (
                      <button
                        key={p}
                        type="button"
                        className={`chip ${presence === p ? 'active' : ''}`}
                        disabled={!profile.settings}
                        onClick={() => setPresence(p)}
                      >
                        {PRESENCE_LABELS[p]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {summary && <p className="profile-summary">Will apply: {summary}</p>}

              <div className="profile-actions">
                <button className="default_button" onClick={applyChanges} disabled={applying || !summary}>
                  {applying ? <>Applying…</> : <>Apply changes <Icon name="check" size={14} /></>}
                </button>
                <button className="default_button secondary" onClick={resetFields} disabled={applying}>
                  <Icon name="x" size={13} /> Reset fields
                </button>
                <button className="default_button secondary" onClick={forget} disabled={applying}>
                  <Icon name="trash" size={13} /> Forget token
                </button>
              </div>

              {result && (
                <div className={`profile-msg-box ${result.ok ? 'ok' : 'bad'}`}>
                  {result.lines.map((line, i) => (
                    <p key={i} className={`profile-msg ${line.ok ? 'ok' : 'bad'}`}>
                      <Icon name={line.ok ? 'check' : 'alert'} size={14} /> {line.text}
                    </p>
                  ))}
                  {result.captcha && (
                    <p className="profile-captcha-tip">
                      <Icon name="shield" size={14} /> Tip: this is Discord&apos;s anti-abuse
                      check, not a bug in this tool. Change the display name once in the
                      official Discord app and save — after that it usually works from
                      here too.
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
