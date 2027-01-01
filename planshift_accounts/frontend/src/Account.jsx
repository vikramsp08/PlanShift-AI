import React, { useEffect, useState } from 'react';
import {
  User,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  LogOut,
  ShieldCheck,
  History,
  TrendingDown,
  TrendingUp,
  Plus,
  Check,
  LoaderCircle,
} from 'lucide-react';
import { call, hosted, setSession } from './session.js';

function PlanGraphic() {
  return (
    <svg
      className="ac-graphic"
      viewBox="0 0 450 232"
      role="img"
      aria-label="A database index connects a lookup to one matching row"
    >
      <defs>
        <linearGradient id="block" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#d9d4ff" />
          <stop offset="1" stopColor="#8d79f8" />
        </linearGradient>
        <linearGradient id="roof" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#d9d1ff" />
        </linearGradient>
        <pattern id="iso" width="66" height="36" patternUnits="userSpaceOnUse">
          <path d="M0 0L66 36M0 36L66 0" stroke="#cec6fc" strokeOpacity=".18" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="450" height="232" fill="url(#iso)" />
      <path
        d="M12 156L111 102L225 164L356 93L442 140M91 226L190 172M321 145L407 192"
        fill="none"
        stroke="#ab9cff"
        strokeWidth="2"
      />
      <path
        d="M9 117L110 62L224 124L358 51L440 96"
        fill="none"
        stroke="#cfc5ff"
        strokeDasharray="4 5"
      />
      {[
        [91, 140],
        [378, 101],
        [133, 155],
        [320, 166],
      ].map(([x, y], i) => (
        <g transform={'translate(' + x + ',' + y + ')'} key={i}>
          <path d="M-30 0L0 -16L30 0V9L0 25L-30 9Z" fill="#977ff7" stroke="#d8ccff" />
          <path d="M-30 0L0 -16L30 0L0 16Z" fill={i === 1 ? '#73f0d4' : '#c7bbff'} />
          <path d="M-11 -1L0 -7L11 -1L0 5Z" fill={i === 1 ? '#128c84' : '#7551d9'} />
        </g>
      ))}
      {[0, 1, 2].map((i) => (
        <g key={i} transform={'translate(222,' + (148 - i * 35) + ')'}>
          <path
            d="M-86 0L0 -46L86 0V17L0 63L-86 17Z"
            fill="url(#block)"
            stroke="#ede9ff"
            strokeWidth="1.5"
          />
          <path d="M0 46L86 0V17L0 63Z" fill="#9072f2" />
          <path
            d="M-86 0L0 -46L86 0L0 46Z"
            fill={i === 2 ? 'url(#roof)' : '#ccc1ff'}
            stroke="#fff"
            strokeWidth="1.2"
          />
          <path
            d="M15 46l24 -13"
            stroke="white"
            strokeWidth="3"
            strokeLinecap="round"
            opacity=".8"
          />
          <circle cx="66" cy="18" r="3" fill="#7bffd9" />
        </g>
      ))}
      <g transform="translate(222,78)">
        <path d="M-43 0L0 -23L43 0L0 23Z" fill="#b2a1fe" />
        <path d="M-43 -7L0 -30L43 -7L0 16Z" fill="#6343da" stroke="#fff" strokeWidth="1.5" />
        <path
          d="M-15 -7L-4 0L17 -12"
          stroke="#fff"
          strokeWidth="4"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <g fill="#72ffe3">
        <circle cx="32" cy="145" r="4" />
        <circle cx="81" cy="81" r="4" />
        <circle cx="409" cy="122" r="4" />
      </g>
    </svg>
  );
}
function Login({ onLogin, notice }) {
  const [creating, setCreating] = useState(false),
    [username, setName] = useState(''),
    [password, setPassword] = useState(''),
    [confirm, setConfirm] = useState(''),
    [show, toggle] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    setError('');
    if (creating && password !== confirm) {
      setError('Passwords do not match. Check both entries.');
      return;
    }
    setBusy(true);
    try {
      const account = await call(
        '/api/auth/' + (creating ? 'signup' : 'login'),
        { username: username.trim(), password },
        false,
        hosted && creating ? e.currentTarget.elements.invite.value.trim() : '',
      );
      onLogin(account);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const switchMode = () => {
    setCreating(!creating);
    setPassword('');
    setConfirm('');
    toggle(false);
    setError('');
  };
  return (
    <div className="ac-login">
      <main className="ac-shell">
        <div className="ac-hero">
          <div className="ac-logo">
            <Layers size={32} />
            PlanShift
          </div>
          <div className="ac-blurb">
            <h2>
              Spot slower queries
              <br />
              before release.
            </h2>
            <p>
              Compare PostgreSQL plans, measure index changes and keep your results in one place.
            </p>
          </div>
          <PlanGraphic />
          <div className="ac-local">
            <span />
            {hosted ? 'Hosted workspace' : 'Local workspace'}
          </div>
        </div>
        <div className="ac-side">
          <form onSubmit={submit} className="ac-form">
            <h1>{creating ? 'Create your account' : 'Welcome back'}</h1>
            <p>
              {creating
                ? 'Set up your own benchmark history.'
                : 'Sign in to your PlanShift workspace.'}
            </p>
            {notice && !error && (
              <p className="ac-notice" role="status">
                {notice}
              </p>
            )}
            <label htmlFor="username">Username</label>
            <div className="ac-field">
              <User size={17} />
              <input
                autoFocus
                autoComplete="username"
                placeholder="Your username"
                required
                id="username"
                type="text"
                minLength={3}
                maxLength={24}
                value={username}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            {creating && <small>3–24 letters, numbers or underscores</small>}
            <label htmlFor="password">Password</label>
            <div className="ac-field">
              <KeyRound size={17} />
              <input
                id="password"
                type={show ? 'text' : 'password'}
                autoComplete={creating ? 'new-password' : 'current-password'}
                required
                placeholder={creating ? 'At least 12 characters' : 'Your password'}
                minLength={12}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                aria-label={show ? 'Hide password' : 'Show password'}
                onClick={() => toggle(!show)}
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {creating && (
              <>
                <label htmlFor="confirm">Confirm password</label>
                <div className="ac-field">
                  <KeyRound size={17} />
                  <input
                    type={show ? 'text' : 'password'}
                    id="confirm"
                    placeholder="Repeat your password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                </div>
              </>
            )}
            {hosted && creating && (
              <>
                <label htmlFor="invite">Workspace invite code</label>
                <div className="ac-field">
                  <KeyRound size={17} />
                  <input type="password" id="invite" name="invite" autoComplete="off"
                    placeholder="Ask the workspace owner" required maxLength={256} />
                </div>
              </>
            )}
            {error && (
              <p className="ac-fail" role="alert">
                {error}
              </p>
            )}
            <button className="primary ac-submit" disabled={busy}>
              {busy ? (
                <LoaderCircle className="ps-spin" size={17} />
              ) : (
                <>
                  {creating ? 'Create account' : 'Sign in'}
                  <ArrowRight size={17} />
                </>
              )}
            </button>
            <div className="ac-switch">
              {creating ? 'Already have an account?' : 'New to PlanShift?'}{' '}
              <button disabled={busy} type="button" onClick={switchMode}>
                {creating ? 'Sign in' : 'Create account'}
              </button>
            </div>
          </form>
          <div className="ac-tip">
            <ShieldCheck size={15} /> {hosted ? 'Hosted on PostgreSQL. Use sample data only.' : 'Stored in your local PostgreSQL database'}
          </div>
        </div>
      </main>
    </div>
  );
}
export function Gate({ children }) {
  const [account, setAccount] = useState(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  function accept(data, info = '') {
    setSession(data);
    setAccount(data?.username ? data : null);
    setNotice(info);
    setError('');
    setLoading(false);
  }
  function announce() {
    try {
      localStorage.setItem('ps-change', String(Date.now()));
    } catch {}
  }
  async function verify() {
    try {
      accept(await call('/api/auth/session', undefined, false));
    } catch (e) {
      setError(e.message);
      setLoading(false);
    }
  }
  useEffect(() => {
    const expire = () => accept(null, 'Session changed. Sign in to continue.');
    const sync = (e) => {
      if (e.key === 'ps-change') {
        accept(null);
        setLoading(true);
        verify();
      }
    };
    const pages = (e) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener('storage', sync);
    window.addEventListener('pageshow', pages);
    window.addEventListener('ps:expired', expire);
    verify();
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('pageshow', pages);
      window.removeEventListener('ps:expired', expire);
    };
  }, []);
  useEffect(() => {
    if (!account) return;
    let active = true;
    const check = async () => {
      if (document.hidden) return;
      try {
        const now = await call('/api/auth/session', undefined, false);
        if (active && now.key !== account.key)
          accept(null, 'Session changed. Sign in to continue.');
      } catch {
        // A temporary connection problem does not mean the user signed out.
      }
    };
    const interval = setInterval(check, 60000);
    document.addEventListener('visibilitychange', check);
    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', check);
    };
  }, [account]);
  async function logout() {
    try {
      await call('/api/auth/logout', {});
      accept(null);
      announce();
    } catch (e) {
      setError('Could not confirm sign out. Check the connection and retry.');
    }
  }
  if (loading)
    return (
      <div className="ac-wait">
        <LoaderCircle className="ps-spin" size={19} />
        Opening your workspace…
      </div>
    );
  if (!account && error)
    return (
      <div className="ac-wait">
        {error}
        <button className="primary" onClick={() => location.reload()}>
          Retry
        </button>
      </div>
    );
  if (!account)
    return (
      <Login
        notice={notice}
        onLogin={(data) => {
          accept(data);
          announce();
        }}
      />
    );
  return (
    <React.Fragment key={account.key}>
      {error && (
        <div className="ps-error" role="alert">
          {error}
        </div>
      )}
      {children(account, logout)}
    </React.Fragment>
  );
}
export function UserControl({ account, logout }) {
  return (
    <div className="ac-control">
      <span className="ac-avatar">{account.username.slice(0, 1)}</span>
      <b title={account.username}>{account.username}</b>
      <button type="button" onClick={logout}>
        <LogOut size={15} />
        Sign out
      </button>
    </div>
  );
}
export function Summary({ totals }) {
  return (
    <div className="ac-stats">
      {[
        [History, 'Saved queries', totals.total],
        [TrendingDown, 'Improved', totals.improved],
        [TrendingUp, 'Regressions', totals.regressions],
      ].map(([Icon, title, n]) => (
        <div key={title}>
          <Icon size={17} />
          <span>{title}</span>
          <strong>{n}</strong>
        </div>
      ))}
    </div>
  );
}
export function AddTiming({ onSave, busy }) {
  const [open, setOpen] = useState(false),
    [error, setError] = useState(''),
    [saving, setSaving] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setError('');
    const f = new FormData(e.currentTarget);
    setSaving(true);
    try {
      await call('/queries', {
        query_text: f.get('sql'),
        before_ms: Number(f.get('before')),
        after_ms: Number(f.get('after')),
      });
      setOpen(false);
      await onSave();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="ac-manual">
      <button
        className="ac-toggle"
        onClick={() => {
          setError('');
          setOpen(!open);
        }}
        aria-expanded={open}
        disabled={busy || saving}
      >
        <Plus size={15} />
        {open ? 'Close form' : 'Add manual timing'}
      </button>
      {open && (
        <form onSubmit={submit}>
          <label>
            SQL text
            <textarea
              name="sql"
              required
              maxLength={10000}
              placeholder="SELECT * FROM orders WHERE id = 42"
            />
          </label>
          <label>
            Before (ms)
            <input
              name="before"
              type="number"
              min=".000001"
              max="1000000000000"
              step="any"
              required
            />
          </label>
          <label>
            After (ms)
            <input
              name="after"
              type="number"
              min=".000001"
              max="1000000000000"
              step="any"
              required
            />
          </label>
          <button className="primary" disabled={saving || busy}>
            <Check size={15} />
            Save timing
          </button>
          <small>
            SQL is stored as text and never executed. Remove passwords and personal data first.
          </small>
          {error && (
            <p role="alert" className="ac-fail">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
