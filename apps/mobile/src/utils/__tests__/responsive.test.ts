import { columnsFor, contentWidth, sizeClass, isTight } from '../responsive';

describe('responsive helpers', () => {
  it('classifies window widths', () => {
    expect(sizeClass(375)).toBe('compact');
    expect(sizeClass(600)).toBe('medium');
    expect(sizeClass(1024)).toBe('expanded');
    expect([columnsFor(390), columnsFor(700), columnsFor(1200)]).toEqual([1, 2, 3]);
  });

  it('caps content width on large screens', () => {
    expect(contentWidth(390, 20)).toBe(350);
    expect(contentWidth(1200, 20)).toBe(600);
    expect(contentWidth(10, 20)).toBe(0);
  });
});

describe('isTight', () => {
  it('is true on the smallest phones at the default text size', () => {
    expect(isTight(320, 1)).toBe(true);
    expect(isTight(360, 1)).toBe(false);
    expect(isTight(390, 1)).toBe(false);
  });

  it('is true on ordinary phones once the system text is enlarged', () => {
    expect(isTight(390, 1.35)).toBe(true);
    expect(isTight(430, 1.8)).toBe(true);
  });

  it('is false on tablets even at the largest text, because text stops growing at 1.8x', () => {
    expect(isTight(768, 1.8)).toBe(false);
    expect(isTight(768, 3.1)).toBe(false);
  });

  it('ignores text set smaller than the default', () => {
    expect(isTight(320, 0.8)).toBe(true);
  });
});
