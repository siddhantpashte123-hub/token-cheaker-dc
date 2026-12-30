import React, { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { parseTokens } from '../utils/tokens';
import { loadProfile, applyProfile, describeApplyResults, PRESENCES, THEMES, LOCALES, BIO_MAX } from '../utils/profile';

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

const AVATAR_MAX_BYTES = 10 * 1024 * 1024; // Discord's own avatar limit

const truncate = (text, n = 40) => (String(text).length > n ? `${String(text).slice(0, n)}…` : String(text));

const fmtDate = (iso) => (iso
  ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  : 'Unknown');

export default function ProfilePanel() {
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [activeToken, setActiveToken] = useState(''); // token held in memory after load
  const [profile, setProfile] = useState(null); // { user, settings }
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [clearBio, setClearBio] = useState(false);
  const [avatarPending, setAvatarPending] = useState(null); // { dataUri, name }
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [clearStatus, setClearStatus] = useState(false);
  const [presence, setPresence] = useState('');
  const [theme, setTheme] = useState('');
  const [locale, setLocale] = useState('');

  const [applying, setApplying] = useState(false);
  const [result, setResult] = useState(null);

  // Wipe every sensitive value from memory when the panel unmounts
  // (tab switch, Lock button, page close).
  useEffect(() => () => {
    setActiveToken('');
    setToken('');
    setProfile(null);
    setAvatarPending(null);
  }, []);

  const forget = () => {
    setActiveToken('');
    setToken('');
    setProfile(null);
    setLoadError(null);
    setResult(null);
    setDisplayName('');
    setBio('');
    setClearBio(false);
    setAvatarPending(null);
    setRemoveAvatar(false);
    setStatusText('');
    setClearStatus(false);
    setPresence('');
    setTheme('');
    setLocale('');
  };

  const resetFields = () => {
    setDisplayName(profile?.user?.displayName ?? '');
    setBio(profile?.user?.bio ?? '');
    setClearBio(false);
    setAvatarPending(null);
    setRemoveAvatar(false);
    setStatusText(profile?.settings?.statusText ?? '');
    setClearStatus(false);
    setPresence('');
    setTheme('');
    setLocale('');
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
        setBio(res.user.bio ?? '');
        setClearBio(false);
        setAvatarPending(null);
        setRemoveAvatar(false);
        setStatusText(res.settings?.statusText ?? '');
        setClearStatus(false);
        setPresence('');
        setTheme('');
        setLocale('');
        setToken(''); // never let the raw token linger in the visible field
      } else {
        setLoadError(res);
      }
    } finally {
      setLoading(false);
    }
  }

  const onAvatarFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting later
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > AVATAR_MAX_BYTES) {
      setResult({ ok: false, lines: [{ ok: false, text: 'Avatar must be an image under 10 MB (png / jpeg / gif / webp).' }], captcha: false });
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      setAvatarPending({ dataUri: String(event.target?.result || ''), name: file.name });
      setRemoveAvatar(false);
    };
    reader.readAsDataURL(file);
  };

  async function applyChanges() {
    if (!activeToken || !profile || applying) return;
    setApplying(true);
    setResult(null);
    try {
      const res = await applyProfile(
        activeToken,
        profile,
        {
          displayName,
          bio,
          clearBio,
          avatarDataUri: avatarPending?.dataUri ?? null,
          removeAvatar,
          statusText,
          clearStatus,
          presence,
          theme,
          locale,
        },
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
        setBio(res.user.bio ?? '');
        setClearBio(false);
        setAvatarPending(null);
        setRemoveAvatar(false);
        setStatusText(res.settings?.statusText ?? '');
        setClearStatus(false);
        setPresence('');
        setTheme('');
        setLocale('');
      }
      const report = res.results ?? {};
      setResult({
        ok: res.ok,
        lines: describeApplyResults(report),
        captcha: Boolean(report.user?.captcha || report.settings?.captcha),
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
    const nextBio = bio.trim();
    if (clearBio) {
      if (profile.user.bio) parts.push('bio → removed');
    } else if (nextBio && nextBio !== (profile.user.bio ?? '')) {
      parts.push(`bio → "${truncate(nextBio)}"`);
    }
    if (avatarPending) parts.push(`avatar → upload "${truncate(avatarPending.name, 24)}"`);
    if (removeAvatar && profile.user.hasCustomAvatar) parts.push('avatar → removed');
    if (clearStatus) parts.push('custom status → removed');
    else {
      const t = statusText.trim();
      if (t && t !== (profile.settings?.statusText ?? '')) parts.push(`status → "${truncate(t)}"`);
    }
    if (presence && presence !== profile.settings?.presence) {
      parts.push(`presence → ${PRESENCE_LABELS[presence]}`);
    }
    if (theme && theme !== profile.settings?.theme) {
      parts.push(`theme → ${theme}`);
    }
    if (locale && locale !== profile.settings?.locale) {
      parts.push(`locale → ${locale}`);
    }
    summary = parts.join('  ·  ');
  }

  const loadErrorMsg = loadError
    ? LOAD_ERROR_TEXT[loadError.kind]
      ?? (loadError.kind === 'invalid'
        ? `Token rejected by Discord${loadError.status ? ` (${loadError.status})` : ''}${loadError.error ? ` — ${loadError.error}` : ''}`
        : loadError.error ?? 'Request failed.')
    : null;

  const settingsOff = !profile || !profile.settings;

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
          {(profile.user.banner || profile.user.accentColor) && (
            <div
              className="profile-banner"
              style={profile.user.banner
                ? { backgroundImage: `url(${profile.user.banner})` }
                : { background: `#${(profile.user.accentColor ?? 0).toString(16).padStart(6, '0')}` }}
            />
          )}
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
            {profile.user.mfa && <span className="badge">2FA on</span>}
            {!profile.user.bot && profile.settings?.statusText && (
              <span className="badge status-text">Status: {profile.settings.statusText}</span>
            )}
            {!profile.user.bot && profile.settings === null && (
              <span className="badge warn">Settings unavailable — profile details only</span>
            )}
          </div>
          <ul className="list_group">
            <li className="list_item"><strong>Created:</strong> <span className="list_value">{fmtDate(profile.user.createdAt)}</span></li>
            <li className="list_item"><strong>Theme:</strong> <span className="list_value">{profile.settings?.theme ?? 'unknown'}</span></li>
            <li className="list_item"><strong>Locale:</strong> <span className="list_value">{profile.settings?.locale ?? 'unknown'}</span></li>
          </ul>

          {profile.user.bot ? (
            <p className="profile-note">
              <Icon name="alert" size={14} />
              Discord does not allow profile edits on bot accounts.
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
                  <div className="profile-label-row">
                    <label className="profile-label" htmlFor="pf-bio">Bio / About me</label>
                    <button
                      type="button"
                      className={`chip chip-mini ${clearBio ? 'active' : ''}`}
                      onClick={() => { setClearBio((v) => !v); if (!clearBio) setBio(''); }}
                      title="Remove the current bio on Apply"
                    >
                      <Icon name="x" size={11} /> Clear bio
                    </button>
                  </div>
                  <textarea
                    id="pf-bio"
                    className="profile-textarea"
                    maxLength={BIO_MAX}
                    placeholder={profile.user.bio || 'No bio set'}
                    value={clearBio ? '' : bio}
                    onChange={(e) => { setBio(e.target.value); if (e.target.value) setClearBio(false); }}
                  />
                </div>

                <div className="profile-row">
                  <span className="profile-label">Avatar</span>
                  <div className="profile-avatar-row">
                    <input type="file" id="avatar-file" accept="image/png,image/jpeg,image/gif,image/webp" className="hidden-input" onChange={onAvatarFile} />
                    <button type="button" className="chip" onClick={() => document.getElementById('avatar-file')?.click()}>
                      <Icon name="file" size={12} /> Change avatar
                    </button>
                    {avatarPending && (
                      <>
                        <img className="profile-avatar-preview" src={avatarPending.dataUri} alt="" />
                        <span className="profile-avatar-note">{truncate(avatarPending.name, 22)}</span>
                        <button type="button" className="chip chip-mini" onClick={() => setAvatarPending(null)}>
                          <Icon name="x" size={11} /> Cancel
                        </button>
                      </>
                    )}
                    {!avatarPending && profile.user.hasCustomAvatar && (
                      <button
                        type="button"
                        className={`chip chip-mini ${removeAvatar ? 'active' : ''}`}
                        onClick={() => setRemoveAvatar((v) => !v)}
                        title="Remove the current avatar on Apply"
                      >
                        <Icon name="trash" size={11} /> Remove avatar
                      </button>
                    )}
                  </div>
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
                      disabled={settingsOff}
                      onChange={(e) => { setStatusText(e.target.value); if (e.target.value) setClearStatus(false); }}
                    />
                    <button
                      type="button"
                      className={`chip ${clearStatus ? 'active' : ''}`}
                      disabled={settingsOff}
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
                      disabled={settingsOff}
                      onClick={() => setPresence('')}
                    >
                      Keep current
                    </button>
                    {PRESENCES.map((p) => (
                      <button
                        key={p}
                        type="button"
                        className={`chip ${presence === p ? 'active' : ''}`}
                        disabled={settingsOff}
                        onClick={() => setPresence(p)}
                      >
                        {PRESENCE_LABELS[p]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="profile-duo">
                  <div className="profile-row">
                    <span className="profile-label">App theme</span>
                    <div className="presence-chips">
                      <button
                        type="button"
                        className={`chip ${theme === '' ? 'active' : ''}`}
                        disabled={settingsOff}
                        onClick={() => setTheme('')}
                      >
                        Keep
                      </button>
                      {THEMES.map((t) => (
                        <button
                          key={t}
                          type="button"
                          className={`chip ${theme === t ? 'active' : ''}`}
                          disabled={settingsOff}
                          onClick={() => setTheme(t)}
                        >
                          {t === 'dark' ? 'Dark' : 'Light'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="profile-row">
                    <label className="profile-label" htmlFor="pf-locale">Language</label>
                    <select
                      id="pf-locale"
                      className="profile-select"
                      value={locale}
                      disabled={settingsOff}
                      onChange={(e) => setLocale(e.target.value)}
                    >
                      <option value="">Keep current</option>
                      {LOCALES.map((l) => <option key={l} value={l}>{l}</option>)}
                    </select>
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
                      check, not a bug in this tool. Change the display name / avatar once
                      in the official Discord app and save — after that it usually works
                      from here too.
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
