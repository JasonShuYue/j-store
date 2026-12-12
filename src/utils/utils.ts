import type { TComputed, TWatch } from '../type';

export function calcDiffKeys<TState extends Record<string, any>>(
  prevState: TState,
  nextState: TState,
  keys: (keyof TState)[],
) {
  const diffKeysMap: Partial<Record<keyof TState & string, boolean>> = {};
  let diff = false;

  keys.forEach((key) => {
    if (!Object.is(prevState[key], nextState[key])) {
      diffKeysMap[key as keyof TState & string] = true;
      diff = true;
    }
  });

  return {
    diffKeysMap,
    diff,
  };
}

export function calcComputedState<TState extends Record<string, any>>({
  prevState,
  nextState,
  computed,
}: {
  prevState: TState;
  nextState: TState;
  computed?: TComputed<TState>;
}): TState {
  if (!computed || !computed.length) {
    return nextState;
  }

  let updatedState = { ...nextState };

  for (const computedConfig of computed) {
    if (typeof computedConfig === 'function') {
      const computedResult = computedConfig(updatedState, prevState);
      if (computedResult && typeof computedResult === 'object') {
        updatedState = { ...updatedState, ...computedResult };
      }
    } else {
      const { keys, handler } = computedConfig;
      const { diffKeysMap, diff } = calcDiffKeys(prevState, updatedState, keys);

      if (diff) {
        const computedResult = handler(updatedState, prevState, diffKeysMap);
        if (computedResult && typeof computedResult === 'object') {
          updatedState = { ...updatedState, ...computedResult };
        }
      }
    }
  }

  return updatedState;
}

export function execWatchHandler<TState extends Record<string, any>>({
  prevState,
  nextState,
  watch,
}: {
  prevState: TState;
  nextState: TState;
  watch?: TWatch<TState>;
}): void {
  if (!watch || !watch.length) return;

  watch.forEach((watchItem) => {
    if (!watchItem.keys || !watchItem.keys.length) return;

    const { diffKeysMap, diff } = calcDiffKeys(
      prevState,
      nextState,
      watchItem.keys,
    );

    if (diff && watchItem.handler) {
      watchItem.handler(nextState, prevState, diffKeysMap);
    }
  });
}
