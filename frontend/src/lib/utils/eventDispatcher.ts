export interface CustomEventData<T> {
  data: T;
}

export default class EventDispatcher {
  static emit<T>(eventName: string, value: T) {
    window.dispatchEvent(
      new CustomEvent<CustomEventData<T>>(eventName, {
        detail: {
          data: value,
        },
      })
    );
  }
}
