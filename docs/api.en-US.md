# API Reference

## `Model<TState, TEffects>`

### Constructor

```ts
new Model<TState, TEffects>(config: IModelConfig<TState, TEffects>)
```

- `config.state`: Initial state object.
- `config.computed`: Optional derived state rules (`{ keys, handler }` for dependency-tracked updates with chaining support, or `(state, prevState) => Partial<TState>`).
- `config.watch`: Optional `{ keys, handler }[]` listeners triggered after state updates on key diff; safely supports nested `setState`.

### Core Methods

- `getState(): TState` — Lazily initializes and returns the latest state snapshot.
- `setState(state, options?)` — Merges object or functional state updates; pass `{ silent: true }` to skip React re-renders.
- `subscribe(listener): () => void` — Registers a state listener and returns an unsubscribe handle.
- `reset(options?)` — Resets state to `config.state` and recomputes derived fields.
- `destroy()` — Marks the model unmounted, aborts active async tasks, and clears all listeners.

### React Hooks

- `useGetState(keys?, equalityFn?): TState` — Subscribes with `useSyncExternalStoreWithSelector` using key-level shallow comparison (`shallowEqualKeys`), full top-level shallow comparison, or a custom `equalityFn`.
- `useSelector<TSelected>(selector?, equalityFn?): TSelected` — Selects a state slice and compares with `Object.is` (or custom `equalityFn` such as `shallowEqualKeys`).

### Async Concurrency

- `asyncManager(name, options?): AsyncManager` — Gets/reuses a named `AsyncManager` bound to `loadingKey` (default `'loading'`) and `errorKey` (default `'error'`), with optional `{ retryCount, retryInterval }` config.
- `AsyncManager.exec(fn)` — Executes `({ lastAbortController, abortController }, tryCount) => Promise<T>` with `execId`-based stale response/error isolation, retry backoff, and automatic stale retry cancellation.
- `AsyncManager.abort()` / `AsyncManager.destroy()` — Aborts in-flight requests and cancels pending retry timers.
