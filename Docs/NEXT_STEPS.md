# Next Steps

## Immediate (Phase 6: AI Tuning and Match Realism — In Progress)
1. Observe full matches and identify remaining AI behavior issues (bunching, passivity, unrealistic passing)
2. Tune Team AI: pressing triggers, pass selection weights, positioning offsets
3. Calibrate GK dive reach against targeted shooting scenarios
4. Tune foul probability parameters to match realistic foul rates per match
5. Collect match statistics (goals, possession, pass completion, fouls, offsides) to benchmark realism

## Short Term (Phase 7: Set Pieces and Rules)
6. Implement throw-in set piece routine (detection exists, need restart execution)
7. Implement corner kick set piece routine (detection exists, need restart execution)
8. Implement goal kick set piece routine (detection exists, need restart execution)
9. Add defensive wall for free kicks
10. Yellow/red card system (foul detection exists, need card consequences)
11. Basic referee logic refinement (advantage play, second yellow tracking)

## Medium Term (Phase 8: Tactical Depth)
12. Add more formations (4-3-3, 3-5-2, 4-2-3-1)
13. Formation switching during match
14. Substitution system
15. More sophisticated AI: high press vs low block, positional play patterns
16. Improved GK: cross claims, distribution, sweeper-keeper behavior

## Longer Term (Phase 9-10: Polish and Playability)
17. User input: control one player with keyboard/gamepad
18. Replay/capture system
19. Sound effects
20. Improved visual rendering (player sprites or shapes, pitch markings detail)
21. Match commentary / event log
22. Realism gap comparison recordings
23. Performance optimization if needed

## Completed (from previous next steps)
- [x] Get build working (TypeScript + esbuild)
- [x] Create Ball Lab with test scenarios and parameter sliders
- [x] Run bounce/rolling/curve validation via unit tests
- [x] Tune ball physics values (rolling friction, restitution, Magnus)
- [x] Add player-player collision system
- [x] Player movement testing and Idle-to-Sprint bug fix
- [x] 36 unit tests all passing (now 52)
- [x] Offside detection with free kick award
- [x] Free kick set piece execution (direct shot or pass)
- [x] Foul probability on standing and sliding tackles
- [x] Goal net interaction physics
- [x] Counter-attack detection wired into Team AI
- [x] Coordinated defensive line (CBs/FBs) and midfield line (CMs/DMs)
- [x] Exclusive marking system (no duplicate assignments)
- [x] 4 shot types (power/driven, finesse, chip, knuckle)
- [x] Ball height awareness in contact system
- [x] Sliding tackle velocity-based movement (no teleporting)
- [x] Quadratic pass power scaling
- [x] Debug renderer: tackles, fouls, corners, throw-ins, goal kicks, offsides, goal scorer list
- [x] contact-system.test.ts (8 tests) and actions.test.ts (8 tests) added
