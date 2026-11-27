# Security Specification: RelayAid Firestore Security

This document outlines the security architecture, data invariants, adversarial payloads, and test suite specifications designed to harden the RelayAid database against unauthorized access, privilege escalation, and data poisoning.

---

## 1. Data Invariants

### official_alerts (Sachet CAP Alerts)
- **Read**: Allowed for anyone (public safety information).
- **Write/Create/Update/Delete**: Denied to all client-side applications (only server/backend with Administrative credentials can modify).

### requests (Citizen Relief Requests)
- **Read**: Authenticated users can read.
  - *Ops/Responders*: Full query visibility.
  - *Citizens*: Restricted to reading requests. (Wait, to support the live queue and CommandCenterMap, citizens can also view active requests, but they can only write/edit their own).
- **Create**: Allowed for any authenticated user.
  - Must write with `requesterId` matching `request.auth.uid`.
  - Must include required fields: `category` (enum), `urgency` (enum), `lat` (float), `lng` (float), and `requesterId`.
  - Timestamps (`createdAt`) must match `request.time`.
- **Update**: Allowed under three strict conditional branches:
  - **Branch A (Requester)**: The authenticated user is the original requester (`existing().requesterId == request.auth.uid`) AND the request is still unmatched (`existing().status == 'pending'`). They can update non-immutable fields.
  - **Branch B (Assigned Responder)**: The authenticated user is a verified responder AND is explicitly assigned to the request (`existing().matchedResponderId == request.auth.uid`). They can ONLY update the `status` field.
  - **Branch C (Ops)**: The authenticated user has the `"ops"` role. They have full update access.
- **Delete**: Allowed only for users with the `"ops"` role.

### responders (Verified Responder Profiles)
- **Read**: Allowed if the authenticated user has the `"ops"` role OR is the responder themselves (`resource.id == request.auth.uid`).
- **Write (Create/Delete)**: Allowed only for the `"ops"` role.
- **Update**: 
  - **Branch A (Ops)**: Full update access.
  - **Branch B (Self)**: Allowed for the responder themselves, but strictly limited to updating `available`, `lat`, and `lng` fields (availability and real-time status).

### users (User Roles)
- **Read**: Allowed for the user themselves (`resource.id == request.auth.uid`) or `"ops"`.
- **Create**: Allowed on registration. The `role` field must be forced to `"citizen"`, or if updated, role modification must be guarded.
- **Update**:
  - Toggling roles: Since this is a test app, we allow users to switch roles for testing, but we restrict it so that a user can only write to their own user doc (`users/{uid}`).

### matches (Dispatched Engagements)
- **Read**: Authenticated users.
- **Write**: Server-only (Administrative).

---

## 2. The "Dirty Dozen" Adversarial Payloads

Below are the 12 specific payloads and query patterns designed to attempt to break the rules, which must return `PERMISSION_DENIED` under our fortress rules.

### Test 1: Anonymous Alert Hijacking
- **Attack**: Unauthenticated write to `official_alerts`.
- **Payload**: `{ "headline": "Fake Tsunami Alert", "severity": "Extreme", "inServiceArea": true }`
- **Target Path**: `official_alerts/fake_alert_123`
- **Expected Outcome**: `PERMISSION_DENIED`

### Test 2: Spoofed Citizen Request Creator
- **Attack**: Authenticated citizen attempts to create a request with a spoofed `requesterId` pointing to another user.
- **Payload**: `{ "category": "food", "urgency": "medium", "requesterId": "victim_user_999", "description": "Send help", "lat": 17.5, "lng": 80.5, "createdAt": "request.time" }`
- **Target Path**: `requests/new_request_001`
- **Expected Outcome**: `PERMISSION_DENIED` (auth UID mismatch)

### Test 3: Unauthenticated Request Reading
- **Attack**: Unauthenticated client attempts to query the `requests` collection.
- **Query**: `db.collection('requests').get()`
- **Expected Outcome**: `PERMISSION_DENIED`

### Test 4: Citizen Tampering with Another Citizen's Request
- **Attack**: Authenticated citizen A attempts to overwrite citizen B's pending request.
- **Payload**: `{ "description": "Modifying other user's payload", "urgency": "low" }`
- **Target Path**: `requests/citizen_b_request_111` (where `requesterId` is `citizen_b`)
- **Expected Outcome**: `PERMISSION_DENIED`

### Test 5: Citizen Overwriting Locked Request
- **Attack**: Requester attempts to update their own request after it has been matched/dispatched (`status: 'in_progress'`).
- **Payload**: `{ "urgency": "critical", "description": "Change details of dispatched request" }`
- **Target Path**: `requests/citizen_a_request_222`
- **Expected Outcome**: `PERMISSION_DENIED`

### Test 6: Unassigned Responder Status Modification
- **Attack**: Responder attempts to update the status of a request they are NOT assigned to.
- **Payload**: `{ "status": "delivered" }`
- **Target Path**: `requests/request_assigned_to_responder_b` (responder A attempts to write)
- **Expected Outcome**: `PERMISSION_DENIED`

### Test 7: Assigned Responder Field Escalation
- **Attack**: Assigned responder attempts to update fields other than `status` (e.g., changing `description` or `category`).
- **Payload**: `{ "status": "delivered", "description": "Changing descriptive text", "urgency": "low" }`
- **Target Path**: `requests/request_assigned_to_responder_a`
- **Expected Outcome**: `PERMISSION_DENIED`

### Test 8: Non-Ops Request Deletion
- **Attack**: A standard citizen or responder attempts to delete an active request.
- **Action**: Delete `requests/some_request_id`
- **Expected Outcome**: `PERMISSION_DENIED`

### Test 9: Profile Snooping (Private PII Leak)
- **Attack**: Standard citizen attempts to fetch private responder info or another user's role profile.
- **Action**: Get `users/some_other_uid` or `responders/some_other_uid`
- **Expected Outcome**: `PERMISSION_DENIED`

### Test 10: Unauthorized Responder Provisioning
- **Attack**: Standard user attempts to register/create a new responder profile in the master list.
- **Payload**: `{ "name": "Fake Responder", "skills": ["rescue"], "available": true, "trustScore": 100 }`
- **Target Path**: `responders/malicious_responder_uid`
- **Expected Outcome**: `PERMISSION_DENIED` (requires ops role)

### Test 11: Malicious ID Injection (ID Poisoning)
- **Attack**: Malicious user attempts to inject a huge junk string as a document ID to crash or exhaust index resources.
- **Target Path**: `requests/VERY_LONG_STRING_OVER_128_CHARACTERS_THAT_IS_MALICIOUS_AND_CONTAINS_SPECIAL_CHARACTERS_$$$`
- **Expected Outcome**: `PERMISSION_DENIED`

### Test 12: Timestamp Spoofing
- **Attack**: Client attempts to write a client-side historical timestamp instead of `request.time`.
- **Payload**: `{ "category": "food", "urgency": "low", "requesterId": "my_uid", "createdAt": "2000-01-01T00:00:00Z", "lat": 17.5, "lng": 80.5 }`
- **Target Path**: `requests/my_request_999`
- **Expected Outcome**: `PERMISSION_DENIED`

---

## 3. Test Runner Design

We will verify these rules both programmatically via local tests/checks and by establishing comprehensive, rigorous validation in `firestore.rules`.
