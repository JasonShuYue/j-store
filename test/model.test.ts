import { describe, expect, it, vi } from 'vitest';
import { Model } from '../src';

describe('Model core state management', () => {
  it('lazily initializes state and merges object & functional setState updates', () => {
    const model = new Model({
      state: { count: 0, name: 'init' },
    });

    expect(model._isInited).toBe(false);
    expect(model.getState()).toEqual({ count: 0, name: 'init' });
    expect(model._isInited).toBe(true);

    model.setState({ count: 2 });
    expect(model.getState()).toEqual({ count: 2, name: 'init' });

    model.setState((prev) => ({ count: prev.count + 3 }));
    expect(model.getState()).toEqual({ count: 5, name: 'init' });
  });

  it('notifies subscribers, supports silent updates and safe unsubscribe', () => {
    const model = new Model({ state: { count: 0 } });
    const listenerA = vi.fn();
    const listenerB = vi.fn();

    const unsubA = model.subscribe((m, silent) => {
      listenerA(m.getState().count, silent);
      unsubA();
    });
    model.subscribe((m, silent) => {
      listenerB(m.getState().count, silent);
    });

    model.setState({ count: 1 });
    expect(listenerA).toHaveBeenCalledWith(1, false);
    expect(listenerB).toHaveBeenCalledWith(1, false);

    model.setState({ count: 2 }, { silent: true });
    expect(listenerA).toHaveBeenCalledTimes(1);
    expect(listenerB).toHaveBeenCalledWith(2, true);
  });

  it('recomputes derived state only when dependent keys change', () => {
    const computeSpy = vi.fn((state: { price: number; qty: number }) => ({
      total: state.price * state.qty,
    }));

    const cart = new Model<{
      price: number;
      qty: number;
      note: string;
      total: number;
      label: string;
    }>({
      state: { price: 10, qty: 2, note: '', total: 0, label: '' },
      computed: [
        {
          keys: ['price', 'qty'],
          handler: computeSpy,
        },
        (state) => ({
          label: `total:${state.total}`,
        }),
      ],
    });

    expect(cart.getState().total).toBe(20);
    expect(cart.getState().label).toBe('total:20');
    expect(computeSpy).toHaveBeenCalledTimes(1);

    // Updating unrelated field should not trigger key-based computed handler
    cart.setState({ note: 'gift' });
    expect(computeSpy).toHaveBeenCalledTimes(1);
    expect(cart.getState().total).toBe(20);

    // Updating tracked field triggers recomputation
    cart.setState({ qty: 3 });
    expect(computeSpy).toHaveBeenCalledTimes(2);
    expect(cart.getState().total).toBe(30);
    expect(cart.getState().label).toBe('total:30');
  });

  it('triggers watch only on watched key changes and preserves state on nested setState', () => {
    const watchSpy = vi.fn();

    const model = new Model<{
      theme: 'light' | 'dark';
      count: number;
      syncedTheme: string;
    }>({
      state: { theme: 'light', count: 0, syncedTheme: '' },
      watch: [
        {
          keys: ['theme'],
          handler: (nextState, prevState, diff) => {
            watchSpy(nextState.theme, prevState.theme, diff);
            // Nested setState inside watch must build on nextState, not stale _preState
            model.setState({ syncedTheme: `synced:${nextState.theme}` });
          },
        },
      ],
    });

    model.getState();
    expect(watchSpy).toHaveBeenCalledTimes(1);
    expect(model.getState()).toEqual({
      theme: 'light',
      count: 0,
      syncedTheme: 'synced:light',
    });

    model.setState({ count: 5 });
    expect(watchSpy).toHaveBeenCalledTimes(1);

    model.setState({ theme: 'dark', count: 10 });
    expect(watchSpy).toHaveBeenCalledTimes(2);
    expect(watchSpy).toHaveBeenLastCalledWith('dark', 'light', { theme: true });
    expect(model.getState()).toEqual({
      theme: 'dark',
      count: 10,
      syncedTheme: 'synced:dark',
    });
  });

  it('supports reset and destroy lifecycle cleanly', () => {
    const model = new Model({
      state: { count: 1, doubled: 0 },
      computed: [
        {
          keys: ['count'],
          handler: (s) => ({ doubled: s.count * 2 }),
        },
      ],
    });

    const listener = vi.fn();
    model.subscribe(listener);

    model.setState({ count: 5 });
    expect(model.getState()).toEqual({ count: 5, doubled: 10 });

    model.reset();
    expect(model.getState()).toEqual({ count: 1, doubled: 2 });

    listener.mockClear();
    model.destroy();
    model.setState({ count: 99 });
    expect(model.getState().count).toBe(1);
    expect(listener).not.toHaveBeenCalled();
  });

  it('computes next state cleanly via getActualState without mutating store', () => {
    const watchSpy = vi.fn();
    const model = new Model({
      state: { count: 1, doubled: 2 },
      computed: [
        {
          keys: ['count'],
          handler: (s) => ({ doubled: s.count * 2 }),
        },
      ],
      watch: [
        {
          keys: ['doubled'],
          handler: (next) => watchSpy(next.doubled),
        },
      ],
    });

    const preview = model.getActualState(
      { count: 1, doubled: 2 },
      { count: 4 },
    );
    expect(preview).toEqual({ count: 4, doubled: 8 });
    expect(watchSpy).toHaveBeenCalledWith(8);
  });
});
