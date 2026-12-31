# First-person pool

One-player pool from the shooter's side of a regulation 9-foot table, in the browser. Hit any ball in any order and clear the table. Everything you see is built in code: no Blender, no model files, no image files.

## Run it

Needs Node 18 or newer. There is nothing to install.

    npm start      # then open http://localhost:8080
    npm test       # physics, rules and guide checks

Any static web server also works. Opening `index.html` straight from disk does not, because browsers block modules there. The only outside request is an optional web font.

## Controls

| | Mouse or touch | Keys |
|---|---|---|
| Walk round the table | Drag | A D |
| Step closer or back | Wheel, pinch | W S |
| Line up the shot | Line up shot | Space |
| Aim | Drag, or the Fine aim strip | Left, Right (Shift for finest) |
| Raise or lower your head | Drag up or down | Up, Down |
| Power | Power bar, wheel | W S |
| Tip position | Cue ball button | I J K L, C to centre |
| Cue elevation | Slider beside the cue ball | Q E |
| Shoot | Shoot | Space |
| Guide off, simple, full | Guide | G |
| Stand up, pause | Stand up, pause button | Esc |

Settings also offer a pull-back-and-release stroke, left-handed play, graphics levels, cloth colour and sound.

## Code map

| Folder | Holds |
|---|---|
| `src/physics` | Constants, table shape, simulation, cue impact, rack, prediction. No drawing or input |
| `src/rules` | One-player scoring, and the reader that turns a shot's event log into facts |
| `src/render` | Table, room, hands, cue, lights, guide lines |
| `src/game` | Controller, player posture, sound |
| `src/ui` | Interface and help pages |
| `tests` | `physics.test.js`, `rules.test.js` |
| `vendor` | three.js 0.180.0 (MIT) |

## Physics model

- SI units, fixed 1 ms step. Within a step, each contact is resolved at its own time of impact, so fast balls do not tunnel and frame rate does not matter.
- Cloth: sliding friction 0.20, rolling resistance 0.010, spin decay 10 rad/s².
- Ball to ball: restitution 0.94 and speed-dependent friction, which gives throw and spin transfer.
- Three or more touching balls: Hertzian contact forces integrated in 2 µs steps. Treating the rack as separate two-ball hits sent nearly all the energy to the corner balls.
- Cushion: impulse at the nose, above the ball's centre, restitution 0.60 to 0.88 by speed, friction 0.17.
- Cue: 19 oz, tip restitution 0.73, spin from the tip offset, squirt, elevation, hop and swerve.
- The guide draws the cue ball's path, a shadow ball at first contact and the touch point, and calls the same engine on a copy of the table.
- The cue must clear rails and balls. Elevation and the mechanical bridge reduce top speed.

Constants are inside the ranges published by Dr. Dave Alciatore (drdavepoolinfo.com).

## Rules

Any ball, any order, any pocket. Every stroke is a shot; the best score is kept in the browser. A lost cue ball is placed anywhere. Other balls that leave the table are respotted.

## Known limitations

- Cushions are instant impulses without rubber compression, so english off a cushion is approximate.
- One clean tip contact per shot: no miscues or double hits. Tip offset stops at half a ball radius.
- Even cloth, no nap or wear. Pocket lips are sharp circles.
- Break results have not been compared with footage or measurements of a real table.
- A ball resting on the rail top counts as off the table.
- Repeatability is exact in one browser. Different browsers may round some functions differently, so long shots could diverge.

## Multiplayer

Local 1v1 is available from Play. Both players share a device, alternating turns. The same physics engine is used for all modes. The casual 8-ball rules require calling a ball and pocket after the break. A clean miss passes the turn; pocketing the called ball in the wrong pocket, a scratch, wrong first contact, or no rail/pocket after contact is a foul. An illegal 8 loses the match. An 8 on the break is spotted. An illegal break is automatically reracked for the incoming player. These are intentionally simplified house rules, not a complete tournament WPA implementation.

Online 1v1 uses room codes and a Cloudflare Durable Object. The room validates the active player, cue placement, selected ball and pocket, and shot parameters, then simulates each shot on the server using the same physics engine. Opponents receive the authoritative result and replay the stroke. Room codes are temporary private invitations; there is no account system or reconnect support yet.

To deploy online mode, run `npm run build`, then deploy the Worker with Wrangler using `wrangler.toml` (the Worker requires the Durable Object binding and migration). A static-only host supports solo and local 1v1 but cannot create online rooms. The original local server can still run solo and local modes with `npm start`.
