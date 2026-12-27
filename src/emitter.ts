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
    return this.on(event, wrapper);
  }

  off<E extends keyof Events>(event: E, listener: (...args: Events[E]) => void): this {
    this.registry_.get(event)?.delete(listener as Listener);
    return this;
  }

  removeListener<E extends keyof Events>(event: E, listener: (...args: Events[E]) => void): this {
    return this.off(event, listener);
  }

  emit<E extends keyof Events>(event: E, ...args: Events[E]): boolean {
    const listeners = [...(this.registry_.get(event) ?? [])];
    listeners.forEach((listener) => listener(...args));
    return listeners.length > 0;
  }
}
