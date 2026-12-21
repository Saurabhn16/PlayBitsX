import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { errorMessage } from '../../../infrastructure/api/http-client';
import { Button, Input } from '../../../shared/components/ui';
import { routes } from '../../../shared/constants/routes';
import { useAuthStore } from '../auth.store';

function useAfterAuth() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? routes.home;
  return () => navigate(from, { replace: true });
}

export function LoginPage() {
  const login = useAuthStore((s) => s.login);
  const done = useAfterAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login({ identifier, password });
      done();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <h1 className="text-2xl font-bold">Welcome back</h1>
      <Input label="Email or username" autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoFocus required />
      <Input label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      {error && <p className="text-sm text-rose-300">{error}</p>}
      <Button type="submit" className="w-full" busy={busy}>
        Sign in
      </Button>
      <p className="text-center text-sm text-muted">
        New here?{' '}
        <Link to={routes.register} className="text-indigo-300 hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}

export function RegisterPage() {
  const register = useAuthStore((s) => s.register);
  const done = useAfterAuth();
  const [form, setForm] = useState({ email: '', username: '', displayName: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await register({ ...form, displayName: form.displayName || undefined });
      done();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <h1 className="text-2xl font-bold">Create your account</h1>
      <Input label="Email" type="email" autoComplete="email" {...field('email')} required autoFocus />
      <Input label="Username" autoComplete="username" {...field('username')} required minLength={3} maxLength={20} pattern="[A-Za-z0-9_]+" />
      <Input label="Display name (optional)" autoComplete="nickname" {...field('displayName')} maxLength={32} />
      <Input label="Password" type="password" autoComplete="new-password" {...field('password')} required minLength={8} />
      {error && <p className="text-sm text-rose-300">{error}</p>}
      <Button type="submit" className="w-full" busy={busy}>
        Create account
      </Button>
      <p className="text-center text-sm text-muted">
        Already have an account?{' '}
        <Link to={routes.login} className="text-indigo-300 hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
