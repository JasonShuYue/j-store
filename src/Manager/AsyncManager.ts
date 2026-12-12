import type { IAsyncManagerOptions } from '../type';
import { EventEmitter2 } from '../utils';

export type AsyncManagerOptions = IAsyncManagerOptions;

export type AsyncExecAborts = {
  lastAbortController: AbortController | null;
  abortController: AbortController;
};

export type AsyncExecFunction<T> = (
  aborts: AsyncExecAborts,
  tryCount: number,
) => Promise<T>;

const DEFAULT_RETRY_INTERVAL = 300;

interface IPendingRetry {
  timer: ReturnType<typeof setTimeout>;
  cancel: () => void;
}

export class AsyncManager<
  T = any,
  Fn extends AsyncExecFunction<T> = AsyncExecFunction<T>,
> extends EventEmitter2<{
  loading: (() => void)[];
  success: ((result: T) => void)[];
  error: ((error: Error) => void)[];
  finish: ((error: Error | null, result: T | null) => void)[];
}> {
  execId = 0;
  options: AsyncManagerOptions = {};
  abortSignalMap: Record<number, AbortController> = {};
  private retryTimers = new Map<number, IPendingRetry>();

  constructor(options?: AsyncManagerOptions) {
    super();
    if (options) {
      this.options = { ...options };
    }
  }

  setOptions(options?: AsyncManagerOptions) {
    if (options) {
      this.options = { ...this.options, ...options };
    }
  }

  getCurrentExecId() {
    return this.execId;
  }

  getAbortController(execId: number) {
    return this.abortSignalMap[execId];
  }

  private cancelPendingRetries() {
    this.retryTimers.forEach((pending) => {
      pending.cancel();
    });
    this.retryTimers.clear();
  }

  abort() {
    this.execId += 1;
    this.cancelPendingRetries();
    Object.keys(this.abortSignalMap).forEach((key) => {
      const id = Number(key);
      this.abortSignalMap[id]?.abort();
      delete this.abortSignalMap[id];
    });
  }

  destroy() {
    this.abort();
    this.offAllListeners();
  }

  exec(fn: Fn): Promise<T> {
    let tryCount = 0;
    const execId = ++this.execId;
    this.cancelPendingRetries();

    this.emit('loading');

    return new Promise<T>((resolve, reject) => {
      const _exec = () => {
        if (execId !== this.execId) {
          delete this.abortSignalMap[execId];
          return;
        }

        const lastAbortController = this.abortSignalMap[execId - 1] || null;
        const abortController = (this.abortSignalMap[execId] =
          new AbortController());

        let taskPromise: Promise<T>;
        try {
          taskPromise = Promise.resolve(
            fn(
              {
                lastAbortController,
                abortController,
              },
              tryCount,
            ),
          );
        } catch (syncError) {
          taskPromise = Promise.reject(syncError);
        }

        taskPromise
          .then((res) => {
            delete this.abortSignalMap[execId];
            if (execId === this.execId) {
              this.emit('success', res);
            }
            this.emit('finish', null, res);
            resolve(res);
          })
          .catch((e) => {
            const error = e instanceof Error ? e : new Error(String(e));

            if (execId === this.execId) {
              const maxRetry = this.options.retryCount || 0;
              if (tryCount < maxRetry) {
                tryCount += 1;
                const retryInterval =
                  this.options.retryInterval ?? DEFAULT_RETRY_INTERVAL;

                const timer = setTimeout(() => {
                  this.retryTimers.delete(execId);
                  if (execId !== this.execId) {
                    delete this.abortSignalMap[execId];
                    this.emit('finish', error, null);
                    reject(error);
                    return;
                  }
                  _exec();
                }, retryInterval);

                this.retryTimers.set(execId, {
                  timer,
                  cancel: () => {
                    clearTimeout(timer);
                    delete this.abortSignalMap[execId];
                    this.emit('finish', error, null);
                    reject(error);
                  },
                });
              } else {
                delete this.abortSignalMap[execId];
                this.emit('error', error);
                this.emit('finish', error, null);
                reject(error);
              }
            } else {
              delete this.abortSignalMap[execId];
              this.emit('finish', error, null);
              reject(error);
            }
          });
      };

      _exec();
    });
  }
}
