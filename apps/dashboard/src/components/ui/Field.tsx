import {
  useId,
  useState,
  type ComponentPropsWithRef,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { cx } from './cx';
import { IconCheck, IconEye, IconEyeOff } from './Icons';

export const CONTROL =
  'h-10 w-full rounded-lg bg-surface-2 px-3 text-sm text-fg ring-1 ring-inset placeholder:text-fg-subtle transition ' +
  'hover:ring-white/25 focus:outline-none focus-visible:outline-none focus:ring-2 ' +
  'disabled:cursor-not-allowed disabled:opacity-50';
export const INVALID = 'ring-danger/70 hover:ring-danger focus:ring-danger';
export const VALID = 'ring-line-strong focus:ring-accent';

export type FieldShellProps = {
  label: ReactNode;
  hint?: ReactNode | undefined;
  error?: string | null | undefined;
  /** Hide the label visually but keep it for screen readers. */
  hideLabel?: boolean | undefined;
  className?: string | undefined;
};

/**
 * Label + control + hint/error, wired with ids for aria-describedby. The label
 * gets the id `${id}-label` so custom controls can use aria-labelledby; pass
 * `onLabelClick` for those (a native `for` would click a button trigger).
 */
export function FieldShell({
  id,
  label,
  hint,
  error,
  hideLabel,
  className,
  onLabelClick,
  children,
}: FieldShellProps & { id: string; onLabelClick?: (() => void) | undefined; children: ReactNode }) {
  return (
    <div className={cx('grid content-start gap-1.5', className)}>
      <label
        id={`${id}-label`}
        htmlFor={onLabelClick ? undefined : id}
        onClick={onLabelClick}
        className={cx('text-sm font-medium text-fg', hideLabel && 'sr-only')}
      >
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-fg-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export const describedBy = (id: string, error: unknown, hint: unknown) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined;

export type InputProps = Omit<ComponentPropsWithRef<'input'>, 'size'> &
  FieldShellProps & { leading?: ReactNode; trailing?: ReactNode };

export function Input({
  label,
  hint,
  error,
  hideLabel,
  className,
  leading,
  trailing,
  id: givenId,
  ...rest
}: InputProps) {
  const autoId = useId();
  const id = givenId ?? autoId;
  return (
    <FieldShell
      id={id}
      label={label}
      hint={hint}
      error={error}
      hideLabel={hideLabel}
      className={className}
    >
      <div className="relative">
        {leading && (
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-fg-subtle">
            {leading}
          </span>
        )}
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, hint)}
          className={cx(CONTROL, error ? INVALID : VALID, leading && 'pl-9', trailing && 'pr-11')}
          {...rest}
        />
        {trailing && (
          <span className="absolute inset-y-0 right-1 flex items-center">{trailing}</span>
        )}
      </div>
    </FieldShell>
  );
}

/** Whole-number input with a unit suffix. Emits NaN when empty so validation can flag it. */
export function NumberInput({
  value,
  onValueChange,
  unit,
  ...rest
}: Omit<InputProps, 'value' | 'onChange' | 'type'> & {
  value: number;
  onValueChange: (n: number) => void;
  unit?: string;
}) {
  return (
    <Input
      type="number"
      inputMode="numeric"
      value={Number.isFinite(value) ? value : ''}
      onChange={(e) => onValueChange(e.target.valueAsNumber)}
      trailing={unit ? <span className="pr-2 text-xs text-fg-subtle">{unit}</span> : undefined}
      className="tabular-nums"
      {...rest}
    />
  );
}

/** Password-style field with a show/hide toggle. */
export function SecretInput(props: Omit<InputProps, 'type' | 'trailing'>) {
  const [shown, setShown] = useState(false);
  return (
    <Input
      {...props}
      type={shown ? 'text' : 'password'}
      autoComplete="off"
      spellCheck={false}
      trailing={
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          disabled={props.disabled}
          aria-label={shown ? 'Hide key' : 'Show key'}
          aria-pressed={shown}
          className="grid size-8 place-items-center rounded-md text-fg-subtle hover:bg-surface-3 hover:text-fg disabled:opacity-40"
        >
          {shown ? <IconEyeOff size={16} /> : <IconEye size={16} />}
        </button>
      }
    />
  );
}

export function Checkbox({
  label,
  description,
  className,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  label: ReactNode;
  description?: ReactNode;
}) {
  return (
    <label
      className={cx(
        'group flex cursor-pointer items-start gap-2.5 rounded-lg py-1.5 text-sm text-fg',
        rest.disabled && 'cursor-not-allowed opacity-50',
        className,
      )}
    >
      <input type="checkbox" className="peer sr-only" {...rest} />
      <span
        aria-hidden="true"
        className="mt-0.5 grid size-4 shrink-0 place-items-center rounded border border-line-strong bg-surface-2 text-transparent transition peer-checked:border-transparent peer-checked:bg-accent-from peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
      >
        <IconCheck size={12} strokeWidth={3} />
      </span>
      <span className="min-w-0">
        <span className="block leading-5">{label}</span>
        {description && <span className="block text-xs text-fg-muted">{description}</span>}
      </span>
    </label>
  );
}

/** On/off switch (role="switch"). */
export function Switch({
  checked,
  onCheckedChange,
  label,
  description,
  disabled,
  id: givenId,
}: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  id?: string;
}) {
  const autoId = useId();
  const id = givenId ?? autoId;
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium text-fg">
          {label}
        </label>
        {description && (
          <p id={`${id}-desc`} className="text-xs text-fg-muted">
            {description}
          </p>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? `${id}-desc` : undefined}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={cx(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-50',
          checked
            ? 'bg-linear-to-r from-accent-from to-accent-to'
            : 'bg-surface-3 ring-1 ring-inset ring-line-strong',
        )}
      >
        <span
          aria-hidden="true"
          className={cx(
            'inline-block size-5 rounded-full bg-white shadow transition-transform',
            checked ? 'translate-x-[22px]' : 'translate-x-[2px]',
          )}
        />
      </button>
    </div>
  );
}

/** Segmented control (radio group) for a small set of options, e.g. date ranges. */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex rounded-xl bg-surface p-1 ring-1 ring-inset ring-line"
      onKeyDown={(e) => {
        const i = options.findIndex((o) => o.value === value);
        const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const next = options[(i + step + options.length) % options.length];
        if (next) {
          onChange(next.value);
          const btns = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]');
          btns[options.indexOf(next)]?.focus();
        }
      }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cx(
              'h-8 rounded-lg px-3 text-xs font-medium transition',
              on ? 'bg-surface-3 text-fg shadow-sm' : 'text-fg-muted hover:text-fg',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
