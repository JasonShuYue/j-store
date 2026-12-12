import { describe, expect, it, vi } from 'vitest';
import { EventEmitter, shallowEqualKeys } from '../src';
import { calcComputedState, calcDiffKeys } from '../src/utils';

describe('shallowEqualKeys', () => {
  it('returns true for identical references and shallowly equal objects', () => {
    const obj = { a: 1, b: 'x' };
    expect(shallowEqualKeys(obj, obj)).toBe(true);
    expect(shallowEqualKeys({ a: 1, b: 'x' }, { a: 1, b: 'x' })).toBe(true);
  });

  it('compares only specified keys even when total key counts differ', () => {
    const a: Record<string, any> = { count: 1, name: 'foo' };
    const b: Record<string, any> = { count: 1, name: 'bar', extra: true };
    expect(shallowEqualKeys(a, b, ['count'])).toBe(true);
    expect(shallowEqualKeys(a, b, ['count', 'name'])).toBe(false);
    expect(shallowEqualKeys(a, b)).toBe(false);
  });

  it('follows Object.is semantics for NaN and signed zero', () => {
    expect(shallowEqualKeys({ v: NaN }, { v: NaN }, ['v'])).toBe(true);
    expect(shallowEqualKeys({ v: +0 }, { v: -0 }, ['v'])).toBe(false);
  });

  it('returns false for null or non-object inputs', () => {
    expect(shallowEqualKeys(null as any, { a: 1 })).toBe(false);
    expect(shallowEqualKeys({ a: 1 }, undefined as any)).toBe(false);
  });
});

describe('calcDiffKeys & calcComputedState', () => {
  it('detects changed keys using Object.is', () => {
    const { diff, diffKeysMap } = calcDiffKeys(
      { a: 1, b: NaN, c: 'x' },
      { a: 2, b: NaN, c: 'x' },
      ['a', 'b', 'c'],
    );
    expect(diff).toBe(true);
    expect(diffKeysMap).toEqual({ a: true });
  });

  it('supports chained computed properties where later entries depend on earlier ones', () => {
    const next = calcComputedState({
      prevState: { price: 10, qty: 1, subtotal: 10, withTax: 11 },
      nextState: { price: 10, qty: 2, subtotal: 10, withTax: 11 },
      computed: [
        {
          keys: ['price', 'qty'],
          handler: (s) => ({ subtotal: s.price * s.qty }),
        },
        {
          keys: ['subtotal'],
          handler: (s) => ({ withTax: s.subtotal * 1.1 }),
        },
      ],
    });

    expect(next.subtotal).toBe(20);
    expect(next.withTax).toBeCloseTo(22);
  });
});

describe('EventEmitter', () => {
  it('supports on, once, off, and offAllListeners safely during emit', () => {
    const emitter = new EventEmitter<'ping'>();
    const calls: string[] = [];

    const offFirst = emitter.on('ping', () => {
      calls.push('first');
      offFirst();
    });
    emitter.once('ping', () => {
      calls.push('once');
    });
    const third = vi.fn(() => {
      calls.push('third');
    });
    emitter.on('ping', third);

    expect(emitter.emit('ping')).toBe(true);
    expect(calls).toEqual(['first', 'once', 'third']);

    calls.length = 0;
    emitter.emit('ping');
    expect(calls).toEqual(['third']);

    emitter.off('ping', third);
    expect(emitter.emit('ping')).toBe(false);

    emitter.on('ping', third);
    emitter.off('ping');
    expect(emitter.emit('ping')).toBe(false);

    emitter.on('ping', third);
    emitter.offAllListeners();
    expect(emitter.emit('ping')).toBe(false);
  });
});
