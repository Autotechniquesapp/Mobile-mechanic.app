const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync('index.html', 'utf8');
const app = fs.readFileSync('app.js', 'utf8');
const production = fs.readFileSync('supabase-production.js', 'utf8');
const browser = fs.readFileSync('square-sync.js', 'utf8');
const nextInvoice = fs.readFileSync('next-invoice.js', 'utf8');
const jobPayments = fs.readFileSync('shop-job-payment.js', 'utf8');
const processors = fs.readFileSync('payment-processors.js', 'utf8');
const invoiceFunction = fs.readFileSync('supabase/functions/square-invoice/index.ts', 'utf8');
const syncFunction = fs.readFileSync('supabase/functions/square-sync/index.ts', 'utf8');
const webhookFunction = fs.readFileSync('supabase/functions/square-webhook/index.ts', 'utf8');
const processorFunction = fs.readFileSync('supabase/functions/payment-processors/index.ts', 'utf8');
const migration = fs.readFileSync('supabase/migrations/202609100002_square_full_sync.sql', 'utf8');
const posCallback = fs.readFileSync('square-pos-callback.html', 'utf8');

test('the production shell loads the Square sync controller with the current cache version', () => {
  assert.match(html, /square-sync\.js\?v=20261014-intake-customers1/);
  assert.match(html, /payment-processors\.js\?v=20260912-square-tile1/);
  assert.match(html, /styles\.css\?v=20260912-square-tile1/);
  assert.match(browser, /data-square-sync-slot/);
  assert.match(processors, /data-square-sync-slot/);
  assert.match(html, /supabase-production\.js\?v=20261014-calendar-slots1/);
  assert.match(html, /youtube-repair\.js\?v=20261014-signatures1/);
  assert.match(html, /app\.js\?v=20261014-calendar-slots1/);
});

test('Square invoice controls distinguish shop receivables from bills', () => {
  assert.match(browser, /Complete Job finishes the work; it does not mark an invoice paid/i);
  assert.match(browser, /UNPAID CUSTOMER INVOICES/);
  assert.match(browser, /DRAFTS — NOT SENT/);
  assert.match(browser, /RECENT SQUARE PAYMENTS/);
  assert.match(browser, /data-square-publish/);
  assert.match(browser, /data-square-cancel/);
  assert.match(browser, /data-square-refund/);
  assert.match(browser, /action:'sync_all'/);
});

test('financial controls are not rendered for technicians', () => {
  assert.match(app, /const financial=canViewShopFinancials\(\)/);
  assert.match(app, /const invoiceButton=financial\?`<button type="button" data-open-invoices/);
  assert.match(browser, /\['owner','manager','service_writer'\]/);
  assert.match(nextInvoice, /\['owner','shop_owner','manager','service_writer'\]/);
  assert.match(nextInvoice, /!canManagePayments\(\)/);
});

test('Square sync covers customers, invoices, payments, mappings, and shop scope', () => {
  for (const path of ['/v2/customers', '/v2/invoices', '/v2/payments']) assert.ok(syncFunction.includes(path));
  assert.match(syncFunction, /integration_entity_mappings/);
  assert.match(syncFunction, /payment_processor_invoices/);
  assert.match(syncFunction, /payment_transactions/);
  assert.match(syncFunction, /\.eq\("shop_id", ctx\.shopId\)/);
  assert.match(syncFunction, /requestedShopId/);
  assert.match(syncFunction, /duplicates/);
  assert.doesNotMatch(syncFunction, /return json\([^\n]*(access_token|refresh_token)/);
});

test('Square invoice lifecycle stays draft-first and supports publish, cancel, and refunds', () => {
  assert.match(invoiceFunction, /delivery_method: "SHARE_MANUALLY"/);
  assert.match(invoiceFunction, /action === "publish"/);
  assert.match(invoiceFunction, /action === "cancel"/);
  assert.match(invoiceFunction, /action === "refund"/);
  assert.match(invoiceFunction, /action === "pos_checkout_link"/);
  assert.match(invoiceFunction, /square-commerce-v1:\/\/payment\/create/);
  assert.match(invoiceFunction, /com\.squareup\.pos\.action\.CHARGE/);
  assert.match(nextInvoice, /data-nxe-tap-square/);
  assert.match(invoiceFunction, /maximum refundable amount/i);
  assert.match(invoiceFunction, /idempotency_key/);
  assert.doesNotMatch(invoiceFunction, /\/publish[^\n]+create_draft/);
});

test('Square POS tap payment opens downward and returns to the app', () => {
  assert.match(nextInvoice, /\.nxe-tap\{[^}]*flex-direction:column/);
  assert.match(nextInvoice, /\.nxe-tap \.btn\{width:100%\}/);
  assert.match(invoiceFunction, /safePosCallback/);
  assert.match(invoiceFunction, /https:\/\/mobile-mechanic\.app\/square-pos-callback\.html/);
  assert.match(invoiceFunction, /S\.com\.squareup\.pos\.REQUEST_METADATA/);
  assert.match(invoiceFunction, /location_id: String\(credential\.location_id\)/);
  assert.match(posCallback, /com\.squareup\.pos\.SERVER_TRANSACTION_ID/);
  assert.match(posCallback, /com\.squareup\.pos\.ERROR_CODE/);
  assert.match(posCallback, /mm_square_pos_result/);
});

test('Square invoices use a manually chosen deposit and request the balance when work is completed', () => {
  assert.match(nextInvoice, /data-nxe-deposit-amount/);
  assert.match(jobPayments, /data-square-deposit-amount/);
  assert.match(nextInvoice, /deposit_amount:deposit,balance_days_until_due:365/);
  assert.match(jobPayments, /deposit_amount:deposit,balance_days_until_due:365/);
  assert.match(invoiceFunction, /request_type: "DEPOSIT"/);
  assert.match(invoiceFunction, /fixed_amount_requested_money: \{ amount: depositCents, currency: "USD" \}/);
  assert.match(invoiceFunction, /request_type: "BALANCE"/);
  assert.match(invoiceFunction, /action === "balance_due"/);
  assert.match(invoiceFunction, /payment_requests: \[\{ uid: balanceRequest\.uid, due_date: today \}\]/);
  assert.match(browser, /async function requestFinalBalances\(jobId\)/);
  assert.match(browser, /action:'balance_due',invoice_id:invoice\.id/);
  assert.match(production, /requestFinalBalances\?\.\(jid\)/);
});

test('the server accepts no deposit but rejects invalid full-total deposits before creating an order', () => {
  const validationAt = invoiceFunction.indexOf('if (depositCents < 0)');
  const orderAt = invoiceFunction.indexOf('squareRequest("/v2/orders"');
  assert.ok(validationAt > -1 && orderAt > validationAt);
  assert.match(invoiceFunction, /depositCents > 0 && depositCents >= orderTotalCents/);
  assert.match(invoiceFunction, /depositCents > 0 \? \[\{/);
  assert.match(invoiceFunction, /depositCents > 0 \? balanceDays : 0/);
  assert.match(invoiceFunction, /deposit must be less than the invoice total/i);
});

test('Square webhooks are authenticated, idempotent, and do not persist raw payloads', () => {
  assert.match(webhookFunction, /x-square-hmacsha256-signature/);
  assert.match(webhookFunction, /notificationUrl\}\$\{body/);
  assert.match(webhookFunction, /constantTimeEqual/);
  assert.match(webhookFunction, /event_id: eventId/);
  assert.match(webhookFunction, /code === "23505"/);
  assert.doesNotMatch(migration, /raw_(body|payload)/i);
});

test('payment records are shop-isolated and browser read-only', () => {
  assert.match(migration, /create table if not exists public\.payment_processor_invoices/);
  assert.match(migration, /create table if not exists public\.payment_transactions/);
  assert.match(migration, /enable row level security/g);
  assert.match(migration, /can_manage_shop_payments\(shop_id\)/);
  assert.match(migration, /payment_processor_credentials_square_merchant_key/);
  assert.match(migration, /revoke all on public\.payment_transactions from anon/);
  assert.doesNotMatch(migration, /grant (insert|update|delete).*payment_transactions.*authenticated/i);
});

test('disconnect revokes the Square token before deleting local credentials', () => {
  const revokeAt = processorFunction.indexOf('/revoke');
  const deleteAt = processorFunction.indexOf('.delete()');
  assert.ok(revokeAt > -1 && deleteAt > revokeAt);
  assert.match(processorFunction, /Authorization: `Client \$\{appSecret\}`/);
  assert.match(processorFunction, /connection was not removed/);
});

