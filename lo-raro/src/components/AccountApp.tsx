'use client';

import Link from 'next/link';
import { type FormEvent, type ReactNode, useEffect, useId, useState } from 'react';
import { PASSWORD_MIN, USERNAME_MAX, checkPassword, checkUsername } from '@/lib/account-rules';
import type { AccountInfo, AuthPayload } from '@/lib/api-types';
import { refreshAccount, setAccount, useAccount } from '@/lib/client/account';
import { api } from '@/lib/client/api';
import { TrophyIcon } from './NavMenu';

type Tab = 'entrar' | 'crear' | 'recuperar';

/** Página /cuenta: entrar, crear cuenta, recuperar, y lo de la cuenta cuando ya entraste. */
export function AccountApp() {
  const { status, account } = useAccount();
  const [tab, setTab] = useState<Tab>('entrar');
  // Código de recuperación recién creado: se muestra una sola vez, antes que nada.
  const [freshCode, setFreshCode] = useState<{ code: string; adopted: number; isNew: boolean } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void refreshAccount(true);
    // ?crear abre directo el formulario de cuenta nueva (desde los resultados o el ranking).
    const t = setTimeout(() => {
      if (new URLSearchParams(window.location.search).has('crear')) setTab('crear');
    }, 0);
    return () => clearTimeout(t);
  }, []);

  function loggedIn(data: AuthPayload, kind: Tab) {
    setAccount(data.account);
    if (data.recoveryCode) {
      setFreshCode({ code: data.recoveryCode, adopted: data.adopted ?? 0, isNew: kind === 'crear' });
    } else {
      setNotice(
        data.adopted
          ? `Entraste. ${data.adopted === 1 ? 'La partida que jugaste en este navegador pasó' : `Las ${data.adopted} partidas que jugaste en este navegador pasaron`} a tu cuenta.`
          : 'Entraste. ¡A cavar!',
      );
    }
  }

  if (freshCode && account) {
    return <RecoveryCodeCard {...freshCode} username={account.username} onDone={() => setFreshCode(null)} />;
  }

  if (status === 'unknown') return <p className="text-dust">Buscando tu casco…</p>;

  if (status === 'disabled') {
    return (
      <div>
        <h1 className="font-display text-2xl text-bone">Cuentas y rankings</h1>
        <p className="mt-3 text-dust">
          Las cuentas y los rankings se habilitan muy pronto. Mientras tanto, la excavación de hoy se juega igual, sin
          cuenta.
        </p>
        <Link href="/" className="btn-lamp mt-5 inline-flex">
          Ir a la excavación de hoy
        </Link>
      </div>
    );
  }

  if (status === 'in' && account) {
    return <AccountHome account={account} notice={notice} onCode={(code) => setFreshCode({ code, adopted: 0, isNew: false })} />;
  }

  return (
    <div>
      <h1 className="font-display text-2xl text-bone sm:text-3xl">
        {tab === 'crear' ? 'Creá tu cuenta de minero' : tab === 'recuperar' ? 'Recuperá tu cuenta' : 'Entrá a tu cuenta'}
      </h1>
      <p className="mt-2 text-dust">
        {tab === 'recuperar'
          ? 'Con el código de recuperación que te dimos al crear la cuenta.'
          : 'Con cuenta entrás en los rankings y jugás desde cualquier celular o compu.'}
      </p>

      {tab !== 'recuperar' && (
        <div role="tablist" aria-label="Entrar o crear cuenta" className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-black/30 p-1">
          {(['entrar', 'crear'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-2 text-sm font-bold ${tab === t ? 'bg-lamp text-night' : 'text-dust hover:text-bone'}`}
            >
              {t === 'entrar' ? 'Ya tengo cuenta' : 'Soy nuevo'}
            </button>
          ))}
        </div>
      )}

      {tab === 'entrar' && <LoginForm onDone={(d) => loggedIn(d, 'entrar')} onForgot={() => setTab('recuperar')} />}
      {tab === 'crear' && <SignupForm onDone={(d) => loggedIn(d, 'crear')} />}
      {tab === 'recuperar' && <RecoverForm onDone={(d) => loggedIn(d, 'recuperar')} onBack={() => setTab('entrar')} />}

      <p className="mt-6 text-xs text-ash">
        Solo guardamos tu nombre de minero, tu contraseña cifrada y tus partidas. Nada de mails ni datos personales.
      </p>
    </div>
  );
}

/* ───────────── formularios ───────────── */

function useSubmit<T>(fn: () => Promise<T>, onDone: (v: T) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      onDone(await fn());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, setError, submit };
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-bone">
        {label}
      </label>
      {children(id)}
      {hint && <p className="mt-1 text-xs text-dust">{hint}</p>}
    </div>
  );
}

const inputClass =
  'mt-1 w-full rounded-xl border-2 border-seam bg-black/40 px-3 py-2.5 text-bone outline-none focus:border-lamp';

function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: 'current-password' | 'new-password';
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        maxLength={128}
        required
        className={`${inputClass} pr-20`}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute top-1/2 right-2 mt-0.5 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-semibold text-dust hover:text-bone"
      >
        {show ? 'Ocultar' : 'Mostrar'}
      </button>
    </div>
  );
}

function FormError({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-sm font-semibold text-fuse">
      {error}
    </p>
  ) : null;
}

function LoginForm({ onDone, onForgot }: { onDone: (d: AuthPayload) => void; onForgot: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, submit } = useSubmit(
    () => api<AuthPayload>('/api/cuenta/entrar', { method: 'POST', body: { username, password } }),
    onDone,
  );
  return (
    <form onSubmit={submit} className="mt-5 space-y-4">
      <Field label="Nombre de minero">
        {(id) => (
          <input
            id={id}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={40}
            required
            className={inputClass}
          />
        )}
      </Field>
      <Field label="Contraseña">
        {(id) => <PasswordInput id={id} value={password} onChange={setPassword} autoComplete="current-password" />}
      </Field>
      <FormError error={error} />
      <button type="submit" className="btn-lamp w-full" disabled={busy}>
        {busy ? 'Entrando…' : 'Entrar'}
      </button>
      <button type="button" onClick={onForgot} className="w-full text-sm text-dust underline underline-offset-2 hover:text-bone">
        Me olvidé la contraseña
      </button>
    </form>
  );
}

function SignupForm({ onDone }: { onDone: (d: AuthPayload) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, setError, submit } = useSubmit(
    () => api<AuthPayload>('/api/cuenta/crear', { method: 'POST', body: { username, password } }),
    onDone,
  );
  function check(e: FormEvent) {
    const u = checkUsername(username);
    if (!u.ok) {
      e.preventDefault();
      setError(u.message);
      return;
    }
    const p = checkPassword(password, username);
    if (!p.ok) {
      e.preventDefault();
      setError(p.message);
      return;
    }
    void submit(e);
  }
  return (
    <form onSubmit={check} className="mt-5 space-y-4">
      <Field label="Nombre de minero" hint={`Es el que sale en el ranking. Hasta ${USERNAME_MAX} letras, números, _ . o -`}>
        {(id) => (
          <input
            id={id}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={USERNAME_MAX}
            required
            className={inputClass}
          />
        )}
      </Field>
      <Field label="Contraseña" hint={`Mínimo ${PASSWORD_MIN} caracteres. Una frase corta es más fácil de recordar.`}>
        {(id) => <PasswordInput id={id} value={password} onChange={setPassword} autoComplete="new-password" />}
      </Field>
      <FormError error={error} />
      <button type="submit" className="btn-lamp w-full" disabled={busy}>
        {busy ? 'Creando…' : 'Crear cuenta'}
      </button>
      <p className="text-xs text-dust">
        Si ya jugaste hoy en este navegador, esa partida pasa a tu cuenta (y entra en el ranking).
      </p>
    </form>
  );
}

function RecoverForm({ onDone, onBack }: { onDone: (d: AuthPayload) => void; onBack: () => void }) {
  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const { busy, error, submit } = useSubmit(
    () => api<AuthPayload>('/api/cuenta/recuperar', { method: 'POST', body: { username, code, newPassword } }),
    onDone,
  );
  return (
    <form onSubmit={submit} className="mt-5 space-y-4">
      <Field label="Nombre de minero">
        {(id) => (
          <input
            id={id}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={40}
            required
            className={inputClass}
          />
        )}
      </Field>
      <Field label="Código de recuperación" hint="12 letras y números, por ejemplo ABCD-EFGH-JKMN.">
        {(id) => (
          <input
            id={id}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={24}
            required
            className={`${inputClass} font-mono uppercase`}
          />
        )}
      </Field>
      <Field label="Contraseña nueva" hint={`Mínimo ${PASSWORD_MIN} caracteres.`}>
        {(id) => <PasswordInput id={id} value={newPassword} onChange={setNewPassword} autoComplete="new-password" />}
      </Field>
      <FormError error={error} />
      <button type="submit" className="btn-lamp w-full" disabled={busy}>
        {busy ? 'Recuperando…' : 'Recuperar y entrar'}
      </button>
      <button type="button" onClick={onBack} className="w-full text-sm text-dust underline underline-offset-2 hover:text-bone">
        ← Volver a entrar
      </button>
      <p className="text-xs text-dust">
        ¿Perdiste también el código? No hay forma de recuperar la cuenta sin él (no te pedimos mail). Podés crear una
        nueva.
      </p>
    </form>
  );
}

/* ───────────── código de recuperación ───────────── */

function RecoveryCodeCard({
  code,
  username,
  adopted,
  isNew,
  onDone,
}: {
  code: string;
  username: string;
  adopted: number;
  isNew: boolean;
  onDone: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(`${username}: ${code}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div>
      <h1 className="font-display text-2xl text-bone sm:text-3xl">
        {isNew ? `¡Bienvenido a la mina, ${username}!` : 'Tu código nuevo'}
      </h1>
      {isNew && adopted > 0 && (
        <p className="mt-2 text-dust">
          {adopted === 1 ? 'La partida que jugaste en este navegador ya es' : `Las ${adopted} partidas que jugaste en este navegador ya son`}{' '}
          de tu cuenta.
        </p>
      )}
      <div className="mt-5 rounded-2xl border-2 border-lamp/60 bg-black/40 p-5 text-center">
        <p className="text-sm font-semibold text-lamp">Código de recuperación</p>
        <p className="mt-2 font-mono text-2xl font-bold tracking-wider break-all text-bone sm:text-3xl" data-testid="recovery-code">
          {code}
        </p>
        <button type="button" onClick={copy} className="btn-ghost mt-4 px-4 py-2 text-sm">
          {copied ? '¡Copiado!' : 'Copiar'}
        </button>
      </div>
      <p className="mt-4 text-sm text-dust">
        <strong className="text-bone">Guardalo ahora</strong> (sacale captura o anotalo). Es la única forma de recuperar la
        cuenta si te olvidás la contraseña: no te pedimos mail. No lo vamos a volver a mostrar.
      </p>
      <label className="mt-4 flex items-center gap-2 text-sm text-bone">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="h-4 w-4 accent-[#ffc93d]" />
        Ya lo guardé
      </label>
      <button type="button" className="btn-lamp mt-4 w-full" disabled={!saved} onClick={onDone}>
        Listo
      </button>
    </div>
  );
}

/* ───────────── con la sesión iniciada ───────────── */

function AccountHome({
  account,
  notice,
  onCode,
}: {
  account: AccountInfo;
  notice: string | null;
  onCode: (code: string) => void;
}) {
  const [open, setOpen] = useState<'clave' | 'codigo' | 'borrar' | null>(null);
  const [message, setMessage] = useState<string | null>(notice);
  const [leaving, setLeaving] = useState(false);

  async function logout() {
    setLeaving(true);
    try {
      await api('/api/cuenta/salir', { method: 'POST' });
      setAccount(null);
    } catch (err) {
      setMessage((err as Error).message);
      setLeaving(false);
    }
  }

  const since = new Date(account.createdAt).toLocaleDateString('es-UY', { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div>
      <p className="text-sm font-semibold text-dust">Minero</p>
      <h1 className="font-display text-3xl break-all text-lamp">{account.username}</h1>
      <p className="mt-1 text-sm text-dust">Cavando desde el {since}.</p>
      {account.hidden && (
        <p className="mt-3 rounded-xl border border-fuse/50 bg-fuse/10 p-3 text-sm text-bone">
          El capataz ocultó tu cuenta de los rankings. Podés seguir jugando igual.
        </p>
      )}
      {message && (
        <p role="status" className="mt-4 rounded-xl border border-seam bg-black/30 p-3 text-sm text-bone">
          {message}
        </p>
      )}

      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <Link href="/ranking" className="btn-lamp inline-flex items-center justify-center gap-2">
          <TrophyIcon /> Ver ranking
        </Link>
        <Link href="/" className="btn-ghost inline-flex justify-center">
          Excavación de hoy
        </Link>
      </div>

      <div className="mt-8 space-y-2">
        <Section title="Cambiar la contraseña" open={open === 'clave'} onToggle={() => setOpen(open === 'clave' ? null : 'clave')}>
          <ChangePasswordForm
            onDone={() => {
              setOpen(null);
              setMessage('Listo, contraseña cambiada. Si tenías la cuenta abierta en otro lado, se cerró.');
            }}
          />
        </Section>
        <Section
          title="Código de recuperación nuevo"
          open={open === 'codigo'}
          onToggle={() => setOpen(open === 'codigo' ? null : 'codigo')}
        >
          <ConfirmForm
            endpoint="/api/cuenta/codigo"
            explain="Si perdiste el código, sacá uno nuevo (el anterior deja de servir)."
            action="Sacar código nuevo"
            onDone={(d) => d.recoveryCode && onCode(d.recoveryCode)}
          />
        </Section>
        <Section title="Borrar la cuenta" open={open === 'borrar'} onToggle={() => setOpen(open === 'borrar' ? null : 'borrar')} danger>
          <ConfirmForm
            endpoint="/api/cuenta/borrar"
            explain="Se borra tu nombre y salís de todos los rankings. No se puede deshacer. Si pagaste el modo ilimitado, en este navegador sigue andando y en otros lo recuperás con el número de transacción de PayPal."
            action="Borrar mi cuenta"
            danger
            onDone={() => setAccount(null)}
          />
        </Section>
      </div>

      <button type="button" className="btn-ghost mt-6 w-full" onClick={logout} disabled={leaving}>
        {leaving ? 'Saliendo…' : 'Salir de la cuenta'}
      </button>
      <p className="mt-2 text-center text-xs text-ash">
        Al salir, tus partidas y el modo ilimitado quedan guardados en la cuenta.
      </p>
    </div>
  );
}

function Section({
  title,
  open,
  onToggle,
  danger = false,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`rounded-2xl border ${danger ? 'border-fuse/40' : 'border-seam'} bg-black/25`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm font-bold ${danger ? 'text-fuse' : 'text-bone'}`}
      >
        {title}
        <span aria-hidden="true" className="text-dust">
          {open ? '−' : '+'}
        </span>
      </button>
      {open && <div className="border-t border-seam/60 px-4 pt-3 pb-4">{children}</div>}
    </div>
  );
}

function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const { busy, error, submit } = useSubmit(
    () => api<AuthPayload>('/api/cuenta/clave', { method: 'POST', body: { password, newPassword } }),
    (d) => {
      setAccount(d.account);
      onDone();
    },
  );
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label="Contraseña actual">
        {(id) => <PasswordInput id={id} value={password} onChange={setPassword} autoComplete="current-password" />}
      </Field>
      <Field label="Contraseña nueva" hint={`Mínimo ${PASSWORD_MIN} caracteres.`}>
        {(id) => <PasswordInput id={id} value={newPassword} onChange={setNewPassword} autoComplete="new-password" />}
      </Field>
      <FormError error={error} />
      <button type="submit" className="btn-lamp w-full" disabled={busy}>
        {busy ? 'Cambiando…' : 'Cambiar'}
      </button>
    </form>
  );
}

function ConfirmForm({
  endpoint,
  explain,
  action,
  danger = false,
  onDone,
}: {
  endpoint: string;
  explain: string;
  action: string;
  danger?: boolean;
  onDone: (d: AuthPayload) => void;
}) {
  const [password, setPassword] = useState('');
  const { busy, error, submit } = useSubmit(
    () => api<AuthPayload>(endpoint, { method: 'POST', body: { password } }),
    onDone,
  );
  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-sm text-dust">{explain}</p>
      <Field label="Tu contraseña">
        {(id) => <PasswordInput id={id} value={password} onChange={setPassword} autoComplete="current-password" />}
      </Field>
      <FormError error={error} />
      <button
        type="submit"
        className={danger ? 'btn-ghost w-full border-fuse/60 text-fuse' : 'btn-lamp w-full'}
        disabled={busy}
      >
        {busy ? '…' : action}
      </button>
    </form>
  );
}
