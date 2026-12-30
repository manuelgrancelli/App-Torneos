-- =============================================================================
-- Migración: Mejoras al flujo de inscripción de jugadores y soporte multi-categoría
-- 1. Permite que un jugador participe en más de una categoría del mismo torneo
--    (validando duplicados por categoría, no por torneo completo).
-- 2. Permite que un compañero sin email reclame su lugar por enlace /unirse-equipo/[code].
-- 3. Permite editar el nombre del equipo cuando el compañero no tiene email.
-- 4. Valida duplicados de compañeros con mensajes claros y email confirmado.
-- 5. Respeta el estado de la categoría en torneos integrados (review/edit/join/add).
-- =============================================================================

-- 1. Ajustar índices únicos para permitir múltiples categorías por torneo
drop index if exists public.teams_tournament_name_key;
create unique index if not exists teams_tournament_category_name_key
  on public.teams (
    tournament_id,
    coalesce(category_id, '00000000-0000-0000-0000-000000000000'::uuid),
    lower(name)
  );

alter table public.team_members
  drop constraint if exists team_members_tournament_id_email_key;

drop index if exists public.team_members_tournament_user_key;
create unique index if not exists team_members_team_user_key
  on public.team_members (team_id, user_id)
  where user_id is not null;

-- 2. Actualizar register_team:
--    - Duplicados por categoría (no bloquea jugar en otra categoría del mismo torneo)
--    - Validación amigable de compañero repetido en la misma categoría
--    - Solo vincula auth.users con email confirmado
create or replace function public.register_team(
  p_code text,
  p_team_name text,
  p_member_emails text[] default '{}'::text[],
  p_category_id uuid default null,
  p_logo_url text default null,
  p_member_names text[] default '{}'::text[],
  p_payment_method text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_email text;
  v_tournament public.tournaments%rowtype;
  v_cat public.tournament_categories%rowtype;
  v_sport public.sports%rowtype;
  v_emails text[];
  v_names text[];
  v_name text := btrim(coalesce(p_team_name, ''));
  v_team_id uuid;
  v_curr_email text;
  v_curr_name text;
  v_existing_user uuid;
  v_is_organizer boolean;
  v_status public.team_status;
  v_payment_status text := 'pending';
  v_max_items integer;
  v_min_team_size integer;
  v_max_team_size integer;
  v_companion_count integer := 0;
  v_seen_emails text[] := '{}'::text[];
  i integer;
begin
  select lower(email) into v_email
  from auth.users
  where id = v_uid and email_confirmed_at is not null;
  if v_email is null then
    raise exception using errcode = 'P0001', message = 'Confirmá tu email antes de inscribirte.';
  end if;

  select t.* into v_tournament
  from public.tournament_invites i
  join public.tournaments t on t.id = i.tournament_id
  where i.code = public.normalize_code(p_code)
  for update of t;

  if not found then
    raise exception using errcode = 'P0001', message = 'El código de inscripción no es válido.';
  end if;

  v_is_organizer := (v_tournament.organizer_id = v_uid);
  if v_is_organizer then
    v_status := 'approved';
  else
    v_status := 'pending';
  end if;

  -- Determinar estado inicial del arancel
  if coalesce(
    (to_jsonb(v_tournament)->'payment_config'->>'enabled')::boolean,
    (v_tournament.standings_config->'payment'->>'enabled')::boolean,
    false
  ) then
    if p_payment_method = 'cash' then
      v_payment_status := 'cash_on_arrival';
    else
      v_payment_status := 'pending';
    end if;
  else
    v_payment_status := 'not_required';
  end if;

  if p_category_id is not null then
    select * into v_cat from public.tournament_categories where id = p_category_id and tournament_id = v_tournament.id;
    if not found then
      raise exception using errcode = 'P0001', message = 'La categoría seleccionada no existe.';
    end if;
    if v_cat.status <> 'registration_open' then
      raise exception using errcode = 'P0001', message = 'La inscripción en esta categoría ya está cerrada.';
    end if;
    if v_cat.max_teams is not null and (select count(*) from public.teams where tournament_id = v_tournament.id and category_id = p_category_id and status = 'approved')
       >= v_cat.max_teams then
      raise exception using errcode = 'P0001', message = 'Esta categoría ya completó el cupo.';
    end if;
  else
    if v_tournament.status <> 'registration_open' then
      raise exception using errcode = 'P0001', message = 'La inscripción de este torneo no está abierta.';
    end if;
    if (select count(*) from public.teams where tournament_id = v_tournament.id and status = 'approved')
       >= v_tournament.max_teams then
      raise exception using errcode = 'P0001', message = 'El torneo ya completó el cupo.';
    end if;
  end if;

  select * into v_sport from public.sports where id = v_tournament.sport_id;
  v_emails := coalesce(p_member_emails, '{}'::text[]);
  v_names := coalesce(p_member_names, '{}'::text[]);
  v_min_team_size := coalesce((to_jsonb(v_tournament)->>'min_team_size')::integer, (v_tournament.scoring_config->>'minTeamSize')::integer, v_sport.min_team_size);
  v_max_team_size := coalesce((to_jsonb(v_tournament)->>'max_team_size')::integer, (v_tournament.scoring_config->>'maxTeamSize')::integer, v_sport.max_team_size);

  -- Contar y validar compañeros cargados
  v_max_items := greatest(cardinality(v_emails), cardinality(v_names));
  if v_max_items is not null and v_max_items > 0 then
    for i in 1..v_max_items loop
      v_curr_email := null;
      v_curr_name := null;
      if i <= cardinality(v_emails) then
        v_curr_email := lower(btrim(coalesce(v_emails[i], '')));
        if v_curr_email = '' or v_curr_email = v_email then
          v_curr_email := null;
        end if;
      end if;

      if i <= cardinality(v_names) then
        v_curr_name := btrim(coalesce(v_names[i], ''));
        if v_curr_name = '' then
          v_curr_name := null;
        end if;
      end if;

      if v_curr_email is not null then
        if v_curr_email = any(v_seen_emails) then
          raise exception using errcode = 'P0001', message = 'Hay emails de compañeros repetidos.';
        end if;
        v_seen_emails := array_append(v_seen_emails, v_curr_email);

        -- Verificar que el compañero no esté ya en otro equipo de la misma categoría (o del torneo sin categorías)
        if not v_is_organizer then
          select id into v_existing_user
          from auth.users
          where lower(email) = v_curr_email and email_confirmed_at is not null;

          if exists (
            select 1
            from public.team_members tm
            join public.teams t on t.id = tm.team_id
            where tm.tournament_id = v_tournament.id
              and t.category_id is not distinct from p_category_id
              and (
                (tm.email is not null and lower(tm.email) = v_curr_email)
                or (v_existing_user is not null and tm.user_id = v_existing_user)
              )
          ) then
            raise exception using errcode = 'P0001',
              message = case
                when p_category_id is not null then format('Tu compañero (%s) ya está inscripto en esta categoría.', v_curr_email)
                else format('Tu compañero (%s) ya está inscripto en este torneo.', v_curr_email)
              end;
          end if;
        end if;
      end if;

      if v_curr_email is not null or v_curr_name is not null then
        v_companion_count := v_companion_count + 1;
      end if;
    end loop;
  end if;

  -- Validar límites reglamentarios del equipo (1 capitán + compañeros)
  if (1 + v_companion_count) not between v_min_team_size and v_max_team_size then
    raise exception using errcode = 'P0001',
      message = format('El equipo debe tener entre %s y %s integrantes reglamentarios (actualmente tiene %s contando al capitán).', v_min_team_size, v_max_team_size, 1 + v_companion_count);
  end if;

  -- Si NO es el organizador, no puede anotarse 2 veces en la MISMA categoría
  -- (sí puede anotarse en categorías diferentes del mismo torneo)
  if not v_is_organizer then
    if exists (
      select 1
      from public.team_members tm
      join public.teams t on t.id = tm.team_id
      where tm.tournament_id = v_tournament.id
        and t.category_id is not distinct from p_category_id
        and (tm.user_id = v_uid or (tm.email is not null and lower(tm.email) = v_email))
    ) then
      raise exception using errcode = 'P0001',
        message = case
          when p_category_id is not null then 'Ya estás inscripto en esta categoría. Podés inscribirte en otra categoría distinta.'
          else 'Ya estás inscripto en este torneo.'
        end;
    end if;
  end if;

  if char_length(v_name) not between 2 and 60 then
    raise exception using errcode = 'P0001', message = 'El nombre del equipo tiene que tener entre 2 y 60 caracteres.';
  end if;
  if exists (
    select 1 from public.teams
    where tournament_id = v_tournament.id
      and category_id is not distinct from p_category_id
      and lower(name) = lower(v_name)
  ) then
    raise exception using errcode = 'P0001',
      message = case
        when p_category_id is not null then 'Ya hay un equipo con ese nombre en esta categoría.'
        else 'Ya hay un equipo con ese nombre en este torneo.'
      end;
  end if;

  insert into public.teams (
    tournament_id, category_id, name, captain_id, status, organizer_registered, logo_url,
    payment_status, payment_method
  )
  values (
    v_tournament.id, p_category_id, v_name, v_uid, v_status, false, p_logo_url,
    v_payment_status, p_payment_method
  )
  returning id into v_team_id;

  -- Capitán
  insert into public.team_members (team_id, tournament_id, user_id, email, role)
  values (v_team_id, v_tournament.id, v_uid, v_email, 'captain');

  -- Integrantes compañeros
  if v_max_items is not null and v_max_items > 0 then
    for i in 1..v_max_items loop
      v_curr_email := null;
      v_curr_name := null;

      if i <= cardinality(v_emails) then
        v_curr_email := lower(btrim(coalesce(v_emails[i], '')));
        if v_curr_email = '' or v_curr_email = v_email then
          v_curr_email := null;
        end if;
      end if;

      if i <= cardinality(v_names) then
        v_curr_name := btrim(coalesce(v_names[i], ''));
        if v_curr_name = '' then
          v_curr_name := null;
        end if;
      end if;

      if v_curr_email is not null or v_curr_name is not null then
        v_existing_user := null;
        if v_curr_email is not null then
          select id into v_existing_user
          from auth.users
          where lower(email) = v_curr_email and email_confirmed_at is not null;
        end if;

        insert into public.team_members (team_id, tournament_id, user_id, email, display_name, role)
        values (v_team_id, v_tournament.id, v_existing_user, v_curr_email, v_curr_name, 'player');
      end if;
    end loop;
  end if;

  return v_team_id;
end;
$$;

revoke execute on function public.register_team(text, text, text[], uuid, text, text[], text) from public, anon;
grant execute on function public.register_team(text, text, text[], uuid, text, text[], text) to authenticated;

-- 3. Actualizar update_team_roster:
--    - Permite editar nombre/escudo cuando el compañero fue cargado sin email
--    - Si se agrega un email nuevo y había un compañero placeholder sin email, lo vincula
--    - Respeta el estado de la categoría y valida duplicados por categoría
create or replace function public.update_team_roster(
  p_team_id uuid,
  p_team_name text,
  p_member_emails text[],
  p_logo_url text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_team public.teams%rowtype;
  v_tournament public.tournaments%rowtype;
  v_cat public.tournament_categories%rowtype;
  v_sport public.sports%rowtype;
  v_captain_email text;
  v_emails text[];
  v_current_emails text[];
  v_nameless_count integer;
  v_total_after integer;
  v_min_team_size integer;
  v_max_team_size integer;
  v_name text := btrim(coalesce(p_team_name, ''));
  v_roster_changed boolean;
  v_curr_email text;
  v_existing_user uuid;
  v_placeholder_id uuid;
begin
  select * into v_team from public.teams where id = p_team_id;
  if not found then
    raise exception using errcode = '42501', message = 'Solo el capitán puede editar el equipo.';
  end if;

  select * into v_tournament from public.tournaments where id = v_team.tournament_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'El torneo no existe.';
  end if;

  if v_team.captain_id <> v_uid and v_tournament.organizer_id <> v_uid and not private.is_tournament_organizer(v_tournament.id) then
    raise exception using errcode = '42501', message = 'Solo el capitán puede editar el equipo.';
  end if;

  if v_team.category_id is not null then
    select * into v_cat from public.tournament_categories where id = v_team.category_id;
    if found and v_cat.status <> 'registration_open' then
      raise exception using errcode = 'P0001', message = 'La inscripción en esta categoría ya cerró: no se puede modificar el equipo.';
    end if;
  elsif v_tournament.status <> 'registration_open' then
    raise exception using errcode = 'P0001', message = 'La inscripción ya cerró: no se puede modificar el equipo.';
  end if;

  select * into v_sport from public.sports where id = v_tournament.sport_id;
  v_min_team_size := coalesce((to_jsonb(v_tournament)->>'min_team_size')::integer, (v_tournament.scoring_config->>'minTeamSize')::integer, v_sport.min_team_size);
  v_max_team_size := coalesce((to_jsonb(v_tournament)->>'max_team_size')::integer, (v_tournament.scoring_config->>'maxTeamSize')::integer, v_sport.max_team_size);

  select email into v_captain_email from public.team_members where team_id = p_team_id and role = 'captain';

  -- Limpiar emails vacíos y normalizar los no vacíos
  select coalesce(array_agg(distinct lower(btrim(e)) order by lower(btrim(e))), '{}'::text[])
  into v_emails
  from unnest(coalesce(p_member_emails, '{}'::text[])) as e
  where btrim(coalesce(e, '')) <> '';

  if v_captain_email is not null and lower(v_captain_email) = any(v_emails) then
    raise exception using errcode = 'P0001', message = 'No incluyas tu propio email: ya quedás como capitán.';
  end if;

  if char_length(v_name) not between 2 and 60 then
    raise exception using errcode = 'P0001', message = 'El nombre del equipo tiene que tener entre 2 y 60 caracteres.';
  end if;
  if exists (
    select 1 from public.teams
    where tournament_id = v_team.tournament_id
      and category_id is not distinct from v_team.category_id
      and lower(name) = lower(v_name)
      and id <> p_team_id
  ) then
    raise exception using errcode = 'P0001', message = 'Ya hay un equipo con ese nombre en esta categoría.';
  end if;

  select coalesce(array_agg(lower(email) order by lower(email)), '{}'::text[])
  into v_current_emails
  from public.team_members
  where team_id = p_team_id and role = 'player' and email is not null;

  select count(*)::integer
  into v_nameless_count
  from public.team_members
  where team_id = p_team_id and role = 'player' and email is null;

  v_roster_changed := not (v_current_emails @> v_emails and v_emails @> v_current_emails);

  -- Validar que ningún email nuevo esté ya en otro equipo de la misma categoría
  if v_roster_changed then
    foreach v_curr_email in array v_emails loop
      if not (v_curr_email = any(v_current_emails)) then
        if v_curr_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
          raise exception using errcode = 'P0001', message = format('El email "%s" no es válido.', v_curr_email);
        end if;
        select id into v_existing_user
        from auth.users
        where lower(email) = v_curr_email and email_confirmed_at is not null;

        if exists (
          select 1
          from public.team_members tm
          join public.teams t on t.id = tm.team_id
          where tm.tournament_id = v_team.tournament_id
            and t.category_id is not distinct from v_team.category_id
            and tm.team_id <> p_team_id
            and (
              (tm.email is not null and lower(tm.email) = v_curr_email)
              or (v_existing_user is not null and tm.user_id = v_existing_user)
            )
        ) then
          raise exception using errcode = 'P0001',
            message = format('La persona con email %s ya está inscripta en otro equipo de esta categoría.', v_curr_email);
        end if;
      end if;
    end loop;

    -- Quitar los jugadores con email que ya no estén en la nueva lista
    delete from public.team_members
    where team_id = p_team_id
      and role = 'player'
      and email is not null
      and not (lower(email) = any(v_emails));

    -- Agregar los emails nuevos (reemplazando primero slots placeholder sin email si hay)
    foreach v_curr_email in array v_emails loop
      if not exists (
        select 1 from public.team_members
        where team_id = p_team_id and email is not null and lower(email) = v_curr_email
      ) then
        select id into v_existing_user
        from auth.users
        where lower(email) = v_curr_email and email_confirmed_at is not null;

        select id into v_placeholder_id
        from public.team_members
        where team_id = p_team_id and role = 'player' and user_id is null and email is null
        limit 1;

        if v_placeholder_id is not null then
          update public.team_members
          set email = v_curr_email,
              user_id = v_existing_user,
              display_name = case when v_existing_user is not null then null else display_name end
          where id = v_placeholder_id;
        else
          insert into public.team_members (team_id, tournament_id, email, user_id, role)
          values (p_team_id, v_team.tournament_id, v_curr_email, v_existing_user, 'player');
        end if;
      end if;
    end loop;
  end if;

  -- Verificar límites reglamentarios finales (contando también compañeros sin email)
  select count(*)::integer into v_total_after from public.team_members where team_id = p_team_id;

  if v_total_after > v_max_team_size then
    raise exception using errcode = 'P0001',
      message = format('El equipo no puede superar los %s integrantes, contándote a vos.', v_max_team_size);
  end if;

  if v_sport.scoring_type = 'sets' and v_total_after < v_min_team_size then
    raise exception using errcode = 'P0001',
      message = format('La pareja tiene que tener %s integrantes, contándote a vos.', v_min_team_size);
  end if;

  update public.teams
  set name = v_name,
      logo_url = coalesce(p_logo_url, logo_url),
      status = case when v_roster_changed and v_team.status = 'approved' and not private.is_tournament_organizer(v_tournament.id) then 'pending'::public.team_status else status end
  where id = p_team_id;
end;
$$;

revoke execute on function public.update_team_roster(uuid, text, text[], text) from public, anon;
grant execute on function public.update_team_roster(uuid, text, text[], text) to authenticated;

-- 4. Actualizar resolve_team_invite para exponer categoría y lugares sin cuenta reclamables
drop function if exists public.resolve_team_invite(text);

create or replace function public.resolve_team_invite(p_invite_code text)
returns table (
  team_id uuid,
  team_name text,
  team_logo_url text,
  team_status public.team_status,
  captain_name text,
  captain_email text,
  tournament_id uuid,
  tournament_name text,
  tournament_slug text,
  tournament_status public.tournament_status,
  sport_id text,
  sport_name text,
  min_team_size smallint,
  max_team_size smallint,
  members_count integer,
  unclaimed_slots_count integer,
  category_id uuid,
  category_name text,
  category_status public.tournament_status
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    t.id as team_id,
    t.name as team_name,
    t.logo_url as team_logo_url,
    t.status as team_status,
    coalesce(cap_p.full_name, 'Capitán') as captain_name,
    cap_m.email as captain_email,
    tour.id as tournament_id,
    tour.name as tournament_name,
    tour.slug as tournament_slug,
    tour.status as tournament_status,
    s.id as sport_id,
    s.name as sport_name,
    coalesce(tour.min_team_size, (tour.scoring_config->>'minTeamSize')::smallint, s.min_team_size) as min_team_size,
    coalesce(tour.max_team_size, (tour.scoring_config->>'maxTeamSize')::smallint, s.max_team_size) as max_team_size,
    (select count(*)::integer from public.team_members tm where tm.team_id = t.id) as members_count,
    (select count(*)::integer from public.team_members tm where tm.team_id = t.id and tm.role = 'player' and tm.user_id is null and tm.email is null) as unclaimed_slots_count,
    tc.id as category_id,
    tc.name as category_name,
    tc.status as category_status
  from public.teams t
  join public.tournaments tour on tour.id = t.tournament_id
  join public.sports s on s.id = tour.sport_id
  left join public.team_members cap_m on cap_m.team_id = t.id and cap_m.role = 'captain'
  left join public.profiles cap_p on cap_p.id = t.captain_id
  left join public.tournament_categories tc on tc.id = t.category_id
  where t.invite_code = upper(btrim(p_invite_code))
    and tour.status <> 'draft';
$$;

revoke execute on function public.resolve_team_invite(text) from public;
grant execute on function public.resolve_team_invite(text) to anon, authenticated;

-- 5. Actualizar join_team_by_invite_code:
--    - Permite reclamar un lugar placeholder (sin mail/cuenta) cuando el equipo ya tiene 2 de 2
--    - Respeta estado de categoría
--    - Solo bloquea si ya está en otro equipo de la MISMA categoría
create or replace function public.join_team_by_invite_code(p_invite_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_email text;
  v_team public.teams%rowtype;
  v_tournament public.tournaments%rowtype;
  v_cat public.tournament_categories%rowtype;
  v_sport public.sports%rowtype;
  v_current_count integer;
  v_max_team_size integer;
  v_placeholder_id uuid;
begin
  select lower(email) into v_email
  from auth.users
  where id = v_uid and email_confirmed_at is not null;

  if v_email is null then
    raise exception using errcode = 'P0001', message = 'Confirmá tu email antes de unirte a un equipo.';
  end if;

  select * into v_team
  from public.teams
  where invite_code = upper(btrim(p_invite_code))
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'El enlace de invitación al equipo no es válido.';
  end if;

  select * into v_tournament
  from public.tournaments
  where id = v_team.tournament_id;

  if v_team.category_id is not null then
    select * into v_cat from public.tournament_categories where id = v_team.category_id;
    if found and v_cat.status <> 'registration_open' then
      raise exception using errcode = 'P0001', message = 'La inscripción en esta categoría ya no está abierta.';
    end if;
  elsif v_tournament.status <> 'registration_open' then
    raise exception using errcode = 'P0001', message = 'La inscripción del torneo ya no está abierta.';
  end if;

  select * into v_sport
  from public.sports
  where id = v_tournament.sport_id;

  v_max_team_size := coalesce((to_jsonb(v_tournament)->>'max_team_size')::integer, (v_tournament.scoring_config->>'maxTeamSize')::integer, v_sport.max_team_size);

  -- Verificar si el usuario ya está en este equipo (por user_id o por email invitado)
  if exists (
    select 1 from public.team_members
    where team_id = v_team.id and (user_id = v_uid or (email is not null and lower(email) = v_email))
  ) then
    update public.team_members
    set user_id = v_uid, email = v_email
    where team_id = v_team.id and email is not null and lower(email) = v_email and user_id is null;
    return v_team.id;
  end if;

  -- Verificar si ya está en otro equipo de la MISMA categoría
  if exists (
    select 1
    from public.team_members tm
    join public.teams t on t.id = tm.team_id
    where tm.tournament_id = v_tournament.id
      and t.category_id is not distinct from v_team.category_id
      and tm.team_id <> v_team.id
      and (tm.user_id = v_uid or (tm.email is not null and lower(tm.email) = v_email))
  ) then
    raise exception using errcode = 'P0001',
      message = case
        when v_team.category_id is not null then 'Ya formás parte de otro equipo en esta categoría.'
        else 'Ya formás parte de otro equipo en este torneo.'
      end;
  end if;

  select count(*)::integer into v_current_count
  from public.team_members
  where team_id = v_team.id;

  -- Si el equipo ya llegó al límite, buscar si existe un lugar sin cuenta/email que se pueda reclamar
  if v_current_count >= v_max_team_size then
    select id into v_placeholder_id
    from public.team_members
    where team_id = v_team.id
      and role = 'player'
      and user_id is null
      and email is null
    limit 1;

    if v_placeholder_id is not null then
      update public.team_members
      set user_id = v_uid,
          email = v_email,
          display_name = null
      where id = v_placeholder_id;
      return v_team.id;
    end if;

    raise exception using errcode = 'P0001',
      message = format('El equipo ya completó el cupo máximo de %s integrantes.', v_max_team_size);
  end if;

  -- Insertar como jugador con su usuario y email verificado
  insert into public.team_members (team_id, tournament_id, email, user_id, role)
  values (v_team.id, v_tournament.id, v_email, v_uid, 'player');

  return v_team.id;
end;
$$;

revoke execute on function public.join_team_by_invite_code(text) from public, anon;
grant execute on function public.join_team_by_invite_code(text) to authenticated;

-- 6. Actualizar review_registration para respetar el estado de la categoría
create or replace function public.review_registration(
  p_team_id uuid,
  p_decision public.team_status
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_team public.teams%rowtype;
  v_tournament public.tournaments%rowtype;
  v_cat public.tournament_categories%rowtype;
  v_sport public.sports%rowtype;
  v_members integer;
  v_approved integer;
  v_min_team_size integer;
  v_max_team_size integer;
begin
  if p_decision not in ('approved', 'rejected') then
    raise exception using errcode = 'P0001', message = 'La decisión tiene que ser aprobar o rechazar.';
  end if;

  select * into v_team from public.teams where id = p_team_id;
  if not found then
    raise exception using errcode = '42501', message = 'No tenés permiso para revisar esta inscripción.';
  end if;

  select * into v_tournament from public.tournaments where id = v_team.tournament_id for update;
  if v_tournament.organizer_id <> v_uid and not private.is_tournament_organizer(v_tournament.id) then
    raise exception using errcode = '42501', message = 'No tenés permiso para revisar esta inscripción.';
  end if;

  if v_team.category_id is not null then
    select * into v_cat from public.tournament_categories where id = v_team.category_id;
    if found and v_cat.status <> 'registration_open' then
      raise exception using errcode = 'P0001', message = 'Solo se revisan inscripciones mientras la categoría tenga la inscripción abierta.';
    end if;
  elsif v_tournament.status <> 'registration_open' then
    raise exception using errcode = 'P0001', message = 'Solo se revisan inscripciones con la inscripción abierta.';
  end if;

  if p_decision = 'approved' and v_team.status <> 'approved' then
    select * into v_sport from public.sports where id = v_tournament.sport_id;
    v_min_team_size := coalesce((to_jsonb(v_tournament)->>'min_team_size')::integer, (v_tournament.scoring_config->>'minTeamSize')::integer, v_sport.min_team_size);
    v_max_team_size := coalesce((to_jsonb(v_tournament)->>'max_team_size')::integer, (v_tournament.scoring_config->>'maxTeamSize')::integer, v_sport.max_team_size);

    select count(*)::integer
    into v_members
    from public.team_members
    where team_id = p_team_id;

    if v_sport.scoring_type = 'sets' and v_members not between v_min_team_size and v_max_team_size then
      raise exception using errcode = 'P0001', message = 'La pareja no tiene el plantel completo.';
    end if;

    if v_sport.scoring_type = 'goals' and (v_members < v_min_team_size or v_members > v_max_team_size) then
      raise exception using errcode = 'P0001',
        message = format('El equipo debe tener entre %s y %s integrantes para ser aprobado (actualmente tiene %s).', v_min_team_size, v_max_team_size, v_members);
    end if;

    -- Validar cupo según categoría o torneo general
    if v_team.category_id is not null then
      select count(*) into v_approved
      from public.teams
      where tournament_id = v_tournament.id and category_id = v_team.category_id and status = 'approved';
      if v_cat.max_teams is not null and v_approved >= v_cat.max_teams then
        raise exception using errcode = 'P0001', message = 'Esta categoría ya completó el cupo.';
      end if;
    else
      select count(*) into v_approved
      from public.teams
      where tournament_id = v_tournament.id and status = 'approved';
      if v_approved >= v_tournament.max_teams then
        raise exception using errcode = 'P0001', message = 'El torneo ya completó el cupo.';
      end if;
    end if;
  end if;

  update public.teams set status = p_decision where id = p_team_id;
end;
$$;

revoke execute on function public.review_registration(uuid, public.team_status) from public, anon;
grant execute on function public.review_registration(uuid, public.team_status) to authenticated;

-- 7. Actualizar add_team_member para respetar categoría y permitir reemplazar un slot sin cuenta
create or replace function public.add_team_member(
  p_team_id uuid,
  p_email text default null,
  p_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_team public.teams%rowtype;
  v_tournament public.tournaments%rowtype;
  v_cat public.tournament_categories%rowtype;
  v_sport public.sports%rowtype;
  v_norm_email text := lower(btrim(coalesce(p_email, '')));
  v_norm_name text := btrim(coalesce(p_name, ''));
  v_captain_email text;
  v_current_count integer;
  v_existing_user uuid := null;
  v_member_id uuid;
  v_placeholder_id uuid;
  v_max_team_size integer;
begin
  if v_norm_email = '' then
    v_norm_email := null;
  end if;
  if v_norm_name = '' then
    v_norm_name := null;
  end if;

  if v_norm_email is null and v_norm_name is null then
    raise exception using errcode = 'P0001', message = 'Ingresá el nombre o el email del jugador.';
  end if;

  if v_norm_email is not null and v_norm_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception using errcode = 'P0001', message = 'Ingresá un email válido.';
  end if;

  select * into v_team from public.teams where id = p_team_id;
  if not found then
    raise exception using errcode = '42501', message = 'Equipo inexistente.';
  end if;

  select * into v_tournament from public.tournaments where id = v_team.tournament_id;
  if v_team.captain_id <> v_uid and v_tournament.organizer_id <> v_uid and not private.is_tournament_organizer(v_tournament.id) then
    raise exception using errcode = '42501', message = 'Solo el capitán o el organizador pueden agregar integrantes.';
  end if;

  if v_team.category_id is not null then
    select * into v_cat from public.tournament_categories where id = v_team.category_id;
    if found and v_cat.status <> 'registration_open' then
      raise exception using errcode = 'P0001', message = 'La inscripción en esta categoría ya cerró: no se pueden sumar integrantes.';
    end if;
  elsif v_tournament.status <> 'registration_open' then
    raise exception using errcode = 'P0001', message = 'La inscripción ya cerró: no se pueden sumar integrantes.';
  end if;

  select * into v_sport from public.sports where id = v_tournament.sport_id;
  v_max_team_size := coalesce((to_jsonb(v_tournament)->>'max_team_size')::integer, (v_tournament.scoring_config->>'maxTeamSize')::integer, v_sport.max_team_size);

  if v_norm_email is not null then
    select email into v_captain_email from public.team_members where team_id = p_team_id and role = 'captain';
    if v_captain_email is not null and lower(v_captain_email) = v_norm_email then
      raise exception using errcode = 'P0001', message = 'No podés agregar tu propio email: ya sos el capitán.';
    end if;

    select id into v_existing_user
    from auth.users
    where lower(email) = v_norm_email and email_confirmed_at is not null;

    if exists (
      select 1
      from public.team_members tm
      join public.teams t on t.id = tm.team_id
      where tm.tournament_id = v_tournament.id
        and t.category_id is not distinct from v_team.category_id
        and (
          (tm.email is not null and lower(tm.email) = v_norm_email)
          or (v_existing_user is not null and tm.user_id = v_existing_user)
        )
    ) then
      raise exception using errcode = 'P0001',
        message = case
          when v_team.category_id is not null then 'Esta persona ya está inscripta en esta categoría.'
          else 'Esta persona ya está inscripta en este torneo.'
        end;
    end if;
  end if;

  select count(*)::integer into v_current_count
  from public.team_members
  where team_id = p_team_id;

  if v_current_count >= v_max_team_size then
    -- Si se está cargando un email y existe un lugar sin cuenta/email, vincularlo ahí
    if v_norm_email is not null then
      select id into v_placeholder_id
      from public.team_members
      where team_id = p_team_id and role = 'player' and user_id is null and email is null
      limit 1;

      if v_placeholder_id is not null then
        update public.team_members
        set email = v_norm_email,
            user_id = v_existing_user,
            display_name = coalesce(v_norm_name, display_name)
        where id = v_placeholder_id
        returning id into v_member_id;
        return v_member_id;
      end if;
    end if;

    raise exception using errcode = 'P0001',
      message = format('El equipo ya alcanzó el límite máximo de %s integrantes.', v_max_team_size);
  end if;

  insert into public.team_members (team_id, tournament_id, email, display_name, user_id, role)
  values (p_team_id, v_tournament.id, v_norm_email, v_norm_name, v_existing_user, 'player')
  returning id into v_member_id;

  return v_member_id;
end;
$$;

revoke execute on function public.add_team_member(uuid, text, text) from public, anon;
grant execute on function public.add_team_member(uuid, text, text) to authenticated;

-- 8. Actualizar accept_team_invitation para multi-categoría y estado de categoría
create or replace function public.accept_team_invitation(p_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_team_member_id uuid;
  v_team_id uuid;
  v_tournament_id uuid;
  v_category_id uuid;
  v_invited_email text;
  v_user_email text;
  v_email_confirmed_at timestamptz;
  v_team_status public.team_status;
  v_tournament_status public.tournament_status;
  v_category_status public.tournament_status;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = 'P0001', message = 'La invitación no es válida o venció.';
  end if;

  select i.team_member_id, tm.team_id, tm.tournament_id, t.category_id, tm.email, t.status
  into v_team_member_id, v_team_id, v_tournament_id, v_category_id, v_invited_email, v_team_status
  from public.team_invitations i
  join public.team_members tm on tm.id = i.team_member_id
  join public.teams t on t.id = tm.team_id
  where i.token_hash = p_token_hash and i.expires_at > now()
  for update of i, tm;

  if not found then
    raise exception using errcode = 'P0001', message = 'La invitación no es válida o venció.';
  end if;
  if v_team_status not in ('pending', 'approved') then
    raise exception using errcode = 'P0001', message = 'La inscripción no está disponible.';
  end if;

  select u.email, u.email_confirmed_at
  into v_user_email, v_email_confirmed_at
  from auth.users u
  where u.id = v_uid;

  if v_email_confirmed_at is null then
    raise exception using errcode = 'P0001', message = 'Confirmá tu email antes de aceptar la invitación.';
  end if;
  if v_user_email is null or lower(v_user_email) <> lower(v_invited_email) then
    raise exception using errcode = 'P0001',
      message = 'Iniciá sesión con el mismo email al que enviaron la invitación.';
  end if;

  if v_category_id is not null then
    select status into v_category_status
    from public.tournament_categories
    where id = v_category_id
    for update;
    if found and v_category_status <> 'registration_open' then
      raise exception using errcode = 'P0001', message = 'La inscripción en esta categoría ya cerró: no se puede aceptar la invitación.';
    end if;
  else
    select status into v_tournament_status
    from public.tournaments
    where id = v_tournament_id
    for update;
    if v_tournament_status <> 'registration_open' then
      raise exception using errcode = 'P0001', message = 'La inscripción ya cerró: no se puede aceptar la invitación.';
    end if;
  end if;

  if exists (
    select 1
    from public.team_members tm
    join public.teams t on t.id = tm.team_id
    where tm.tournament_id = v_tournament_id
      and t.category_id is not distinct from v_category_id
      and tm.team_id <> v_team_id
      and (tm.user_id = v_uid or (tm.email is not null and lower(tm.email) = lower(v_invited_email)))
  ) then
    raise exception using errcode = 'P0001',
      message = case
        when v_category_id is not null then 'Ya estás inscripto en otro equipo de esta categoría.'
        else 'Ya estás inscripto en otro equipo de este torneo.'
      end;
  end if;

  update public.team_members
  set user_id = v_uid
  where id = v_team_member_id and user_id is null;
  if not found then
    raise exception using errcode = 'P0001', message = 'La invitación ya fue aceptada.';
  end if;

  delete from public.team_invitations where team_member_id = v_team_member_id;
  return v_team_id;
end;
$$;

revoke execute on function public.accept_team_invitation(text) from public, anon;
grant execute on function public.accept_team_invitation(text) to authenticated;

-- 9. Actualizar create_team_invitation para respetar estado de categoría y co-organizadores
create or replace function public.create_team_invitation(
  p_team_id uuid,
  p_team_member_id uuid,
  p_token_hash text
)
returns table (recipient_email text, team_name text, tournament_name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_captain_id uuid;
  v_organizer_id uuid;
  v_tournament_id uuid;
  v_category_id uuid;
  v_email text;
  v_team_name text;
  v_tournament_name text;
  v_tournament_status public.tournament_status;
  v_category_status public.tournament_status;
  v_last_sent_at timestamptz;
begin
  select tm.email, t.name, tr.name, t.captain_id, tr.organizer_id, tr.id, t.category_id, tr.status
  into v_email, v_team_name, v_tournament_name, v_captain_id, v_organizer_id, v_tournament_id, v_category_id, v_tournament_status
  from public.team_members tm
  join public.teams t on t.id = tm.team_id
  join public.tournaments tr on tr.id = tm.tournament_id
  where tm.id = p_team_member_id and tm.team_id = p_team_id and tm.role = 'player'
  for update of tm;

  if not found or (v_captain_id <> v_uid and v_organizer_id <> v_uid and not private.is_tournament_organizer(v_tournament_id)) then
    raise exception using errcode = '42501', message = 'Solo el capitán puede invitar a sus compañeros.';
  end if;
  if v_email is null then
    raise exception using errcode = 'P0001', message = 'Este integrante no tiene un email para invitar.';
  end if;

  if v_category_id is not null then
    select status into v_category_status from public.tournament_categories where id = v_category_id;
    if found and v_category_status <> 'registration_open' then
      raise exception using errcode = 'P0001', message = 'La inscripción en esta categoría ya cerró: no se pueden enviar invitaciones.';
    end if;
  elsif v_tournament_status <> 'registration_open' then
    raise exception using errcode = 'P0001', message = 'La inscripción ya cerró: no se pueden enviar invitaciones.';
  end if;

  if exists (
    select 1 from public.team_members
    where id = p_team_member_id and user_id is not null
  ) then
    raise exception using errcode = 'P0001', message = 'Este integrante ya aceptó la invitación.';
  end if;

  select sent_at into v_last_sent_at
  from public.team_invitations
  where team_member_id = p_team_member_id
  for update;
  if found and v_last_sent_at > now() - interval '1 minute' then
    raise exception using errcode = 'P0001', message = 'Esperá un minuto antes de reenviar esta invitación.';
  end if;

  insert into public.team_invitations (team_member_id, token_hash, expires_at, sent_at)
  values (p_team_member_id, p_token_hash, now() + interval '7 days', now())
  on conflict (team_member_id) do update
  set token_hash = excluded.token_hash,
      expires_at = excluded.expires_at,
      sent_at = excluded.sent_at;

  return query select v_email, v_team_name, v_tournament_name;
end;
$$;

revoke execute on function public.create_team_invitation(uuid, uuid, text) from public, anon;
grant execute on function public.create_team_invitation(uuid, uuid, text) to authenticated;

-- 10. Actualizar withdraw_team, leave_team y remove_team_member para respetar estado de categoría
create or replace function public.withdraw_team(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_team public.teams%rowtype;
  v_tournament public.tournaments%rowtype;
  v_cat public.tournament_categories%rowtype;
begin
  select * into v_team from public.teams where id = p_team_id;
  if not found then
    raise exception using errcode = '42501', message = 'Solo el capitán puede dar de baja la inscripción.';
  end if;

  select * into v_tournament from public.tournaments where id = v_team.tournament_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'El torneo no existe.';
  end if;

  if v_team.captain_id <> v_uid and v_tournament.organizer_id <> v_uid and not private.is_tournament_organizer(v_tournament.id) then
    raise exception using errcode = '42501', message = 'Solo el capitán puede dar de baja la inscripción.';
  end if;

  if v_team.category_id is not null then
    select * into v_cat from public.tournament_categories where id = v_team.category_id;
    if found and v_cat.status <> 'registration_open' then
      raise exception using errcode = 'P0001',
        message = 'La inscripción en esta categoría ya cerró: pedile al organizador que te dé de baja.';
    end if;
  elsif v_tournament.status <> 'registration_open' then
    raise exception using errcode = 'P0001',
      message = 'La inscripción ya cerró: pedile al organizador que te dé de baja.';
  end if;

  delete from public.teams where id = p_team_id;
end;
$$;

revoke execute on function public.withdraw_team(uuid) from public, anon;
grant execute on function public.withdraw_team(uuid) to authenticated;

create or replace function public.leave_team(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_member public.team_members%rowtype;
  v_team public.teams%rowtype;
  v_cat public.tournament_categories%rowtype;
  v_tournament_status public.tournament_status;
begin
  select * into v_member from public.team_members where team_id = p_team_id and user_id = v_uid;
  if not found then
    raise exception using errcode = '42501', message = 'No sos integrante de este equipo.';
  end if;
  if v_member.role = 'captain' then
    raise exception using errcode = 'P0001',
      message = 'Sos el capitán: para bajarte, dá de baja la inscripción.';
  end if;

  select * into v_team from public.teams where id = p_team_id for update;
  if v_team.category_id is not null then
    select * into v_cat from public.tournament_categories where id = v_team.category_id;
    if found and v_cat.status <> 'registration_open' then
      raise exception using errcode = 'P0001',
        message = 'La inscripción en esta categoría ya cerró: pedile al organizador que te dé de baja.';
    end if;
  else
    select status into v_tournament_status from public.tournaments where id = v_member.tournament_id for update;
    if v_tournament_status <> 'registration_open' then
      raise exception using errcode = 'P0001',
        message = 'La inscripción ya cerró: pedile al organizador que te dé de baja.';
    end if;
  end if;

  delete from public.team_members where id = v_member.id;
  update public.teams set status = 'pending' where id = p_team_id;
end;
$$;

revoke execute on function public.leave_team(uuid) from public, anon;
grant execute on function public.leave_team(uuid) to authenticated;

create or replace function public.remove_team_member(p_team_id uuid, p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_team public.teams%rowtype;
  v_tournament public.tournaments%rowtype;
  v_cat public.tournament_categories%rowtype;
  v_target_role public.team_member_role;
begin
  select * into v_team from public.teams where id = p_team_id;
  if not found then
    raise exception using errcode = '42501', message = 'Equipo inexistente.';
  end if;

  select * into v_tournament from public.tournaments where id = v_team.tournament_id;
  if v_team.captain_id <> v_uid and v_tournament.organizer_id <> v_uid and not private.is_tournament_organizer(v_tournament.id) then
    raise exception using errcode = '42501', message = 'Solo el capitán o el organizador pueden remover integrantes.';
  end if;

  if v_team.category_id is not null then
    select * into v_cat from public.tournament_categories where id = v_team.category_id;
    if found and v_cat.status <> 'registration_open' then
      raise exception using errcode = 'P0001', message = 'La inscripción en esta categoría ya cerró: no se pueden modificar integrantes.';
    end if;
  elsif v_tournament.status <> 'registration_open' then
    raise exception using errcode = 'P0001', message = 'La inscripción ya cerró: no se pueden modificar integrantes.';
  end if;

  select role into v_target_role from public.team_members where id = p_member_id and team_id = p_team_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Integrante no encontrado.';
  end if;

  if v_target_role = 'captain' then
    raise exception using errcode = 'P0001', message = 'No se puede remover al capitán del equipo.';
  end if;

  delete from public.team_members where id = p_member_id and team_id = p_team_id;
end;
$$;

revoke execute on function public.remove_team_member(uuid, uuid) from public, anon;
grant execute on function public.remove_team_member(uuid, uuid) to authenticated;

-- 11. Actualizar set_team_availability para respetar estado de categoría
create or replace function public.set_team_availability(p_team_id uuid, p_slot_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_tournament_id uuid;
  v_category_id uuid;
  v_is_organizer boolean;
  v_is_member boolean;
  v_tournament_status public.tournament_status;
  v_category_status public.tournament_status;
  v_effective_status public.tournament_status;
  v_slot_ids uuid[] := coalesce(p_slot_ids, '{}');
begin
  if cardinality(v_slot_ids) > 1000 then
    raise exception using errcode = 'P0001', message = 'Demasiadas franjas.';
  end if;

  select t.tournament_id, t.category_id into v_tournament_id, v_category_id
  from public.teams t
  where t.id = p_team_id;

  if v_tournament_id is null then
    raise exception using errcode = 'P0002', message = 'Equipo inexistente.';
  end if;

  select tour.status into v_tournament_status
  from public.tournaments tour
  where tour.id = v_tournament_id;

  if v_category_id is not null then
    select tc.status into v_category_status
    from public.tournament_categories tc
    where tc.id = v_category_id;
  end if;

  v_effective_status := coalesce(v_category_status, v_tournament_status);
  v_is_organizer := private.is_tournament_organizer(v_tournament_id);

  select exists (
    select 1 from public.team_members tm
    where tm.team_id = p_team_id and tm.user_id = v_uid
  ) into v_is_member;

  if not (coalesce(v_is_organizer, false) or v_is_member) then
    raise exception using errcode = '42501', message = 'No tenés permisos para modificar la disponibilidad de este equipo.';
  end if;

  if not coalesce(v_is_organizer, false) and v_effective_status <> 'registration_open' then
    raise exception using errcode = 'P0001',
      message = 'La disponibilidad solo se puede cambiar con la inscripción abierta.';
  end if;

  if coalesce(v_is_organizer, false) and v_effective_status = 'finished' then
    raise exception using errcode = 'P0001',
      message = 'El torneo ya está finalizado.';
  end if;

  if cardinality(v_slot_ids) > 0 and exists (
    select 1 from unnest(v_slot_ids) as s(id)
    where not exists (
      select 1 from public.time_slots ts where ts.id = s.id and ts.tournament_id = v_tournament_id
    )
  ) then
    raise exception using errcode = 'P0001', message = 'Alguna de las franjas no pertenece a este torneo.';
  end if;

  delete from public.team_availability ta
  where ta.team_id = p_team_id
    and (not (ta.slot_id = any(v_slot_ids)) or exists (
      select 1 from public.time_slots ts where ts.id = ta.slot_id and ts.stage = 'playoff'
    ));

  if cardinality(v_slot_ids) > 0 then
    insert into public.team_availability (team_id, slot_id, tournament_id)
    select p_team_id, ts.id, v_tournament_id
    from public.time_slots ts
    where ts.id = any(v_slot_ids)
      and ts.tournament_id = v_tournament_id
      and coalesce(ts.stage, 'group') = 'group'
    on conflict (team_id, slot_id) do nothing;
  end if;

  return (select count(*)::integer from public.team_availability where team_id = p_team_id);
end;
$$;

revoke execute on function public.set_team_availability(uuid, uuid[]) from public, anon;
grant execute on function public.set_team_availability(uuid, uuid[]) to authenticated;
