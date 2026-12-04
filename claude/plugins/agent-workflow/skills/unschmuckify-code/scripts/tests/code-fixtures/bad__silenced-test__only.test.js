const { parse } = require('./parser');

it.only('parses quoted fields', () => {
  expect(parse('"a,b",c')).toEqual(['a,b', 'c']);
});

it('rejects an unclosed quote', () => {
  expect(() => parse('"a,b')).toThrow(/unclosed quote/);
});
