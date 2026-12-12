# @jason_shu/j-store

[![CI](https://github.com/JasonShuYue/j-store/actions/workflows/ci.yml/badge.svg)](https://github.com/JasonShuYue/j-store/actions/workflows/ci.yml)
[![NPM version](https://img.shields.io/npm/v/@jason_shu/j-store.svg?style=flat)](https://www.npmjs.com/package/@jason_shu/j-store)
[![NPM downloads](https://img.shields.io/npm/dm/@jason_shu/j-store.svg?style=flat)](https://www.npmjs.com/package/@jason_shu/j-store)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

轻量级、类型安全的 React 状态与异步并发管理库。基于 `useSyncExternalStoreWithSelector` 构建，兼容 React 18 并发特性（防撕裂），内置细粒度订阅、依赖追踪型派生状态（`computed`）、副作用监听（`watch`）以及事件驱动的异步竞态调度器（`AsyncManager`）。

## 核心特性

- **React 18 并发安全与细粒度渲染**：基于 `useSyncExternalStoreWithSelector` 封装 `useSelector` 与 `useGetState`，支持切片选择、按 Key 浅比较（`shallowEqualKeys`）及自定义相等性函数，避免无关字段变更触发组件重渲染。
- **依赖追踪型 `computed` 与 `watch`**：在统一状态更新管线内按字段 `Object.is` Diff 触发派生计算（支持链式依赖）与副作用监听，减少样板 `useEffect` 与状态同步问题。
- **异步并发与竞态治理（`AsyncManager`）**：基于自增 `execId` 隔离过期响应与过期错误，透传前后 `AbortController` 支持请求中断，支持失败自动重试与过期重试定时器自动清理，并自动托管 `loading` / `error` 状态。
- **完整 TypeScript 类型与双产物工程化**：零重依赖，支持 ESM / CJS 双格式产物及完整 `.d.ts` 类型声明。

## 安装

```bash
pnpm add @jason_shu/j-store
# 或
npm install @jason_shu/j-store
```

## 快速上手

### 1. 创建 Model（含 `computed` 与 `watch`）

```ts
import { Model } from '@jason_shu/j-store';

interface CartState {
  price: number;
  quantity: number;
  total: number;
  note: string;
}

export const cartStore = new Model<CartState>({
  state: {
    price: 20,
    quantity: 1,
    total: 20,
    note: '',
  },
  computed: [
    {
      keys: ['price', 'quantity'],
      handler: (state) => ({
        total: state.price * state.quantity,
      }),
    },
  ],
  watch: [
    {
      keys: ['total'],
      handler: (nextState, prevState) => {
        console.log(`total changed: ${prevState.total} -> ${nextState.total}`);
      },
    },
  ],
});
```

### 2. 在 React 组件中细粒度订阅

```tsx
import React from 'react';
import { shallowEqualKeys } from '@jason_shu/j-store';
import { cartStore } from './cartStore';

// 仅在 total 变化时重渲染（修改 note 不会触发重渲染）
export function TotalPrice() {
  const { total } = cartStore.useGetState(['total']);
  return <div>总价：{total}</div>;
}

// 使用 useSelector 进行切片选择或组合浅比较
export function CartSummary() {
  const summary = cartStore.useSelector(
    (s) => ({ quantity: s.quantity, total: s.total }),
    shallowEqualKeys,
  );
  return (
    <div>
      {summary.quantity} 件 / ￥{summary.total}
    </div>
  );
}
```

### 3. 异步竞态调度与重试（`asyncManager`）

```ts
import { Model } from '@jason_shu/j-store';

interface UserState {
  keyword: string;
  list: string[];
  loading: boolean;
  error: Error | null;
}

const userStore = new Model<UserState>({
  state: { keyword: '', list: [], loading: false, error: null },
});

export function searchUsers(keyword: string) {
  const manager = userStore.asyncManager('searchUsers', {
    loadingKey: 'loading',
    errorKey: 'error',
    config: {
      retryCount: 2,
      retryInterval: 300,
    },
  });

  return manager.exec(async ({ lastAbortController, abortController }) => {
    // 自动取消上一次未完成请求
    lastAbortController?.abort();

    const res = await fetch(`/api/users?q=${encodeURIComponent(keyword)}`, {
      signal: abortController.signal,
    });
    const list: string[] = await res.json();
    return { keyword, list };
  });
}
```

## API 概览

完整 API 说明请参考 [docs/api.md](./docs/api.md)：

| API | 说明 |
| --- | --- |
| `new Model(config)` | 创建状态模型，支持 `state` / `computed` / `watch` 配置 |
| `model.getState()` | 获取当前状态（首次访问触发惰性初始化） |
| `model.setState(patch, options?)` | 合并更新状态，支持对象或函数形式，支持 `{ silent: true }` 静默更新 |
| `model.useGetState(keys?, equalityFn?)` | React Hook：按指定字段浅比较或自定义比较函数订阅状态 |
| `model.useSelector(selector?, equalityFn?)` | React Hook：切片选择状态并结合 `Object.is` 或自定义比较函数防冗余渲染 |
| `model.subscribe(listener)` | 注册状态变更监听器，返回取消订阅函数 |
| `model.asyncManager(name, options?)` | 获取命名异步调度器，自动托管 `loading`/`error` 与竞态隔离 |
| `model.reset(options?)` | 重置为初始状态并重新计算派生字段 |
| `model.destroy()` | 卸载模型，终止在途异步任务并清理订阅 |

## 本地开发与验证

```bash
pnpm install
pnpm run lint:es        # ESLint 检查
pnpm run typecheck      # TypeScript 类型检查
pnpm run test           # 运行 Vitest 单元测试
pnpm run test:coverage  # 运行单元测试并输出覆盖率报告
pnpm run build          # 构建 ESM / CJS 产物与类型声明
pnpm run docs:build     # 构建 Dumi 文档站点
```

## License

[MIT](./LICENSE)
