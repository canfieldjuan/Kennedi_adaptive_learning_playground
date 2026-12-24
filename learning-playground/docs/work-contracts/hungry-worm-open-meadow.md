# Hungry Worm Open Meadow

Revision 1 · [Blueprint revision 2](../hungry-worm-blueprint.md#playtest-follow-ups)

## Before Code

### Root Cause

Full Meadow bounds player and rival geometry to the authored art rectangle. The camera follows that same rectangle and its zoom stops changing at the last tier. Reaching Giant and growing further can crowd the viewport and send the player into a wall.

### Correct Fix Must Touch

- Use absolute meadow coordinates for motion, camera, food, and collisions. The starting area is the existing Full Meadow; seed neighboring areas deterministically and load any that surround the visible region and the longest nearby rival. On exit, retain food locations and rival identity and growth for the run. Only loaded areas resolve pickups and collisions. Preserve earned growth, steering and encounters across the former seams in all directions.
- Replenish only in loaded areas and outside the actual camera view, including outside the starting area. Read the starter trail and food/contact rules from Full Meadow. The active simulation is limited to visible areas and those with rivals that can reach into view; dormant areas keep their depleted resources and rival growth. A returning rival resumes its patrol at the current meadow time.
- Draw the original art as a continuous meadow with mirrored shared edges. The camera follows Pip without world clamps and gently continues zooming with growth beyond Giant. Keep a readable head at the smallest supported scale and keep the zoom independent of steering and contact.
- Prove failure before changing motion. Verify all four former edges, negative coordinates, neighboring resources, identity and growth across revisits, offscreen replenishment, a continuously framed Giant, and a real tablet-sized touch run into new meadow with retained growth.

### Must Not Change

Bite and growth rules, pause, controls and speed, opponent pursuit, boss countdowns, progress storage, application routes, production configuration and merge authority. Preserve the Full Meadow gameplay.

### Assumptions and verification

Sleep distant chunks to keep per-frame work proportional to the view. Keep their state for the duration of the run. At higher growth, ease toward a zoom floor that leaves the head large enough to see on a phone. An unlimited zoom-out would make Pip too small to steer. No world edge interrupts exploration.

## Cold Diff Audit

### Gaps

The original boundary blocked all four directions. The model and camera now use absolute coordinates, and the renderer draws a continuous tiled field. The active meadow restores food and rival state on revisits and refills beyond the camera view. The camera widens after Giant and approaches a floor to keep Pip readable.

The focused tests passed for motion, camera, meadow, and the Playground entry point. The browser tests exercised touch, pointer, and keyboard input. A portrait touch playthrough crossed the former southern edge at Giant with all 21 snacks intact, and the hosted preview served the same JavaScript and CSS as the tested build. Contract checks, type checking, the production build, and the whitespace check passed. Included in the review with Full Meadow and Visible Bites.
