'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import {
  Select as ShadSelect,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const control =
  'flex w-full rounded-md border border-input bg-card px-3 py-1 text-base shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm';

type SelectOption = { value: string; label: React.ReactNode; text: string; disabled?: boolean };

/** Text of a node, for typeahead (type the first letters to jump to an option). */
function nodeText(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) return nodeText(node.props.children);
  return '';
}

/** Flattens `<option>` children (inside arrays, fragments and optgroups). */
function readOptions(children: React.ReactNode, out: SelectOption[] = []): SelectOption[] {
  React.Children.forEach(children, child => {
    if (!React.isValidElement<Record<string, unknown>>(child)) return;
    const props = child.props;
    if (child.type === 'option') {
      const text = nodeText(props.children as React.ReactNode);
      out.push({
        value: String(props.value ?? text),
        label: props.children as React.ReactNode,
        text,
        disabled: Boolean(props.disabled),
      });
    } else {
      readOptions(props.children as React.ReactNode, out);
    }
  });
  return out;
}

/** Radix forbids an empty item value: the "none / all" option uses this instead. */
const EMPTY = '__empty__';

type SelectProps = Omit<
  React.SelectHTMLAttributes<HTMLSelectElement>,
  'value' | 'defaultValue' | 'onChange' | 'multiple'
> & {
  value?: string | number;
  defaultValue?: string | number;
  /** Same shape as a native change event: `e.target.value` holds the new value. */
  onChange?: React.ChangeEventHandler<HTMLSelectElement>;
  placeholder?: string;
};

/**
 * shadcn Select with the API of a native `<select>`: pass `value`, `onChange`
 * and `<option>` children as usual. The options render in a styled popover,
 * never in the browser's native list.
 */
export const Select = React.forwardRef<HTMLButtonElement, SelectProps>(
  (
    {
      className,
      children,
      value,
      defaultValue,
      onChange,
      name,
      required,
      disabled,
      placeholder,
      ...triggerProps
    },
    ref
  ) => {
    const options = readOptions(children);
    const hasEmpty = options.some(o => o.value === '');
    const toRadix = (v: string | number | undefined) =>
      v === undefined ? undefined : v === '' ? (hasEmpty ? EMPTY : '') : String(v);
    const emptyLabel = options.find(o => o.value === '')?.text;
    return (
      <ShadSelect
        value={toRadix(value)}
        defaultValue={toRadix(defaultValue)}
        name={name}
        required={required}
        disabled={disabled}
        onValueChange={v => {
          const next = v === EMPTY ? '' : v;
          const target = { value: next, name: name ?? '' } as HTMLSelectElement;
          onChange?.({ target, currentTarget: target } as React.ChangeEvent<HTMLSelectElement>);
        }}
      >
        <SelectTrigger
          ref={ref}
          className={className}
          {...(triggerProps as React.ComponentPropsWithoutRef<typeof SelectTrigger>)}
        >
          <SelectValue placeholder={placeholder ?? emptyLabel ?? '—'} />
        </SelectTrigger>
        <SelectContent className="max-h-80">
          {options.map(o => (
            <SelectItem
              key={o.value || EMPTY}
              value={o.value || EMPTY}
              textValue={o.text}
              disabled={o.disabled}
            >
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </ShadSelect>
    );
  }
);
Select.displayName = 'Select';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(control, 'min-h-20 max-w-2xl py-2', className)} {...props} />
));
Textarea.displayName = 'Textarea';

/** Label + control + hint/error, with the error wired to aria-describedby. */
export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const describedBy = error ? `${htmlFor}-error` : hint ? `${htmlFor}-hint` : undefined;
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={htmlFor}>
        {label}
        {required && (
          <span className="ml-0.5 text-destructive" aria-hidden="true">
            *
          </span>
        )}
      </Label>
      {React.isValidElement(children)
        ? React.cloneElement(children as React.ReactElement<Record<string, unknown>>, {
            'aria-describedby': describedBy,
            'aria-invalid': error ? true : undefined,
          })
        : children}
      {error ? (
        <p id={`${htmlFor}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
