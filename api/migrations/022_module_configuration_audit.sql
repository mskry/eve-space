-- Extend the append-only core audit vocabulary for host-owned named module writes.
ALTER TABLE organization_audit_events DROP CONSTRAINT organization_audit_events_type_check;
ALTER TABLE organization_audit_events ADD CONSTRAINT organization_audit_events_type_check
  CHECK (event_type IN (
    'organization.changed',
    'registration-policy.changed',
    'role.granted',
    'role.revoked',
    'exception.approved',
    'exception.expired',
    'exception.revoked',
    'compliance.transitioned',
    'entitlement.granted',
    'entitlement.revoked',
    'corporation-source.registered',
    'corporation-source.replaced',
    'corporation-source.revoked',
    'authority-source.observed',
    'authority-source.invalidated',
    'group.assigned',
    'group.revoked',
    'group.refreshed',
    'group-rule.created',
    'group-rule.updated',
    'group-rule.disabled',
    'member.blocked',
    'member.unblocked',
    'permission-bundle.created',
    'permission-bundle.updated',
    'sensitive-access.decided',
    'module.configuration.changed'
  ));
ALTER TABLE organization_audit_events DROP CONSTRAINT organization_audit_events_subject_type_check;
ALTER TABLE organization_audit_events ADD CONSTRAINT organization_audit_events_subject_type_check
  CHECK (subject_type IN (
    'deployment',
    'user',
    'character',
    'role_grant',
    'authority_source',
    'exception',
    'compliance',
    'corporation_source',
    'managed_corporation',
    'group',
    'permission_bundle',
    'external_service',
    'module_configuration'
  ));
ALTER TABLE organization_audit_events ADD CONSTRAINT organization_audit_events_module_configuration_check
  CHECK ((event_type = 'module.configuration.changed') = (subject_type = 'module_configuration')
    AND (event_type <> 'module.configuration.changed' OR (actor_type = 'user' AND actor_id IS NOT NULL)));
