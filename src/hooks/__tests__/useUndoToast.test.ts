// @vitest-environment jsdom
/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUndoToast } from '../useUndoToast';

describe('useUndoToast (WO-02)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('auto-dismisses after the 8-second window', () => {
    const onUndo = vi.fn();
    const { result } = renderHook(() => useUndoToast(8000));

    act(() => {
      result.current.showUndo('Archived 2 items', onUndo);
    });
    expect(result.current.current?.message).toBe('Archived 2 items');

    act(() => {
      vi.advanceTimersByTime(7999);
    });
    expect(result.current.current).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.current).toBeNull();
    expect(onUndo).not.toHaveBeenCalled();
  });

  it('is double-tap safe and fires onUndo only once', async () => {
    let resolveUndo: () => void = () => undefined;
    const onUndo = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveUndo = resolve;
        })
    );
    const { result } = renderHook(() => useUndoToast(8000));

    act(() => {
      result.current.showUndo('Saved entry', onUndo);
    });

    let p1: Promise<void>;
    let p2: Promise<void>;
    await act(async () => {
      p1 = result.current.triggerUndo();
      p2 = result.current.triggerUndo();
      resolveUndo();
      await Promise.all([p1, p2]);
    });

    expect(result.current.current).toBeNull();
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('resets the timer and invalidates the prior action when replaced', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { result } = renderHook(() => useUndoToast(8000));

    act(() => {
      result.current.showUndo('First', first);
      vi.advanceTimersByTime(6000);
      result.current.showUndo('Second', second);
    });

    expect(result.current.current?.message).toBe('Second');

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(result.current.current?.message).toBe('Second');

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.current).toBeNull();
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
  });

  it('expires via expiresAt when a backgrounded tab becomes visible again', async () => {
    const onUndo = vi.fn();
    const { result } = renderHook(() => useUndoToast(8000));

    act(() => {
      result.current.showUndo('Saved entry', onUndo);
    });

    // Simulate wall-clock jump while tab was throttled (timers did not fire yet).
    vi.setSystemTime(new Date('2026-06-15T12:00:09Z'));
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await result.current.triggerUndo();
    });

    expect(result.current.current).toBeNull();
    expect(onUndo).not.toHaveBeenCalled();
  });

  it('clears pending timers on unmount', () => {
    const onUndo = vi.fn();
    const { result, unmount } = renderHook(() => useUndoToast(8000));

    act(() => {
      result.current.showUndo('Temporary', onUndo);
    });
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('surfaces a plain-English error when onUndo throws', async () => {
    const onUndo = vi.fn(async () => {
      throw new Error('This record changed in another tab. Nothing was undone.');
    });
    const { result } = renderHook(() => useUndoToast(8000));

    act(() => {
      result.current.showUndo('Archived 1 item', onUndo);
    });

    await act(async () => {
      await result.current.triggerUndo();
    });

    expect(result.current.current).toBeNull();
    expect(result.current.error).toBe(
      'This record changed in another tab. Nothing was undone.'
    );
  });
});
