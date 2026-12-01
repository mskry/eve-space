-- Public configured widgets. Core owns the actor audit for named manager writes.
create table market_widget_default_dashboard (
  singleton boolean primary key default true check(singleton),
  revision integer not null default 0 check(revision >= 0),
  entries jsonb not null default '[]'::jsonb check(jsonb_typeof(entries)='array' and jsonb_array_length(entries)<=24)
);
insert into market_widget_default_dashboard(singleton) values(true);
create table market_widget_presets (
  preset_id uuid primary key,
  revision integer not null check(revision>0),
  profile_id uuid not null references market_profiles(profile_id) on delete cascade,
  kind text not null check(kind in ('ranked-report','item-watch','order-book')),
  enabled boolean not null,
  definition jsonb not null,
  last_request_id uuid not null,
  updated_at timestamptz not null default now(),
  check(definition->>'kind'=kind and (definition->>'profileId')::uuid=profile_id and (definition->>'enabled')::boolean=enabled)
);
create table market_widget_preset_revisions (
  preset_id uuid not null references market_widget_presets(preset_id) on delete cascade,
  revision integer not null check(revision>0),
  definition jsonb not null,
  created_at timestamptz not null default now(),
  primary key(preset_id,revision)
);
create table market_widget_materialization_work (
  work_id uuid primary key default gen_random_uuid(),
  kind text not null check(kind in ('ranked-report','book-summary')),
  profile_id uuid not null references market_profiles(profile_id) on delete cascade,
  preset_id uuid,
  preset_revision integer,
  generation_id uuid references market_intelligence_generations(generation_id) on delete cascade,
  observation_id uuid references market_observations(observation_id) on delete cascade,
  type_id bigint,
  publication_obligation boolean not null default false,
  first_pending_at timestamptz not null default now(),
  last_attempt_at timestamptz,
  attempt_id uuid,
  failure_count integer not null default 0 check(failure_count>=0),
  last_failure_class text,
  next_attempt_at timestamptz not null default now(),
  completed_at timestamptz,
  foreign key(preset_id,preset_revision) references market_widget_preset_revisions(preset_id,revision) on delete cascade,
  check((kind='ranked-report' and preset_id is not null and preset_revision is not null and generation_id is not null and observation_id is null and type_id is null)
     or (kind='book-summary' and preset_id is null and preset_revision is null and generation_id is null and observation_id is not null and type_id>0))
);
create unique index market_widget_ranked_work_key on market_widget_materialization_work(preset_id,preset_revision,generation_id) where kind='ranked-report';
create unique index market_widget_book_work_key on market_widget_materialization_work(profile_id,observation_id,type_id) where kind='book-summary';
create index market_widget_work_due on market_widget_materialization_work(profile_id,next_attempt_at,first_pending_at) where completed_at is null;
create table market_widget_preset_results (
  work_id uuid primary key references market_widget_materialization_work(work_id) on delete cascade,
  result jsonb not null,
  completed_at timestamptz not null default now()
);
create table market_widget_book_summaries (
  work_id uuid primary key references market_widget_materialization_work(work_id) on delete cascade,
  summary jsonb not null,
  completed_at timestamptz not null default now()
);
alter table market_intelligence_controls drop constraint market_intelligence_controls_last_work_kind_check;
alter table market_intelligence_controls add constraint market_intelligence_controls_last_work_kind_check check(last_work_kind in ('reconciliation','history','derivation','materialization'));

create function eve_module_market.persist_schedule_market_widget_materializations(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 VOLATILE
BEGIN ATOMIC
 SELECT market_profiles.profile_id
    FROM eve_module_market.market_profiles
   WHERE (market_profiles.profile_id = ((input ->> 'profileId'::text))::uuid)
  FOR UPDATE OF market_profiles;
 INSERT INTO eve_module_market.market_widget_materialization_work (kind, profile_id, preset_id, preset_revision, generation_id, publication_obligation)  SELECT 'ranked-report',
             preset.profile_id,
             preset.preset_id,
             preset.revision,
             generation.generation_id,
             COALESCE(((input ->> 'publication'::text))::boolean, false) AS "coalesce"
            FROM (((eve_module_market.market_widget_presets preset
              JOIN eve_module_market.market_profiles profile USING (profile_id))
              JOIN eve_module_market.market_intelligence_controls control USING (profile_id))
              JOIN eve_module_market.market_intelligence_generations generation ON ((generation.generation_id = COALESCE(((input ->> 'generationId'::text))::uuid, control.current_generation_id))))
           WHERE ((preset.profile_id = ((input ->> 'profileId'::text))::uuid) AND preset.enabled AND profile.enabled AND (preset.kind = 'ranked-report'::text) AND (generation.status = 'complete'::text) AND ((generation.expires_at IS NULL) OR (generation.expires_at > now()))) ON CONFLICT(preset_id, preset_revision, generation_id)
   WHERE (kind = 'ranked-report'::text) DO UPDATE SET publication_obligation = (market_widget_materialization_work.publication_obligation OR excluded.publication_obligation);
 INSERT INTO eve_module_market.market_widget_materialization_work (kind, profile_id, observation_id, type_id)  SELECT DISTINCT 'book-summary'::text AS text,
             preset.profile_id,
             observation.observation_id,
             (((preset.definition -> 'parameters'::text) ->> 'typeId'::text))::bigint AS int8
            FROM (((eve_module_market.market_widget_presets preset
              JOIN eve_module_market.market_profiles profile USING (profile_id))
              JOIN eve_module_market.market_observations observation USING (profile_id))
              JOIN eve_module_market.market_current_observations pointer USING (observation_id))
           WHERE ((preset.profile_id = ((input ->> 'profileId'::text))::uuid) AND preset.enabled AND profile.enabled AND (preset.kind = 'order-book'::text) AND (observation.profile_revision = profile.revision) AND (observation.status = 'complete'::text) AND ((observation.type_id IS NULL) OR (observation.type_id = (((preset.definition -> 'parameters'::text) ->> 'typeId'::text))::bigint)) AND (((input ->> 'observationId'::text) IS NULL) OR (observation.observation_id = ((input ->> 'observationId'::text))::uuid))) ON CONFLICT(profile_id, observation_id, type_id)
   WHERE (kind = 'book-summary'::text) DO NOTHING;
 SELECT jsonb_build_object('scheduled', true) AS jsonb_build_object;
END;




create function eve_module_market.persist_prune_market_widget_revisions(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 VOLATILE
BEGIN ATOMIC
 DELETE FROM eve_module_market.market_widget_materialization_work work
   WHERE ((work.profile_id = ((input ->> 'profileId'::text))::uuid) AND (work.kind = 'ranked-report'::text) AND (work.completed_at IS NULL) AND (EXISTS ( SELECT 1
            FROM eve_module_market.market_widget_presets preset
           WHERE ((preset.preset_id = work.preset_id) AND (NOT preset.enabled)))));
 DELETE FROM eve_module_market.market_widget_materialization_work work
   WHERE ((work.profile_id = ((input ->> 'profileId'::text))::uuid) AND (work.kind = 'ranked-report'::text) AND (NOT work.publication_obligation) AND (work.preset_revision <> ( SELECT max(candidate.preset_revision) AS max
            FROM eve_module_market.market_widget_materialization_work candidate
           WHERE ((candidate.preset_id = work.preset_id) AND (candidate.generation_id = work.generation_id)))) AND (work.preset_revision IS DISTINCT FROM ( SELECT max(candidate.preset_revision) AS max
            FROM (eve_module_market.market_widget_materialization_work candidate
              JOIN eve_module_market.market_widget_preset_results result USING (work_id))
           WHERE ((candidate.preset_id = work.preset_id) AND (candidate.generation_id = work.generation_id)))));
 DELETE FROM eve_module_market.market_widget_materialization_work work
   WHERE ((work.profile_id = ((input ->> 'profileId'::text))::uuid) AND (work.kind = 'book-summary'::text) AND (NOT (EXISTS ( SELECT 1
            FROM eve_module_market.market_widget_presets preset
           WHERE ((preset.profile_id = work.profile_id) AND preset.enabled AND (preset.kind = 'order-book'::text) AND ((((preset.definition -> 'parameters'::text) ->> 'typeId'::text))::bigint = work.type_id))))));
 DELETE FROM eve_module_market.market_widget_preset_revisions snapshot
   WHERE ((EXISTS ( SELECT 1
            FROM eve_module_market.market_widget_presets preset
           WHERE ((preset.preset_id = snapshot.preset_id) AND (preset.profile_id = ((input ->> 'profileId'::text))::uuid) AND (preset.revision <> snapshot.revision)))) AND (NOT (EXISTS ( SELECT 1
            FROM eve_module_market.market_widget_materialization_work work
           WHERE ((work.preset_id = snapshot.preset_id) AND (work.preset_revision = snapshot.revision))))));
 SELECT jsonb_build_object('pruned', true) AS jsonb_build_object;
END;




create function eve_module_market.persist_list_market_widget_presets(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 STABLE
BEGIN ATOMIC
 SELECT COALESCE(jsonb_agg(jsonb_build_object('presetId', market_widget_presets.preset_id, 'revision', market_widget_presets.revision, 'definition', market_widget_presets.definition) ORDER BY market_widget_presets.updated_at, market_widget_presets.preset_id), '[]'::jsonb) AS "coalesce"
    FROM eve_module_market.market_widget_presets
   WHERE ((NOT COALESCE(((input ->> 'enabledOnly'::text))::boolean, false)) OR market_widget_presets.enabled);
END;




create function eve_module_market.persist_save_market_widget_preset(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 VOLATILE
BEGIN ATOMIC
 SELECT market_widget_default_dashboard.singleton
    FROM eve_module_market.market_widget_default_dashboard
  FOR UPDATE OF market_widget_default_dashboard;
 SELECT market_profiles.profile_id
    FROM eve_module_market.market_profiles
   WHERE (market_profiles.profile_id = (((input -> 'definition'::text) ->> 'profileId'::text))::uuid)
  FOR UPDATE OF market_profiles;
 WITH saved AS (
          INSERT INTO eve_module_market.market_widget_presets (preset_id, revision, profile_id, kind, enabled, definition, last_request_id)  SELECT ((input ->> 'presetId'::text))::uuid AS uuid,
                     1,
                     (((input -> 'definition'::text) ->> 'profileId'::text))::uuid AS uuid,
                     ((input -> 'definition'::text) ->> 'kind'::text),
                     (((input -> 'definition'::text) ->> 'enabled'::text))::boolean AS bool,
                     (input -> 'definition'::text),
                     ((input ->> 'requestId'::text))::uuid AS uuid
                   WHERE ((EXISTS ( SELECT 1
                            FROM eve_module_market.market_widget_presets market_widget_presets_1
                           WHERE (market_widget_presets_1.preset_id = ((input ->> 'presetId'::text))::uuid))) OR ((((input ->> 'expectedRevision'::text))::integer = 0) AND (( SELECT count(*) AS count
                            FROM eve_module_market.market_widget_presets market_widget_presets_1) < 24))) ON CONFLICT(preset_id) DO UPDATE SET revision = (market_widget_presets.revision + 1), definition = excluded.definition, enabled = excluded.enabled, last_request_id = excluded.last_request_id, updated_at = now()
           WHERE ((market_widget_presets.revision = ((input ->> 'expectedRevision'::text))::integer) AND (market_widget_presets.kind = excluded.kind) AND (market_widget_presets.profile_id = excluded.profile_id))
           RETURNING market_widget_presets.preset_id,
             market_widget_presets.revision,
             market_widget_presets.definition
         )
  INSERT INTO eve_module_market.market_widget_preset_revisions (preset_id, revision, definition)  SELECT saved.preset_id,
             saved.revision,
             saved.definition
            FROM saved;
 SELECT eve_module_market.persist_schedule_market_widget_materializations(jsonb_build_object('profileId', ((input -> 'definition'::text) ->> 'profileId'::text))) AS persist_schedule_market_widget_materializations;
 SELECT eve_module_market.persist_prune_market_widget_revisions(jsonb_build_object('profileId', ((input -> 'definition'::text) ->> 'profileId'::text))) AS persist_prune_market_widget_revisions;
 SELECT jsonb_build_object('outcome',
         CASE
             WHEN (preset.last_request_id = ((input ->> 'requestId'::text))::uuid) THEN 'saved'::text
             WHEN ((preset.preset_id IS NULL) AND (( SELECT count(*) AS count
                FROM eve_module_market.market_widget_presets) >= 24)) THEN 'full'::text
             ELSE 'stale'::text
         END, 'revision', preset.revision) AS jsonb_build_object
    FROM (( VALUES (1)) singleton(id)
      LEFT JOIN eve_module_market.market_widget_presets preset ON ((preset.preset_id = ((input ->> 'presetId'::text))::uuid)));
END;




create function eve_module_market.persist_delete_market_widget_preset(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 VOLATILE
BEGIN ATOMIC
 SELECT market_widget_default_dashboard.singleton
    FROM eve_module_market.market_widget_default_dashboard
  FOR UPDATE OF market_widget_default_dashboard;
 SELECT profile.profile_id
    FROM (eve_module_market.market_profiles profile
      JOIN eve_module_market.market_widget_presets preset USING (profile_id))
   WHERE (preset.preset_id = ((input ->> 'presetId'::text))::uuid)
  FOR UPDATE OF profile;
 WITH removed AS (
          DELETE FROM eve_module_market.market_widget_presets
           WHERE ((market_widget_presets.preset_id = ((input ->> 'presetId'::text))::uuid) AND (market_widget_presets.revision = ((input ->> 'expectedRevision'::text))::integer))
           RETURNING market_widget_presets.revision,
             market_widget_presets.profile_id
         ), unused AS (
          DELETE FROM eve_module_market.market_widget_materialization_work work
           WHERE ((work.kind = 'book-summary'::text) AND (work.profile_id IN ( SELECT removed.profile_id
                    FROM removed)) AND (NOT (EXISTS ( SELECT 1
                    FROM eve_module_market.market_widget_presets preset
                   WHERE ((preset.profile_id = work.profile_id) AND (preset.preset_id <> ((input ->> 'presetId'::text))::uuid) AND preset.enabled AND (preset.kind = 'order-book'::text) AND ((((preset.definition -> 'parameters'::text) ->> 'typeId'::text))::bigint = work.type_id))))))
           RETURNING work.work_id
         )
  SELECT jsonb_build_object('outcome',
         CASE
             WHEN (EXISTS ( SELECT 1
                FROM removed)) THEN 'deleted'::text
             ELSE 'stale'::text
         END, 'revision', ( SELECT removed.revision
            FROM removed)) AS jsonb_build_object;
END;




create function eve_module_market.persist_read_market_widget_default_dashboard(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 STABLE
BEGIN ATOMIC
 SELECT jsonb_build_object('revision', market_widget_default_dashboard.revision, 'entries', market_widget_default_dashboard.entries) AS jsonb_build_object
    FROM eve_module_market.market_widget_default_dashboard;
END;




create function eve_module_market.persist_save_market_widget_default_dashboard(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 VOLATILE
BEGIN ATOMIC
 SELECT market_widget_default_dashboard.singleton
    FROM eve_module_market.market_widget_default_dashboard
  FOR UPDATE OF market_widget_default_dashboard;
 WITH saved AS (
          UPDATE eve_module_market.market_widget_default_dashboard SET revision = (market_widget_default_dashboard.revision + 1), entries = (input -> 'entries'::text)
           WHERE ((market_widget_default_dashboard.revision = ((input ->> 'expectedRevision'::text))::integer) AND (jsonb_array_length((input -> 'entries'::text)) <= 24) AND (( SELECT count(DISTINCT entry.value) AS count
                    FROM jsonb_array_elements_text((input -> 'entries'::text)) entry(value)) = jsonb_array_length((input -> 'entries'::text))) AND (NOT (EXISTS ( SELECT 1
                    FROM jsonb_array_elements_text((input -> 'entries'::text)) entry(value)
                   WHERE (NOT (EXISTS ( SELECT 1
                            FROM eve_module_market.market_widget_presets preset
                           WHERE ((preset.preset_id = (entry.value)::uuid) AND preset.enabled))))))))
           RETURNING market_widget_default_dashboard.revision
         )
  SELECT jsonb_build_object('outcome',
         CASE
             WHEN (EXISTS ( SELECT 1
                FROM saved)) THEN 'saved'::text
             ELSE 'stale'::text
         END, 'revision', COALESCE(( SELECT saved.revision
            FROM saved), ( SELECT market_widget_default_dashboard.revision
            FROM eve_module_market.market_widget_default_dashboard))) AS jsonb_build_object;
END;




create function eve_module_market.persist_replace_market_widget_watch_list(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 VOLATILE
BEGIN ATOMIC
 SELECT market_profile_capacity.singleton
    FROM eve_module_market.market_profile_capacity
  FOR UPDATE OF market_profile_capacity;
 SELECT market_profiles.profile_id
    FROM eve_module_market.market_profiles
   WHERE (market_profiles.profile_id = ((input ->> 'profileId'::text))::uuid)
  FOR UPDATE OF market_profiles;
 WITH profile AS MATERIALIZED (
          SELECT market_profiles.profile_id,
             market_profiles.region_id,
             market_profiles.mode,
             market_profiles.station_ids,
             market_profiles.watched_type_ids,
             market_profiles.enabled,
             market_profiles.revision,
             market_profiles.last_request_id,
             market_profiles.next_due_at,
             market_profiles.last_failure_class,
             market_profiles.last_failure_id,
             market_profiles.updated_at
            FROM eve_module_market.market_profiles
           WHERE ((market_profiles.profile_id = ((input ->> 'profileId'::text))::uuid) AND (market_profiles.mode = 'watched-types'::text))
         ), saved AS MATERIALIZED (
          SELECT eve_module_market.persist_save_market_profile(jsonb_build_object('profileId', profile.profile_id, 'regionId', profile.region_id, 'mode', profile.mode, 'stationIds', profile.station_ids, 'watchedTypeIds', (input -> 'watchedTypeIds'::text), 'enabled', profile.enabled, 'expectedRevision', (input -> 'expectedRevision'::text), 'requestId', (input -> 'requestId'::text))) AS result
            FROM profile
         )
  SELECT jsonb_build_object('outcome',
         CASE
             WHEN ((saved.result ->> 'outcome'::text) = 'saved'::text) THEN 'saved'::text
             ELSE 'stale'::text
         END, 'revision', (saved.result -> 'revision'::text)) AS jsonb_build_object
    FROM saved
 UNION ALL
  SELECT jsonb_build_object('outcome', 'not-found', 'revision', NULL::unknown) AS jsonb_build_object
   WHERE (NOT (EXISTS ( SELECT 1
            FROM profile)));
END;




-- Worker publication and source-keyed materialization.

create view market_widget_retained_generations as
select generation.*, profile.region_id,
  jsonb_build_object('generationId',generation.generation_id,'profileId',generation.profile_id,
    'profileRevision',generation.profile_revision::text,'policyRevision',generation.policy_revision::text,
    'catalogueRevision',generation.catalogue_revision,'formulaVersion',generation.formula_version,
    'anchorDate',generation.anchor_date,'regionId',profile.region_id,'bookScope',generation.book_scope,
    'historyScope',generation.history_scope,'targetCount',generation.target_count,
    'excludedTypeCount',generation.excluded_type_count,'createdAt',generation.created_at,
    'publishedAt',generation.published_at,'expiresAt',generation.expires_at) as metadata
from market_intelligence_generations as generation
join market_profiles as profile using(profile_id)
join market_intelligence_controls as control using(profile_id)
left join market_intelligence_policies as policy using(profile_id)
where profile.enabled
  and generation.status='complete' and (generation.expires_at is null or generation.expires_at>now());

create function eve_module_market.persist_publish_market_widget_generation(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 VOLATILE
BEGIN ATOMIC
 SELECT profile.profile_id
    FROM eve_module_market.market_profiles profile
   WHERE (profile.profile_id = ((input ->> 'profileId'::text))::uuid)
  FOR UPDATE OF profile;
 SELECT policy.profile_id
    FROM eve_module_market.market_intelligence_policies policy
   WHERE (policy.profile_id = ((input ->> 'profileId'::text))::uuid)
  FOR SHARE OF policy;
 SELECT control.profile_id
    FROM eve_module_market.market_intelligence_controls control
   WHERE (control.profile_id = ((input ->> 'profileId'::text))::uuid)
  FOR UPDATE OF control;
 WITH eligible AS MATERIALIZED (
          SELECT generation.generation_id,
             generation.profile_id,
             generation.profile_revision,
             generation.policy_revision,
             generation.universe_id,
             generation.catalogue_revision,
             generation.source_identity,
             generation.dirty_revision,
             generation.formula_version,
             generation.anchor_date,
             generation.book_scope,
             generation.history_scope,
             generation.target_count,
             generation.excluded_type_count,
             generation.excluded_group_ids,
             generation.status,
             generation.cursor_type_id,
             generation.staged_count,
             generation.created_at,
             generation.published_at,
             generation.expires_at,
             control.current_generation_id,
             control.prior_generation_id,
             source.source_identity AS latest_identity
            FROM ((eve_module_market.market_intelligence_generations generation
              JOIN eve_module_market.market_intelligence_controls control ON ((control.staging_generation_id = generation.generation_id)))
              JOIN eve_module_market.market_intelligence_profile_sources source ON (((source.profile_id = generation.profile_id) AND (source.profile_revision = generation.profile_revision) AND (source.policy_revision = generation.policy_revision) AND (NOT (source.universe_id IS DISTINCT FROM generation.universe_id)) AND ((source.mode <> 'watched-types'::text) OR (generation.catalogue_revision = control.catalogue_revision)))))
           WHERE ((generation.generation_id = ((input ->> 'generationId'::text))::uuid) AND (generation.profile_id = ((input ->> 'profileId'::text))::uuid) AND (generation.profile_revision = ((input ->> 'profileRevision'::text))::bigint) AND (generation.status = 'staging'::text) AND (generation.created_at > (now() - '24:00:00'::interval)) AND (generation.staged_count = generation.target_count) AND (( SELECT count(*) AS count
                    FROM eve_module_market.market_intelligence_outputs output
                   WHERE (output.generation_id = generation.generation_id)) = generation.target_count))
         ), retired AS (
          DELETE FROM eve_module_market.market_intelligence_generations generation
            USING eligible
           WHERE (generation.generation_id = eligible.prior_generation_id)
           RETURNING generation.generation_id
         ), prior AS (
          UPDATE eve_module_market.market_intelligence_generations generation SET expires_at = (now() + '24:00:00'::interval)
            FROM eligible
           WHERE (generation.generation_id = eligible.current_generation_id)
           RETURNING generation.generation_id
         ), published AS (
          UPDATE eve_module_market.market_intelligence_generations generation SET status = 'complete'::text, published_at = now()
            FROM eligible
           WHERE (generation.generation_id = eligible.generation_id)
           RETURNING generation.generation_id
         ), advanced AS (
          UPDATE eve_module_market.market_intelligence_controls control SET prior_generation_id = control.current_generation_id, current_generation_id = eligible.generation_id, staging_generation_id = NULL::uuid, published_revision = eligible.dirty_revision, dirty_revision = (control.dirty_revision +
                 CASE
                     WHEN (control.source_identity IS DISTINCT FROM eligible.latest_identity) THEN 1
                     ELSE 0
                 END), source_identity = eligible.latest_identity
            FROM (eligible
              JOIN published USING (generation_id))
           WHERE (control.profile_id = eligible.profile_id)
           RETURNING control.profile_id
         ), scheduled AS (
          INSERT INTO eve_module_market.market_widget_materialization_work (kind, profile_id, preset_id, preset_revision, generation_id, publication_obligation)  SELECT 'ranked-report',
                     preset.profile_id,
                     preset.preset_id,
                     preset.revision,
                     ((input ->> 'generationId'::text))::uuid AS uuid,
                     true
                    FROM (eve_module_market.market_widget_presets preset
                      JOIN advanced USING (profile_id))
                   WHERE (preset.enabled AND (preset.kind = 'ranked-report'::text)) ON CONFLICT(preset_id, preset_revision, generation_id)
           WHERE (kind = 'ranked-report'::text) DO UPDATE SET publication_obligation = true
           RETURNING market_widget_materialization_work.work_id
         )
  SELECT jsonb_build_object('outcome',
         CASE
             WHEN (EXISTS ( SELECT 1
                FROM advanced)) THEN 'published'::text
             ELSE 'obsolete'::text
         END) AS jsonb_build_object;
END;




create function eve_module_market.persist_publish_market_widget_observation(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 VOLATILE
BEGIN ATOMIC
 SELECT profile.profile_id
    FROM (eve_module_market.market_profiles profile
      JOIN eve_module_market.market_observations observation USING (profile_id))
   WHERE (observation.observation_id = ((input ->> 'observationId'::text))::uuid)
  FOR UPDATE OF profile;
 UPDATE eve_module_market.market_observations observation SET status = 'complete'::text, observed_at = ( SELECT min(page.validated_at) AS min
            FROM eve_module_market.market_observation_pages page
           WHERE (page.observation_id = observation.observation_id)), earliest_validated_at = ( SELECT min(page.validated_at) AS min
            FROM eve_module_market.market_observation_pages page
           WHERE (page.observation_id = observation.observation_id)), latest_validated_at = ( SELECT max(page.validated_at) AS max
            FROM eve_module_market.market_observation_pages page
           WHERE (page.observation_id = observation.observation_id)), fresh_until = ( SELECT min(page.fresh_until) AS min
            FROM eve_module_market.market_observation_pages page
           WHERE (page.observation_id = observation.observation_id)), published_at = now(), order_count = ( SELECT (count(*))::integer AS count
            FROM eve_module_market.market_observation_orders market_order
           WHERE (market_order.observation_id = observation.observation_id))
   WHERE ((observation.observation_id = ((input ->> 'observationId'::text))::uuid) AND (observation.status = 'staging'::text) AND (EXISTS ( SELECT 1
            FROM eve_module_market.market_profiles profile
           WHERE ((profile.profile_id = observation.profile_id) AND (profile.revision = observation.profile_revision) AND profile.enabled)
          FOR SHARE OF profile)) AND (( SELECT count(*) AS count
            FROM eve_module_market.market_observation_pages page
           WHERE (page.observation_id = observation.observation_id)) = observation.expected_pages) AND (( SELECT count(*) AS count
            FROM eve_module_market.market_observation_orders market_order
           WHERE (market_order.observation_id = observation.observation_id)) <= 512000) AND (( SELECT count(*) AS count
            FROM eve_module_market.market_observation_orders market_order
           WHERE (market_order.observation_id = observation.observation_id)) = ( SELECT sum(page.row_count) AS sum
            FROM eve_module_market.market_observation_pages page
           WHERE (page.observation_id = observation.observation_id))) AND (( SELECT (max(page.validated_at) - min(page.validated_at))
            FROM eve_module_market.market_observation_pages page
           WHERE (page.observation_id = observation.observation_id)) <= '00:01:00'::interval) AND (NOT (EXISTS ( SELECT 1
            FROM eve_module_market.market_observation_pages page
           WHERE ((page.observation_id = observation.observation_id) AND ((page.expected_pages <> observation.expected_pages) OR (page.page > observation.expected_pages) OR (page.fresh_until <= page.validated_at)))))) AND ((observation.type_id IS NULL) OR (NOT (EXISTS ( SELECT 1
            FROM eve_module_market.market_observation_orders market_order
           WHERE ((market_order.observation_id = observation.observation_id) AND (market_order.type_id <> observation.type_id)))))));
 INSERT INTO eve_module_market.market_current_observations (market_key, observation_id, observed_at)  SELECT observation.market_key,
             observation.observation_id,
             observation.observed_at
            FROM (eve_module_market.market_observations observation
              JOIN eve_module_market.market_profiles profile ON ((profile.profile_id = observation.profile_id)))
           WHERE ((observation.observation_id = ((input ->> 'observationId'::text))::uuid) AND (observation.status = 'complete'::text) AND profile.enabled AND (profile.revision = observation.profile_revision)) ON CONFLICT(market_key) DO UPDATE SET observation_id = excluded.observation_id, observed_at = excluded.observed_at
   WHERE (market_current_observations.observed_at < excluded.observed_at);
 UPDATE eve_module_market.market_profiles profile SET next_due_at = ( SELECT min(COALESCE(deadline_book.fresh_until, now())) AS min
            FROM ((( SELECT NULL::bigint AS type_id
                   WHERE (profile.mode = 'region'::text)
                 UNION ALL
                  SELECT (watched_type.value)::bigint AS value
                    FROM jsonb_array_elements_text(profile.watched_type_ids) watched_type(value)) required_book
              LEFT JOIN eve_module_market.market_current_observations deadline_pointer ON ((deadline_pointer.market_key = (((profile.profile_id)::text || ':'::text) || COALESCE((required_book.type_id)::text, 'all'::text)))))
              LEFT JOIN eve_module_market.market_observations deadline_book ON (((deadline_book.observation_id = deadline_pointer.observation_id) AND (deadline_book.profile_id = profile.profile_id) AND (deadline_book.profile_revision = profile.revision) AND (deadline_book.status = 'complete'::text))))), last_failure_class = NULL::text, updated_at = now()
    FROM ((eve_module_market.market_observations observation
      JOIN eve_module_market.market_current_observations pointer ON ((pointer.market_key = observation.market_key)))
      JOIN eve_module_market.market_observations current_book ON ((current_book.observation_id = pointer.observation_id)))
   WHERE ((observation.observation_id = ((input ->> 'observationId'::text))::uuid) AND (observation.status = 'complete'::text) AND (profile.profile_id = observation.profile_id) AND (profile.revision = observation.profile_revision) AND profile.enabled AND (current_book.profile_revision = observation.profile_revision) AND (current_book.observed_at = observation.observed_at));
 INSERT INTO eve_module_market.market_widget_materialization_work (kind, profile_id, observation_id, type_id)  SELECT DISTINCT 'book-summary'::text AS text,
             preset.profile_id,
             observation.observation_id,
             (((preset.definition -> 'parameters'::text) ->> 'typeId'::text))::bigint AS int8
            FROM (((eve_module_market.market_widget_presets preset
              JOIN eve_module_market.market_profiles profile USING (profile_id))
              JOIN eve_module_market.market_observations observation USING (profile_id))
              JOIN eve_module_market.market_current_observations pointer USING (observation_id))
           WHERE ((observation.observation_id = ((input ->> 'observationId'::text))::uuid) AND (observation.status = 'complete'::text) AND (observation.profile_revision = profile.revision) AND profile.enabled AND preset.enabled AND (preset.kind = 'order-book'::text) AND ((observation.type_id IS NULL) OR (observation.type_id = (((preset.definition -> 'parameters'::text) ->> 'typeId'::text))::bigint))) ON CONFLICT(profile_id, observation_id, type_id)
   WHERE (kind = 'book-summary'::text) DO NOTHING;
 SELECT COALESCE(( SELECT jsonb_build_object('outcome'::text,
                 CASE
                     WHEN (pointer.observation_id = observation.observation_id) THEN 'published'::text
                     ELSE 'unchanged'::text
                 END) AS jsonb_build_object
            FROM (((eve_module_market.market_observations observation
              JOIN eve_module_market.market_profiles profile ON ((profile.profile_id = observation.profile_id)))
              JOIN eve_module_market.market_current_observations pointer ON ((pointer.market_key = observation.market_key)))
              JOIN eve_module_market.market_observations current_book ON ((current_book.observation_id = pointer.observation_id)))
           WHERE ((observation.observation_id = ((input ->> 'observationId'::text))::uuid) AND (observation.status = 'complete'::text) AND profile.enabled AND (profile.revision = observation.profile_revision) AND (current_book.profile_revision = observation.profile_revision) AND (current_book.observed_at = observation.observed_at))), jsonb_build_object('outcome'::text, 'incomplete'::text)) AS "coalesce";
END;




create view market_widget_eligible_work as
select work.*,profile.revision as execution_revision,snapshot.definition,generation.metadata as generation,observation.profile_revision as observation_revision
from market_widget_materialization_work work join market_profiles profile using(profile_id)
left join market_widget_presets preset using(preset_id)
left join market_widget_preset_revisions snapshot on snapshot.preset_id=work.preset_id and snapshot.revision=work.preset_revision
left join market_widget_retained_generations generation using(generation_id)
left join market_observations observation using(observation_id)
where profile.enabled and work.completed_at is null and (
 (work.kind='ranked-report' and preset.enabled and generation.generation_id is not null)
 or (work.kind='book-summary' and observation.status='complete' and observation.profile_revision=profile.revision and exists(select 1 from market_widget_presets configured where configured.profile_id=work.profile_id and configured.enabled and configured.kind='order-book' and (configured.definition->'parameters'->>'typeId')::bigint=work.type_id)));

create function eve_module_market.persist_list_due_market_preset_materializations(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 STABLE
BEGIN ATOMIC
 SELECT COALESCE(jsonb_agg(jsonb_build_object('profileId', due.profile_id, 'revision', due.execution_revision, 'nextDueAt', due.due_at) ORDER BY due.due_at, due.profile_id), '[]'::jsonb) AS "coalesce"
    FROM ( SELECT market_widget_eligible_work.profile_id,
             market_widget_eligible_work.execution_revision,
             min(market_widget_eligible_work.next_attempt_at) AS due_at
            FROM eve_module_market.market_widget_eligible_work
           WHERE (market_widget_eligible_work.next_attempt_at <= ((input ->> 'now'::text))::timestamp with time zone)
           GROUP BY market_widget_eligible_work.profile_id, market_widget_eligible_work.execution_revision) due;
END;




create function eve_module_market.persist_select_market_widget_work(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 VOLATILE
BEGIN ATOMIC
 SELECT profile.profile_id
    FROM eve_module_market.market_profiles profile
   WHERE (profile.profile_id = ((input ->> 'profileId'::text))::uuid)
  FOR SHARE OF profile;
 INSERT INTO eve_module_market.market_intelligence_controls AS control (profile_id, source_identity, dirty_revision)  SELECT profile.profile_id,
             source.source_identity,
                 CASE
                     WHEN (source.source_identity IS NULL) THEN 0
                     ELSE 1
                 END AS "case"
            FROM (eve_module_market.market_profiles profile
              LEFT JOIN eve_module_market.market_intelligence_profile_sources source USING (profile_id))
           WHERE ((profile.profile_id = ((input ->> 'profileId'::text))::uuid) AND profile.enabled AND (profile.revision = ((input ->> 'profileRevision'::text))::bigint)) ON CONFLICT(profile_id) DO UPDATE SET source_identity = excluded.source_identity, dirty_revision = (control.dirty_revision +
         CASE
             WHEN (control.source_identity IS DISTINCT FROM excluded.source_identity) THEN 1
             ELSE 0
         END);
 WITH chosen AS (
          SELECT control.profile_id,
             work.kind
            FROM ((eve_module_market.market_intelligence_controls control
              JOIN eve_module_market.market_profiles profile USING (profile_id))
              CROSS JOIN LATERAL ( SELECT available.kind
                    FROM ( VALUES ('reconciliation'::text,0,((input ->> 'reconciliationDue'::text))::boolean), ('history'::text,1,((input ->> 'historyDue'::text))::boolean), ('derivation'::text,2,((EXISTS ( SELECT 1
                                    FROM eve_module_market.market_intelligence_profile_sources source
                                   WHERE (source.profile_id = profile.profile_id))) AND ((control.staging_generation_id IS NOT NULL) OR ((profile.mode = 'watched-types'::text) AND ((control.catalogue_checked_at IS NULL) OR ((control.catalogue_checked_at + '00:01:00'::interval) <= now()))) OR (((control.dirty_revision > control.published_revision) OR (control.current_generation_id IS NULL)) AND ((control.last_started_at IS NULL) OR ((control.last_started_at + '00:05:00'::interval) <= now())))))), ('materialization'::text,3,(EXISTS ( SELECT 1
                                    FROM eve_module_market.market_widget_eligible_work pending
                                   WHERE ((pending.profile_id = profile.profile_id) AND (pending.next_attempt_at <= now())))))) available(kind, ordinal, due)
                   WHERE available.due
                   ORDER BY (((available.ordinal - COALESCE((array_position(ARRAY['reconciliation'::text, 'history'::text, 'derivation'::text, 'materialization'::text], control.last_work_kind) - 1), '-1'::integer)) + 3) % 4)
                  LIMIT 1) work)
           WHERE ((profile.profile_id = ((input ->> 'profileId'::text))::uuid) AND (profile.revision = ((input ->> 'profileRevision'::text))::bigint) AND profile.enabled)
         ), advanced AS (
          UPDATE eve_module_market.market_intelligence_controls control SET last_work_kind = chosen.kind
            FROM chosen
           WHERE (control.profile_id = chosen.profile_id)
           RETURNING chosen.kind
         )
  SELECT jsonb_build_object('kind', ( SELECT advanced.kind
            FROM advanced)) AS jsonb_build_object;
END;




create function eve_module_market.persist_begin_market_widget_materialization(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 VOLATILE
BEGIN ATOMIC
 SELECT market_profiles.profile_id
    FROM eve_module_market.market_profiles
   WHERE ((market_profiles.profile_id = ((input ->> 'profileId'::text))::uuid) AND (market_profiles.revision = ((input ->> 'profileRevision'::text))::bigint))
  FOR UPDATE OF market_profiles;
 WITH selected AS MATERIALIZED (
          SELECT pending_1.work_id
            FROM eve_module_market.market_widget_eligible_work pending_1
           WHERE ((pending_1.profile_id = ((input ->> 'profileId'::text))::uuid) AND (pending_1.execution_revision = ((input ->> 'profileRevision'::text))::bigint) AND (pending_1.next_attempt_at <= now()))
           ORDER BY COALESCE(pending_1.last_attempt_at, pending_1.first_pending_at), pending_1.first_pending_at, pending_1.work_id
          LIMIT 1
         ), attempted AS (
          UPDATE eve_module_market.market_widget_materialization_work work SET attempt_id = ((input ->> 'attemptId'::text))::uuid, last_attempt_at = now(), next_attempt_at = (now() + '00:10:00'::interval)
            FROM selected
           WHERE (work.work_id = selected.work_id)
           RETURNING work.work_id
         )
  SELECT jsonb_build_object('workId', pending.work_id, 'kind', pending.kind, 'presetId', pending.preset_id, 'presetRevision', pending.preset_revision, 'definition', pending.definition, 'generation', pending.generation, 'observationId', pending.observation_id, 'typeId', pending.type_id) AS jsonb_build_object
    FROM (eve_module_market.market_widget_eligible_work pending
      JOIN attempted USING (work_id));
END;




create function eve_module_market.persist_read_market_widget_ranking_page(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 STABLE
BEGIN ATOMIC
 WITH generation AS MATERIALIZED (
          SELECT market_widget_retained_generations.generation_id,
             market_widget_retained_generations.cursor_secret,
             market_widget_retained_generations.profile_id,
             market_widget_retained_generations.profile_revision,
             market_widget_retained_generations.policy_revision,
             market_widget_retained_generations.universe_id,
             market_widget_retained_generations.catalogue_revision,
             market_widget_retained_generations.source_identity,
             market_widget_retained_generations.dirty_revision,
             market_widget_retained_generations.formula_version,
             market_widget_retained_generations.anchor_date,
             market_widget_retained_generations.book_scope,
             market_widget_retained_generations.history_scope,
             market_widget_retained_generations.target_count,
             market_widget_retained_generations.excluded_type_count,
             market_widget_retained_generations.excluded_group_ids,
             market_widget_retained_generations.status,
             market_widget_retained_generations.cursor_type_id,
             market_widget_retained_generations.staged_count,
             market_widget_retained_generations.created_at,
             market_widget_retained_generations.published_at,
             market_widget_retained_generations.expires_at,
             market_widget_retained_generations.region_id,
             market_widget_retained_generations.metadata
            FROM eve_module_market.market_widget_retained_generations
           WHERE ((market_widget_retained_generations.profile_id = ((input ->> 'profileId'::text))::uuid) AND (market_widget_retained_generations.generation_id = ((input ->> 'generationId'::text))::uuid))
         ), filtered AS MATERIALIZED (
          SELECT output.generation_id,
             output.type_id,
             output.group_id,
             output.group_ids,
             output.type_name,
             output.history_source,
             output.book_source,
             output.metrics,
             output.sort_values,
             output.average_daily_value,
             output.average_daily_orders,
             ((output.sort_values ->> (input ->> 'sort'::text)))::numeric AS sort_key
            FROM (eve_module_market.market_intelligence_outputs output
              JOIN generation generation_1 USING (generation_id))
           WHERE (((jsonb_array_length((input -> 'typeIds'::text)) = 0) OR (output.type_id IN ( SELECT (jsonb_array_elements_text.value)::bigint AS value
                    FROM jsonb_array_elements_text((input -> 'typeIds'::text)) jsonb_array_elements_text(value)))) AND ((jsonb_array_length((input -> 'groupIds'::text)) = 0) OR (EXISTS ( SELECT 1
                    FROM jsonb_array_elements((input -> 'groupIds'::text)) selector(value)
                   WHERE (output.group_ids @> jsonb_build_array(selector.value))))) AND ((((input ->> 'minimumAverageDailyValueIsk'::text))::numeric = (0)::numeric) OR (output.average_daily_value >= ((input ->> 'minimumAverageDailyValueIsk'::text))::numeric)) AND ((((input ->> 'minimumAverageDailyOrders'::text))::numeric = (0)::numeric) OR (output.average_daily_orders >= ((input ->> 'minimumAverageDailyOrders'::text))::numeric)) AND ((((input ->> 'minimumBaselineDays'::text))::integer = 0) OR ((((output.metrics -> (input ->> 'sort'::text)) ->> 'observedDays'::text))::integer >= ((input ->> 'minimumBaselineDays'::text))::integer)) AND (((input ->> 'includeStale'::text))::boolean OR (((NOT ((input ->> 'needsHistory'::text))::boolean) OR (((output.history_source ->> 'state'::text) = ANY (ARRAY['supplied'::text, 'empty'::text])) AND (((output.history_source ->> 'freshUntil'::text))::timestamp with time zone > now()))) AND ((NOT ((input ->> 'needsBook'::text))::boolean) OR (((output.book_source ->> 'freshUntil'::text))::timestamp with time zone > now())))))
         ), page AS MATERIALIZED (
          SELECT filtered.generation_id,
             filtered.type_id,
             filtered.group_id,
             filtered.group_ids,
             filtered.type_name,
             filtered.history_source,
             filtered.book_source,
             filtered.metrics,
             filtered.sort_values,
             filtered.average_daily_value,
             filtered.average_daily_orders,
             filtered.sort_key
            FROM filtered
           WHERE ((filtered.sort_key IS NOT NULL) AND (((input ->> 'lastKey'::text) IS NULL) OR (((input ->> 'direction'::text) = 'ASC'::text) AND (filtered.sort_key > ((input ->> 'lastKey'::text))::numeric)) OR (((input ->> 'direction'::text) = 'DESC'::text) AND (filtered.sort_key < ((input ->> 'lastKey'::text))::numeric)) OR ((filtered.sort_key = ((input ->> 'lastKey'::text))::numeric) AND (filtered.type_id > ((input ->> 'lastTypeId'::text))::bigint))))
           ORDER BY
                 CASE
                     WHEN ((input ->> 'direction'::text) = 'ASC'::text) THEN filtered.sort_key
                     ELSE NULL::numeric
                 END,
                 CASE
                     WHEN ((input ->> 'direction'::text) = 'DESC'::text) THEN filtered.sort_key
                     ELSE NULL::numeric
                 END DESC, filtered.type_id
          LIMIT (((input ->> 'first'::text))::integer + 1)
         )
  SELECT jsonb_build_object('total', ( SELECT count(*) AS count
            FROM filtered
           WHERE (filtered.sort_key IS NOT NULL)), 'omittedNullSortCount', ( SELECT count(*) AS count
            FROM filtered
           WHERE (filtered.sort_key IS NULL)), 'rows', COALESCE(( SELECT jsonb_agg(jsonb_build_object('sortKey', (page.sort_key)::text, 'row', jsonb_build_object('typeId', page.type_id, 'groupId', page.group_id, 'groupIds', page.group_ids, 'name', page.type_name, 'historySource', page.history_source, 'bookSource', page.book_source, 'metrics', page.metrics)) ORDER BY
                 CASE
                     WHEN ((input ->> 'direction'::text) = 'ASC'::text) THEN page.sort_key
                     ELSE NULL::numeric
                 END,
                 CASE
                     WHEN ((input ->> 'direction'::text) = 'DESC'::text) THEN page.sort_key
                     ELSE NULL::numeric
                 END DESC, page.type_id) AS jsonb_agg
            FROM page), '[]'::jsonb)) AS jsonb_build_object
    FROM generation;
END;




create function eve_module_market.persist_read_market_widget_book_input(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 STABLE
BEGIN ATOMIC
 WITH eligible AS MATERIALIZED (
          SELECT orders.observation_id,
             orders.order_id,
             orders.type_id,
             orders.location_id,
             orders.system_id,
             orders.side,
             orders.price,
             orders.volume_remain,
             orders.issued_at,
             orders.duration_days,
             orders.minimum_volume,
             orders.order_range
            FROM (((eve_module_market.market_widget_eligible_work work_1
              JOIN eve_module_market.market_observations observation_1 USING (observation_id))
              JOIN eve_module_market.market_profiles profile ON ((profile.profile_id = work_1.profile_id)))
              JOIN eve_module_market.market_observation_orders orders ON (((orders.observation_id = work_1.observation_id) AND (orders.type_id = work_1.type_id))))
           WHERE ((work_1.work_id = ((input ->> 'workId'::text))::uuid) AND (work_1.kind = 'book-summary'::text) AND ((jsonb_array_length(profile.station_ids) = 0) OR (profile.station_ids @> jsonb_build_array(orders.location_id))) AND (orders.volume_remain > 0) AND ((orders.issued_at + make_interval(days => orders.duration_days)) > now()))
         ), prices AS (
          SELECT min(eligible.price) FILTER (WHERE (eligible.side = 'sell'::text)) AS ask,
             max(eligible.price) FILTER (WHERE (eligible.side = 'buy'::text)) AS bid
            FROM eligible
         )
  SELECT jsonb_build_object('observationId', work.observation_id, 'profileId', work.profile_id, 'typeId', work.type_id, 'observedAt', observation.observed_at, 'validatedAt', observation.latest_validated_at, 'bestAskIsk', (prices.ask)::text, 'bestBidIsk', (prices.bid)::text, 'sellUnits5Percent', COALESCE(( SELECT (sum(eligible.volume_remain))::text AS sum
            FROM eligible
           WHERE ((eligible.side = 'sell'::text) AND (eligible.price <= (prices.ask * 1.05)))), '0'::text), 'buyUnits5Percent', COALESCE(( SELECT (sum(eligible.volume_remain))::text AS sum
            FROM eligible
           WHERE ((eligible.side = 'buy'::text) AND (eligible.price >= (prices.bid * 0.95)))), '0'::text)) AS jsonb_build_object
    FROM ((eve_module_market.market_widget_eligible_work work
      JOIN eve_module_market.market_observations observation USING (observation_id))
      CROSS JOIN prices)
   WHERE ((work.work_id = ((input ->> 'workId'::text))::uuid) AND (work.kind = 'book-summary'::text));
END;




create function eve_module_market.persist_complete_market_widget_materialization(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 VOLATILE
BEGIN ATOMIC
 SELECT market_profiles.profile_id
    FROM eve_module_market.market_profiles
   WHERE ((market_profiles.profile_id = ((input ->> 'profileId'::text))::uuid) AND (market_profiles.revision = ((input ->> 'profileRevision'::text))::bigint))
  FOR UPDATE OF market_profiles;
 WITH eligible AS MATERIALIZED (
          SELECT work.work_id,
             work.kind
            FROM eve_module_market.market_widget_eligible_work work
           WHERE ((work.work_id = ((input ->> 'workId'::text))::uuid) AND (work.profile_id = ((input ->> 'profileId'::text))::uuid) AND (work.execution_revision = ((input ->> 'profileRevision'::text))::bigint) AND (work.attempt_id = ((input ->> 'attemptId'::text))::uuid) AND (work.kind = (input ->> 'kind'::text)) AND (((work.kind = 'ranked-report'::text) AND (((((input -> 'result'::text) -> 'generation'::text) ->> 'generationId'::text))::uuid = work.generation_id)) OR ((work.kind = 'book-summary'::text) AND ((((input -> 'summary'::text) ->> 'observationId'::text))::uuid = work.observation_id) AND ((((input -> 'summary'::text) ->> 'profileId'::text))::uuid = work.profile_id) AND ((((input -> 'summary'::text) ->> 'typeId'::text))::bigint = work.type_id))))
         ), ranked AS (
          INSERT INTO eve_module_market.market_widget_preset_results (work_id, result)  SELECT eligible.work_id,
                     (input -> 'result'::text)
                    FROM eligible
                   WHERE (eligible.kind = 'ranked-report'::text) ON CONFLICT(work_id) DO NOTHING
           RETURNING market_widget_preset_results.work_id
         ), book AS (
          INSERT INTO eve_module_market.market_widget_book_summaries (work_id, summary)  SELECT eligible.work_id,
                     (input -> 'summary'::text)
                    FROM eligible
                   WHERE (eligible.kind = 'book-summary'::text) ON CONFLICT(work_id) DO NOTHING
           RETURNING market_widget_book_summaries.work_id
         ), completed AS (
          UPDATE eve_module_market.market_widget_materialization_work work SET completed_at = now(), last_failure_class = NULL::text, next_attempt_at = now()
            FROM eligible
           WHERE ((work.work_id = eligible.work_id) AND ((EXISTS ( SELECT 1
                    FROM ranked
                   WHERE (ranked.work_id = work.work_id))) OR (EXISTS ( SELECT 1
                    FROM book
                   WHERE (book.work_id = work.work_id)))))
           RETURNING work.work_id
         )
  SELECT jsonb_build_object('outcome',
         CASE
             WHEN (EXISTS ( SELECT 1
                FROM completed)) THEN 'completed'::text
             WHEN (EXISTS ( SELECT 1
                FROM eve_module_market.market_widget_materialization_work work
               WHERE ((work.work_id = ((input ->> 'workId'::text))::uuid) AND (work.attempt_id = ((input ->> 'attemptId'::text))::uuid) AND (work.completed_at IS NOT NULL)))) THEN 'completed'::text
             ELSE 'obsolete'::text
         END) AS jsonb_build_object;
 SELECT eve_module_market.persist_prune_market_widget_revisions(jsonb_build_object('profileId', (input ->> 'profileId'::text))) AS persist_prune_market_widget_revisions;
 SELECT jsonb_build_object('outcome',
         CASE
             WHEN (EXISTS ( SELECT 1
                FROM eve_module_market.market_widget_materialization_work
               WHERE ((market_widget_materialization_work.work_id = ((input ->> 'workId'::text))::uuid) AND (market_widget_materialization_work.attempt_id = ((input ->> 'attemptId'::text))::uuid) AND (market_widget_materialization_work.completed_at IS NOT NULL)))) THEN 'completed'::text
             ELSE 'obsolete'::text
         END) AS jsonb_build_object;
END;




create function eve_module_market.persist_fail_market_widget_materialization(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 VOLATILE
BEGIN ATOMIC
 WITH failed AS (
          UPDATE eve_module_market.market_widget_materialization_work work SET failure_count = LEAST((work.failure_count + 1), 1000000), last_failure_class = (input ->> 'failureClass'::text), next_attempt_at = (now() + make_interval(secs => LEAST((21600)::double precision, ((30)::double precision * power((2)::double precision, (LEAST(work.failure_count, 10))::double precision)))))
           WHERE ((work.work_id = ((input ->> 'workId'::text))::uuid) AND (work.attempt_id = ((input ->> 'attemptId'::text))::uuid) AND (work.completed_at IS NULL))
           RETURNING work.work_id
         )
  SELECT jsonb_build_object('outcome',
         CASE
             WHEN (EXISTS ( SELECT 1
                FROM failed)) THEN 'recorded'::text
             ELSE 'obsolete'::text
         END) AS jsonb_build_object;
END;




create function eve_module_market.persist_read_market_widget_preset_result(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 STABLE
BEGIN ATOMIC
 WITH configured AS MATERIALIZED (
          SELECT market_widget_presets.preset_id,
             market_widget_presets.revision,
             market_widget_presets.profile_id,
             market_widget_presets.kind,
             market_widget_presets.enabled,
             market_widget_presets.definition,
             market_widget_presets.last_request_id,
             market_widget_presets.updated_at
            FROM eve_module_market.market_widget_presets
           WHERE ((market_widget_presets.preset_id = ((input ->> 'presetId'::text))::uuid) AND market_widget_presets.enabled)
         ), selected_generation AS MATERIALIZED (
          SELECT generation.generation_id,
             generation.cursor_secret,
             generation.profile_id,
             generation.profile_revision,
             generation.policy_revision,
             generation.universe_id,
             generation.catalogue_revision,
             generation.source_identity,
             generation.dirty_revision,
             generation.formula_version,
             generation.anchor_date,
             generation.book_scope,
             generation.history_scope,
             generation.target_count,
             generation.excluded_type_count,
             generation.excluded_group_ids,
             generation.status,
             generation.cursor_type_id,
             generation.staged_count,
             generation.created_at,
             generation.published_at,
             generation.expires_at,
             generation.region_id,
             generation.metadata
            FROM (eve_module_market.market_widget_retained_generations generation
              JOIN configured USING (profile_id))
           WHERE (generation.generation_id = ((input ->> 'generationId'::text))::uuid)
         ), resolved AS MATERIALIZED (
          SELECT work.preset_revision,
             snapshot.definition,
             result.result,
             generation.metadata AS generation
            FROM (((((configured preset_1
              JOIN eve_module_market.market_widget_materialization_work work USING (preset_id))
              JOIN eve_module_market.market_widget_preset_revisions snapshot ON (((snapshot.preset_id = work.preset_id) AND (snapshot.revision = work.preset_revision))))
              JOIN eve_module_market.market_widget_preset_results result USING (work_id))
              JOIN eve_module_market.market_widget_retained_generations generation USING (generation_id))
              JOIN eve_module_market.market_intelligence_controls control ON ((control.profile_id = preset_1.profile_id)))
           WHERE (((input ->> 'generationId'::text) IS NULL) OR (work.generation_id = ((input ->> 'generationId'::text))::uuid))
           ORDER BY
                 CASE
                     WHEN ((work.generation_id = control.current_generation_id) AND (work.preset_revision = preset_1.revision)) THEN 0
                     ELSE 1
                 END, generation.published_at DESC, work.preset_revision DESC
          LIMIT 1
         )
  SELECT jsonb_build_object('presetId', (input ->> 'presetId'::text), 'status',
         CASE
             WHEN (preset.preset_id IS NULL) THEN 'unavailable'::text
             WHEN (((input ->> 'generationId'::text) IS NOT NULL) AND (NOT (EXISTS ( SELECT 1
                FROM selected_generation)))) THEN 'generation-unavailable'::text
             WHEN ((preset.kind <> 'ranked-report'::text) OR (resolved.preset_revision IS NOT NULL)) THEN 'ready'::text
             ELSE 'pending'::text
         END, 'currentPresetRevision', preset.revision, 'presetRevision',
         CASE
             WHEN (preset.kind <> 'ranked-report'::text) THEN preset.revision
             ELSE resolved.preset_revision
         END, 'definition',
         CASE
             WHEN (preset.kind <> 'ranked-report'::text) THEN preset.definition
             ELSE resolved.definition
         END, 'generation', resolved.generation, 'result', resolved.result) AS jsonb_build_object
    FROM ((( VALUES (1)) singleton(id)
      LEFT JOIN configured preset ON (true))
      LEFT JOIN resolved ON (true));
END;




create function eve_module_market.persist_read_market_widget_book_summary(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 STABLE
BEGIN ATOMIC
 SELECT summary.summary
    FROM (((eve_module_market.market_widget_book_summaries summary
      JOIN eve_module_market.market_widget_materialization_work work USING (work_id))
      JOIN eve_module_market.market_observations observation USING (observation_id))
      JOIN eve_module_market.market_profiles profile ON ((profile.profile_id = work.profile_id)))
   WHERE ((work.profile_id = ((input ->> 'profileId'::text))::uuid) AND (work.type_id = ((input ->> 'typeId'::text))::bigint) AND (observation.status = 'complete'::text) AND profile.enabled AND (observation.profile_revision = profile.revision) AND (((input ->> 'observationId'::text) IS NULL) OR (work.observation_id = ((input ->> 'observationId'::text))::uuid)) AND (EXISTS ( SELECT 1
            FROM eve_module_market.market_widget_presets preset
           WHERE ((preset.profile_id = work.profile_id) AND preset.enabled AND (preset.kind = 'order-book'::text) AND ((((preset.definition -> 'parameters'::text) ->> 'typeId'::text))::bigint = work.type_id)))))
   ORDER BY observation.published_at DESC, summary.completed_at DESC
  LIMIT 1;
END;




create function eve_module_market.persist_cleanup_market_widget_materializations(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 VOLATILE
BEGIN ATOMIC
 WITH dead AS MATERIALIZED (
          SELECT work.work_id
            FROM (((eve_module_market.market_widget_materialization_work work
              JOIN eve_module_market.market_profiles profile USING (profile_id))
              LEFT JOIN eve_module_market.market_intelligence_generations generation USING (generation_id))
              LEFT JOIN eve_module_market.market_observations observation USING (observation_id))
           WHERE (((work.kind = 'ranked-report'::text) AND ((generation.expires_at <= now()) OR ((work.completed_at IS NULL) AND ((NOT profile.enabled) OR (NOT (EXISTS ( SELECT 1
                    FROM eve_module_market.market_widget_presets preset
                   WHERE ((preset.preset_id = work.preset_id) AND preset.enabled)))))))) OR ((work.kind = 'book-summary'::text) AND ((NOT profile.enabled) OR (observation.profile_revision <> profile.revision) OR (NOT (EXISTS ( SELECT 1
                    FROM eve_module_market.market_widget_presets preset
                   WHERE ((preset.profile_id = work.profile_id) AND preset.enabled AND (preset.kind = 'order-book'::text) AND ((((preset.definition -> 'parameters'::text) ->> 'typeId'::text))::bigint = work.type_id))))))))
           ORDER BY work.first_pending_at, work.work_id
          LIMIT 10000
         ), removed AS (
          DELETE FROM eve_module_market.market_widget_materialization_work work
            USING dead
           WHERE (work.work_id = dead.work_id)
           RETURNING work.work_id
         )
  SELECT jsonb_build_object('removed', ( SELECT count(*) AS count
            FROM removed)) AS jsonb_build_object;
 SELECT eve_module_market.persist_prune_market_widget_revisions(jsonb_build_object('profileId', market_profiles.profile_id)) AS persist_prune_market_widget_revisions
    FROM eve_module_market.market_profiles;
 SELECT jsonb_build_object('cleaned', true) AS jsonb_build_object;
END;




create function eve_module_market.persist_read_market_widget_health(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 STABLE
BEGIN ATOMIC
 SELECT COALESCE(jsonb_agg(jsonb_build_object('workId', work.work_id, 'kind', work.kind, 'presetId', work.preset_id, 'presetRevision', work.preset_revision, 'generationId', work.generation_id, 'observationId', work.observation_id, 'typeId', work.type_id, 'firstPendingAt', work.first_pending_at, 'lastAttemptAt', work.last_attempt_at, 'completedAt', work.completed_at, 'nextAttemptAt', work.next_attempt_at, 'failureCount', work.failure_count, 'lastFailureClass', work.last_failure_class) ORDER BY work.first_pending_at, work.work_id), '[]'::jsonb) AS "coalesce"
    FROM ( SELECT market_widget_materialization_work.work_id,
             market_widget_materialization_work.kind,
             market_widget_materialization_work.profile_id,
             market_widget_materialization_work.preset_id,
             market_widget_materialization_work.preset_revision,
             market_widget_materialization_work.generation_id,
             market_widget_materialization_work.observation_id,
             market_widget_materialization_work.type_id,
             market_widget_materialization_work.publication_obligation,
             market_widget_materialization_work.first_pending_at,
             market_widget_materialization_work.last_attempt_at,
             market_widget_materialization_work.attempt_id,
             market_widget_materialization_work.failure_count,
             market_widget_materialization_work.last_failure_class,
             market_widget_materialization_work.next_attempt_at,
             market_widget_materialization_work.completed_at
            FROM eve_module_market.market_widget_materialization_work
           WHERE (market_widget_materialization_work.profile_id = ((input ->> 'profileId'::text))::uuid)
           ORDER BY market_widget_materialization_work.first_pending_at, market_widget_materialization_work.work_id
          LIMIT 512) work;
END;


