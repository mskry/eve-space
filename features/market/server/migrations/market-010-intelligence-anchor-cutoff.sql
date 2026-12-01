-- EVE publishes a day's market history at the daily ESI refresh (11:05 UTC). Until then the
-- latest complete trading day is two dates back, so the intelligence anchor follows that cutoff
-- instead of UTC midnight: generations derived before the refresh rank against data that exists.

create or replace view market_intelligence_profile_sources as
 SELECT profile.profile_id,
    profile.revision AS profile_revision,
    profile.region_id,
    profile.mode,
    profile.station_ids,
    profile.watched_type_ids,
    COALESCE(policy.revision, 0::bigint) AS policy_revision,
        CASE
            WHEN profile.mode = 'region'::text THEN policy.active_universe_id
            ELSE NULL::uuid
        END AS universe_id,
        CASE
            WHEN profile.mode = 'region'::text THEN universe.catalogue_revision
            ELSE NULL::jsonb
        END AS catalogue_revision,
    universe.target_count,
        CASE
            WHEN profile.mode = 'region'::text THEN universe.excluded_type_count
            ELSE NULL::integer
        END AS excluded_type_count,
        CASE
            WHEN profile.mode = 'region'::text THEN universe.excluded_group_ids
            ELSE NULL::jsonb
        END AS excluded_group_ids,
    md5(jsonb_build_object('profile', profile.revision, 'policy', COALESCE(policy.revision, 0::bigint), 'universe', policy.active_universe_id, 'watchedCatalogue', control.catalogue_revision, 'anchor', timezone('UTC'::text, now() - '11:05:00'::interval)::date - 1, 'sources', COALESCE(sources.identities, '[]'::jsonb), 'books', COALESCE(books.identities, '[]'::jsonb))::text) AS source_identity
   FROM eve_module_market.market_profiles profile
     LEFT JOIN eve_module_market.market_intelligence_controls control USING (profile_id)
     LEFT JOIN eve_module_market.market_intelligence_policies policy USING (profile_id)
     LEFT JOIN eve_module_market.market_intelligence_universes universe ON universe.universe_id = policy.active_universe_id
     LEFT JOIN LATERAL ( SELECT jsonb_agg(jsonb_build_array(target.type_id, source.validated_at, source.fresh_until, source.source_state, source.content_revision, source.last_attempt_at, source.last_failure_class, state.attempted_at, state.last_failure_class) ORDER BY target.type_id) AS identities
           FROM eve_module_market.market_history_eligible_targets target
             LEFT JOIN eve_module_market.market_history_sources source USING (region_id, type_id)
             LEFT JOIN eve_module_market.market_history_collection_state state ON state.profile_id = target.profile_id AND state.type_id = target.type_id AND state.profile_revision = profile.revision
          WHERE target.profile_id = profile.profile_id) sources ON true
     LEFT JOIN LATERAL ( SELECT jsonb_agg(jsonb_build_array(observation.observation_id, observation.latest_validated_at, observation.fresh_until) ORDER BY observation.observation_id) AS identities
           FROM eve_module_market.market_current_observations pointer
             JOIN eve_module_market.market_observations observation USING (observation_id)
          WHERE observation.profile_id = profile.profile_id AND observation.profile_revision = profile.revision AND observation.status = 'complete'::text) books ON true
  WHERE profile.enabled AND (profile.mode = 'watched-types'::text OR policy.enabled AND universe.status = 'complete'::text AND universe.profile_revision = profile.revision AND universe.policy_revision = policy.revision);

create function eve_module_market.persist_begin_market_intelligence_generation_at_cutoff(input jsonb)
 RETURNS jsonb
 LANGUAGE sql
 PARALLEL UNSAFE
 VOLATILE
BEGIN ATOMIC
 SELECT profile.profile_id
    FROM market_profiles profile
   WHERE (profile.profile_id = ((input ->> 'profileId'::text))::uuid)
  FOR SHARE OF profile;
 SELECT policy.profile_id
    FROM market_intelligence_policies policy
   WHERE (policy.profile_id = ((input ->> 'profileId'::text))::uuid)
  FOR SHARE OF policy;
 SELECT control.profile_id
    FROM market_intelligence_controls control
   WHERE (control.profile_id = ((input ->> 'profileId'::text))::uuid)
  FOR UPDATE OF control;
 UPDATE market_intelligence_controls control SET staging_generation_id = NULL::uuid
    FROM market_intelligence_generations generation
   WHERE ((control.profile_id = ((input ->> 'profileId'::text))::uuid) AND (generation.generation_id = control.staging_generation_id) AND ((generation.profile_revision <> ((input ->> 'profileRevision'::text))::bigint) OR (generation.policy_revision <> ((input ->> 'policyRevision'::text))::bigint) OR (generation.universe_id IS DISTINCT FROM ((input ->> 'universeId'::text))::uuid) OR ((generation.universe_id IS NULL) AND (generation.catalogue_revision IS DISTINCT FROM (input -> 'catalogueRevision'::text))) OR (generation.created_at <= (now() - '24:00:00'::interval))) AND (EXISTS ( SELECT 1
            FROM market_intelligence_profile_sources source
           WHERE ((source.profile_id = control.profile_id) AND (source.profile_revision = ((input ->> 'profileRevision'::text))::bigint) AND (source.policy_revision = ((input ->> 'policyRevision'::text))::bigint) AND (NOT (source.universe_id IS DISTINCT FROM ((input ->> 'universeId'::text))::uuid)) AND ((source.mode <> 'watched-types'::text) OR (control.catalogue_revision = (input -> 'catalogueRevision'::text)))))));
 DELETE FROM market_intelligence_generations generation
    USING market_intelligence_controls control
   WHERE ((generation.profile_id = ((input ->> 'profileId'::text))::uuid) AND (control.profile_id = generation.profile_id) AND (generation.status = 'staging'::text) AND (generation.generation_id IS DISTINCT FROM control.staging_generation_id));
 WITH eligible AS MATERIALIZED (
          SELECT source.profile_id,
             source.profile_revision,
             source.region_id,
             source.mode,
             source.station_ids,
             source.watched_type_ids,
             source.policy_revision,
             source.universe_id,
             source.catalogue_revision,
             source.target_count,
             source.excluded_type_count,
             source.excluded_group_ids,
             source.source_identity,
             control.dirty_revision,
             profile.updated_at,
             universe.activated_at
            FROM (((market_intelligence_profile_sources source
              JOIN market_intelligence_controls control USING (profile_id))
              JOIN market_profiles profile USING (profile_id))
              LEFT JOIN market_intelligence_universes universe ON ((universe.universe_id = source.universe_id)))
           WHERE ((source.profile_id = ((input ->> 'profileId'::text))::uuid) AND (source.profile_revision = ((input ->> 'profileRevision'::text))::bigint) AND (source.policy_revision = ((input ->> 'policyRevision'::text))::bigint) AND (NOT (source.universe_id IS DISTINCT FROM ((input ->> 'universeId'::text))::uuid)) AND (control.staging_generation_id IS NULL) AND ((control.last_started_at IS NULL) OR ((control.last_started_at + '00:05:00'::interval) <= now())) AND ((source.mode = 'region'::text) OR (((input -> 'catalogueRevision'::text) = control.catalogue_revision) AND (jsonb_array_length((input -> 'watchedTargets'::text)) <= 16))))
         ), targets AS MATERIALIZED (
          SELECT target.type_id,
             target.group_id,
             target.type_name,
             target.group_ids
            FROM (eligible
              JOIN market_intelligence_targets target ON ((target.universe_id = eligible.universe_id)))
           WHERE (eligible.mode = 'region'::text)
         UNION ALL
          SELECT target."typeId",
             target."groupId",
             target.name,
             target."groupIds"
            FROM (eligible
              CROSS JOIN jsonb_to_recordset((input -> 'watchedTargets'::text)) target("typeId" bigint, "groupId" bigint, name text, "groupIds" jsonb))
           WHERE ((eligible.mode = 'watched-types'::text) AND (eligible.watched_type_ids @> jsonb_build_array(target."typeId")))
         ), started AS (
          INSERT INTO market_intelligence_generations (generation_id, cursor_secret, profile_id, profile_revision, policy_revision, universe_id, catalogue_revision, source_identity, dirty_revision, formula_version, anchor_date, book_scope, history_scope, target_count, excluded_type_count, excluded_group_ids, status)  SELECT ((input ->> 'generationId'::text))::uuid AS uuid,
                     ((input ->> 'cursorSecret'::text))::uuid AS uuid,
                     eligible.profile_id,
                     eligible.profile_revision,
                     eligible.policy_revision,
                     eligible.universe_id,
                     COALESCE(eligible.catalogue_revision, (input -> 'catalogueRevision'::text)) AS "coalesce",
                     eligible.source_identity,
                     eligible.dirty_revision,
                     1,
                     ((timezone('UTC'::text, (now() - '11:05:00'::interval)))::date - 1),
                         CASE
                             WHEN (eligible.region_id = 19000001) THEN 'global-plex'::text
                             WHEN (jsonb_array_length(eligible.station_ids) > 0) THEN 'stations'::text
                             ELSE 'region'::text
                         END AS "case",
                         CASE
                             WHEN (eligible.region_id = 19000001) THEN 'global-plex'::text
                             ELSE 'region'::text
                         END AS "case",
                     ( SELECT count(*) AS count
                            FROM targets) AS count,
                     COALESCE(eligible.excluded_type_count, ((input ->> 'excludedTypeCount'::text))::integer) AS "coalesce",
                     COALESCE(eligible.excluded_group_ids, (input -> 'excludedGroupIds'::text)) AS "coalesce",
                     'staging'
                    FROM eligible
           RETURNING market_intelligence_generations.generation_id,
             market_intelligence_generations.profile_id,
             market_intelligence_generations.profile_revision,
             market_intelligence_generations.policy_revision,
             market_intelligence_generations.universe_id,
             market_intelligence_generations.catalogue_revision,
             market_intelligence_generations.source_identity,
             market_intelligence_generations.dirty_revision,
             market_intelligence_generations.formula_version,
             market_intelligence_generations.anchor_date,
             market_intelligence_generations.book_scope,
             market_intelligence_generations.history_scope,
             market_intelligence_generations.target_count,
             market_intelligence_generations.excluded_type_count,
             market_intelligence_generations.excluded_group_ids,
             market_intelligence_generations.status,
             market_intelligence_generations.cursor_type_id,
             market_intelligence_generations.staged_count,
             market_intelligence_generations.created_at,
             market_intelligence_generations.published_at,
             market_intelligence_generations.expires_at
         ), history AS MATERIALIZED (
          SELECT day.type_id,
             jsonb_build_array(jsonb_build_object('windowDays', 7, 'observedDays', count(*) FILTER (WHERE (day.day >= (generation.anchor_date - 6))), 'volume', (COALESCE(sum(day.volume) FILTER (WHERE (day.day >= (generation.anchor_date - 6))), (0)::numeric))::text, 'orderCount', (COALESCE(sum(day.order_count) FILTER (WHERE (day.day >= (generation.anchor_date - 6))), (0)::numeric))::text, 'estimatedValueCents', ((COALESCE(sum(((day.average * (100)::numeric) * (day.volume)::numeric)) FILTER (WHERE (day.day >= (generation.anchor_date - 6))), (0)::numeric))::numeric(80,0))::text), jsonb_build_object('windowDays', 30, 'observedDays', count(*) FILTER (WHERE (day.day >= (generation.anchor_date - 29))), 'volume', (COALESCE(sum(day.volume) FILTER (WHERE (day.day >= (generation.anchor_date - 29))), (0)::numeric))::text, 'orderCount', (COALESCE(sum(day.order_count) FILTER (WHERE (day.day >= (generation.anchor_date - 29))), (0)::numeric))::text, 'estimatedValueCents', ((COALESCE(sum(((day.average * (100)::numeric) * (day.volume)::numeric)) FILTER (WHERE (day.day >= (generation.anchor_date - 29))), (0)::numeric))::numeric(80,0))::text), jsonb_build_object('windowDays', 365, 'observedDays', count(*), 'volume', (sum(day.volume))::text, 'orderCount', (sum(day.order_count))::text, 'estimatedValueCents', ((sum(((day.average * (100)::numeric) * (day.volume)::numeric)))::numeric(80,0))::text)) AS windows,
                 CASE
                     WHEN (count(*) FILTER (WHERE (day.day = generation.anchor_date)) > 0) THEN jsonb_build_object('averageIsk', (max(day.average) FILTER (WHERE (day.day = generation.anchor_date)))::text, 'volume', (max(day.volume) FILTER (WHERE (day.day = generation.anchor_date)))::text)
                     ELSE NULL::jsonb
                 END AS anchor
            FROM (((started generation
              JOIN eligible ON (true))
              JOIN targets ON (true))
              JOIN market_daily_history day ON (((day.region_id = eligible.region_id) AND (day.type_id = targets.type_id) AND ((day.day >= (generation.anchor_date - 364)) AND (day.day <= generation.anchor_date)))))
           GROUP BY day.type_id
         ), books AS MATERIALIZED (
          SELECT observation.observation_id,
             observation.profile_id,
             observation.profile_revision,
             observation.market_key,
             observation.region_id,
             observation.type_id,
             observation.expected_pages,
             observation.status,
             observation.started_at,
             observation.observed_at,
             observation.earliest_validated_at,
             observation.latest_validated_at,
             observation.fresh_until,
             observation.published_at,
             observation.order_count
            FROM ((eligible
              JOIN market_observations observation ON (((observation.profile_id = eligible.profile_id) AND (observation.profile_revision = eligible.profile_revision) AND (observation.status = 'complete'::text))))
              JOIN market_current_observations pointer USING (observation_id))
         ), orders AS MATERIALIZED (
          SELECT market_order.type_id,
             market_order.side,
             market_order.price,
             market_order.volume_remain,
             min(market_order.price) FILTER (WHERE (market_order.side = 'sell'::text)) OVER (PARTITION BY market_order.type_id) AS best_ask,
             max(market_order.price) FILTER (WHERE (market_order.side = 'buy'::text)) OVER (PARTITION BY market_order.type_id) AS best_bid
            FROM ((books
              JOIN market_observation_orders market_order USING (observation_id))
              JOIN eligible ON (true))
           WHERE (((books.type_id IS NULL) OR (market_order.type_id = books.type_id)) AND (market_order.volume_remain > 0) AND ((market_order.issued_at + ((market_order.duration_days)::double precision * '1 day'::interval)) > now()) AND ((jsonb_array_length(eligible.station_ids) = 0) OR (eligible.station_ids @> jsonb_build_array(market_order.location_id))))
         ), depth AS MATERIALIZED (
          SELECT orders.type_id,
             max(orders.best_ask) AS best_ask,
             max(orders.best_bid) AS best_bid,
             (COALESCE(sum(orders.volume_remain) FILTER (WHERE (orders.side = 'sell'::text)), (0)::numeric))::text AS sell_depth,
             (COALESCE(sum(orders.volume_remain) FILTER (WHERE ((orders.side = 'sell'::text) AND (orders.price <= (orders.best_ask * 1.05)))), (0)::numeric))::text AS sell_depth_5,
             (COALESCE(sum(orders.volume_remain) FILTER (WHERE ((orders.side = 'sell'::text) AND (orders.price <= (orders.best_ask * 1.10)))), (0)::numeric))::text AS sell_depth_10
            FROM orders
           GROUP BY orders.type_id
         ), exclusions AS (
          INSERT INTO market_intelligence_generation_exclusions (generation_id, type_id)  SELECT generation.generation_id,
                     excluded.type_id
                    FROM ((started generation
                      JOIN eligible ON (true))
                      JOIN market_intelligence_excluded_targets excluded ON ((excluded.universe_id = eligible.universe_id)))
                   WHERE (eligible.mode = 'region'::text)
                 UNION ALL
                  SELECT generation.generation_id,
                     (type.value)::bigint AS value
                    FROM ((started generation
                      JOIN eligible ON (true))
                      CROSS JOIN jsonb_array_elements_text((input -> 'ignoredTypeIds'::text)) type(value))
                   WHERE ((eligible.mode = 'watched-types'::text) AND (eligible.watched_type_ids @> jsonb_build_array((type.value)::bigint)))
           RETURNING market_intelligence_generation_exclusions.type_id
         ), frozen AS (
          INSERT INTO market_intelligence_inputs (generation_id, type_id, effective_due_at, input_row)  SELECT generation.generation_id,
                     target.type_id,
                     GREATEST(COALESCE(source.fresh_until, eligible.activated_at, eligible.updated_at), state.next_due_at) AS "greatest",
                     jsonb_build_object('typeId', target.type_id, 'groupId', target.group_id, 'name', target.type_name, 'groupIds', target.group_ids, 'historySource', jsonb_build_object('state', COALESCE(source.source_state, 'uncollected'::text), 'validatedAt', source.validated_at, 'freshUntil', source.fresh_until, 'contentRevision', (COALESCE(source.content_revision, (0)::bigint))::text, 'lastAttemptAt', GREATEST(source.last_attempt_at, state.attempted_at), 'lastFailureClass',
                         CASE
                             WHEN (state.attempted_at > COALESCE(source.last_attempt_at, '1970-01-01 00:00:00+00'::timestamp with time zone)) THEN state.last_failure_class
                             ELSE source.last_failure_class
                         END), 'bookSource',
                         CASE
                             WHEN (book.observation_id IS NULL) THEN NULL::jsonb
                             ELSE jsonb_build_object('observationId', book.observation_id, 'observedAt', book.observed_at, 'validatedAt', book.latest_validated_at, 'freshUntil', book.fresh_until)
                         END, 'metricsInput', jsonb_build_object('sourceState', COALESCE(source.source_state, 'uncollected'::text), 'windows', COALESCE(history.windows, '[{"volume": "0", "orderCount": "0", "windowDays": 7, "observedDays": 0, "estimatedValueCents": "0"}, {"volume": "0", "orderCount": "0", "windowDays": 30, "observedDays": 0, "estimatedValueCents": "0"}, {"volume": "0", "orderCount": "0", "windowDays": 365, "observedDays": 0, "estimatedValueCents": "0"}]'::jsonb), 'anchor', history.anchor, 'book',
                         CASE
                             WHEN (book.observation_id IS NULL) THEN NULL::jsonb
                             ELSE jsonb_build_object('bestBidIsk', (depth.best_bid)::text, 'bestAskIsk', (depth.best_ask)::text, 'sellDepth', COALESCE(depth.sell_depth, '0'::text), 'sellDepth5Percent',
                             CASE
                                 WHEN (depth.best_ask IS NULL) THEN NULL::text
                                 ELSE depth.sell_depth_5
                             END, 'sellDepth10Percent',
                             CASE
                                 WHEN (depth.best_ask IS NULL) THEN NULL::text
                                 ELSE depth.sell_depth_10
                             END)
                         END)) AS jsonb_build_object
                    FROM (((((((started generation
                      JOIN eligible ON (true))
                      JOIN targets target ON (true))
                      LEFT JOIN history ON ((history.type_id = target.type_id)))
                      LEFT JOIN depth ON ((depth.type_id = target.type_id)))
                      LEFT JOIN books book ON (((book.type_id IS NULL) OR (book.type_id = target.type_id))))
                      LEFT JOIN market_history_sources source ON (((source.region_id = eligible.region_id) AND (source.type_id = target.type_id))))
                      LEFT JOIN market_history_collection_state state ON (((state.profile_id = eligible.profile_id) AND (state.profile_revision = eligible.profile_revision) AND (state.type_id = target.type_id))))
           RETURNING market_intelligence_inputs.type_id
         ), advanced AS (
          UPDATE market_intelligence_controls control SET staging_generation_id = generation.generation_id, last_started_at = generation.created_at
            FROM started generation
           WHERE ((control.profile_id = generation.profile_id) AND (( SELECT count(*) AS count
                    FROM frozen) = generation.target_count))
           RETURNING generation.generation_id
         )
  SELECT jsonb_build_object('outcome',
         CASE
             WHEN (EXISTS ( SELECT 1
                FROM advanced)) THEN 'started'::text
             ELSE 'deferred'::text
         END) AS jsonb_build_object;
END;
