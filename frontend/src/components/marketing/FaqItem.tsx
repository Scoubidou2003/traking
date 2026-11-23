'use client';

import { useId } from 'react';
import { cn } from '@/lib/utils';

/**
 * One question of a FAQ. A click anywhere on the card opens or closes it; the
 * page keeps which question is open, so opening one closes the others.
 */
export function FaqItem({
  question,
  answer,
  open,
  onToggle,
  className,
}: {
  question: string;
  answer: string;
  open: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const answerId = useId();
  return (
    <div
      onClick={onToggle}
      className={cn(
        'cursor-pointer rounded-xl border p-4 transition-shadow hover:border-brand/40',
        open && 'shadow-sm',
        className
      )}
    >
      {/* The click reaches the card's handler; the button is there for the keyboard and screen readers. */}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={answerId}
        className="flex w-full items-center justify-between gap-4 text-left font-medium"
      >
        {question}
        <span
          aria-hidden="true"
          className={cn('text-xl text-brand transition-transform', open && 'rotate-45')}
        >
          +
        </span>
      </button>
      <div
        id={answerId}
        role="region"
        className={cn(
          'grid transition-[grid-template-rows] duration-200 ease-out',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
        )}
      >
        <div className="overflow-hidden" aria-hidden={!open}>
          <p className="pt-3 text-sm text-muted-foreground">{answer}</p>
        </div>
      </div>
    </div>
  );
}
