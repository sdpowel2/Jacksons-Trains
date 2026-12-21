# Jackson's Trains

A touch game for small train fans. Build a wooden railway on the play mat, press
Go, and a little steam engine pulls its wagons around whatever you built.

It is a plain web page: no install, no build step, no accounts, no ads. It works
on phones and tablets (and with a mouse), and can be added to the home screen.

## How to play

- **Tap a piece** in the tray to add it to the glowing end of the track.
- **Tap a white dot** at another free end to build from there instead.
- **Drag a piece** out of the tray, or drag one already on the mat. Bring an end
  close to a free end and it clicks into place, turning to fit.
- **Drag a piece onto the tray** to put it away, or tap it and use the bin.
- **Tap a piece** to turn it. **Tap a switch** to change which way the train goes.
- **Go / Stop** starts and stops the train. The yellow button changes speed.
- **Tap the train** to blow the whistle.
- **Switch to the train tab** on the tray to build the train. Tap a car to add it
  to the back, as many as you like. Tap a car in the row above to take it off.
- Drag the mat to look around, pinch to zoom, and use the corner button to see
  the whole layout.

The train stops at stations, hides in tunnels, slows down climbing ramps, and
turns back at the end of the line. Track ends that nearly meet still join, the way real wooden track gives a
little. The layout is saved on the device.

## Pieces

Long and short straights, left and right curves (eight make a circle), left and
right switches, a crossing, ramps up and down, a bridge span, a river bridge, a
tunnel, a station, trees and houses.

### Going over other track

A ramp climbs one level. Track added to a raised end stays up on stone piers
until a down ramp brings it back, so ramp up, a bridge span or two, ramp down
makes an overpass. A train on the ground passes underneath it. Tapping a bridge
span at ground level adds the ramp up for you. Track only joins track at the
same height, and it can climb two levels.

## Train cars

Steam engine, diesel engine, log wagon, toy block wagon, coal wagon, tanker,
box car, cow wagon, passenger coach and caboose. A train can have up to 200.

## Run it

Any static file server will do:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

To put it on a phone, host the folder anywhere that serves static files (GitHub
Pages works) and use the browser's "Add to Home Screen". Once installed that
way it also works offline.

## Code

| File | What it does |
| --- | --- |
| `index.html`, `css/style.css` | The page, tray and buttons |
| `js/pieces.js` | Piece catalogue and track geometry |
| `js/layout.js` | Placed pieces, snapping and joints |
| `js/train.js` | The train and how it finds its way |
| `js/cars.js` | The kinds of train car |
| `js/draw.js` | Canvas drawing |
| `js/sound.js` | Synthesised sounds |
| `js/main.js` | Touch handling, camera, game loop |
| `sw.js`, `manifest.webmanifest`, `icons/` | Home-screen install and offline play |

This is an original game about generic wooden toy railways. It is not
affiliated with or endorsed by any toy maker.
