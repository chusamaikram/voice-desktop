import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  filterItems,
  firstEnabled,
  lastEnabled,
  moveIndex,
  placePopover,
  typeaheadIndex,
} from '../../lib/listbox';
import { cx } from './cx';
import {
  CONTROL,
  FieldShell,
  INVALID,
  Input,
  VALID,
  describedBy,
  type FieldShellProps,
  type InputProps,
} from './Field';
import { IconCheck, IconChevronDown, IconSearch } from './Icons';

export type SelectOption<T extends string = string> = {
  value: T;
  label: string;
  disabled?: boolean | undefined;
  description?: ReactNode;
  icon?: ReactNode;
};

const POPOVER =
  'fixed z-50 flex animate-pop-in flex-col overflow-hidden rounded-xl border border-line-strong bg-surface-3 shadow-pop';
const GAP = 6;
/** Before placement: measurable and focusable, but not seen. */
const UNPLACED: CSSProperties = { top: 0, left: 0, opacity: 0, pointerEvents: 'none' };

/**
 * Places a fixed popover under (or, when there's no room, above) its anchor,
 * sized to fit the viewport, and keeps it there on scroll and resize. Fixed
 * positioning means cards with overflow-hidden can't clip it.
 */
function usePopover(
  open: boolean,
  anchor: RefObject<HTMLElement | null>,
  popover: RefObject<HTMLElement | null>,
  list: RefObject<HTMLElement | null>,
  deps: unknown,
): CSSProperties {
  const [style, setStyle] = useState<CSSProperties>(UNPLACED);

  const place = useCallback(() => {
    const a = anchor.current?.getBoundingClientRect();
    const pop = popover.current;
    const ul = list.current;
    if (!a || !pop || !ul) return;
    // Natural height: the chrome around the list plus the list's full content.
    const contentHeight = pop.offsetHeight - ul.clientHeight + ul.scrollHeight;
    const { side, maxHeight } = placePopover({
      triggerTop: a.top,
      triggerBottom: a.bottom,
      viewportHeight: window.innerHeight,
      contentHeight,
      gap: GAP,
    });
    setStyle({
      left: a.left,
      width: a.width,
      maxHeight,
      ...(side === 'bottom'
        ? { top: a.bottom + GAP }
        : { bottom: window.innerHeight - a.top + GAP }),
    });
  }, [anchor, popover, list]);

  useLayoutEffect(() => {
    if (!open) {
      setStyle(UNPLACED);
      return;
    }
    place();
  }, [open, place, deps]);

  useEffect(() => {
    if (!open) return;
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, place]);

  return style;
}

/** Closes on a mouse press outside `root` (which holds trigger and popover). */
function useOutsideClose(open: boolean, root: RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, root, close]);
}

/** Scrolls the list just enough to show the active option. */
function useScrollActive(list: RefObject<HTMLElement | null>, active: number, open: boolean) {
  useEffect(() => {
    const ul = list.current;
    if (!open || !ul || active < 0) return;
    const el = ul.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!el) return;
    if (el.offsetTop < ul.scrollTop) ul.scrollTop = el.offsetTop - 6;
    else if (el.offsetTop + el.offsetHeight > ul.scrollTop + ul.clientHeight)
      ul.scrollTop = el.offsetTop + el.offsetHeight - ul.clientHeight + 6;
  }, [list, active, open]);
}

function OptionRow({
  id,
  index,
  active,
  selected,
  disabled,
  icon,
  description,
  children,
  onPick,
  onHover,
}: {
  id: string;
  index: number;
  active: boolean;
  selected: boolean;
  disabled?: boolean | undefined;
  icon?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  onPick: () => void;
  onHover: () => void;
}) {
  return (
    <li
      id={id}
      role="option"
      data-index={index}
      aria-selected={selected}
      aria-disabled={disabled || undefined}
      // Keep focus on the trigger / input while clicking.
      onMouseDown={(e) => e.preventDefault()}
      onMouseMove={() => !disabled && !active && onHover()}
      onClick={() => !disabled && onPick()}
      className={cx(
        'flex cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-sm text-fg select-none',
        active && 'bg-surface-2',
        selected && 'font-medium',
        disabled && 'cursor-not-allowed opacity-40',
      )}
    >
      {icon && <span className="mt-0.5 shrink-0 text-fg-muted">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{children}</span>
        {description && (
          <span className="block text-xs font-normal text-fg-muted">{description}</span>
        )}
      </span>
      <IconCheck
        size={16}
        aria-hidden="true"
        className={cx('mt-0.5 shrink-0 text-accent', !selected && 'invisible')}
      />
    </li>
  );
}

export type SelectProps<T extends string> = FieldShellProps & {
  id?: string | undefined;
  value: T;
  onChange: (value: T) => void;
  options: SelectOption<T>[];
  disabled?: boolean | undefined;
  /** Shown when the value matches no option. */
  placeholder?: string | undefined;
  /** Adds a filter box at the top of the list, for long lists. */
  searchable?: boolean | undefined;
  searchLabel?: string | undefined;
};

/**
 * Single-choice select: a button trigger (role="combobox") and a listbox
 * popover. Focus stays on the trigger and aria-activedescendant follows the
 * active option; with `searchable`, focus moves into the filter box instead.
 */
export function Select<T extends string>({
  label,
  hint,
  error,
  hideLabel,
  className,
  id: givenId,
  value,
  onChange,
  options,
  disabled,
  placeholder = 'Select…',
  searchable,
  searchLabel = 'Filter options',
}: SelectProps<T>) {
  const autoId = useId();
  const id = givenId ?? autoId;
  const listId = `${id}-listbox`;
  const optionId = (i: number) => `${id}-opt-${i}`;

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [query, setQuery] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const typed = useRef({ text: '', at: 0 });

  const shown = useMemo(
    () => (searchable ? filterItems(options, query, (o) => o.value) : options),
    [options, query, searchable],
  );
  const selectedIndex = shown.findIndex((o) => o.value === value);
  const selected = options.find((o) => o.value === value);

  const style = usePopover(open, trigger, popover, list, shown.length);
  useScrollActive(list, active, open);

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    setQuery('');
    if (refocus) trigger.current?.focus();
  }, []);
  const closeQuietly = useCallback(() => close(false), [close]);
  useOutsideClose(open, root, closeQuietly);

  useEffect(() => {
    if (open && searchable) search.current?.focus();
  }, [open, searchable]);

  const openAt = (index: number, seed = '') => {
    if (disabled) return;
    setOpen(true);
    if (searchable && seed) {
      setQuery(seed);
      setActive(firstEnabled(filterItems(options, seed, (o) => o.value)));
    } else setActive(index);
  };
  const initial = () => (selectedIndex >= 0 ? selectedIndex : firstEnabled(shown));

  const pick = (i: number) => {
    const o = shown[i];
    if (!o || o.disabled) return;
    if (o.value !== value) onChange(o.value);
    close(true);
  };

  const typeahead = (key: string) => {
    const now = Date.now();
    const t = typed.current;
    t.text = now - t.at > 600 ? key : t.text + key;
    t.at = now;
    return typeaheadIndex(shown, t.text, open ? active : selectedIndex);
  };
  const typing = () => Date.now() - typed.current.at <= 600 && typed.current.text !== '';
  const printable = (e: KeyboardEvent) =>
    e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;

  /** Keys shared by the trigger and the filter box while the list is open. */
  const navigate = (e: KeyboardEvent): boolean => {
    switch (e.key) {
      case 'ArrowDown':
        setActive((i) => moveIndex(shown, i, 1));
        return true;
      case 'ArrowUp':
        if (e.altKey) pick(active);
        else setActive((i) => moveIndex(shown, i, -1));
        return true;
      case 'PageDown':
        setActive((i) => {
          let n = i;
          for (let k = 0; k < 10; k++) n = moveIndex(shown, n, 1);
          return n;
        });
        return true;
      case 'PageUp':
        setActive((i) => {
          let n = i;
          for (let k = 0; k < 10; k++) n = moveIndex(shown, n, -1);
          return n;
        });
        return true;
      case 'Enter':
        pick(active);
        return true;
      case 'Escape':
        close(true);
        return true;
      default:
        return false;
    }
  };

  const onTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        openAt(initial());
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        openAt(e.key === 'Home' ? firstEnabled(shown) : lastEnabled(shown));
      } else if (printable(e)) {
        e.preventDefault();
        if (searchable) openAt(-1, e.key);
        else {
          const i = typeahead(e.key);
          openAt(i >= 0 ? i : initial());
        }
      }
      return;
    }
    if (e.key === 'Tab') {
      close(false);
      return;
    }
    if (e.key === ' ' && !typing()) {
      e.preventDefault();
      pick(active);
      return;
    }
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      setActive(e.key === 'Home' ? firstEnabled(shown) : lastEnabled(shown));
      return;
    }
    if (navigate(e)) {
      e.preventDefault();
      return;
    }
    if (printable(e)) {
      e.preventDefault();
      const i = typeahead(e.key);
      if (i >= 0) setActive(i);
    }
  };

  const onSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab') {
      close(false);
      return;
    }
    if (navigate(e)) e.preventDefault();
  };

  const activeId = open && active >= 0 && shown[active] ? optionId(active) : undefined;

  return (
    <FieldShell
      id={id}
      label={label}
      hint={hint}
      error={error}
      hideLabel={hideLabel}
      className={className}
      onLabelClick={() => trigger.current?.focus()}
    >
      <div ref={root} className="relative">
        <button
          ref={trigger}
          id={id}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={searchable ? undefined : activeId}
          aria-labelledby={`${id}-label`}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, hint)}
          disabled={disabled}
          onClick={() => (open ? close(true) : openAt(initial()))}
          onKeyDown={onTriggerKeyDown}
          // Firefox would click the button on Space keyup after keydown opened it.
          onKeyUp={(e) => e.key === ' ' && e.preventDefault()}
          className={cx(
            CONTROL,
            'flex items-center gap-2 pr-9 text-left',
            error ? INVALID : VALID,
            open && !error && 'ring-2 ring-accent',
          )}
        >
          {selected?.icon && <span className="shrink-0 text-fg-muted">{selected.icon}</span>}
          <span className={cx('min-w-0 flex-1 truncate', !selected && 'text-fg-subtle')}>
            {selected?.label ?? placeholder}
          </span>
        </button>
        <IconChevronDown
          size={16}
          aria-hidden="true"
          className={cx(
            'pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-fg-subtle transition-transform',
            open && 'rotate-180',
          )}
        />
        {open && (
          <div ref={popover} style={style} className={POPOVER}>
            {searchable && (
              <div className="relative shrink-0 border-b border-line p-1.5">
                <IconSearch
                  size={14}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-fg-subtle"
                />
                <input
                  ref={search}
                  type="text"
                  role="combobox"
                  aria-label={searchLabel}
                  aria-autocomplete="list"
                  aria-expanded="true"
                  aria-controls={listId}
                  aria-activedescendant={activeId}
                  autoComplete="off"
                  spellCheck={false}
                  value={query}
                  placeholder="Type to filter"
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActive(firstEnabled(filterItems(options, e.target.value, (o) => o.value)));
                  }}
                  onKeyDown={onSearchKeyDown}
                  className="h-8 w-full rounded-lg bg-surface-2 pr-2 pl-8 text-sm text-fg ring-1 ring-line ring-inset placeholder:text-fg-subtle focus:ring-accent focus:outline-none focus-visible:outline-none"
                />
              </div>
            )}
            <ul
              ref={list}
              id={listId}
              role="listbox"
              aria-labelledby={`${id}-label`}
              tabIndex={-1}
              className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5"
            >
              {shown.map((o, i) => (
                <OptionRow
                  key={o.value}
                  id={optionId(i)}
                  index={i}
                  active={i === active}
                  selected={o.value === value}
                  disabled={o.disabled}
                  icon={o.icon}
                  description={o.description}
                  onPick={() => pick(i)}
                  onHover={() => setActive(i)}
                >
                  {o.label}
                </OptionRow>
              ))}
              {shown.length === 0 && (
                <li role="presentation" className="px-2.5 py-2 text-sm text-fg-muted">
                  No matches.
                </li>
              )}
            </ul>
          </div>
        )}
      </div>
    </FieldShell>
  );
}

export type ComboboxProps = Omit<InputProps, 'list' | 'value' | 'onChange' | 'trailing'> & {
  value: string;
  onChange: (value: string) => void;
  suggestions: string[];
};

/**
 * Free text with a suggestions popover: typing filters the list, arrows move,
 * Enter picks the active suggestion, Esc closes. Any typed value is allowed.
 */
export function Combobox({
  suggestions,
  value,
  onChange,
  id: givenId,
  disabled,
  onKeyDown,
  ...rest
}: ComboboxProps) {
  const autoId = useId();
  const id = givenId ?? autoId;
  const listId = `${id}-listbox`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // Filter only after the user types; opening from the button shows everything.
  const [filtering, setFiltering] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const items = useMemo(() => suggestions.map((s) => ({ label: s })), [suggestions]);
  const shown = useMemo(
    () => (filtering ? filterItems(items, value) : items),
    [filtering, items, value],
  );
  const visible = open && shown.length > 0;
  // The popover is anchored to the input's wrapper (input + toggle button).
  const anchor = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    anchor.current = input.current?.parentElement ?? null;
  });
  const style = usePopover(visible, anchor, popover, list, shown.length);
  useScrollActive(list, active, visible);

  const close = useCallback(() => {
    setOpen(false);
    setActive(-1);
  }, []);
  useOutsideClose(open, root, close);

  const show = (all: boolean, at = -1) => {
    setFiltering(!all);
    setOpen(true);
    setActive(at);
  };
  const pick = (i: number) => {
    const s = shown[i];
    if (s === undefined) return;
    onChange(s.label);
    close();
    input.current?.focus();
  };

  return (
    <div ref={root} className="contents">
      <Input
        {...rest}
        ref={input}
        id={id}
        value={value}
        disabled={disabled}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={visible}
        aria-controls={visible ? listId : undefined}
        aria-activedescendant={visible && active >= 0 ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => {
          onChange(e.target.value);
          show(false);
        }}
        onBlur={(e) => {
          if (!root.current?.contains(e.relatedTarget as Node | null)) close();
        }}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (e.defaultPrevented) return;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const step = e.key === 'ArrowDown' ? 1 : -1;
            if (!visible) {
              const exact = items.findIndex((s) => s.label === value);
              show(true, exact >= 0 ? exact : step === 1 ? 0 : items.length - 1);
            } else if (!e.altKey) setActive((i) => moveIndex(shown, i, step));
            else close();
          } else if (e.key === 'Enter' && visible && active >= 0) {
            e.preventDefault();
            pick(active);
          } else if (e.key === 'Escape' && open) {
            e.preventDefault();
            close();
          } else if (e.key === 'Tab') close();
        }}
        trailing={
          suggestions.length > 0 ? (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Show suggestions"
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (visible) close();
                else show(true, -1);
                input.current?.focus();
              }}
              className="grid size-8 place-items-center rounded-md text-fg-subtle hover:bg-surface-3 hover:text-fg disabled:opacity-40"
            >
              <IconChevronDown
                size={16}
                className={cx('transition-transform', visible && 'rotate-180')}
              />
            </button>
          ) : undefined
        }
      />
      {visible && (
        <div ref={popover} style={style} className={POPOVER}>
          <ul
            ref={list}
            id={listId}
            role="listbox"
            aria-labelledby={`${id}-label`}
            tabIndex={-1}
            className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5"
          >
            {shown.map((s, i) => (
              <OptionRow
                key={s.label}
                id={`${id}-opt-${i}`}
                index={i}
                active={i === active}
                selected={s.label === value}
                onPick={() => pick(i)}
                onHover={() => setActive(i)}
              >
                {s.label}
              </OptionRow>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
