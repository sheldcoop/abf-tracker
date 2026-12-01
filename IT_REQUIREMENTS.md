# ABF Tracker – IT Requirements for SharePoint + Power Apps Path

This project currently runs locally from `index.html` with JSON file storage.
The items below are needed to move safely to a SharePoint-backed Power Apps Code App route.

## Mandatory now (to implement SharePoint backend)

1. **Power Apps environment access**
   - Access to the target environment where the Code App will run.
   - Permission to add/configure SharePoint data sources for the app.

2. **SharePoint site access**
   - Site URL (current candidate): `https://ats.sharepoint.com/sites/ABF-Tracker`
   - Permission to:
     - Read lists/items
     - Create and update items
     - Create lists and columns (or IT-managed provisioning equivalent)

3. **Security/approval**
   - Approval to store ABF operational data in SharePoint Lists.
   - Retention and audit policy confirmation for list data.

4. **Connectivity test support**
   - Authenticated tenant context for testing from developer environment
     (or confirmation that checks must be executed by user/IT and shared back).

## Needed later (future enhancements)

1. **Microsoft Entra ID integration**
   - Approval for delegated sign-in flow for admin hardening.
   - Decision on admin authorization model (group-based recommended).

2. **Microsoft Graph people lookup (optional future)**
   - Delegated permissions to read user profile basics for people assignment UX.
   - Minimum required scope only (principle of least privilege).

3. **Teams / Email notifications**
   - Approved notification channel:
     - Power Automate flows, or
     - Graph/Teams API-backed implementation.
   - Governance for who can receive alerts and what content can be sent.

## Not required now

- Dataverse tables (not used in current ABF migration path).
- Client secrets in frontend code (must never be embedded).

## Current status

- App-side boundaries are prepared (`config`, `admin-auth`, `sharepoint-repository`, `notifications`).
- Live SharePoint list CRUD is intentionally not enabled until permissions and access are approved/verified.
