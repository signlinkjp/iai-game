# IAI!! 3D character/weapon refresh — experimental branch

Base: 1b682e356380c044663a3d40a6049f2a691fef25. This is NOT release-ready. Existing main and feat/iai-3d-v1 are not changed.

Implemented in source: ninja dynamic right-shoulder/back scabbard mount (no waist prop), short independent sword, straight extraction before rotation, independent free hand, new leaf fan and folding fan meshes and weapon-specific pose path. Existing game's timing/scoring is not changed.

The current screenshot has Hannya/Tengu which do not exist in the fetched branch. Do not overwrite the newer local project with this branch. Merge selectively after identifying its exact base.

Blocked: the current ninja GLB has one Draco-compressed skinned mesh/one material. Its original baked back equipment must be inspected and separated/removed before claiming no duplicate sword. Neither native model visual inspection nor browser test was performed here. The back placement/IK and transitions must be validated on BOTH seats and all match modes, including post-cut recovery. The back/fan paths deliberately skip the old hip-sheathing clip; full dedicated recovery is pending. Test new fan effects and hand contact; generic hit effect currently used.

NEW_CAST lists the five target character assets; none of the new high-quality rigged models are supplied. Hannya, Tengu, Shogun, Jester, Lord remain unavailable as new designs. Do not use old or borrowed models as proof of completion. Tengu: large leaf only, no sword/scabbard. Jester: folding fan only, no sword/scabbard. Hannya: white mask/black red Japanese outfit; Shogun: broad armor and kabuto; Lord: lean mustached chonmage, formal robes. All images are visual references, not GLB files.

Tests added: node --test tests/weapon-modes.test.mjs. Existing npm test and real rendering not run. Before release: separate baked weapons, real skin rigs and fingers, cloth/collision, actual new GLBs, UI/locale/voice assets for roster, right/left hands, exact cut timing, four-player performance, Safari/iPhone, no actions/build/upload until explicitly approved.

Follow-up static verification: JS bodies parsed successfully after stripping ESM imports/exports (not a complete module load). Updated old hip-specific regression expectations to exclude ninja and included weapon tests in npm test. Full runtime tests still pending.
