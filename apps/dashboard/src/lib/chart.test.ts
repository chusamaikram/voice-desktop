import { describe, expect, it } from 'vitest';
import {
  axisLabelIndexes,
  errorRate,
  formatTick,
  linePath,
  nearestIndex,
  niceMax,
  percentShares,
  ticks,
  tooltipAnchor,
} from './chart';

describe('chart scaling', () => {
  it('rounds the axis maximum up to a clean number', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(-5)).toBe(1);
    expect(niceMax(Number.NaN)).toBe(1);
    expect(niceMax(1.2)).toBe(2);
    expect(niceMax(7)).toBe(10);
    expect(niceMax(21)).toBe(25);
    expect(niceMax(40)).toBe(50);
    expect(niceMax(100)).toBe(100);
    expect(niceMax(1234)).toBe(2000);
  });

  it('spaces ticks evenly from zero', () => {
    expect(ticks(100)).toEqual([0, 25, 50, 75, 100]);
    expect(ticks(2.5, 5)).toEqual([0, 0.5, 1, 1.5, 2, 2.5]);
  });

  it('formats ticks in full under 10K and compact above', () => {
    expect(formatTick(0)).toBe('0');
    expect(formatTick(2500)).toBe('2,500');
    expect(formatTick(0.5)).toBe('0.5');
    expect(formatTick(10_000)).toBe('10K');
    expect(formatTick(25_000)).toBe('25K');
    expect(formatTick(1_500_000)).toBe('1.5M');
  });

  it('keeps tooltips inside the plot', () => {
    expect(tooltipAnchor(2)).toBe('start');
    expect(tooltipAnchor(50)).toBe('center');
    expect(tooltipAnchor(97)).toBe('end');
  });

  it('picks the nearest point under the pointer', () => {
    expect(nearestIndex(0, 100, 5)).toBe(0);
    expect(nearestIndex(49, 100, 5)).toBe(2);
    expect(nearestIndex(130, 100, 5)).toBe(4);
    expect(nearestIndex(-10, 100, 5)).toBe(0);
    expect(nearestIndex(10, 100, 1)).toBe(0);
  });

  it('labels first, middle and last positions', () => {
    expect(axisLabelIndexes(0)).toEqual([]);
    expect(axisLabelIndexes(2)).toEqual([0, 1]);
    expect(axisLabelIndexes(14)).toEqual([0, 7, 13]);
  });
});

describe('chart data', () => {
  it('computes error rate, null when nothing ran', () => {
    expect(errorRate(0, 0)).toBeNull();
    expect(errorRate(1, 4)).toBe(0.25);
  });

  it('draws a line that breaks at missing values', () => {
    expect(linePath([], 100, 10, 1)).toBe('');
    expect(linePath([0, 1], 100, 10, 1)).toBe('M0 10L100 0');
    expect(linePath([0, null, 1], 100, 10, 1)).toBe('M0 10M100 0');
    expect(linePath([5], 100, 10, 10)).toBe('M50 5');
    // Values above the max are clamped to the top.
    expect(linePath([20, 0], 10, 10, 10)).toBe('M0 0L10 10');
  });

  it('splits a whole into shares that sum to 100', () => {
    expect(percentShares([0, 0])).toEqual([0, 0]);
    expect(percentShares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(percentShares([2, 1])).toEqual([67, 33]);
    expect(percentShares([5, 0])).toEqual([100, 0]);
  });
});
