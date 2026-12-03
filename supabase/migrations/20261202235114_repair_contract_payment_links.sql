-- Preserve signed snapshots; checkout destinations are never returned before signing.
alter table public.customer_invoice_acceptances add column checkout_url text;

create or replace function app_private.create_repair_payment(p_invoice_id uuid) returns jsonb
language plpgsql security definer set search_path=public,app_private,extensions,pg_temp as $$
declare inv public.invoices%rowtype; s public.shops%rowtype; result jsonb; destination text; terms jsonb;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into inv from public.invoices where id=p_invoice_id for update;
 if not found or not app_private.can_manage_shop_payments(inv.shop_id) then raise exception 'Invoice not found'; end if;
 select * into s from public.shops where shop_id=inv.shop_id;
 if s.slug is distinct from 'autotechniques' then raise exception 'Repair contract is not configured for this shop'; end if;
 destination:=coalesce(nullif(inv.processor_payment_url,''),inv.payment_links->>'square');
 if inv.payment_processor is distinct from 'square' or destination is null or destination !~ '^https://([A-Za-z0-9-]+\.)*(squareup\.com|square\.link|square\.site)/' then raise exception 'Publish a Square invoice or payment link first'; end if;
 if lower(coalesce(inv.status,'')) in ('paid','cancelled','canceled','refunded','void') or upper(coalesce(inv.processor_status,'')) in ('DRAFT','CANCELED','CANCELLED','REFUNDED','FAILED') then raise exception 'This invoice is not available for payment'; end if;
 if coalesce((inv.processor_metadata->>'remaining_calculated')::numeric,inv.total-coalesce((inv.processor_metadata->>'total_paid')::numeric,0))<=0 then raise exception 'This invoice has no remaining balance'; end if;
 if (inv.processor_metadata->>'square_total') is not null and (inv.processor_metadata->>'square_total')::numeric is distinct from inv.total then raise exception 'Square total differs from the approved invoice. Review it before sharing'; end if;
 result:=app_private.create_invoice_acceptance(inv.id,null);
 terms:=jsonb_build_object('deposit',coalesce((inv.processor_metadata->>'deposit_amount')::numeric,0),'balance_due_on_completion',coalesce((inv.processor_metadata->>'balance_due_on_completion')::boolean,false));
 update public.customer_invoice_acceptances set checkout_url=destination,snapshot=snapshot||jsonb_build_object('repair_contract', $contract${"version": "2026-12-02", "title": "Repair Authorization & Payment Agreement", "clauses": [{"title": "Authorization", "text": "I confirm that I own this vehicle or have authority to approve its repair. I authorize AutoTechniques to perform only the listed services, including reasonable operation or road testing needed to diagnose or verify those services."}, {"title": "Additional work", "text": "Additional repairs, parts, or charges require my approval before proceeding. Approval may be recorded through the app, text message, or a signed revised estimate. Hidden damage, seized or broken fasteners, and other unexpected conditions may require a revised estimate; they do not automatically authorize extra charges."}, {"title": "Diagnostics and repair scope", "text": "Approved diagnostic charges cover testing and technician time even if I decline repairs. Repairs address the listed conditions and do not guarantee that unrelated problems or every vehicle fault will be corrected. Customer-requested part replacement without recommended diagnostic testing may not resolve the reported concern."}, {"title": "Payment and cancellation", "text": "The listed deposit is due before work or parts ordering when applicable. The remaining approved balance is due upon completion unless a different due date is stated on the invoice. If I cancel, I am responsible for authorized work already performed and previously disclosed, approved, nonrecoverable parts or return charges. Any unused deposit will be refunded after an itemized accounting."}, {"title": "Workmanship and parts warranty", "text": "AutoTechniques provides a 30-day workmanship warranty beginning on the repair completion date. Covered workmanship defects will be corrected without additional labor charges. Parts coverage follows the applicable supplier’s written warranty; any coverage for replacement labor must be stated separately. Coverage excludes unrelated failures, normal wear, and damage caused by misuse, overheating, lack of maintenance, or subsequent alterations, only when those conditions caused the claimed problem."}, {"title": "Customer-supplied parts", "text": "AutoTechniques does not warrant the quality, compatibility, or durability of customer-supplied parts. Installation workmanship remains covered by the 30-day workmanship warranty. Additional labor caused by an incorrect or defective customer-supplied part requires separate approval."}, {"title": "Reporting a problem", "text": "I will promptly contact AutoTechniques about concerns with the repair and provide a reasonable opportunity to inspect and correct covered workmanship. If continued driving could cause damage or create a safety risk, I will stop operating the vehicle until it can be evaluated."}, {"title": "Repairs or alterations by others", "text": "Please contact AutoTechniques before another shop repairs or modifies work covered by this warranty so we can inspect the concern. Our workmanship warranty does not cover defects or damage caused by another party’s repairs, alterations, or removal and reinstallation of our work. Unrelated services performed elsewhere do not void coverage. Reimbursement for another shop’s work requires prior written approval from AutoTechniques, except where applicable law requires otherwise."}, {"title": "Existing conditions and declined repairs", "text": "Existing damage and declined recommendations will be documented on the job record. AutoTechniques is not responsible for unrelated pre-existing defects or problems caused by declined repairs. This agreement does not excuse damage caused by AutoTechniques or waive rights that cannot legally be waived."}, {"title": "Customer acknowledgment", "text": "I have reviewed the itemized work, authorized total, payment terms, and warranty. My electronic signature approves this specific agreement and its listed work. It is not proof of payment, confirmation that unfinished work is complete, or authorization for unlisted charges."}]}$contract$::jsonb,'payment_terms',terms,'online_payment',true,'job_id',inv.job_id,'processor_payment_id',inv.processor_payment_id)
 where id=(result->>'id')::uuid;
 return result;
end $$;
create or replace function public.create_customer_repair_payment(p_invoice_id uuid) returns jsonb
language sql security invoker set search_path='' as $$ select app_private.create_repair_payment(p_invoice_id) $$;
revoke all on function app_private.create_repair_payment(uuid),public.create_customer_repair_payment(uuid) from public,anon;
grant execute on function app_private.create_repair_payment(uuid),public.create_customer_repair_payment(uuid) to authenticated;

create or replace function app_private.get_invoice_acceptance(p_token text) returns jsonb
language plpgsql security definer set search_path=public,app_private,extensions,pg_temp as $$
declare r public.customer_invoice_acceptances%rowtype; inv public.invoices%rowtype; state text; destination text;
begin
 if p_token is null or p_token !~ '^[a-fA-F0-9]{64}$' then return null;end if;
 select * into r from public.customer_invoice_acceptances where token_hash=extensions.digest(p_token,'sha256');if not found then return null;end if;
 state:=case when r.status='pending' and r.expires_at<=now() then 'expired' else r.status end;
 if r.snapshot->>'online_payment'='true' then
  select * into inv from public.invoices where id=r.invoice_id and shop_id=r.shop_id;
  if not found then state:='unavailable';
  elsif inv.total is distinct from (r.snapshot->'invoice'->>'total')::numeric
    or coalesce(inv.line_items,'[]'::jsonb) is distinct from coalesce(r.snapshot->'invoice'->'line_items','[]'::jsonb)
    or inv.job_id is distinct from (r.snapshot->>'job_id')::uuid
    or inv.processor_payment_id is distinct from r.snapshot->>'processor_payment_id'
    or inv.payment_processor is distinct from 'square'
    or coalesce(nullif(inv.processor_payment_url,''),inv.payment_links->>'square') is distinct from r.checkout_url
    or coalesce((inv.processor_metadata->>'deposit_amount')::numeric,0) is distinct from (r.snapshot->'payment_terms'->>'deposit')::numeric
    or coalesce((inv.processor_metadata->>'balance_due_on_completion')::boolean,false) is distinct from (r.snapshot->'payment_terms'->>'balance_due_on_completion')::boolean
    or ((inv.processor_metadata->>'square_total') is not null and (inv.processor_metadata->>'square_total')::numeric is distinct from inv.total)
    then state:='changed';
  elsif lower(coalesce(inv.status,'')) in ('paid','cancelled','canceled','refunded','void') or upper(coalesce(inv.processor_status,'')) in ('DRAFT','CANCELED','CANCELLED','REFUNDED','FAILED') then state:='closed';
  elsif coalesce((inv.processor_metadata->>'remaining_calculated')::numeric,inv.total-coalesce((inv.processor_metadata->>'total_paid')::numeric,0)) is distinct from (r.snapshot->'invoice'->>'balance')::numeric then state:='changed';
  elsif r.expires_at<=now() then state:='expired';
  end if;
  if state='signed' and r.checkout_url ~ '^https://([A-Za-z0-9-]+\.)*(squareup\.com|square\.link|square\.site)/' then destination:=r.checkout_url;end if;
 end if;
 return jsonb_build_object('id',r.id,'snapshot',r.snapshot,'status',state,'signature_name',r.signature_name,'signed_at',r.signed_at,'expires_at',r.expires_at,'payment_url',destination);
end $$;

create or replace function app_private.sign_invoice_acceptance(p_token text,p_name text,p_accept boolean) returns jsonb
language plpgsql security definer set search_path=public,app_private,extensions,pg_temp as $$
declare r public.customer_invoice_acceptances%rowtype;inv public.invoices%rowtype;
begin
 if p_token is null or p_token !~ '^[a-fA-F0-9]{64}$' then raise exception 'Invalid signing link';end if;
 if p_accept is distinct from true or length(trim(coalesce(p_name,'')))<2 or length(trim(p_name))>150 then raise exception 'Type your full name and accept the terms before signing';end if;
 select * into r from public.customer_invoice_acceptances where token_hash=extensions.digest(p_token,'sha256') for update;
 if not found or r.status<>'pending' or r.expires_at<=now() then raise exception 'This signing link is no longer pending';end if;
 select * into inv from public.invoices where id=r.invoice_id and shop_id=r.shop_id for share;
 if r.snapshot->>'online_payment'='true' and app_private.get_invoice_acceptance(p_token)->>'status' is distinct from 'pending' then raise exception 'Invoice changed or closed. Ask the shop for a new signing link';end if;

 if not found or inv.total is distinct from (r.snapshot->'invoice'->>'total')::numeric or coalesce(inv.line_items,'[]'::jsonb) is distinct from coalesce(r.snapshot->'invoice'->'line_items','[]'::jsonb) then raise exception 'Invoice changed. Ask the shop for a new signing link';end if;
 update public.customer_invoice_acceptances set status='signed',signature_name=trim(p_name),signed_at=now() where id=r.id;
 return jsonb_build_object('signed',true,'id',r.id,'signed_at',now());
end $$;


