import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import type { PresenceStatus, UserSummary } from '@bitlobby/contracts';
import { cn } from '../utilities/format';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const variants: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-indigo-500 shadow-lg shadow-indigo-900/40',
  secondary: 'bg-surface-2 text-ink border border-line hover:border-indigo-400/60',
  ghost: 'text-muted hover:text-ink hover:bg-white/5',
  danger: 'bg-rose-600/90 text-white hover:bg-rose-500',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  busy,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; busy?: boolean }) {
  return (
    <button
      {...props}
      disabled={props.disabled || busy}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'px-2.5 py-1 text-xs' : size === 'lg' ? 'px-5 py-3 text-base' : 'px-4 py-2 text-sm',
        variants[variant],
        className,
      )}
    >
      {busy && <Spinner className="h-4 w-4" />}
      {children}
    </button>
  );
}

export function Card({ className, children, title, action }: { className?: string; children: ReactNode; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cn('rounded-2xl border border-line bg-surface/80 p-4 backdrop-blur sm:p-5', className)}>
      {(title || action) && (
        <header className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Input({ label, className, ...props }: InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  const input = (
    <input
      {...props}
      className={cn(
        'w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink placeholder:text-muted/70 outline-none focus:border-indigo-400',
        className,
      )}
    />
  );
  if (!label) return input;
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-muted">{label}</span>
      {input}
    </label>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-label="Loading"
      className={cn('inline-block h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent', className)}
    />
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'good' | 'warn' | 'brand' | 'bad' }) {
  const tones = {
    neutral: 'bg-white/5 text-muted',
    good: 'bg-emerald-500/15 text-emerald-300',
    warn: 'bg-amber-500/15 text-amber-300',
    brand: 'bg-indigo-500/20 text-indigo-200',
    bad: 'bg-rose-500/15 text-rose-300',
  };
  return <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', tones[tone])}>{children}</span>;
}

export function Avatar({ user, size = 32, presence }: { user: UserSummary; size?: number; presence?: PresenceStatus }) {
  return (
    <span className="relative inline-flex shrink-0">
      <span
        className="inline-flex items-center justify-center rounded-full font-semibold text-white"
        style={{ width: size, height: size, background: user.avatarColor, fontSize: size * 0.42 }}
        title={user.displayName}
      >
        {user.displayName.slice(0, 1).toUpperCase()}
      </span>
      {presence && <PresenceDot status={presence} className="absolute -bottom-0.5 -right-0.5" />}
    </span>
  );
}

export function PresenceDot({ status, className }: { status: PresenceStatus; className?: string }) {
  const color = status === 'online' ? 'bg-emerald-400' : status === 'in_game' ? 'bg-amber-400' : 'bg-slate-500';
  return <span title={status.replace('_', ' ')} className={cn('h-3 w-3 rounded-full border-2 border-surface', color, className)} />;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-muted">{children}</p>;
}

export function PageSpinner() {
  return (
    <div className="flex h-64 items-center justify-center text-muted">
      <Spinner />
    </div>
  );
}
