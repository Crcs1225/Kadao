# 0004. Domain rules in a pure `packages/core`

Date: 2026-11-28 · Status: Accepted

## Context
Fares, fees, rotation and verification rules come from TODA and LGU agreements and will change. They must behave identically on phone, web and server.

## Decision
`packages/core` holds all domain rules as pure, synchronous TypeScript functions over plain data. No network, database, React, `Date.now()` or randomness inside; callers pass time and IDs in.

## Consequences
- Rules are unit-tested quickly and exhaustively.
- The server imports the same functions to recompute quotes and advance queues.
- Anything with I/O (persistence, notifications) lives in apps or `packages/backend`.
