import { columnsFor, contentWidth, sizeClass } from '../responsive';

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
