import { useCallback } from 'react';
import useSyncExternalStoreExports from 'use-sync-external-store/shim/with-selector';
import type { AsyncExecFunction } from './Manager/AsyncManager';
import { AsyncManager } from './Manager/AsyncManager';
import { useMemoizedFn } from './hooks';
import type {
  IDispatchOptions,
  IModelAsyncOptions,
  IModelConfig,
  TEqualityFn,
  TSelectorFn,
} from './type';
import { calcComputedState, execWatchHandler, shallowEqualKeys } from './utils';

const { useSyncExternalStoreWithSelector } = useSyncExternalStoreExports;

export type TSubscribeFunc<
  TState extends Record<string, any> = Record<string, any>,
  TEffects extends Record<string, any> = Record<string, any>,
> = (model: Model<TState, TEffects>, silent: boolean) => any;

export class Model<
  TState extends Record<string, any> = Record<string, any>,
  TEffects extends Record<string, any> = Record<string, any>,
> {
  isUnMount = false;
  state: TState = {} as TState;
  _preState: TState = {} as TState;
  _subscribes: TSubscribeFunc<TState, TEffects>[] = [];
  _isInited = false;

  asyncManagerMap: Record<
    string,
    AsyncManager<
      Partial<TState> | void,
      AsyncExecFunction<Partial<TState> | void>
    >
  > = {};

  private asyncManagerBindings: Record<string, Array<() => void>> = {};

  constructor(public config: IModelConfig<TState, TEffects>) {}

  init() {
    if (!this._isInited) {
      this._isInited = true;
      const initialState = (this.config?.state || {}) as TState;
      const prevState = {} as TState;
      const nextState = this.calcState(prevState, initialState);

      this.state = nextState;
      this._preState = { ...nextState };

      execWatchHandler({
        prevState,
        nextState,
        watch: this.config?.watch,
      });
    }
  }

  getState = (): TState => {
    if (!this._isInited) {
      this.init();
    }
    return this.state;
  };

  setState(
    state: Partial<TState> | ((state: TState) => Partial<TState>),
    options?: IDispatchOptions,
  ) {
    if (this.isUnMount) return;

    if (!this._isInited) {
      this.init();
    }

    if (!state) return;

    const prevState = this.state;
    const payload = typeof state === 'function' ? state(prevState) : state;
    const nextState = this.calcState(prevState, payload);

    this.state = nextState;
    this._preState = { ...nextState };

    execWatchHandler({
      prevState,
      nextState,
      watch: this.config?.watch,
    });

    this.dispatch(options);
  }

  reset(options?: IDispatchOptions) {
    if (this.isUnMount) return;

    const prevState = this._isInited ? this.state : ({} as TState);
    this._isInited = true;
    const initialState = (this.config?.state || {}) as TState;
    const nextState = this.calcState({} as TState, initialState);

    this.state = nextState;
    this._preState = { ...nextState };

    execWatchHandler({
      prevState,
      nextState,
      watch: this.config?.watch,
    });

    this.dispatch(options);
  }

  destroy() {
    this.isUnMount = true;
    this._subscribes = [];

    Object.keys(this.asyncManagerMap).forEach((name) => {
      this.asyncManagerMap[name].destroy();
    });
    this.asyncManagerMap = {};
    this.asyncManagerBindings = {};
  }

  dispatch(options?: IDispatchOptions): void {
    if (this.isUnMount) return;

    [...this._subscribes].forEach((func) =>
      func(this, Boolean(options?.silent)),
    );
  }

  subscribe(func: TSubscribeFunc<TState, TEffects>): () => void {
    this._subscribes.push(func);
    return () => {
      this.unsubscribe(func);
    };
  }

  unsubscribe(func: TSubscribeFunc<TState, TEffects>): void {
    if (this._subscribes.length) {
      this._subscribes = this._subscribes.filter((fn) => fn !== func);
    }
  }

  useSelector = <TSelected = TState>(
    selector?: TSelectorFn<TState, TSelected>,
    equalityFn?: TEqualityFn<TSelected>,
  ): TSelected => {
    const subscribe = useCallback(
      (listener: () => void) => {
        return this.subscribe((_, silent) => {
          if (!silent) {
            listener();
          }
        });
      },
      [this],
    );

    const memoizedSelector = useMemoizedFn((state: TState) =>
      selector ? selector(state) : (state as unknown as TSelected),
    );

    const isEqual = useMemoizedFn((prev: TSelected, next: TSelected) => {
      if (equalityFn) {
        return equalityFn(prev, next);
      }
      return Object.is(prev, next);
    });

    return useSyncExternalStoreWithSelector(
      subscribe,
      this.getState,
      this.getState,
      memoizedSelector,
      isEqual,
    );
  };

  useGetState = <Key extends keyof TState & string>(
    keys?: Key[],
    equalityFn?: TEqualityFn<TState>,
  ): TState => {
    return this.useSelector(
      (state) => state,
      (prevState, nextState) => {
        if (equalityFn) {
          return equalityFn(prevState, nextState);
        }
        if (keys && keys.length > 0) {
          return shallowEqualKeys(prevState, nextState, keys);
        }
        return shallowEqualKeys(prevState, nextState);
      },
    );
  };

  private calcState(prevState: TState, payload: Partial<TState>): TState {
    const mergedState = { ...prevState, ...payload };

    return calcComputedState<TState>({
      prevState,
      nextState: mergedState,
      computed: this.config?.computed,
    });
  }

  getActualState(prevState: TState, payload: Partial<TState>): TState {
    const nextState = this.calcState(prevState, payload);

    execWatchHandler({
      prevState,
      nextState,
      watch: this.config?.watch,
    });

    return nextState;
  }

  asyncManager(name: string, options?: IModelAsyncOptions) {
    const {
      loadingKey = 'loading',
      errorKey = 'error',
      showLoading = true,
      config,
    } = options || {};

    if (!this.asyncManagerMap[name]) {
      this.asyncManagerMap[name] = new AsyncManager(config);
    } else if (config) {
      this.asyncManagerMap[name].setOptions(config);
    }

    const asyncManager = this.asyncManagerMap[name];

    // Only unbind previous Model-managed listeners without clearing external user listeners
    if (this.asyncManagerBindings[name]) {
      this.asyncManagerBindings[name].forEach((off) => off());
    }

    const offLoading = asyncManager.on('loading', () => {
      if (showLoading) {
        this.setState({
          [loadingKey]: true,
        } as Partial<TState>);
      }
    });

    const offSuccess = asyncManager.on('success', (result) => {
      const nextPatch: Record<string, any> = {
        [loadingKey]: false,
      };
      if (errorKey in this.getState()) {
        nextPatch[errorKey] = null;
      }
      if (typeof result === 'object' && result !== null) {
        Object.assign(nextPatch, result);
      }
      this.setState(nextPatch as Partial<TState>);
    });

    const offError = asyncManager.on('error', (error) => {
      this.setState({
        [loadingKey]: false,
        [errorKey]: error,
      } as Partial<TState>);
    });

    this.asyncManagerBindings[name] = [offLoading, offSuccess, offError];

    return asyncManager;
  }
}
