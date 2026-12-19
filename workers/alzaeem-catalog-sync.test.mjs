import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAlzaeemProductCategories, mergeAlzaeemProductSources } from './alzaeem-catalog-sync.mjs';

const categories = [
  { id: '972', parentExternal: '' },
  { id: '973', parentExternal: '972' },
  { id: '1103', parentExternal: '973' },
  { id: '974', parentExternal: '972' },
];

test('a nested content endpoint overrides the stale parent_id from root content', () => {
  const candidates = new Map([['2894', [
    { contentId: '0', explicitParent: '972' },
    { contentId: '972', explicitParent: '972' },
    { contentId: '973', explicitParent: '972' },
  ]]]);
  assert.equal(resolveAlzaeemProductCategories(categories, candidates).get('2894'), '973');
});

test('the deepest leaf endpoint wins when a product is returned at multiple levels', () => {
  const candidates = new Map([['2894', [
    { contentId: '0', explicitParent: '972' },
    { contentId: '972', explicitParent: '972' },
    { contentId: '973', explicitParent: '972' },
    { contentId: '1103', explicitParent: '972' },
  ]]]);
  assert.equal(resolveAlzaeemProductCategories(categories, candidates).get('2894'), '1103');
});

test('a product only returned by root content uses its explicit parent category', () => {
  const candidates = new Map([['p1', [{ contentId: '0', explicitParent: '972' }]]]);
  assert.equal(resolveAlzaeemProductCategories(categories, candidates).get('p1'), '972');
});

test('conflicting sibling leaf assignments fail safely', () => {
  const candidates = new Map([['p2', [
    { contentId: '973', explicitParent: '972' },
    { contentId: '974', explicitParent: '972' },
  ]]]);
  assert.throws(() => resolveAlzaeemProductCategories(categories, candidates), /أكثر من قسم فرعي/);
});

test('products found only in nested category content are added to the catalog source', () => {
  const primary = [{ id: '100', name: 'Global product', price: 1 }];
  const candidates = new Map([['200', [
    { contentId: '973', explicitParent: '972', product: { id: '200', name: 'Nested-only product', price: 2 } },
  ]]]);
  const resolved = new Map([['200', '973']]);
  const merged = mergeAlzaeemProductSources(primary, candidates, resolved);
  assert.deepEqual(merged.map(item => item.id), ['100', '200']);
  assert.equal(merged[1].name, 'Nested-only product');
});
