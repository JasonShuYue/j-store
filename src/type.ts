export type TEqualityFn<T> = (prev: T, next: T) => boolean;

export type TSelectorFn<TState, TSelected = TState> = (
  state: TState,
) => TSelected;

export type TPromiseValue<T> = T | Promise<T>;

export type TComputedHandler<TState, R = Partial<TState>> = (
  state: TState,
  prevState: TState,
  diff: Partial<Record<keyof TState & string, boolean>>,
) => R;

export type TWatchItem<TState extends Record<string, any>> = {
  keys: (keyof TState)[];
  handler: TComputedHandler<TState, void>;
};

export type TWatch<TState extends Record<string, any>> = TWatchItem<TState>[];

export type TComputedItem<TState extends Record<string, any>> =
  | {
      keys: (keyof TState)[];
      handler: TComputedHandler<TState, Partial<TState>>;
    }
  | ((state: TState, prevState: TState) => Partial<TState>);

export type TComputed<TState extends Record<string, any>> =
  TComputedItem<TState>[];

export interface IDispatchOptions {
  silent?: boolean;
}

export interface IAsyncManagerOptions {
  retryCount?: number;
  retryInterval?: number;
}

export interface IModelAsyncOptions {
  loadingKey?: string;
  errorKey?: string;
  config?: IAsyncManagerOptions;
  showLoading?: boolean;
}

export interface IModelConfig<
  TState extends Record<string, any> = Record<string, any>,
  TEffects extends Record<string, any> = Record<string, any>,
> {
  state: TState;
  effects?: Partial<TEffects>;
  computed?: TComputed<TState>;
  watch?: TWatch<TState>;
}
