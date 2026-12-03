# AutoTechniques contract before online payment

AutoTechniques customer payment links opened, copied, or shared from the invoice editor, job payment panel, and Square invoice list now open an app-hosted repair agreement. The sharing dialog supports copying, an SMS draft, the device share sheet, and an email draft. Email actions for this shop publish without sending through Square and open the contract sharing dialog instead. Other shops retain their existing payment flows.

The agreement includes the itemized invoice, customer/vehicle, deposit, balance, ten approved terms, and a typed electronic signature with explicit consent. It includes the 30-day workmanship warranty and the clause excluding damage caused by another shop's work while preserving coverage after unrelated service. The exact version and terms are stored in the existing shop-scoped acceptance record. Existing signed agreements are not rewritten. Customers can print/save the signed page; the job's invoice/PDF includes saved contract clauses and signature.

Only the server returns the saved Square destination after a valid signature. Pending, expired, revoked, closed, or changed invoices do not receive that destination. Changes to price, items, job, provider, payment destination, deposit terms, or recorded balance require a new link. Signing never marks an invoice paid. Missing job associations or unavailable Square links fail with an explanation instead of sharing a raw checkout link. Tokens contain 256 bits of randomness and only their hashes are stored.

## Deployment

1. Apply `supabase/migrations/20261202235114_repair_contract_payment_links.sql`.
2. Run `test/sql/repair-contract-payment.sql`; all synthetic invoice/signature changes roll back. It makes no Square requests and sends nothing.
3. Publish the frontend through the main-branch GitHub Pages workflow.
4. On Android, open a published job invoice, select Copy / Text Link, and check the recipient/message in Create a Text without sending. Open a designated test agreement and verify its layout and signing flow.

## Boundaries

This gates links generated/shared through these app controls. Previously distributed raw Square links, links sent directly from Square, Square reminders, and a Square URL already obtained after signing remain controlled by Square. This is not an account-wide Square signature requirement and cannot enforce a new signature on every separate installment performed directly inside Square. Direct Square invoice mutations are detected after synchronization into the app. Historical signed records remain available even if their checkout expires.

Manual invoice acceptance and in-person card signatures continue their existing flows. A contract is not applied retroactively to old signatures. No automatic text/email delivery, customer payment, or customer signature is performed during deployment.

## Validation

- 12 new DOM/runtime tests cover consent, signature failure, checkout visibility, unsafe URLs, expired/changed/revoked states, public Android URLs, text encoding, shop scope, and fail-closed creation.
- Existing test suite also passes (see PR for final count).
- The repository's `npm run check` encounters a pre-existing Node 24 `--check` issue on TypeScript. The same configured files are syntax-checked after Node's built-in TypeScript stripping, plus all newly changed scripts; the complete test suite is run separately.
- Hosted migration and rolled-back SQL tests must pass before frontend activation.

