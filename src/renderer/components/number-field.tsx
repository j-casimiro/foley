import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface Props {
  id: string;
  value: number | null;
  onCommit: (v: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Empty text commits null (e.g. "end of file"). */
  allowEmpty?: boolean;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

const fmt = (v: number | null) => (v === null ? '' : String(v));

/** Number input that keeps half-typed text ("" or "1.") while committing each valid number. */
export function NumberField({ id, value, onCommit, allowEmpty, className, ...rest }: Props) {
  const [text, setText] = useState(fmt(value));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(fmt(value));
  }, [value]);

  return (
    <Input
      id={id}
      type="number"
      inputMode="decimal"
      className={cn('h-8 w-20 px-2 tabular-nums', className)}
      value={text}
      onFocus={() => {
        focused.current = true;
      }}
      onBlur={() => {
        focused.current = false;
        setText(fmt(value));
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        if (t.trim() === '') {
          if (allowEmpty) onCommit(null);
          return;
        }
        const n = Number(t);
        if (Number.isFinite(n)) onCommit(n);
      }}
      {...rest}
    />
  );
}
