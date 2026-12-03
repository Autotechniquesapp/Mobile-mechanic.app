-- Run after the migration. All fixture/signature changes roll back, including on failure.
begin;
do $$
declare sid text; owner_id uuid; job uuid; invoice uuid:=gen_random_uuid(); link jsonb; view_data jsonb; tok text; denied boolean; before_count bigint;
begin
 select shop_id into strict sid from public.shops where slug='autotechniques';
 select user_id into strict owner_id from public.shop_members where shop_id=sid and role='shop_owner' and status='active' limit 1;
 select id into strict job from public.jobs where shop_id=sid limit 1;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 insert into public.invoices(id,shop_id,job_id,status,total,subtotal,line_items,payment_processor,processor_status,processor_payment_id,processor_payment_url,processor_metadata)
 values(invoice,sid,job,'sent',100,100,'[{"description":"ROLLBACK TEST ONLY","amount":100}]','square','UNPAID','rollback-test-order','https://square.link/u/rollback-test','{"deposit_amount":40,"remaining_calculated":100}');
 link:=public.create_customer_repair_payment(invoice);tok:=link->>'token';
 view_data:=public.get_customer_invoice_acceptance(tok);
 if view_data->>'payment_url' is not null or view_data->>'status'<>'pending' then raise exception 'Pending checkout leaked';end if;
 if jsonb_array_length(view_data->'snapshot'->'repair_contract'->'clauses')<>10 then raise exception 'Missing contract clauses';end if;
 if view_data::text not like '%Unrelated services performed elsewhere do not void coverage%' then raise exception 'Missing warranty exception';end if;
 denied:=false;begin perform public.sign_customer_invoice_acceptance(tok,'TEST ONLY',false);exception when others then denied:=true;end;
 if not denied then raise exception 'Signature accepted without intent';end if;
 perform public.sign_customer_invoice_acceptance(tok,'ROLLBACK TEST SIGNATURE — NOT A CUSTOMER',true);
 view_data:=public.get_customer_invoice_acceptance(tok);
 if view_data->>'payment_url' is distinct from 'https://square.link/u/rollback-test' then raise exception 'Signed checkout missing';end if;
 if (select status from public.invoices where id=invoice)<>'sent' then raise exception 'Signature changed payment status';end if;
 update public.invoices set total=101 where id=invoice;
 view_data:=public.get_customer_invoice_acceptance(tok);
 if view_data->>'status'<>'changed' or view_data->>'payment_url' is not null then raise exception 'Changed invoice allowed payment';end if;
 update public.invoices set total=100,processor_metadata='{"deposit_amount":41,"remaining_calculated":100}' where id=invoice;
 if public.get_customer_invoice_acceptance(tok)->>'payment_url' is not null then raise exception 'Changed deposit allowed payment';end if;
 update public.invoices set processor_metadata='{"deposit_amount":40,"remaining_calculated":60}' where id=invoice;
 if public.get_customer_invoice_acceptance(tok)->>'payment_url' is not null then raise exception 'Changed balance allowed payment';end if;
 update public.invoices set processor_metadata='{"deposit_amount":40,"remaining_calculated":100}' where id=invoice;
 update public.customer_invoice_acceptances set expires_at=now()-interval '1 minute' where id=(link->>'id')::uuid;
 if public.get_customer_invoice_acceptance(tok)->>'payment_url' is not null then raise exception 'Expired signature allowed payment';end if;
 link:=public.create_customer_repair_payment(invoice);tok:=link->>'token';
 perform public.create_customer_repair_payment(invoice);
 if public.get_customer_invoice_acceptance(tok)->>'status'<>'revoked' then raise exception 'Old pending link not revoked';end if;
 denied:=false;begin perform public.sign_customer_invoice_acceptance(tok,'TEST ONLY',true);exception when others then denied:=true;end;
 if not denied then raise exception 'Revoked link signed';end if;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 denied:=false;begin perform public.create_customer_repair_payment(invoice);exception when others then denied:=true;end;
 if not denied then raise exception 'Nonmember created contract';end if;
 perform set_config('request.jwt.claim.sub','',true);
 denied:=false;begin perform public.create_customer_repair_payment(invoice);exception when others then denied:=true;end;
 if not denied then raise exception 'Anonymous caller created contract';end if;
 if has_table_privilege('anon','public.customer_invoice_acceptances','SELECT') then raise exception 'Anonymous table exposed';end if;
 if has_function_privilege('anon','public.create_customer_repair_payment(uuid)','EXECUTE') then raise exception 'Anonymous creation exposed';end if;
 if public.get_customer_invoice_acceptance('invalid') is not null then raise exception 'Invalid token accepted';end if;
end $$;
rollback;

