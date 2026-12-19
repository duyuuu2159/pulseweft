# How the loop stays in time

The editor and both exporters use the same event model. No timers schedule
hits; a Web Audio buffer source loops the entire rendered bar. The animation
clock only displays the current device position. When a control changes, the
new bar starts at the current fractional phase with a 12 ms crossfade.

There are 480 ticks per quarter note and 1,920 ticks per bar. A pair of
sixteenth notes spans 240 ticks. Swing moves only the second note in a pair;
50% places it 120 ticks after the first. The bar has round(44,100 × 240 / BPM)
frames. Choosing one rounded bar length avoids a discontinuity between repeats;
a very long chain can deviate slightly from an unrounded tempo.

All six sounds are generated from pitch envelopes and deterministic noise.
The renderer pans with equal-power gains, wraps decays over the beginning of
the loop, then applies a soft limiter. This is steady-state loop audio:
the last beat's tail may be audible at time zero. No samples are bundled.
Preview volume uses a conservative gain; exported WAV samples are unscaled
by that monitor setting. Across different JS math engines low-order sample
rounding may differ.

The MIDI writer produces format 0 with one track, tempo and 4/4 meta events,
percussion notes on channel 10, and an explicit end at a bar boundary. Muted
voices are removed; volume is baked into velocity. These are drum triggers
with a short fixed gate, not replicas of the audio.

The optional browser driver observes real node output through an analyser,
checks file contents against the shared renderer, and reloads edits. Independently,
the unit tests decode WAV headers and MIDI timing without reusing the encoder.
