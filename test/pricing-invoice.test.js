'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');

var pricing = require('../lib/pricing');
var invoice = require('../lib/invoice');
var reports = require('../lib/reports');

function orderFor(items, coupon, status, id) {
  var totals = pricing.computeTotals(items, coupon || '');
  return {
    id: id || 42,
    date: '2021-11-17',
    customer: 'In-memory customer',
    paymentMode: 'cash',
    status: status || 'completed',
    items: items,
    coupon: coupon || '',
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

function riceItem(price) {
  return {
    id: 7,
    sku: 'RICE-1',
    name: 'Rice',
    hsn: '1006',
    price: price,
    qty: 1
  };
}

test('Invoice HSN tax and total match the values charged by order pricing', function () {
  var order = orderFor([riceItem(1000)], '');
  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.subtotal, order.subtotal);
  assert.equal(figures.discount, order.discount);
  assert.equal(figures.tax, order.tax);
  assert.equal(figures.cgst, 25);
  assert.equal(figures.sgst, 25);
  assert.equal(figures.total, order.total);
});

test('Invoice percent coupon and post-discount GST match the charged bill', function () {
  var order = orderFor([riceItem(1000)], 'SAVE10');
  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(order.discount, 100);
  assert.equal(order.tax, 45);
  assert.equal(order.total, 945);
  assert.equal(figures.discount, order.discount);
  assert.equal(figures.rows[0].lineTax, 45);
  assert.equal(figures.tax, order.tax);
  assert.equal(figures.total, order.total);
});

test('Invoice honors the order pricing coupon discount cap', function () {
  var order = orderFor([riceItem(3000)], 'SAVE10');
  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(order.discount, 150);
  assert.equal(order.tax, 142.5);
  assert.equal(order.total, 2992.5);
  assert.equal(figures.discount, order.discount);
  assert.equal(figures.tax, order.tax);
  assert.equal(figures.total, order.total);
});

test('Rendered invoice omits the reconciliation warning when it matches the billed order', function () {
  var order = orderFor([riceItem(1000)], 'SAVE10');
  var html = invoice.render(order);

  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
  assert.match(html, /Invoice Total/);
});

test('GST reconciliation reports the active invoice as matched and skips cancelled orders', function () {
  var active = orderFor([riceItem(1000)], '');
  var cancelled = orderFor([riceItem(1000)], '', 'cancelled', 43);
  var result = reports.getGstReconciliation({ orders: [active, cancelled] });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].orderId, 42);
  assert.equal(result.rows[0].ledgerTax, 50);
  assert.equal(result.rows[0].invoiceTax, 50);
  assert.equal(result.rows[0].ledgerTotal, 1050);
  assert.equal(result.rows[0].invoiceTotal, 1050);
  assert.equal(result.rows[0].delta, 0);
  assert.equal(result.rows[0].matched, true);
});
