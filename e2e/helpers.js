const { test: base, expect } = require('@playwright/test');

// Portraits come from Wikipedia; tests stay offline and fail on any page error.
const test = base.extend({
  context: async ({ context }, use) => {
    const errors = [];
    context.on('weberror', e => errors.push(e.error().message));
    await context.route(/wikipedia\.org|googleapis\.com|gstatic\.com/, route => route.abort());
    await use(context);
    expect(errors).toEqual([]);
  }
});

module.exports = { test, expect };
