# Hungry Worm continuous steering and camera

Revision 1 · [Gameplay blueprint, slice 2](../hungry-worm-blueprint.md#build-slices)

## Before Code

### Root Cause

Pip only moves while the controller supplies a nonzero input, so lifting a finger stops her immediately. The view zoom depends on viewport width alone, so a larger Pip gets less usable space around her at every scale.

### Correct Fix Must Touch

- Keep the proven world speed and start on intentional steering. On touch, keep the floating joystick. On desktop, steer toward the mouse in canvas coordinates, with the current keyboard alternatives. Store the last heading so Pip keeps moving after a release. Turn smoothly between headings, with a wider turn at Medium. First steering and a clean retreat from a bonk must feel responsive.
- Add one accessible Pause and Resume control. Before the first steering and while paused, freeze world position, rivals, contact recovery, and the zoom transition. Clear active input on pause, tab hide, and focus loss. Showing the tab never resumes a paused run. Leaving the view cancels its animation and inputs.
- Calculate the camera from the same viewport and world transform used by mouse steering. Ease out as Pip reaches Small and Medium, so Pip and nearby hazards stay legible in portrait and landscape. Keep a gentler zoom range with reduced motion. The camera transform must never change world speed or contact geometry.
- Test first intentional input, movement on release, keyboard and mouse steering, retreat after a bonk, pause and resume, background/resume, and visible camera changes through both unlocks on tablet. Reuse the existing full prey path for a browser check. Stage a new protected preview after verification.

### Must Not Change

Growth and prey rules, recoverable consequences, pupil rewards, dependencies, math and parent settings, authentication, production and the separate full-meadow slice.

## Contract Amendment

A portrait-to-landscape capture exposed the idle joystick clipping at its last touch position. The CSS should project the dragged offset only while touch owns the joystick. On release, the idle control returns to the lower-left anchor so a rotation cannot strand it offscreen.

## Cold Diff Audit

### Gaps

The steering and camera slice passed local verification. The tablet build is a protected preview. The existing Vite bundle-size warning remains.

### Change By Change Reconstruction

- `src/modules/hungry-worm/HungryWorm.ts:93` owns Ready, Playing and Paused, together with clearing input on pause, blur and document hide. At `:173` it selects the keyboard, touch or mouse direction. At `:185` the world and the eased zoom advance only during play, and releasing input steers with the previous heading.
- `src/modules/hungry-worm/worm-motion.ts:19` limits the angular step by tier. At `:32` it supplies viewport and tier scale, and at `:41` it computes a shared world transform for both the renderer and mouse pointer.
- `src/modules/hungry-worm/worm-art.ts` consumes that transform directly. The existing arena model, contact geometry, pickup rules, and world speed stay outside the camera.
- `src/modules/hungry-worm/hungry-worm.css` styles the Pause button and limits dragged joystick offsets to a held touch. The idle ring uses the field’s lower-left anchor on release.
- `tests/modules/hungry-worm-motion.test.ts` exercises heading retention, tier-based reversal, zoom and clamped mouse coordinates. `tests/browser/hungry-worm.spec.ts:46` verifies touch release and pause, `:100` verifies zoom and joystick fit across growth and rotation, and `:142` verifies mouse steering and a background pause that waits for an explicit resume.

### Verification

The committed baseline stopped at finger release and the new release assertion failed. The first landscape capture reproduced the partly clipped idle ring. The browser regression measured its lower edge outside the arena. On the final build, the joystick fit after rotation, with its idle offset owned by the held-contact CSS state.

The contract check, production build, 22 unit and home tests, and seven browser checks passed. A tablet trace captured Tiny in portrait, Medium paused in portrait after zooming out, and Medium paused in landscape with a recalculated view and a fully visible joystick. Five neutralizing mutations each failed their expected assertions after a passing control, covering wider turns, zoom easing, retaining heading, pausing world advance, and pausing a hidden run.
