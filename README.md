# Rota

Offline-first workforce scheduling for small businesses that keeps working without internet and never silently confirms conflicting shifts.

## Problem

Small businesses struggle with scheduling, shift swaps, availability, unfair allocation and unreliable connectivity. Ordinary offline synchronization can create conflicting assignments when several people edit at the same time.

## Target Audience

Cafes, restaurants, campus organizations, small and multi-location businesses, and the part-time workers they employ.

## Proposed Solution

A mobile scheduling app that records changes as local operations while offline and syncs them idempotently when the device reconnects. Shift confirmations that must be globally exclusive go through the server as the authority, and a constraint optimizer produces fair schedules.

## Core Technical Contribution

A constraint-preserving local-first synchronization engine built from an append-only operation log, causal tracking, merge-safe operations and server-authoritative exclusive confirmations. It is paired with fairness-aware constraint optimization.

## Planned Technology

- **Required core:** JavaScript/TypeScript, React Native (Expo), SQLite on device, Node.js with PostgreSQL as the canonical store, Python with OR-Tools for optimization, simulated offline clients for testing.
- **Optional extensions:** online mobile builds and simulator checks where available.

Native offline behavior will be tested on real platforms before any claim is made about it.

## Research Direction

Constraint-preserving offline collaboration for workforce scheduling. Planned baselines are last-write-wins sync, generic CRDT approaches, server-only coordination, greedy scheduling and conventional constraint optimization. A human scheduling study is optional and subject to consent rules.

## Development Status

**Planning.** No implementation exists yet.

## Roadmap

1. Operation-log sync engine with randomized offline-history tests.
2. Server-authoritative confirmation and the canonical schedule.
3. Constraint optimizer.
4. React Native app.
5. Evaluation and report.

## Portfolio

[sahilregonda.com/rota](https://sahilregonda.com/rota) (planned; this page does not exist yet).
