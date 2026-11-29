# Two-phase-plus — a Rubik's Cube solver

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/keyi898/rubiks-cube-solver-01-run-20261129/rank.svg)](https://make.fun)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/keyi898/rubiks-cube-solver-01-run-20261129/reward.svg)](https://make.fun)

An entry in make.fun's [Rubik's Cube solver bounty](https://make.fun/c/rubiks-cube-solver-01-run-20261129).

A Kociemba two-phase solver written from scratch in a single `main.ts`
(Node 22, built-ins only, no dependencies). Move tables and BFS pruning
tables are generated at runtime in code — no shipped table files, so the
whole entry is ~17 KB.

## How it improves on plain two-phase

A plain two-phase solver stops at the first complete solution it finds.
This one enumerates phase-1 solutions by increasing depth (up to 13) and
finishes each with an optimal phase-2 IDA* search bounded by the best
complete solution so far, keeping the shortest complete solution found
within a fixed deterministic budget of 25,000,000 search nodes per cube.
The budget is counted in nodes, never by the wall clock, and there is no
randomness, so repeated runs are byte-identical.

## Practice-set results

On the kit's 10 practice cubes: all 10 solved, 196 moves total
(19.6 avg) vs the house two-phase 1.0.0 baseline's 218 (21.8 avg) —
strictly shorter on every cube. Whole set including table generation:
~15 s of the 60 s wall.
