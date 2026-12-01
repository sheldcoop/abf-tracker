# IT Requirements for Power Apps Code App Readiness

This document lists what must be requested from IT/security/admin teams to move
from local development to organization-backed operation.

## 1) Power Apps environment access

### Mandatory now

- Access to the target Power Platform environment
- Environment visibility in `make.powerapps.com`
- Permission to initialize and push a Power Apps Code App to that environment

### Needed later

- Production environment access (if currently only dev/test is available)

## 2) Power Apps Code Apps permissions

### Mandatory now

- Maker-level permissions in the target environment
- Permission to create/update code apps in the environment
- Permission to use approved connectors in that environment

### Needed later

- Separate deployment permissions for UAT/production environments

## 3) SharePoint site and list permissions (initial backend)

### Mandatory now

- Read/write permissions to the target SharePoint site
- Permission to read/write designated list(s) used by the app
- Permission to create list items and update list item revisions

### Needed later

- Permission to create lists/columns if schema automation is planned
- Operational permissions for backup/retention automation

## 4) Microsoft Entra ID app registration / approval

### Mandatory now (if using Entra sign-in and Graph in this app)

- Approved Entra ID app registration (single-tenant preferred)
- Redirect URI approval for local and deployed app URLs
- Permission to use delegated sign-in flow for user identity

### Needed later

- Conditional access and production redirect URI hardening

## 5) Microsoft Graph delegated permissions

### Mandatory now (minimum for people search)

- `User.Read` (signed-in user profile)
- `User.ReadBasic.All` (basic directory profile lookup)

> Depending on tenant policy, IT may require admin consent for
> `User.ReadBasic.All`.

### Needed later (optional/extensible scenarios)

- Additional Graph scopes for richer profile/organization features only if
  justified and approved

## 6) Permissions to search organizational users

### Mandatory now

- Directory search enabled for delegated app context
- Tenant policy allowing user lookup by name/email
- DLP policy allowing approved people source connector/API in this environment

### Needed later

- Expanded search attributes (department/title/location), if needed

## 7) Teams and email notification permissions

### Mandatory now

- None for local development (notifications are intentionally disabled)

### Needed later

- Approval to use Teams and/or Outlook connectors in Power Platform
- Permission to run Power Automate flows for task reminders/events
- DLP policy placement allowing data movement between approved services

## 8) Deployment and security approvals

### Mandatory now

- Approval of package dependencies and build path
- Confirmation that Webpack build path is acceptable in current endpoint policy
- Source control and branch protection policy confirmation

### Needed later

- UAT sign-off process and release gate ownership
- Production change management approval
- Security review for Entra ID + Graph + SharePoint integration design

## 9) Mandatory now vs later summary

## Mandatory now (to move beyond local-only)

1. Power Apps environment maker access
2. SharePoint site/list read-write access
3. Connector and DLP approvals for SharePoint
4. If enabling org people search now: Entra app + Graph delegated permissions

## Needed later (before wider rollout)

1. Teams/email/Power Automate notification approvals
2. Production environment deployment permissions
3. Formal security and release approvals for production

