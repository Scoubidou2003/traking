'use client';

import { toast } from 'sonner';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

type CustomToastVariant = 'default' | 'success' | 'error' | 'warning' | 'info';

interface CustomToastProps {
  toastId: string | number;
  title: string;
  description?: string;
  icon?: ReactNode;
  variant?: CustomToastVariant;
  action?: {
    label: string;
    onClick: () => void;
  };
}

const variantStyles: Record<CustomToastVariant, string> = {
  default: 'bg-card text-card-foreground border-border',
  success: 'bg-primary text-primary-foreground border-primary',
  error: 'bg-destructive text-destructive-foreground border-destructive',
  warning: 'bg-secondary text-secondary-foreground border-border',
  info: 'bg-accent text-accent-foreground border-border',
};

export function CustomToast({
  toastId,
  title,
  description,
  icon,
  variant = 'default',
  action,
}: CustomToastProps) {
  return (
    <div
      className={`flex w-full items-start gap-3 rounded-md border p-4 shadow-lg ${variantStyles[variant]}`}
    >
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}

      <div className="flex-1 space-y-1">
        <p className="text-sm font-semibold leading-none">{title}</p>
        {description && <p className="text-sm opacity-80">{description}</p>}
        {action && (
          <button
            onClick={() => {
              action.onClick();
              toast.dismiss(toastId);
            }}
            className="mt-2 text-sm font-medium underline underline-offset-2 opacity-90 hover:opacity-100"
          >
            {action.label}
          </button>
        )}
      </div>

      <button
        onClick={() => toast.dismiss(toastId)}
        className="shrink-0 opacity-60 hover:opacity-100"
        aria-label="Dismiss"
      >
        <X size={14} />
      </button>
    </div>
  );
}
