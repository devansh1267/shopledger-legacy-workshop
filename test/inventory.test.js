'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var inventory = require('../lib/inventory');
var orders = require('../lib/orders');

function lineItem(qty) {
  return {
    id: 6,
    sku: 'DRY-001',
    name: 'A2 Gir Cow Ghee 500ml',
    hsn: '0405',
    price: 450,
    qty: qty
  };
}

test('FIXED BEHAVIOUR: inventory.check accepts buying exactly the last sellable unit', function () {
  var product = { id: 6, name: 'A2 Gir Cow Ghee 500ml', stock: 1, reserved: 0 };
  assert.deepEqual(inventory.check([product], [lineItem(1)]), { ok: true });
});

test('CURRENT BEHAVIOUR: inventory.check also rejects a quantity above the last sellable unit', function () {
  var product = { id: 6, name: 'A2 Gir Cow Ghee 500ml', stock: 1, reserved: 0 };
  var result = inventory.check([product], [lineItem(2)]);
  assert.deepEqual(result, {
    ok: false,
    msg: 'A2 Gir Cow Ghee 500ml is out of stock (1 sellable available)'
  });
});

test('CURRENT BEHAVIOUR: inventory.check accepts zero quantity when sellable stock is positive', function () {
  var product = { id: 6, name: 'A2 Gir Cow Ghee 500ml', stock: 1, reserved: 0 };
  assert.deepEqual(inventory.check([product], [lineItem(0)]), { ok: true });
});

test('FIXED BEHAVIOUR: inventory.check accepts the remaining unit when physical stock is 4 and reserved is 3', function () {
  var product = { id: 11, name: 'Byadgi Kashmiri Chilli Powder 500g', stock: 4, reserved: 3 };
  var item = { id: 11, sku: 'SPC-001', name: product.name, hsn: '0904', price: 220, qty: 1 };
  assert.equal(inventory.getSellableStock(product), 1);
  assert.deepEqual(inventory.check([product], [item]), { ok: true });
  assert.equal(inventory.check([product], [Object.assign({}, item, { qty: 2 })]).ok, false);
});

test('FIXED BEHAVIOUR: cancelling after reserve restores stock for route-shaped line items', function () {
  var item = lineItem(1);
  var db = {
    products: [{ id: 6, sku: 'DRY-001', name: item.name, hsn: item.hsn, price: item.price, stock: 5, reserved: 3 }],
    orders: [{ id: 1007, status: 'pending', paymentMode: 'cash', items: [item] }]
  };

  var before = { stock: db.products[0].stock, reserved: db.products[0].reserved };
  inventory.reserve(db.products, [item]);
  var afterReserve = { stock: db.products[0].stock, reserved: db.products[0].reserved };
  var result = orders.cancel(db, 1007, 'test cancellation');
  var afterCancel = { stock: db.products[0].stock, reserved: db.products[0].reserved };

  assert.deepEqual(before, { stock: 5, reserved: 3 });
  assert.deepEqual(afterReserve, { stock: 4, reserved: 3 });
  assert.equal(result.ok, true);
  assert.equal(result.order.status, 'cancelled');
  assert.deepEqual(afterCancel, { stock: 5, reserved: 3 });
});

test('CURRENT BEHAVIOUR: a second cancellation is rejected without restoring stock twice', function () {
  var item = lineItem(1);
  var db = {
    products: [{ id: 6, name: item.name, stock: 4, reserved: 0 }],
    orders: [{ id: 1007, status: 'pending', paymentMode: 'cash', items: [item] }]
  };

  inventory.reserve(db.products, [item]);
  assert.equal(orders.cancel(db, 1007, 'first cancellation').ok, true);
  assert.deepEqual(orders.cancel(db, 1007, 'second cancellation'), {
    ok: false,
    error: 'Order #1007 is already cancelled'
  });
  assert.equal(db.products[0].stock, 4);
});

test('CORRECT BEHAVIOUR: inventory.check allows buying the last sellable unit but rejects buying more', function () {
  var product = { id: 6, name: 'A2 Gir Cow Ghee 500ml', stock: 1, reserved: 0 };
  assert.deepEqual(inventory.check([product], [lineItem(1)]), { ok: true });
  assert.equal(inventory.check([product], [lineItem(2)]).ok, false);
});

test('CORRECT BEHAVIOUR: cancelling a pending order restores its stock exactly once', function () {
  var item = lineItem(1);
  var db = {
    products: [{ id: 6, sku: 'DRY-001', name: item.name, hsn: item.hsn, price: item.price, stock: 5, reserved: 3 }],
    orders: [{ id: 1007, status: 'pending', paymentMode: 'cash', items: [item] }]
  };

  inventory.reserve(db.products, [item]);
  assert.deepEqual({ stock: db.products[0].stock, reserved: db.products[0].reserved }, { stock: 4, reserved: 3 });
  assert.equal(orders.cancel(db, 1007, 'test cancellation').ok, true);
  assert.deepEqual({ stock: db.products[0].stock, reserved: db.products[0].reserved }, { stock: 5, reserved: 3 });
  assert.equal(orders.cancel(db, 1007, 'repeat').ok, false);
  assert.deepEqual({ stock: db.products[0].stock, reserved: db.products[0].reserved }, { stock: 5, reserved: 3 });
});

