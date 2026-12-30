type Listener = (...args: any[]) => void;

/** A minimal typed event emitter, so the library needs no runtime dependencies. */
export class EventEmitter<Events extends { [K in keyof Events]: unknown[] }> {
  private registry_ = new Map<keyof Events, Set<Listener>>();

  on<E extends keyof Events>(event: E, listener: (...args: Events[E]) => void): this {
    const listeners = this.registry_.get(event) ?? new Set<Listener>();
    this.registry_.set(event, listeners.add(listener as Listener));
    return this;
  }

  once<E extends keyof Events>(event: E, listener: (...args: Events[E]) => void): this {
    const wrapper = (...args: Events[E]) => {
      this.off(event, wrapper);
      listener(...args);
    };
    wrapper.original = listener;
    return this.on(event, wrapper);
  }

  off<E extends keyof Events>(event: E, listener: (...args: Events[E]) => void): this {
    const listeners = this.registry_.get(event);
    listeners?.forEach((item: Listener & { original?: unknown }) => {
      if (item === listener || item.original === listener) listeners.delete(item);
    });
    return this;
  }

  removeListener<E extends keyof Events>(event: E, listener: (...args: Events[E]) => void): this {
    return this.off(event, listener);
  }

  emit<E extends keyof Events>(event: E, ...args: Events[E]): boolean {
    const listeners = [...(this.registry_.get(event) ?? [])];
    listeners.forEach((listener) => {
      try {
        listener(...args);
      } catch (err) {
        console.error(err); // the other listeners, such as the UI, must still run
      }
    });
    return listeners.length > 0;
  }
}
