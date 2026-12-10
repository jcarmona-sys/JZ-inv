select p.proname as function_name,
       has_function_privilege('anon', p.oid, 'execute') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated_execute,
       has_function_privilege('service_role', p.oid, 'execute') as service_role_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'lookup_invitation', 'assign_guests_to_table', 'update_event_table_capacity',
    'update_guest_details', 'set_guest_status', 'record_guest_check_in',
    'submit_invitation_rsvp', 'admin_update_guest_rsvp'
  )
order by p.proname;
