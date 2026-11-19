'use client';

import { useEffect, useState } from 'react';
import { EventsKey } from '@/lib/shared/eventKeys';
import { ModalEventKeyType } from '@/lib/shared/modalEventKeys';
import { CustomEventData } from '@/lib/utils/eventDispatcher';
import { ModalEventsProps } from '@/lib/utils/modalEvents';

export interface ModalBehavior {
  isOpen: boolean;
  open: () => void;
  close: () => void;
}

/**
 * Controls a modal's open/close state — either locally or via global events.
 *
 * Usage (event-driven):
 *   const { isOpen, close } = useModal({ eventName: ModalEventKeys.CONFIRM_DELETE });
 *   // Elsewhere: ModalEvents.open(ModalEventKeys.CONFIRM_DELETE);
 *
 * Usage (local):
 *   const { isOpen, open, close } = useModal();
 */
export function useModal({
  eventName,
  callback,
}: { eventName?: ModalEventKeyType; callback?: (data?: unknown) => void } = {}): ModalBehavior {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!eventName) return;

    const handleEvent = (event: CustomEvent<CustomEventData<ModalEventsProps>>) => {
      if (eventName !== event.detail.data.eventName) return;
      setIsOpen(event.detail.data.isOpen);
      callback?.(event.detail.data.data);
    };

    window.addEventListener(EventsKey.MODAL, handleEvent as EventListener);
    return () => {
      window.removeEventListener(EventsKey.MODAL, handleEvent as EventListener);
    };
  }, [eventName, callback]);

  return {
    isOpen,
    open: () => setIsOpen(true),
    close: () => setIsOpen(false),
  };
}
