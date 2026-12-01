# Y tower interior — v0.47

Corridor partitions now share the 800 mm thickness and both faces of their
structural columns. The 2.2 m clear corridor remains continuous. Adjacent room
boundaries, cross partitions and door pivots move to the new room-facing edge;
floor and ceiling frame thickness stays 800 mm.

Arabescato Marble Tiles is the automatic Y floor default. Other building
families retain their domestic floor default, and an explicit material choice
in the controls or URL takes precedence. The material selector follows the
generated model.

The Y generator stores local wing bounds and global room polygons. Lighting
now transforms each wing's room positions correctly, with one wide ceiling
spot per room. Hub lamps avoid the elevator void and foyer lamps avoid stairs.
All logical room states are retained even when no suitable wall exists for a
physical switch. Switches on rotated walls use polygon containment for player
interaction. The master switch controls all circuits.

In a visit, at most three interior spots are active: the current room and its
direct neighbours. These use shadow maps within the existing four-source
night shadow budget (three interior, one entrance). Switching rooms changes
the selected sources; rotating the view does not. Fixtures have emission but
Y ceiling fixtures do not use bloom. Three entrance spots illuminate approaches.

In an overview, up to 115 sampled circuits span twelve floors over the tower's
height. Exterior LOD represents selected lit rooms with bounded emissive window
patches (at most 128 instances, no extra lights, no bloom), since simplified
interiors are omitted. This is an occupancy approximation, not full interior
lighting at distance. It disappears for the detailed geometry/visit.

Daytime Y ambient fill is neutral and modestly increased. In an inspected or
visited floor, sun shadow bounds fit that floor and its neighbours instead of
the full tower height. Bounds depend on floor selection, never camera yaw.
Indirect light remains an approximation; this is not global illumination.

Regression coverage includes column/wall alignment, transformed lamp positions,
supported rotated switches, bounded circuits across floor limits, the actual
lighting renderer's visit/off-state transitions, and material-choice precedence.
