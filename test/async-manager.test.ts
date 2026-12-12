import { afterEach, describe, expect, it, vi } from 'vitest';
import { AsyncManager, Model } from '../src';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: any) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('AsyncManager & Model.asyncManager', () => {
  it('manages loading, success state merge, and clears previous error', async () => {
    const store = new Model<{
      user: string | null;
      loading: boolean;
      error: Error | null;
    }>({
      state: { user: null, loading: false, error: new Error('old error') },
    });

    const deferred = createDeferred<{ user: string }>();
    const manager = store.asyncManager('fetchUser');

    const promise = manager.exec(() => deferred.promise);
    expect(store.getState().loading).toBe(true);

    deferred.resolve({ user: 'Alice' });
    await promise;

    expect(store.getState()).toEqual({
      user: 'Alice',
      loading: false,
      error: null,
    });
  });

  it('resets loading to false even when async task resolves with void', async () => {
    const store = new Model({ state: { loading: false, error: null } });
    const manager = store.asyncManager('deleteItem');

    await manager.exec(async () => {
      // void return
    });

    expect(store.getState().loading).toBe(false);
  });

  it('isolates race conditions so stale responses never overwrite newer state', async () => {
    const store = new Model<{
      query: string;
      loading: boolean;
      error: Error | null;
    }>({
      state: { query: '', loading: false, error: null },
    });

    const slowReq = createDeferred<{ query: string }>();
    const fastReq = createDeferred<{ query: string }>();
    const successSpy = vi.fn();

    const manager = store.asyncManager('search');
    manager.on('success', successSpy);

    const p1 = manager.exec(() => slowReq.promise);
    const p2 = manager.exec(() => fastReq.promise);

    // Request 2 resolves first
    fastReq.resolve({ query: 'second' });
    await p2;
    expect(store.getState().query).toBe('second');
    expect(store.getState().loading).toBe(false);

    // Request 1 resolves later — must be ignored by state & success listeners
    slowReq.resolve({ query: 'first-stale' });
    await p1;
    expect(store.getState().query).toBe('second');
    expect(successSpy).toHaveBeenCalledTimes(1);
    expect(successSpy).toHaveBeenCalledWith({ query: 'second' });
  });

  it('ignores stale errors after a newer request succeeds', async () => {
    const store = new Model<{
      data: string;
      loading: boolean;
      error: Error | null;
    }>({
      state: { data: '', loading: false, error: null },
    });

    const slowReq = createDeferred<{ data: string }>();
    const fastReq = createDeferred<{ data: string }>();
    const errorSpy = vi.fn();

    const manager = store.asyncManager('load');
    manager.on('error', errorSpy);

    const p1 = manager.exec(() => slowReq.promise);
    const p2 = manager.exec(() => fastReq.promise);

    fastReq.resolve({ data: 'ok' });
    await p2;

    slowReq.reject(new Error('stale timeout'));
    await expect(p1).rejects.toThrow('stale timeout');

    expect(store.getState().data).toBe('ok');
    expect(store.getState().error).toBeNull();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('passes lastAbortController so callers can abort in-flight previous requests', async () => {
    const manager = new AsyncManager<string>();
    const req1 = createDeferred<string>();
    const req2 = createDeferred<string>();
    let firstController: AbortController | null = null;
    let receivedLastController: AbortController | null = null;

    const p1 = manager.exec(({ abortController }) => {
      firstController = abortController;
      return req1.promise;
    });

    const p2 = manager.exec(({ lastAbortController }) => {
      receivedLastController = lastAbortController;
      lastAbortController?.abort();
      return req2.promise;
    });

    expect(receivedLastController).toBe(firstController);
    expect(firstController!.signal.aborted).toBe(true);

    req1.resolve('r1');
    req2.resolve('r2');
    await Promise.all([p1, p2]);
  });

  it('retries failed requests with retryCount and retryInterval', async () => {
    vi.useFakeTimers();

    const store = new Model<{
      value: number;
      loading: boolean;
      error: Error | null;
    }>({
      state: { value: 0, loading: false, error: null },
    });

    const attempts: number[] = [];
    const manager = store.asyncManager('retryTask', {
      config: { retryCount: 2, retryInterval: 100 },
    });

    const promise = manager.exec(async (_, tryCount) => {
      attempts.push(tryCount);
      if (tryCount < 2) {
        throw new Error(`fail-${tryCount}`);
      }
      return { value: 42 };
    });

    await vi.advanceTimersByTimeAsync(100);
    await vi.advanceTimersByTimeAsync(100);
    await promise;

    expect(attempts).toEqual([0, 1, 2]);
    expect(store.getState()).toEqual({
      value: 42,
      loading: false,
      error: null,
    });
  });

  it('emits error state once retries are exhausted', async () => {
    vi.useFakeTimers();

    const store = new Model<{ loading: boolean; error: Error | null }>({
      state: { loading: false, error: null },
    });

    const manager = store.asyncManager('alwaysFail', {
      config: { retryCount: 1, retryInterval: 50 },
    });

    const promise = manager.exec(async () => {
      throw new Error('network down');
    });
    const assertion = expect(promise).rejects.toThrow('network down');

    await vi.advanceTimersByTimeAsync(50);
    await assertion;

    expect(store.getState().loading).toBe(false);
    expect(store.getState().error?.message).toBe('network down');
  });

  it('cancels stale pending retry timers when a newer exec starts', async () => {
    vi.useFakeTimers();

    const store = new Model<{
      result: string;
      loading: boolean;
      error: Error | null;
    }>({
      state: { result: '', loading: false, error: null },
    });

    const manager = store.asyncManager('searchWithRetry', {
      config: { retryCount: 2, retryInterval: 200 },
    });

    let firstTaskCalls = 0;
    const p1 = manager.exec(async () => {
      firstTaskCalls += 1;
      throw new Error('first failed');
    });
    const p1Assertion = expect(p1).rejects.toThrow('first failed');

    // Let first attempt fail and enter 200ms retry wait
    await Promise.resolve();
    await Promise.resolve();
    expect(firstTaskCalls).toBe(1);

    // Start second request before retry timer fires
    const p2 = manager.exec(async () => ({ result: 'fresh' }));
    await p2;
    await p1Assertion;

    // Advance past old retry timer — first task must never retry again
    await vi.advanceTimersByTimeAsync(500);
    expect(firstTaskCalls).toBe(1);
    expect(store.getState().result).toBe('fresh');
    expect(store.getState().error).toBeNull();
  });

  it('preserves external listeners when re-acquiring named asyncManager and supports showLoading: false', async () => {
    const store = new Model<{
      data: string;
      customLoading: boolean;
      customError: Error | null;
    }>({
      state: { data: '', customLoading: false, customError: null },
    });

    const finishSpy = vi.fn();
    const m1 = store.asyncManager('shared', {
      loadingKey: 'customLoading',
      errorKey: 'customError',
      showLoading: false,
    });
    m1.on('finish', finishSpy);

    // Re-acquiring the same named manager must not wipe external finish listener
    const m2 = store.asyncManager('shared', {
      loadingKey: 'customLoading',
      errorKey: 'customError',
      showLoading: false,
    });
    expect(m2).toBe(m1);

    const deferred = createDeferred<{ data: string }>();
    const p = m2.exec(() => deferred.promise);
    expect(store.getState().customLoading).toBe(false);

    deferred.resolve({ data: 'done' });
    await p;

    expect(store.getState().data).toBe('done');
    expect(finishSpy).toHaveBeenCalledTimes(1);
  });

  it('aborts in-flight requests on destroy without mutating state', async () => {
    const store = new Model<{
      data: string;
      loading: boolean;
      error: Error | null;
    }>({
      state: { data: 'init', loading: false, error: null },
    });

    const deferred = createDeferred<{ data: string }>();
    let capturedController: AbortController | null = null;

    const manager = store.asyncManager('fetch');
    const p = manager.exec(({ abortController }) => {
      capturedController = abortController;
      return deferred.promise;
    });

    store.destroy();
    expect(capturedController!.signal.aborted).toBe(true);

    deferred.resolve({ data: 'after-destroy' });
    await p;
    expect(store.getState().data).toBe('init');
  });

  it('exposes execId/abortController accessors, handles sync throws, and updates options', async () => {
    const store = new Model<{ loading: boolean; error: Error | null }>({
      state: { loading: false, error: null },
    });

    const m1 = store.asyncManager('syncThrow', {
      config: { retryCount: 0 },
    });
    const m2 = store.asyncManager('syncThrow', {
      config: { retryCount: 0, retryInterval: 50 },
    });
    expect(m2).toBe(m1);
    expect(m2.options.retryInterval).toBe(50);

    const deferred = createDeferred<void>();
    const p1 = m2.exec(() => deferred.promise);
    const id = m2.getCurrentExecId();
    expect(id).toBe(1);
    expect(m2.getAbortController(id)).toBeInstanceOf(AbortController);
    deferred.resolve();
    await p1;

    await expect(
      m2.exec(() => {
        throw new Error('sync boom');
      }),
    ).rejects.toThrow('sync boom');
    expect(store.getState().error?.message).toBe('sync boom');
  });
});
