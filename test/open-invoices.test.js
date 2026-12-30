const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const payments = fs.readFileSync(path.join(root, 'shop-job-payment.js'), 'utf8');

test('dashboard includes one open invoices tile', () => {
  const dashboard=app.slice(app.indexOf('function dashboard(){'),app.indexOf('function vehicleText('));
  assert.equal((dashboard.match(/data-open-invoices(?=[ >])/g) || []).length, 1);
  const more=app.slice(app.indexOf('function more(){'),app.indexOf('function calendar(){'));
  assert.match(more,/canViewShopFinancials\(\)\?[^\n]*data-open-invoices/);
  assert.match(app, /<b>OPEN INVOICES<\/b>/);
});

test('job payment panel is restricted to the workup route', () => {
  assert.match(payments, /route\(\)!=='workup'/);
  assert.match(payments, /querySelector\('\[data-shop-job-payment\]'\)\?\.remove\(\)/);
});

test('dashboard tile counts customer balances that are actually due', () => {
  assert.match(payments, /\['sent','deposit_due','partially_paid'\]\.includes/);
  assert.doesNotMatch(payments, /statuses\.includes\('draft'\)/);
});
