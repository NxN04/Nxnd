// All values are SI (metres, kilograms, seconds, radians).
// Axes: x runs along the table (head rail at -x, foot rail at +x), y runs across it, z is up.
// z = 0 is the cloth, so a ball at rest has its centre at z = R.
const IN = 0.0254;

export const G = 9.81;
export const R = 1.125 * IN;          // 2 1/4 in ball
export const M = 0.17;                // 6 oz
export const I = 0.4 * M * R * R;     // solid sphere

export const TABLE = {
  L: 100 * IN,                        // 9 ft table: 100 x 50 in between cushion noses
  W: 50 * IN,
  noseZ: 0.635 * 2 * R,               // WPA: nose height is 62.5-64.5 % of ball diameter
  railZ: 0.042,                       // top of the wooden rail
  cushionDepth: 2 * IN,
  outer: 0.172,                       // nose line to the outside edge of the rail
  height: 0.77                        // cloth above the floor
};

export const POCKET = {
  cornerMouth: 4.6 * IN,              // WPA: 4.5-4.625 in
  sideMouth: 5.1 * IN,                // WPA: 5-5.125 in
  cornerCut: 38 * Math.PI / 180,      // 142 degree facing
  sideCut: 76 * Math.PI / 180,        // 104 degree facing
  r: 2.4 * IN,
  forgiveness: 0.04,                 // 4% of hole radius (2% of diameter), about 2.4 mm
  cornerShelf: 1.4 * IN,
  sideShelf: 0.19 * IN
};

export const PHYS = {
  muSlide: 0.2,                       // ball on cloth, sliding
  muRoll: 0.01,                       // rolling resistance
  spinDecel: 10,                      // rad/s^2 lost by a ball spinning on the spot
  eBall: 0.94,                        // ball-ball restitution
  eCloth: 0.5,                        // ball bouncing on slate
  muCushion: 0.17,
  eTip: 0.73,                         // leather tip
  cueMass: 0.539,                     // 19 oz
  tipMassRatio: 25,                   // ball mass / effective cue end mass, sets squirt
  maxOffset: 0.5                      // tip offset limit in ball radii, the usual miscue limit
};

// Ball-ball friction falls as the surfaces slide faster (fit published by Alciatore).
export const muBall = (slip) => 0.00995 + 0.108 * Math.exp(-1.088 * slip);
// Cushion rubber returns a little less energy the harder it is hit.
export const eCushion = (vn) => Math.max(0.6, 0.88 - 0.035 * vn);

export const STEP = 1 / 1000;         // fixed physics step

export const HEAD_X = -TABLE.L / 4;   // head string
export const FOOT_X = TABLE.L / 4;    // foot spot

export const ROOM = { x: 4.3, z: 3.5, h: 2.75 }; // half length, half width, height
