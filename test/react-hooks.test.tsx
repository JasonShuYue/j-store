import { act, cleanup, render, screen } from '@testing-library/react';
import React, { startTransition } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Model, shallowEqualKeys } from '../src';

afterEach(() => {
  cleanup();
});

interface CounterState {
  count: number;
  name: string;
  tag: string;
}

describe('Model React hooks fine-grained rendering', () => {
  it('useGetState(keys) prevents re-renders on unrelated key updates', () => {
    const store = new Model<CounterState>({
      state: { count: 0, name: 'alpha', tag: 'v1' },
    });

    let countRenderCount = 0;
    let nameRenderCount = 0;

    function CountView() {
      countRenderCount += 1;
      const { count } = store.useGetState(['count']);
      return <div data-testid="count">{count}</div>;
    }

    function NameView() {
      nameRenderCount += 1;
      const { name } = store.useGetState(['name']);
      return <div data-testid="name">{name}</div>;
    }

    render(
      <>
        <CountView />
        <NameView />
      </>,
    );

    expect(countRenderCount).toBe(1);
    expect(nameRenderCount).toBe(1);

    act(() => {
      store.setState({ count: 1 });
    });

    expect(screen.getByTestId('count').textContent).toBe('1');
    expect(countRenderCount).toBe(2);
    expect(nameRenderCount).toBe(1);

    act(() => {
      store.setState({ name: 'beta' });
    });

    expect(screen.getByTestId('name').textContent).toBe('beta');
    expect(countRenderCount).toBe(2);
    expect(nameRenderCount).toBe(2);

    // Updating an unsubscribed field triggers 0 re-renders in both components
    act(() => {
      store.setState({ tag: 'v2' });
    });

    expect(countRenderCount).toBe(2);
    expect(nameRenderCount).toBe(2);
  });

  it('useGetState() skips re-renders when shallow values remain unchanged', () => {
    const store = new Model<CounterState>({
      state: { count: 0, name: 'alpha', tag: 'v1' },
    });

    let renders = 0;
    function FullView() {
      renders += 1;
      const state = store.useGetState();
      return <div data-testid="full">{state.count}</div>;
    }

    render(<FullView />);
    expect(renders).toBe(1);

    act(() => {
      store.setState({ count: 0 });
    });
    expect(renders).toBe(1);

    act(() => {
      store.setState({ count: 2 });
    });
    expect(renders).toBe(2);
    expect(screen.getByTestId('full').textContent).toBe('2');
  });

  it('useGetState supports custom equalityFn threshold', () => {
    const store = new Model({ state: { count: 0 } });
    let renders = 0;

    function ThresholdView() {
      renders += 1;
      const { count } = store.useGetState(
        undefined,
        (prev, next) => Math.abs(prev.count - next.count) < 5,
      );
      return <div data-testid="threshold">{count}</div>;
    }

    render(<ThresholdView />);
    expect(renders).toBe(1);

    act(() => {
      store.setState({ count: 3 });
    });
    expect(renders).toBe(1);
    expect(screen.getByTestId('threshold').textContent).toBe('0');

    act(() => {
      store.setState({ count: 6 });
    });
    expect(renders).toBe(2);
    expect(screen.getByTestId('threshold').textContent).toBe('6');
  });

  it('useSelector supports primitive slice and derived object with shallowEqualKeys', () => {
    const store = new Model<CounterState>({
      state: { count: 10, name: 'alpha', tag: 'v1' },
    });

    let primitiveRenders = 0;
    let objectRenders = 0;

    function PrimitiveSlice() {
      primitiveRenders += 1;
      const count = store.useSelector((s) => s.count);
      return <div data-testid="prim">{count}</div>;
    }

    function ObjectSlice() {
      objectRenders += 1;
      const slice = store.useSelector(
        (s) => ({ count: s.count, name: s.name }),
        shallowEqualKeys,
      );
      return (
        <div data-testid="obj">
          {slice.name}:{slice.count}
        </div>
      );
    }

    render(
      <>
        <PrimitiveSlice />
        <ObjectSlice />
      </>,
    );

    expect(primitiveRenders).toBe(1);
    expect(objectRenders).toBe(1);

    // Unrelated field change triggers 0 re-renders
    act(() => {
      store.setState({ tag: 'v2' });
    });
    expect(primitiveRenders).toBe(1);
    expect(objectRenders).toBe(1);

    // Changing name re-renders ObjectSlice only
    act(() => {
      store.setState({ name: 'gamma' });
    });
    expect(primitiveRenders).toBe(1);
    expect(objectRenders).toBe(2);
    expect(screen.getByTestId('obj').textContent).toBe('gamma:10');
  });

  it('respects silent updates, concurrent startTransition, and unsubscribes on unmount', () => {
    const store = new Model({ state: { count: 0 } });
    let renders = 0;

    function View() {
      renders += 1;
      const count = store.useSelector((s) => s.count);
      return <div data-testid="val">{count}</div>;
    }

    const { unmount } = render(<View />);
    expect(store._subscribes.length).toBe(1);
    expect(renders).toBe(1);

    act(() => {
      store.setState({ count: 1 }, { silent: true });
    });
    expect(renders).toBe(1);

    act(() => {
      startTransition(() => {
        store.setState({ count: 2 });
      });
    });
    expect(renders).toBe(2);
    expect(screen.getByTestId('val').textContent).toBe('2');

    unmount();
    expect(store._subscribes.length).toBe(0);
  });
});
