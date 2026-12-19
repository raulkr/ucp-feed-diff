// Google Merchant Center UCP attributes in two complete product exports.
// https://developers.google.com/merchant/ucp/guides/overview/merchant-center
// Cart assumes approval for free listings and dev.ucp.shopping.cart.
// This models flags only. Actual product approval and rollout status are external.
(function () {
  'use strict';

  const COMPOSITE = 'native_commerce(checkout_eligibility:cart_eligibility)';
  const CHECKOUT = 'native_commerce(checkout_eligibility)';
  const CART = 'native_commerce(cart_eligibility)';
  const LEGACY = 'native_commerce';

  function problem(side, line, message) {
    throw new Error(side + ' feed, line ' + line + ': ' + message);
  }

  // Detect delimiters outside quotes, using only the first nonempty record.
  function delimiter(text, side) {
    let sep = null, quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') quoted = !quoted;
      if (quoted) continue;
      if (c === '\n' || c === '\r') break;
      if (c === ',' || c === '\t') {
        if (sep && c !== sep) problem(side, 1, 'Ambiguous delimiters in header.');
        sep = c;
      }
    }
    return sep || '\t';
  }

  // Parse one record at a time. Line numbers track physical lines even inside quotes.
  function* records(input, side) {
    if (typeof input !== 'string') throw new Error(side + ' feed must be text.');
    if (/[\u0000\uFFFD]/.test(input)) problem(side, 1, 'Use valid UTF-8 text.');
    const text = input.replace(/^\uFEFF/, '');
    const prefix = text.match(/^(?:\r\n|\r|\n)*/)[0];
    let pos = prefix.length, line = 1 + (prefix.match(/\r\n|\r|\n/g) || []).length;
    const sep = delimiter(text.slice(pos), side);
    while (pos < text.length) {
      const row = [], startLine = line, startPos = pos;
      for (;;) {
        let value;
        if (text[pos] === '"') {
          pos++;
          const start = pos;
          for (;;) {
            if (pos === text.length) problem(side, startLine, 'Unclosed quote.');
            const c = text[pos++];
            if (c === '"') {
              if (text[pos] !== '"') break;
              pos++;
            } else if (c === '\n' || (c === '\r' && text[pos] !== '\n')) line++;
          }
          value = text.slice(start, pos - 1).replace(/""/g, '"');
          if (pos < text.length && ![sep, '\n', '\r'].includes(text[pos])) {
            problem(side, line, 'Unexpected text after a closing quote.');
          }
        } else {
          const start = pos;
          while (pos < text.length && text[pos] !== sep && text[pos] !== '\n' && text[pos] !== '\r') {
            if (text[pos] === '"') problem(side, line, 'Unexpected quote in an unquoted field.');
            pos++;
          }
          value = text.slice(start, pos);
        }
        row.push(value);
        if (text[pos] !== sep) break;
        pos++;
      }
      if (pos > startPos) yield { row, line: startLine };
      if (text[pos] === '\r') pos++;
      if (text[pos] === '\n') pos++;
      line++;
    }
  }

  function columns(row, side, line) {
    const headers = row.map(h => h.trim().toLowerCase());
    const index = key => {
      const i = headers.indexOf(key);
      if (i !== headers.lastIndexOf(key)) problem(side, line, 'Duplicate ' + key + ' column.');
      return i;
    };
    const id = index('id');
    if (id === -1) problem(side, line, 'Expected an id column in a CSV or TSV header.');
    const commerce = headers.filter(h => /^(?:native[ _]?commerce|checkout[ _]?eligibility|cart[ _]?eligibility)/.test(h));
    if (commerce.length > 1) problem(side, line, 'Multiple commerce columns. Use a single composite header.');
    if (commerce.length && ![COMPOSITE, CHECKOUT, CART, LEGACY].includes(commerce[0])) {
      problem(side, line, 'Unsupported commerce header. Use ' + COMPOSITE + '.');
    }
    return {
      id, merchant: index('merchant_item_id'), count: row.length,
      kind: commerce[0], flags: headers.indexOf(commerce[0])
    };
  }

  function flag(value, side, line) {
    switch (value.trim().toUpperCase()) {
      case 'TRUE': return true;
      case 'FALSE': return false;
      case '': return null;
      default: problem(side, line, 'Expected TRUE, FALSE or a blank commerce flag.');
    }
  }

  function readFeed(text, side, warnings) {
    const products = new Map();
    let cols, partial = 0;
    for (const { row, line } of records(text, side)) {
      if (!cols) {
        cols = columns(row, side, line);
        continue;
      }
      if (row.length !== cols.count) problem(side, line, 'Field count differs from the header.');
      const id = row[cols.id].trim();
      if (!id) problem(side, line, 'Missing product id.');
      if (products.has(id)) problem(side, line, 'Duplicate id. Compare one market and language per file.');
      const merchant = cols.merchant < 0 ? id : row[cols.merchant].trim() || id;
      if (/[\r\n\t]/.test(id + merchant)) problem(side, line, 'Unexpected newline or tab in an identifier.');
      const value = cols.flags < 0 ? '' : row[cols.flags].trim();
      let checkout = null, cart = null;
      if (cols.kind === COMPOSITE && value !== '') {
        const parts = value.split(':');
        if (parts.length !== 2) problem(side, line, 'Expected a checkout:cart pair or a blank composite field.');
        checkout = flag(parts[0], side, line);
        cart = flag(parts[1], side, line);
        if (checkout === null || cart === null) partial++;
      } else if (cols.kind === CART) {
        cart = flag(value, side, line);
      } else {
        checkout = flag(value, side, line);
      }
      products.set(id, { checkout, cart, merchant });
    }
    if (!cols) problem(side, 1, 'Missing feed header.');
    if (!products.size) warnings.push(side + ' feed contains only headers. Check the export.');
    if (!cols.kind) warnings.push(side + ' feed has no native_commerce column. Both defaults apply.');
    else if (cols.kind !== COMPOSITE) {
      warnings.push(side + ' feed specifies only one flag. Google requires the composite header for both features.');
    }
    if (partial) {
      warnings.push(side + ' feed has ' + partial + ' incomplete composite pairs. Blank slots use defaults here. Confirm upload format.');
    }
    return products;
  }

  function effective(product) {
    if (!product) return null;
    return {
      checkout: product.checkout === true,
      cart: product.cart !== false,
      merchant_id: product.merchant
    };
  }

  function compare(beforeText, afterText) {
    const warnings = [], changes = [];
    const oldRows = readFeed(beforeText, 'Before', warnings);
    const newRows = readFeed(afterText, 'After', warnings);
    const summary = {
      before: oldRows.size, after: newRows.size, matched: 0, changed: 0,
      added: 0, removed: 0, checkout_on: 0, checkout_off: 0,
      cart_on: 0, cart_off: 0, id_changed: 0
    };
    let lost = 0;
    for (const [id, oldRow] of oldRows) {
      const newRow = newRows.get(id);
      const before = effective(oldRow), after = effective(newRow);
      const events = [];
      if (after === null) {
        events.push('removed');
      } else {
        summary.matched++;
        for (const key of ['checkout', 'cart']) {
          if (before[key] !== after[key]) events.push(key + (after[key] ? '_on' : '_off'));
          else if (oldRow[key] !== null && newRow[key] === null) lost++;
        }
        if (before.merchant_id !== after.merchant_id) events.push('id_changed');
        if (events.length) summary.changed++;
      }
      for (const event of events) summary[event]++;
      if (events.length) changes.push({ id, events, before, after });
    }
    for (const [id, row] of newRows) {
      if (!oldRows.has(id)) {
        summary.added++;
        changes.push({ id, events: ['added'], before: null, after: effective(row) });
      }
    }
    if (lost) warnings.push('Explicit flags replaced by matching defaults: ' + lost + '. Review the export mapping.');
    if (summary.added || summary.removed) warnings.push('Added and removed IDs describe file membership only. Check scope and ID changes.');
    if (summary.id_changed) warnings.push('Checkout identifiers changed. Confirm they match the IDs accepted by your checkout API.');
    return { summary, changes, warnings };
  }

  const api = Object.freeze({ compare });
  globalThis.FeedDiff = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
