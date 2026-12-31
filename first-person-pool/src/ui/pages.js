// Text for the menu pages.

export const CONTROLS = `
<h3>Walking around</h3><dl>
<dt>Drag, or A D</dt><dd>Walk around the table</dd><dt>Drag up or down</dt><dd>Stand taller or crouch</dd>
<dt>Wheel, pinch, W S</dt><dd>Step closer or further back</dd><dt>Space</dt><dd>Line up the shot, aimed from where you stand</dd></dl>
<h3>Down on the shot</h3><dl>
<dt>Drag, or ← →</dt><dd>Aim. Hold Shift for the finest steps, or use the Fine aim strip</dd>
<dt>Drag up, or ↑ ↓</dt><dd>Raise or lower your head</dd>
<dt>Power bar, wheel, W S</dt><dd>Set the stroke speed</dd>
<dt>Cue ball, I J K L</dt><dd>Choose where the tip strikes. C returns to centre</dd>
<dt>Q E</dt><dd>Lower or raise the butt of the cue</dd>
<dt>G</dt><dd>Cue ball guide: off, up to the first hit, or the whole path</dd><dt>Space or Shoot</dt><dd>Play the stroke</dd>
<dt>Esc</dt><dd>Stand up, or pause</dd></dl>
<h3>Ball in hand</h3><p>Drag the cue ball or use the arrow keys, then press Place ball.</p>`;

export const RULES = `
<h3>Clear the table</h3><ul>
<li>Break from behind the head string, then hit any ball you like. All fifteen count the same, in any order and any pocket.</li>
<li>Every stroke counts as one shot. Fewer shots is a better score, and your best is kept in this browser.</li>
<li>If the cue ball drops or leaves the table, put it back anywhere.</li>
<li>If another ball leaves the table, it goes back on the foot spot.</li>
<li>Take back returns the last shot's balls, but the shot still counts. You can also move the cue ball whenever you are standing in solo.</li></ul>
<h3>Casual 8-ball · 1v1</h3><ul><li>The break is uncalled. Pocket a ball or drive four object balls to rails; an illegal break is reracked for the opponent.</li><li>After the break, tap a pocket on the table. View all pockets if one is off screen. The first legally potted ball in the selected pocket assigns solids and stripes. Hit your own group first; on an open table hit either group, not the 8.</li><li>A clean miss ends your turn. Potting a legal ball only in the wrong pocket, scratching, hitting the wrong group first, or failing to reach a rail or pocket after contact gives the opponent ball in hand.</li><li>Clear your group before playing the 8; pocket it legally to win. An early, wrong-pocket or foul 8 loses the match. The 8 is spotted on the break.</li><li>Pass the device between turns. Player 1 breaks the first rack.</li></ul>`;

export const PHYSICS = `
<h3>What is simulated</h3><p>Each ball is a solid sphere (57.15 mm, 170 g) with its own velocity and spin in three dimensions. The simulation runs in fixed steps of 1/1000 s and finds each collision at its exact moment, so the frame rate cannot change a shot.</p><ul>
<li><b>Cloth:</b> sliding friction 0.20 until the ball rolls, then rolling resistance 0.010. Spin on the spot fades at 10 rad/s².</li>
<li><b>Ball to ball:</b> restitution 0.94, with friction that falls as the surfaces slide faster. It throws cut shots and passes on spin.</li>
<li><b>Touching balls:</b> the rack and frozen groups use spring-like contact forces, because they push on each other at once.</li>
<li><b>Cushions:</b> hit above the ball's centre, restitution 0.60 to 0.88 depending on speed, friction 0.17.</li>
<li><b>Tip:</b> 19 oz cue, restitution 0.73. Off-centre hits give spin and a small squirt. Tip contact stops at half the ball's radius, where real cues miscue.</li>
<li><b>Raised cue:</b> the ball can hop, swerve and jump.</li></ul>
<h3>Predicted paths</h3><p>The guide is a trajectory prediction, not light-based ray tracing. It shows the cue ball's path only, never the other balls. The shadow ball is where the cue ball will be when it hits, and the yellow dot is the exact touch point. It runs this same simulation on a copy of the table, so the line is what the cue ball will do. It never moves your cue.</p>
<h3>What is approximate</h3><ul>
<li>Cushions are a single instant impulse, without the rubber's give. Side spin off a cushion is therefore approximate.</li>
<li>The cue strikes once, so double hits and miscues do not happen.</li>
<li>Cloth is even everywhere: no nap, wear, dirt, humidity or table roll.</li>
<li>Pocket edges are sharp circles, so the last wobble on a lip is simplified.</li>
<li>Constants are typical published values, not measurements of one table.</li></ul>
<h3>Human limits</h3><p>The cue must clear rails and balls, so it rises by itself when something is in the way. A raised cue, or a shot beyond reach that needs the mechanical bridge, limits your power.</p>`;
