/**
 * Registry of modal event names.
 * Add a new entry here for every modal you want to control via events.
 *
 * Usage:
 *   ModalEvents.open(ModalEventKeys.CONFIRM_DELETE);
 *   const { isOpen } = useModal({ eventName: ModalEventKeys.CONFIRM_DELETE });
 */
export const ModalEventKeys = {} as const;

export type ModalEventKeyType = (typeof ModalEventKeys)[keyof typeof ModalEventKeys];
