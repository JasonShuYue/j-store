# @jason_shu/j-store

## 0.1.0

### Minor Changes

- Refactor `useSelector` to support slice selection with custom equality comparators and fix `useGetState` shallow equality behavior
- Fix nested `setState` consistency inside `watch`, chained `computed` dependency evaluation, and `AsyncManager` stale retry cancellation
- Add `Model.reset()` / `Model.destroy()` and `AsyncManager.abort()` / `AsyncManager.destroy()` lifecycle methods
- Align Father build to emit dual ESM (`dist/esm`) and CJS (`dist/lib`) outputs with TypeScript declarations
- Add 29 Vitest + React Testing Library unit and render-count tests (97.59% line coverage) and GitHub Actions CI
