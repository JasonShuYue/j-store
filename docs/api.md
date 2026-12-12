# API 文档

## `Model<TState, TEffects>`

### 构造函数

```ts
new Model<TState, TEffects>(config: IModelConfig<TState, TEffects>)
```

- `config.state`: 初始状态对象。
- `config.computed`: 可选派生状态配置数组，支持：
  - 对象形式 `{ keys, handler }`：仅当 `keys` 中任意字段经 `Object.is` 判定发生变化时触发 `handler(state, prevState, diff)`，支持按声明顺序链式依赖；
  - 函数形式 `(state, prevState) => Partial<TState>`：每次状态计算时执行。
- `config.watch`: 可选副作用监听数组 `{ keys, handler }[]`，在状态更新完成后按 `keys` Diff 触发，支持在回调内安全嵌套调用 `setState`。

### 核心方法

#### `getState(): TState`
获取当前最新状态快照。首次调用时自动触发惰性初始化与 `computed` 计算。

#### `setState(state, options?)`
- `state`: `Partial<TState> | ((prevState: TState) => Partial<TState>)`
- `options.silent`: 为 `true` 时只更新状态与派发静默标记，不触发 React 组件重渲染。

#### `subscribe(listener): () => void`
订阅状态变更事件，返回取消订阅函数。

#### `reset(options?)`
将状态重置回 `config.state` 初始快照并重新执行 `computed` 与 `watch`。

#### `destroy()`
标记模型已卸载，中止所有在途 `AsyncManager` 任务与重试定时器，并清空订阅列表。

### React Hooks

#### `useGetState(keys?, equalityFn?): TState`
基于 `useSyncExternalStoreWithSelector` 的细粒度状态订阅 Hook：
- 传入 `keys` 时，仅比较指定字段（`shallowEqualKeys`）；
- 未传 `keys` 时，对顶层字段执行浅比较；
- 传入 `equalityFn` 时，使用自定义比较函数决定是否跳过重渲染。

#### `useSelector<TSelected>(selector?, equalityFn?): TSelected`
基于 `useSyncExternalStoreWithSelector` 的切片选择 Hook：
- `selector`: `(state: TState) => TSelected`；
- `equalityFn`: 默认 `Object.is`，返回派生对象时可配合 `shallowEqualKeys` 使用。

### 异步并发管理

#### `asyncManager(name, options?): AsyncManager`
获取或复用指定名称的 `AsyncManager` 实例：
- `options.loadingKey`: 自动管理的 loading 字段名（默认 `'loading'`）；
- `options.errorKey`: 自动管理的 error 字段名（默认 `'error'`）；
- `options.showLoading`: 是否在请求开始时将 `loadingKey` 置为 `true`（默认 `true`）；
- `options.config`: `{ retryCount?: number; retryInterval?: number }`，配置失败重试次数与间隔。

#### `AsyncManager.exec(fn)`
执行异步任务函数 `({ lastAbortController, abortController }, tryCount) => Promise<T>`：
- 基于自增 `execId` 自动丢弃过期请求的 `success` / `error` 状态写入；
- 当新请求发起时自动取消上一请求的待执行重试定时器；
- 透传 `lastAbortController` 与当前 `abortController`，便于主动中断在途网络请求。

#### `AsyncManager.abort()` / `AsyncManager.destroy()`
中止所有在途请求并取消待执行重试定时器；`destroy()` 额外清理事件监听器。
