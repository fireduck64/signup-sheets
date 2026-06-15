# Security Specification: Signup Sheets

This document outlines the data invariants, secure rules logic, and potential threat payloads designed to test the access control system.

## Data Invariants

1. **Sheet Existence & Ownership**:
   - A sheet can only be created by an authenticated user.
   - The owner is unchangeable once set.
   - Sheet IDs are randomly assigned, unguessable strings.
   - Only the sheet's owner can modify its title, description, or archive state.

2. **Temporal Integrity (Timestamps)**:
   - All creation timestamps (`createdAt`) must equal the server time `request.time` on creation.
   - All update timestamps (`updatedAt`) must equal `request.time` on updates.

3. **Archival Restriction Lockout**:
   - When a sheet is archived, no changes (create, update, delete) may be made to its subcollection assets: activities or signups.
   - The owner is allowed to unarchive the parent sheet.

4. **Activity Ownership & Bounds**:
   - Activities can only be created, updated, or deleted by the parent sheet's owner.
   - `slotsCount` must be an integer between 1 and 100.

5. **Relational Integrity for Signups**:
   - A signup must reference an existing active activity in the parent sheet.
   - Users must be authenticated to sign up (unless signed up manually by the sheet owner).
   - Non-owners can only claim a slot in their own name (`userId == request.auth.uid`). They can only update or release slots that they themselves claimed.
   - Owners can manually sign up anyone for any slot (override `userId` and `userName`), edit any signup note, or release any slot.

6. **Visited Sheets Isolation**:
   - Visited sheets are user-specific registries. Users can only list or modify their own visited sheet index (`userId == request.auth.uid`).

---

## The "Dirty Dozen" Threat Payloads

Below are twelve malicious payloads/scenarios designed to bypass the rules. Standard operations must reject these.

1. **Anonymous Sheet Creation**:
   - *Attack*: Create a sheet document with a spoofed or empty authorization context.
   - *Expected Outcome*: `PERMISSION_DENIED`.

2. **Foreign Sheet Hijacking**:
   - *Attack*: Update a sheet where `existing().ownerId != request.auth.uid` (changing the title).
   - *Expected Outcome*: `PERMISSION_DENIED`.

3. **Immutable Field Poisoning (ownerId)**:
   - *Attack*: Update a sheet and alter the `ownerId` to transfer ownership.
   - *Expected Outcome*: `PERMISSION_DENIED`.

4. **Invalid Slots Range**:
   - *Attack*: Create an activity with `slotsCount = 0` or `slotsCount = 1000`.
   - *Expected Outcome*: `PERMISSION_DENIED`.

5. **Unauthorized Activity Alteration**:
   - *Attack*: A non-owner user attempts to create or delete an activity on someone else's sheet.
   - *Expected Outcome*: `PERMISSION_DENIED`.

6. **Archived Activity Addition**:
   - *Attack*: Add an activity to a sheet where `sheet.archived == true`.
   - *Expected Outcome*: `PERMISSION_DENIED`.

7. **Identity Theft - Spoofed Signup**:
   - *Attack*: User A attempts to sign up for a slot using User B's `userId` and `userName`.
   - *Expected Outcome*: `PERMISSION_DENIED`.

8. **Slot Cleanup Hijack**:
   - *Attack*: User B deletes User A's active signup reservation.
   - *Expected Outcome*: `PERMISSION_DENIED`.

9. **Archived Slot Signup**:
   - *Attack*: Add a signup to an activity on a sheet where `sheet.archived == true`.
   - *Expected Outcome*: `PERMISSION_DENIED`.

10. **Ghost Visited Sheet Modification**:
    - *Attack*: Create a visitedSheet entry in User B's subcollection using User A's credentials.
    - *Expected Outcome*: `PERMISSION_DENIED`.

11. **Shadow Fields Attack**:
    - *Attack*: Add a sheet with a spurious field `isAdminApproved: true` injecting extra unauthorized data keys.
    - *Expected Outcome*: `PERMISSION_DENIED` thanks to strict size and key validations.

12. **Future Timestamp Spoofing**:
    - *Attack*: Create a sheet with `createdAt` explicitly set to a future date instead of `request.time`.
    - *Expected Outcome*: `PERMISSION_DENIED`.
