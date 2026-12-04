const { parse } = require('./parser');

it.skip('parses quoted fields', () => {
  expect(parse('"a,b",c')).toEqual(['a,b', 'c']);
});
