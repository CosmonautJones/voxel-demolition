# Voxel Demolition

A first-person demolition sandbox in a single HTML file. Walk around a voxel building with a sledgehammer, plant charges, and bring it down. Every block is destructible, and what falls is decided by a structural solver rather than scripted animation.

**Play it:** https://cosmonautjones.github.io/voxel-demolition/

## Controls

| Input | Action |
| --- | --- |
| WASD | Move |
| Mouse or arrow keys | Look |
| Shift / Space | Run / jump |
| Left click | Hammer swing |
| Right click | Heavy smash |
| Mouse wheel | Hammer power (×0.5 to ×4) |
| E | Plant a demolition charge where you are aiming |
| Q | Detonate all charges, in the order planted |
| 1–4 | Switch building: office block, tower, domino row, house |
| R | Rebuild the current building |

If the page cannot capture the mouse (for example inside an embedded frame), it falls back to a free cursor plus the arrow keys.

## How it works

- **World:** a 36 × 24 × 24 m grid of 20 cm voxels, drawn with instanced meshes. Buildings are generated in code: concrete frame and slabs, brick infill, glass, timber partitions.
- **Support solver:** after every change, support is propagated up from the ground with a bucketed shortest-path pass. Load paths going straight up are free, spanning sideways costs support, hanging costs double. Whatever is not reached is no longer held up.
- **Overturning check:** for each connected structure and each height, the centre of gravity of the mass above must sit over the cross-section carrying it. If it does not, everything above that level is released and topples.
- **Rigid bodies:** released sections fall with their exact mass and inertia tensor. They crush what they land on when the load per contact exceeds the material's capacity, and split along Voronoi cells on hard impacts.
- **Rubble:** bodies that come to rest are written back into the grid, and loose fragments settle into piles with a 45° angle of repose, so debris can be walked on and broken again.

## Known limits

- A standing building that gets hit takes damage but is not pushed over, so there is no true chain reaction yet.
- Falling pieces collide with the ground and with standing structure, not with each other.
- The ground is not destructible, and debris does not hurt the player.
- Debris that leaves the world grid disappears.

## Running locally

The only dependency is three.js r160, loaded from a CDN, so an internet connection is needed.

```
python -m http.server 8765
```

Then open http://localhost:8765. Opening `index.html` directly from disk should also work in most browsers.

`window.DEMO` exposes a small console API (`DEMO.explode(x, y, z)`, `DEMO.setLevel(n)`, `DEMO.stats()`) for experiments.
