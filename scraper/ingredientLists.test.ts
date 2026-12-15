import { describe, expect, it } from 'vitest';
import { findIngredientsText } from './ingredientLists';
import { woolworthsIngredients } from './stores/woolworths';

describe('ingredient lists', () => {
  it('reads the list embedded in a Woolworths product page', () => {
    const html = '<script>window.__S={"x":{"INGREDIENTS":"Water, Salt, Palm oil \\"refined\\", Sugar","DIETARY":"Vegan"}}</script>';
    expect(woolworthsIngredients(html)).toBe('Water, Salt, Palm oil "refined", Sugar');
    expect(woolworthsIngredients('<p>no data</p>')).toBeUndefined();
  });

  it('finds an ingredients field or feature anywhere in product JSON', () => {
    expect(findIngredientsText({ a: { ingredients: 'Salt, <b>Palm</b> fat' } })).toBe('Salt, Palm fat');
    expect(findIngredientsText({ classifications: [{ features: [{ name: 'Ingredients', featureValues: [{ value: 'Maize, Palm oil' }] }] }] })).toBe('Maize, Palm oil');
    expect(findIngredientsText({ name: 'Knorr', description: 'tasty' })).toBeUndefined();
  });
});
