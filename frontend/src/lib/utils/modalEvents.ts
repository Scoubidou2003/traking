import EventDispatcher from '@/lib/utils/eventDispatcher';
import { EventsKey } from '@/lib/shared/eventKeys';
import { ModalEventKeyType } from '@/lib/shared/modalEventKeys';

export interface ModalEventsProps {
  eventName?: string;
  isOpen: boolean;
  data?: object;
}

export class ModalEvents {
  private static dispatch(props: ModalEventsProps) {
    EventDispatcher.emit<ModalEventsProps>(EventsKey.MODAL, props);
  }

  static open(eventName: ModalEventKeyType) {
    ModalEvents.dispatch({ eventName, isOpen: true });
  }

  static close(eventName: ModalEventKeyType) {
    ModalEvents.dispatch({ eventName, isOpen: false });
  }

  static openWithData<T extends object | undefined>(eventName: ModalEventKeyType, data: T) {
    ModalEvents.dispatch({ eventName, isOpen: true, data });
  }
}
