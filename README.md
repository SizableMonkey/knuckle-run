# Knuckle Run

**Play:** open https://sizablemonkey.github.io/knuckle-run/ in the Meta Quest Browser and press **Enter VR**.

A VR movement school for Meta Quest. You move only with your arms: push the world and it pushes you back.
There are 14 lessons plus a free-play playground. Each lesson has an instruction board and a ghost that
acts out the move. Ghost hands turn yellow when they touch a surface, and a ring marks each spot where
they plant. Your own hand plants leave a dot too: blue = soft, yellow = good, orange = hard.

| # | Lesson | What you practise |
|---|--------|-------------------|
| 1 | Short, fast pushes | Basic arm running |
| 2 | Flicks | Snapping your wrists on the last push for launch speed |
| 3 | Wall running | Running along a wall over a gap |
| 4 | Wall climbing | Quick downward slaps to climb a flat wall |
| 5 | Pillar climbing | One hand on each side of a pillar, squeeze and slap |
| 6 | Corner climbing | Climbing an inside corner, one hand on each wall |
| 7 | Chimney jumps | Climbing between two close walls |
| 8 | Ceiling running | Using the ceiling in a low tunnel |
| 9 | Tree climbing | Using branches and the trunk as handholds |
| 10 | Aim before you let go | Lining up jumps (no air steering) |
| 11 | Pillar hops | Small controlled jumps onto pillar tops, slap to stop |
| 12 | Ledge grabs | Catching an edge mid-air and climbing up |
| 13 | Slippery surfaces | Firm downward slaps on ice |
| 14 | Put it all together | A full course |
| – | Playground | Free play: pillars, corner, chimney, tree, ice, tunnel, ledge |

Beat the par time for a ★. Your best times are saved on the headset.

## How the movement works

The arm-swing physics is a port of [GorillaLocomotion](https://github.com/Another-Axiom/GorillaLocomotion)
(MIT License), the open-source locomotion system from Another Axiom, so it moves the same way:

- A hand that hits a surface sticks there. While it is stuck, moving that hand moves **you**.
- A hand only stays stuck while it keeps pressing into the surface. Lift or drag it away and it lets go.
- While a hand is touching, your speed is the average of the last 3 frames × 1.1, capped at 6.5 m/s.
  So the speed you have when you let go is the speed your arms gave you, plus 10%.
- Touching anything mid-air kills your momentum within a few frames: grab a wall to stop.
- Walls are climbed with fast downward slaps, each of which launches you up. Shoving into a wall pushes
  you off it. Pillars and inside corners are easier because the pushes from opposite sides cancel out.

## Controls (in VR)

- **Move**: swing your arms. Plant a hand on a surface and push.
- **A**: next lesson · **X**: previous lesson · **B / Y**: restart lesson
- **Right stick**: snap turn (turning your real body works better)
- **Left stick click**: ghost demo on/off
- **Right stick click**: ghost slow motion on/off
- **Left wrist**: watch with your speed, last launch speed and timer

Play in a clear space. You will swing your arms hard.

## Play it on your Quest (from this PC)

The game runs inside the Quest's built-in browser. You don't need developer mode or sideloading.

1. On this PC, start the server:
   ```powershell
   npm start
   ```
   If Windows asks whether to allow Node.js on networks, allow **Private networks**.
2. Put the Quest on the **same Wi-Fi** as this PC.
3. In the Quest, open **Browser** and go to the `https://…:8443` address the server prints,
   for example `https://192.168.1.50:8443` (yours will be your PC's local IP address).
4. The browser warns that the connection isn't private, because the certificate is self-signed.
   Choose **Advanced → Proceed**. You only need to do this once.
5. Press **Enter VR**.

The PC only serves the files. Once the page has loaded, the game runs entirely on the headset.

If your PC's IP address changes, the certificate still works. You may just see the warning again.
To make a new certificate, replace `192.168.1.50` with your PC's local IP address
(run `ipconfig` and look for the IPv4 address):

```powershell
& "C:\Program Files\Git\mingw64\bin\openssl.exe" req -x509 -newkey rsa:2048 -nodes -keyout certs/key.pem -out certs/cert.pem -days 825 -subj "/CN=knuckle-run" -addext "subjectAltName=IP:192.168.1.50,IP:127.0.0.1,DNS:localhost"
```

## Desktop preview

Open `http://localhost:8080` on the PC. Drag to look, WASD/QE to fly, N/P to change lesson, G to toggle the ghost,
M for ghost slow motion. Movement physics only runs in VR.

## Files

- `src/physics.js`: arm-swing locomotion (port of GorillaLocomotion, see `THIRD-PARTY-NOTICES.md`)
- `src/lessons.js`: lesson layouts, text and ghost demos
- `src/ghost.js`: ghost demo animation building blocks
- `src/main.js`: scene, VR input, HUD and game flow
- `server.js`: small static file server (HTTP 8080, HTTPS 8443)

Tuning lives in `DEFAULTS` in `src/physics.js`: `jumpMultiplier` (1.1), `maxJumpSpeed` (6.5 m/s),
`velocityLimit` (0.3 m/s), `velocityHistory` (3 frames), and `bodyDrop`/`bodyR` (how tall you stand).
For extra speed, try `jumpMultiplier: 1.3` and `maxJumpSpeed: 8.5`.
