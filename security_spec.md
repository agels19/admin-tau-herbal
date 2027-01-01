# Security Spec — NiagaSync Firestore Rules (Payload-First TDD)

## 1. Data Invariants
1. Every document in `workspaces/{workspaceId}` and all subcollections (`products`, `orders`, `stockMovements`, `expenses`, `integrationLogs`, `members`) belongs strictly to a single verified `ownerId` (or bootstrapped app admin `tautekno.idn@gmail.com` with `email_verified == true`).
2. Document IDs must match `^[a-zA-Z0-9_\-]+$` with length `1..128`.
3. `orders` and `stockMovements` cannot reference a non-existent `productId` inside the same workspace.
4. Immutable ownership fields (`workspaceId`, `ownerId`, `createdAt`) cannot be modified on `update`.
5. Server timestamps (`request.time`) are required on `createdAt` (create) and `updatedAt` (create & update).
6. Terminal order statuses (`cancelled`, `returned`) are locked against non-admin mutations once reached.
7. Stock quantities (`stock`, `minStock`, `stockBefore`, `stockAfter`) must be integers `>= 0`.
8. Financial values (`unitPrice`, `unitCost`, `grossAmount`, `platformFee`, `affiliateFee`, `voucherDiscount`, `shippingSubsidy`, `amount`) must be numbers `>= 0`.
9. No shadow/extra fields are allowed on any entity (`keys().hasAll(...) && keys().hasOnly(...)`).
10. Every `allow list` rule evaluates `resource.data.ownerId == request.auth.uid || isAdmin()` so no client query can scrape another user's workspace.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Identity Spoofing on Workspace Create**: `{ "ownerId": "victim_uid", "name": "Fake", ... }`
2. **Unverified Admin Email Spoof**: Request with `token.email = "tautekno.idn@gmail.com"` and `email_verified = false`.
3. **Shadow Field Injection on Product**: Valid product + `{ "isVerified": true }`.
4. **Negative Stock Poisoning**: `{ ..., "stock": -5 }`.
5. **ID Poisoning**: Document path `/workspaces/ws1/products/bad$$id!`.
6. **Orphan Order Create**: Order referencing `productId: "non_existent_sku"`.
7. **Owner Mutation on Update**: Changing `ownerId` on an existing product doc.
8. **Fake Client Timestamp**: `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
9. **Terminal Order Tampering**: Updating an order whose existing `status` is `"cancelled"` back to `"completed"` as a non-admin.
10. **Cross-Tenant List Scraping**: Querying `/workspaces/victim_ws/orders` as a different authenticated user.
11. **Oversized String DoS**: Product `name` with length > 120 chars.
12. **Self-Assigned Admin Role**: Writing `/admins/{attacker_uid}` as a standard user.
