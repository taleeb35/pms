-- New appointments start with the doctor's default consultation fee.
-- Booking forms don't send a fee, so the old column default (0) left every
-- appointment at "Add fee" and visits saved with no revenue.
-- An explicit fee (including 0 for a free walk-in) is kept as sent.

alter table public.appointments alter column consultation_fee set default null;

create or replace function public.set_appointment_default_fee()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.consultation_fee is null then
    select coalesce(d.consultation_fee, 0) into new.consultation_fee
    from public.doctors d where d.id = new.doctor_id;
    new.consultation_fee := coalesce(new.consultation_fee, 0);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_appointment_default_fee on public.appointments;
create trigger trg_appointment_default_fee
  before insert on public.appointments
  for each row execute function public.set_appointment_default_fee();
