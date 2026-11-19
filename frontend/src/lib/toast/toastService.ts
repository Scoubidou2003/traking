import { toast, type ExternalToast } from 'sonner';
import type { ReactElement, ComponentProps } from 'react';
import { createElement } from 'react';
import { CustomToast } from '@/components/ui/customToast';

type ToastId = string | number;
type CustomToastRenderer = (id: ToastId) => ReactElement;

export const toastService = {
  success(message: string, options?: ExternalToast): ToastId {
    return toast.success(message, options);
  },

  error(input: string | Error, options?: ExternalToast): ToastId {
    const message = input instanceof Error ? input.message : input;
    return toast.error(message, options);
  },

  info(message: string, options?: ExternalToast): ToastId {
    return toast.info(message, options);
  },

  warning(message: string, options?: ExternalToast): ToastId {
    return toast.warning(message, options);
  },

  loading(message: string, options?: ExternalToast): ToastId {
    return toast.loading(message, options);
  },

  /**
   * Render a fully custom toast component.
   * @example
   * toastService.custom((id) => <MyToast toastId={id} />)
   */
  custom(renderer: CustomToastRenderer, options?: ExternalToast): ToastId {
    return toast.custom(renderer, options);
  },

  /**
   * Render a styled CustomToast with title, description, icon, variant, and action.
   * @example
   * toastService.notify({ title: 'Saved', description: 'Changes saved.', variant: 'success' })
   */
  notify(
    props: Omit<ComponentProps<typeof CustomToast>, 'toastId'>,
    options?: ExternalToast
  ): ToastId {
    return toast.custom(id => createElement(CustomToast, { ...props, toastId: id }), options);
  },

  promise<T>(
    promise: Promise<T>,
    messages: {
      loading: string;
      success: string | ((data: T) => string);
      error: string | ((error: unknown) => string);
    }
  ) {
    return toast.promise(promise, messages);
  },

  dismiss(id?: ToastId): void {
    toast.dismiss(id);
  },

  dismissAll(): void {
    toast.dismiss();
  },
};
