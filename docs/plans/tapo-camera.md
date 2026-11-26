# Plan: Tapo C510W cameras (live view, rotation, saved positions)

Status: **Phases A and B done, deployed 2026-11-26.** Live view, rotation and
saved positions work at home on the real camera. Phase C (away from home) is
not configured.

| Phase | When | Result |
|---|---|---|
| A — everything that does not need the camera | now | The Cámaras module works end to end against a test-pattern stream and a fake rotation driver |
| B — the real camera | when the camera is on the Wi-Fi | Live view, rotation and saved positions of the real camera, at home |
| C — viewing away from home | whenever wanted | A relay on the AWS server, enabled by configuration only |

Facts about the camera and about go2rtc in this document come from general
knowledge of the products, not from a test on this unit. Section 6.2 is the
check that confirms them, and section 9 lists what changes if one is wrong.

## 1. Goal

Integrate one Tapo C510W (and later more units of the same model) into the app
so that an approved user can:

1. Open a camera in the web app and see **live video**, started on demand and
   stopped when the view closes. **Nothing is recorded or stored**, on the Pi,
   on the backend or in the browser.
2. **Rotate** the camera on its two axes with on-screen arrows.
3. Use **saved positions**: named buttons that send the camera to a stored
   orientation, plus saving the current orientation under a name and deleting one.
4. Switch between SD and HD, turn sound on and off, and go fullscreen.
5. See several cameras, each declared in configuration, with no code change to
   add one.

Constraints the design follows:

- The house is behind Starlink's carrier-grade NAT: nothing in the house can be
  reached from the internet, and no port can be forwarded.
- The AWS instance is small, so video never passes through the Node backend.
- For now the live view only has to work **on the home Wi-Fi**. Viewing away from
  home is added later by configuration (Phase C), with no code change.
- Camera credentials exist only on the Raspberry Pi.

Out of scope for this plan: motion notifications, two-way audio, privacy mode,
a "who is watching" indicator, snapshots, and showing video on the Portada.

## 2. Architecture

```
 Tapo C510W ── RTSP (video, audio) ───────────┐
            ── ONVIF or Tapo local API (rotation, positions) ──┐
                                               ▼               ▼
                                   ┌──────────────────────────────────────┐
                                   │ Raspberry Pi (192.168.1.240)         │
                                   │  local-go2rtc      RTSP → WebRTC     │
                                   │  local-shelly-forwarder              │
                                   │    └ camera command handler          │
                                   └───────▲──────────────────┬───────────┘
        WebRTC video, direct on the LAN    │                  │ long-poll
        (Phase C: through the relay)       │                  │ /api/ingestion/commands
 ┌──────────────┐                          │        ┌─────────▼───────────┐
 │ Browser      │◀─────────────────────────┘        │ Backend (Express)   │
 │ CameraView   │── REST /api/cameras/* (login) ───▶│ routes/cameras.js   │
 └──────────────┘                                   └─────────────────────┘
```

- **Video** is pulled by go2rtc from the camera over RTSP and offered to the
  browser as WebRTC, without re-encoding. go2rtc opens the RTSP connection when
  the first viewer arrives and closes it when the last one leaves.
- **The connection handshake** (one WebRTC offer, one answer) travels through the
  backend and the existing long-poll command channel, because the Pi cannot be
  reached directly. It is one request and one response, which is what
  `sendLocalCommand` already does.
- **Rotation and saved positions** are commands on the same channel, executed on
  the Pi by a camera driver.
- **On the home Wi-Fi** the browser connects to the Pi's LAN address. The site is
  served over HTTPS from AWS, and that is not a problem: WebRTC to a LAN address
  is not subject to mixed-content rules.

## 3. Design

### 3.1 Configuration

Two files, mirroring `shelly.json`. Both are git-ignored and each has a committed
example. They also deploy like the two `shelly.json` files:

- `backend/config/cameras.json` is listed in the **root** `.gitignore` (next to
  `backend/config/shelly.json`). `deploy.sh` copies all of `backend/`, so the
  local copy is the source of truth and a deploy overwrites the server's.
- `localComponent/cameras.json` is listed in `localComponent/.gitignore` and
  excluded from `deploy-local.sh`'s rsync, so the Pi's copy is edited over SSH.
  Unlike `shelly.json`, the deploy does **not** create it from the example when
  it is missing: it logs a warning and the camera feature stays off until the
  file is written by hand. This keeps the example's `fake` driver and test
  pattern from reaching the Pi unasked.

`backend/config/cameras.json` — what the app shows. No address, no credentials:

```json
{
  "cameras": [
    { "id": "jardin", "name": "Jardín", "room": "Exterior", "showOnHome": true }
  ]
}
```

`localComponent/cameras.json` — how the Pi reaches each camera:

```json
{
  "cameras": [
    {
      "id": "jardin",
      "ip": "192.168.1.130",
      "driver": "fake",
      "streams": { "hd": "stream1", "sd": "stream2" },
      "credentials": "CAMERA_JARDIN",
      "testPattern": true
    }
  ]
}
```

- `driver` is `fake`, `onvif` or `tapo` (section 3.5).
- `testPattern` (optional, default `false`): go2rtc serves a generated test
  pattern instead of the camera's RTSP streams, and the status report treats the
  camera as online. Used in Phase A; removed in B3.
- `credentials` names a prefix in `localComponent/.env` (the single `.env` that
  both `local-go2rtc`, through its launcher, and `local-shelly-forwarder` read):
  `CAMERA_JARDIN_USER`, `CAMERA_JARDIN_PASSWORD`. When absent, `CAMERA_USER` and
  `CAMERA_PASSWORD` are used, so several cameras with one account need one pair.
- The two files are joined by `id`. A camera present in only one of them is
  reported as misconfigured in the list, not silently hidden.
- **A camera problem never stops the Shelly forwarder.** The camera handler runs
  inside `local-shelly-forwarder`, which also drives the lights, the gate and the
  water sensors. If the Pi's `cameras.json` is missing, the camera feature is
  off; if it is malformed, the error is logged with the offending entry and the
  feature is off. In both cases the Shelly polling and commands run as before,
  and camera commands are answered `{ ok: false, error: "cameras not configured" }`.
  The same isolation holds at run time: an exception in the status report or in
  a driver is caught and logged, never propagated to the Shelly loops.

Backend environment (all optional; see 3.6):

| Variable | Default | Purpose |
|---|---|---|
| `CAMERA_STUN_URLS` | `stun:stun.l.google.com:19302` | Offered to the browser for a direct connection. Empty disables it |
| `CAMERA_TURN_URLS` | empty | Relay address. Empty means home-only |
| `CAMERA_TURN_SECRET` | empty | Shared secret with coturn, used to issue short-lived credentials |
| `CAMERA_COMMAND_TIMEOUT_MS` | `15000` | Result timeout for the stream handshake |

### 3.2 The command channel

`backend/src/services/localCommands.js` and the loop in
`localComponent/src/shellyForwarder.js` carry only Shelly commands today. Changes:

- A command gains `type`. Absent or `"shelly"` keeps today's behaviour exactly;
  `"camera"` goes to the camera handler. The Pi answers an unknown type with
  `{ ok: false, error: "unknown command type" }`.
- A result gains an optional `data` object, passed through by `completeCommand`
  (today it keeps only `ok`, `on` and `error`).
- `sendLocalCommand(command, { resultTimeoutMs })`: the stream handshake waits for
  go2rtc to connect to the camera, which can take a few seconds, so it gets 15 s
  instead of the default 8 s.
- The long-poll stays a single loop in one process. The backend holds one waiter
  and a newer poll supersedes an older one, so a second polling process is not
  possible without redesigning it, and nothing here needs that.

Camera commands (`type: "camera"`):

| `action` | Payload | Result `data` |
|---|---|---|
| `webrtc` | `cameraId`, `quality` (`sd`/`hd`), `sdp` | `sdp` (the answer) |
| `step` | `cameraId`, `direction` (`up`/`down`/`left`/`right`) | — |
| `presets.list` | `cameraId` | `presets: [{ id, name }]` |
| `presets.goto` | `cameraId`, `presetId` | — |
| `presets.save` | `cameraId`, `name` | `preset: { id, name }` |
| `presets.delete` | `cameraId`, `presetId` | — |

Deployment order: the Pi is updated before the backend. An old Pi would run a
camera command as a Shelly command and answer `unknown shellyId undefined`, which
is harmless but shows the user a confusing `502`. The Pi's command log line,
today built from `shellyId:channel`, gets a camera form (`camera <action> <cameraId>`).

### 3.3 Camera status

The Pi reports the state of every camera every 30 s in one request,
`POST /api/ingestion/camera` (API key, like the other ingestion routes), in the
same shape as the Shelly device report:

```json
{ "timestamp": "2026-11-26T10:00:00.000Z",
  "cameras": [
    { "cameraId": "jardin", "online": true,
      "capabilities": { "ptz": true, "presets": true, "hd": true, "audio": true } }
  ] }
```

- `online` is a TCP connection to the camera's RTSP port with a 2 s timeout. It
  opens no video stream.
- The backend keeps it in memory (`services/cameraStatus.js`, the same shape as
  `shellyLocalStatus.js`): no table, no history. A camera with no report for 90 s
  is shown as offline. After a backend restart cameras show as offline for one
  cycle.
- No Prisma model is added by this plan.

### 3.4 Backend API

`backend/src/routes/cameras.js`, mounted at `/api/cameras`, every route behind
`authenticateToken` (approved users, as for devices).

| Route | Does |
|---|---|
| `GET /api/cameras` | The cameras from `cameras.json`, each with `online`, `capabilities`, and a top-level `localAvailable` (`isLocalControlAvailable()`) and `relay` (whether a relay is configured) |
| `GET /api/cameras/ice` | `{ iceServers }` for `RTCPeerConnection`: the STUN entry, and when a relay is configured a TURN entry with credentials valid for one hour |
| `POST /api/cameras/:id/webrtc` | Body `{ sdp, quality, reconnect }`. Sends the `webrtc` command, answers `{ sdp }`. Logs `CAMERA_VIEWED` unless `reconnect` is true |
| `POST /api/cameras/:id/step` | Body `{ direction }`. Sends `step` |
| `GET /api/cameras/:id/presets` | The saved positions |
| `POST /api/cameras/:id/presets` | Body `{ name }`. Saves the current orientation |
| `POST /api/cameras/:id/presets/:presetId/goto` | Moves to a saved position |
| `DELETE /api/cameras/:id/presets/:presetId` | Deletes one |

Behaviour:

- Unknown camera id: `404`. Pi not polling: `503` with
  `{ error: "local component unavailable" }`, decided before queueing. Command
  delivered and failed: `502` with the Pi's error. Not delivered: `503`.
- `step`: one in flight per camera. A second one arriving meanwhile is answered
  `429` and dropped, so holding an arrow on a slow link cannot build a queue that
  keeps moving the camera after release.
- Preset names: trimmed, 1–30 characters, unique per camera (`409` otherwise).
- Activity log, new actions in `services/activityLog.js`: `CAMERA_VIEWED` (the
  first stream start of a page visit; the browser sends `reconnect: true` for a
  quality change, a retry or a resume after the idle stop, which are not logged), `CAMERA_MOVED` (at most one entry per user and camera per
  minute, however many steps), `CAMERA_PRESET_USED`, `CAMERA_PRESET_SAVED`,
  `CAMERA_PRESET_DELETED`. Each also gets a label and colour in
  `frontend/src/pages/AllHistoryPage.jsx`, which maps every action for the
  history page.
- The backend never sees or stores video, an address or a camera credential.

### 3.5 Raspberry Pi

**go2rtc** — a new pm2 app, `local-go2rtc`, in `ecosystem.local.config.cjs`.

- `deploy-local.sh` downloads a pinned `go2rtc_linux_arm64` release into
  `localComponent/bin/`, verifies its checksum (kept across deploys, downloaded
  again only when the pinned version changes) and rsyncs it in a step of its
  own, the way it ships the poller binary. `cameras.json` and `bin` join
  `shelly.json` in the main rsync's excludes so `--delete` does not remove the
  Pi's configuration or the binary, and both are added to
  `localComponent/.gitignore` (which today ignores only `.env`, `data` and
  `shelly.json`).
- The `bin` exclude is deliberately unanchored: it also matches `poller/bin/`.
  That fixes a known trap: deploying from a machine without the Go toolchain
  used to delete the Pi's Huawei poller binary in the main rsync and then abort
  at the poller step, stopping solar telemetry. The poller step (3b) also
  changes to skip with a warning when there is no local binary, so the Pi keeps
  the one it has.
- The pm2 app runs `src/camera/go2rtcLauncher.js`, which reads `cameras.json` and
  `.env`, writes `data/go2rtc.yaml` (`data/` is already ignored) and starts the
  binary as a child, forwarding its exit and signals. Credentials are therefore
  written in one place only.
- Generated configuration, in outline (key names to be confirmed against the
  go2rtc documentation when writing the launcher):

```yaml
api:    { listen: "127.0.0.1:1984" }     # never exposed beyond the Pi
rtsp:   { listen: "127.0.0.1:8554" }
webrtc:
  listen: ":8555"                         # TCP and UDP, LAN
  candidates: [ "192.168.1.240:8555", "stun:8555" ]
streams:
  jardin_hd: rtsp://USER:PASS@192.168.1.130:554/stream1
  jardin_sd: rtsp://USER:PASS@192.168.1.130:554/stream2
```

- The launcher URL-encodes the user and the password when it writes them into
  the RTSP URLs, so a password with `@`, `:` or `/` does not break the address.
- `stun:8555` in `candidates` looks useless behind the carrier-grade NAT, and it
  must stay: it puts the Pi's public (Starlink) address in the answer, and
  Phase C depends on it (section 3.6).
- No recording, snapshot or HLS module is configured.
- With `driver: "fake"` and no reachable camera, a stream can be a generated test
  pattern (`"testPattern": true` in `cameras.json`), which needs ffmpeg on the
  machine running go2rtc.
- Checked against go2rtc v1.9.15 (pinned, sha256 from the GitHub release) on
  the Mac, 2026-11-26:
  - the generated keys are accepted as written
  - the test pattern is `ffmpeg:virtual?video=testsrc2&size=720|360#video=h264`
    (720 for HD and 360 for SD, which keeps x264 light on the Pi)
  - `POST /api/webrtc?src=<stream>` with a raw `application/sdp` offer returns
    a raw SDP answer that already carries every candidate, including the
    STUN-discovered public one
  - the source starts on the first viewer; a viewer that never connects is
    dropped after ~20 s and the source closes.
- The launcher idles (logging why) instead of exiting when cameras are off or
  the binary is missing, so pm2 does not restart it in a loop.

**Camera handler** — `localComponent/src/camera/`, loaded by `shellyForwarder.js`
and called from its command loop when `type` is `"camera"`.

| File | Does |
|---|---|
| `config.js` | Reads and validates `cameras.json`, resolves credentials from the environment |
| `commands.js` | Dispatches the actions of 3.2 |
| `go2rtc.js` | `webrtc`: posts the offer to `http://127.0.0.1:1984/api/webrtc?src=<id>_<quality>` and returns the answer |
| `status.js` | The 30 s status report of 3.3 |
| `drivers/index.js` | Picks the driver named in `cameras.json` |
| `drivers/fake.js` | In-memory orientation and positions, for Phase A and for tests |
| `drivers/onvif.js` or `drivers/tapo.js` | The real one, written in Phase B |

Driver interface, the only seam that depends on the real camera:

```js
capabilities()            // { ptz, presets }
step(direction)           // one fixed step; resolves when the camera accepted it
listPresets()             // [{ id, name }]
gotoPreset(id)
savePreset(name)          // { id, name }
deletePreset(id)
```

Rotation is **step-based**: a tap is one step, and holding an arrow repeats steps
from the browser. There is no "start moving" that a lost "stop" could leave
running, so the camera cannot drive itself to an end stop. With ONVIF a step is a
short timed move; with the Tapo local API it is a relative move.

Saved positions live **on the camera**, so they survive a Pi reinstall and match
what the Tapo app shows. The app keeps no copy.

### 3.6 Home-only now, relay later

- `GET /api/cameras/ice` builds the list from the environment. With
  `CAMERA_TURN_URLS` empty it contains only STUN, and the app is effectively
  home-only. A direct connection from outside may occasionally succeed through
  STUN, and it is not relied on.
- With `CAMERA_TURN_URLS` and `CAMERA_TURN_SECRET` set, the list also carries a
  TURN entry. Credentials follow coturn's shared-secret scheme: the username is
  `<expiry timestamp>:<user id>` and the password its HMAC with the secret, valid
  one hour.
- Only the browser needs the relay: it obtains a public relay address, and the
  Pi connects out to it like to any other address. The Pi needs no change for
  Phase C, on one condition: a TURN relay forwards only packets from addresses
  the browser has given it permission for, and the browser gives permission
  only to the addresses in the Pi's answer. The Pi's packets reach the relay
  from Starlink's shared public address, so the answer must carry go2rtc's
  STUN-discovered candidate, which is what `stun:8555` in the generated
  configuration provides (3.5).

### 3.7 Frontend

- `config/modules.js`: a new module `camaras`, label "Cámaras", `VideocamIcon`,
  path `/camaras`, placed after Dispositivos. The mobile bottom navigation is
  built for six modules; adding a seventh needs a check of `Layout.jsx` on a
  narrow phone, and a decision there if it does not fit.
- `App.jsx`: routes `/camaras` and `/camaras/:id`.
- `services/api.js`: the calls of 3.4.

| File | Does |
|---|---|
| `pages/CamarasPage.jsx` | One tile per camera: name, room, online state. No video. One camera only: opens it directly, replacing the history entry (`navigate(..., { replace: true })`) so the back button does not bounce back into the camera |
| `pages/CamaraPage.jsx` | The live view of one camera |
| `components/camera/CameraView.jsx` | The `<video>` element, connection states, SD/HD, sound, fullscreen |
| `components/camera/PtzPad.jsx` | Four arrows over the video |
| `components/camera/PresetBar.jsx` | Saved positions, save and delete |
| `hooks/useCameraStream.js` | The WebRTC session |
| `PortadaPage.jsx` | For `showOnHome` cameras, a shortcut tile that opens the camera |

The session (`useCameraStream`), with the browser's own `RTCPeerConnection` and no
new library:

1. `GET /api/cameras/ice`.
2. Create the connection, add receive-only video and audio, create the offer,
   wait for candidate gathering to finish (at most 2 s).
3. `POST /api/cameras/:id/webrtc` with the offer and the quality; apply the answer.
4. Attach the stream to a muted, inline, autoplaying `<video>`. Sound is turned
   on by the user (browsers refuse autoplay with sound).
5. Close the connection on unmount, on leaving the route, when the page has been
   hidden for 30 s, and after 5 minutes without interaction, following a
   "¿Sigues ahí?" prompt with a 30 s countdown.
6. Changing quality closes the session and opens a new one, sent with
   `reconnect: true`, as are a retry and a resume after the idle stop.

States the user sees:

| Situation | Message |
|---|---|
| Connecting | Spinner over a dark frame |
| Pi not reachable (`localAvailable` false, or `503`) | "El equipo de casa no responde" |
| Camera offline | "Cámara sin conexión" |
| Handshake request fails or times out (the backend allows it up to 15 s) | The error from the backend, with a retry button |
| No connection 10 s after the answer was applied, no relay configured | "No se pudo conectar. La cámara solo está disponible desde la wifi de casa." |
| No connection 10 s after the answer was applied, relay configured | "No se pudo conectar" with a retry button |
| Session ended by the idle timer | "Vista detenida" with a button to resume |

Controls:

- **Arrows**: a tap sends one step. Holding repeats a step every 400 ms, sending
  the next only after the previous one answered. It stops on release, on the
  pointer leaving the button, and on the page losing focus. Arrow keys do the
  same on a desktop. Hidden when the camera reports no `ptz`.
- **Saved positions**: a horizontal row of buttons under the video. "Guardar
  posición" asks for a name. A long press (or an edit toggle on desktop) offers
  delete, with confirmation. Hidden when the camera reports no `presets`.
- **SD / HD**: SD by default on a narrow screen, HD otherwise; the choice is
  remembered per device in `localStorage`.
- **Fullscreen**: the video with the arrows and positions overlaid.

## 4. Testing

| Where | What |
|---|---|
| `backend/src/__tests__/services/localCommands.test.js` | `type` and `data` pass through; the per-command timeout; a command without `type` behaves as before |
| `backend/src/__tests__/routes/cameras.test.js` | Every route: auth, unknown id, Pi unavailable, delivered and failed, the `step` in-flight rule, preset name rules, the ICE list with and without relay settings, the relay credential format, the activity log entries and the once-a-minute rule |
| `backend/src/__tests__/routes/ingestion.test.js` | The camera status route and the 90 s expiry |
| `localComponent` (new, Node's built-in test runner; it has no tests today) | Config validation, command dispatch, the fake driver, the generated go2rtc configuration (no credential written anywhere but that file) |
| `frontend/src/__tests__/` | `CamarasPage`, `CameraView` states with a mocked `RTCPeerConnection`, `PtzPad` hold and release behaviour with fake timers, `PresetBar` |
| By hand | The video itself: no automated test can see a picture |

## 5. Phase A — before the camera arrives

Everything below is built and tested with no camera.

| Step | Work | Done when |
|---|---|---|
| A1 | Command channel: `type`, `data`, per-command timeout (3.2), in the backend and in the Pi's loop | Existing Shelly tests pass unchanged; new tests pass |
| A2 | Configuration: both `cameras.json` files, examples, `.gitignore`, `.env.example` entries (3.1) | A malformed file is reported at start with the offending entry, and on the Pi the Shelly forwarder keeps running with cameras off |
| A3 | Pi camera handler with the fake driver, and the status report (3.3, 3.5) | The fake driver passes its tests; status reaches a local backend |
| A4 | Backend routes, status cache, ICE list, activity log and its history labels (3.4, 3.6) | Route tests pass |
| A5 | go2rtc: launcher, generated configuration, pm2 entry, download step in `deploy-local.sh` (3.5) | On the Mac, go2rtc serves a test pattern and its own page plays it |
| A6 | Frontend: module, pages, session hook, arrows, positions, messages (3.7) | Component tests pass |
| A7 | End to end on the Mac: local backend, the forwarder run locally against it, go2rtc with the test pattern | The app shows the test pattern; arrows and positions drive the fake; closing the view ends go2rtc's source |
| A8 | Deploy the Pi side and the backend, cameras still on `fake` | From a phone on the home Wi-Fi the Cámaras module opens and shows the test pattern (needs ffmpeg on the Pi; without it the page shows "Cámara sin conexión", which is also a valid check of that state) |
| A9 | Documentation: `README.md`, `localComponent/README.md`, `docs/technical/architecture.md`, `docs/technical/api-reference.md`, `docs/diagrams/system-overview.md` | Done 2026-11-26 |

A7 and A8 are where the direct LAN connection is proven, including on an iPhone,
before the camera is involved.

## 6. Phase B — the real camera

### 6.1 Set-up, done by Antonio

1. Add the camera in the Tapo app and connect it to the Wi-Fi.
2. In the camera's advanced settings create the **Camera Account** (a user and a
   password of its own, not the Tapo account's). This enables RTSP and ONVIF.
3. Give the camera a fixed address, if the Starlink router allows a reservation.
   Otherwise note its current address; a change later is one line in
   `cameras.json`.
4. To honour "nothing recorded": no SD card in the camera, and no Tapo Care
   subscription. Detection alerts in the Tapo app are independent of this
   integration and can stay on or off.
5. Put the account in the Pi's `.env` and the address in the Pi's `cameras.json`.

### 6.2 The check, from the Pi

| Question | How | If the answer is not the expected one |
|---|---|---|
| Does RTSP answer on `stream1` and `stream2`? | `ffprobe` each address | Recheck the Camera Account; some firmware needs a restart after creating it |
| Is the video H.264? | `ffprobe` | H.265 does not play over WebRTC in most browsers: change the codec in the Tapo app if it offers it, otherwise go2rtc re-encodes with ffmpeg, at a real CPU cost on the Pi, and HD may have to be dropped |
| Which audio codec? | `ffprobe` | Expected G.711, which WebRTC carries as is. Anything else: go2rtc converts audio only, which is cheap |
| Does go2rtc play both streams? | go2rtc's own page on the Pi, through an SSH tunnel | — |
| Does ONVIF rotation work? | A script calling the ONVIF move on port 2020 | Use the Tapo local API |
| Does ONVIF list, go to, save and delete positions? | The same script | Use the Tapo local API for positions, or for everything |
| If the Tapo local API is needed: does it accept the Camera Account? | A script against the camera's port 443 | Newer firmware asks for "third-party compatibility" to be enabled in the Tapo app, and may want the Tapo account's password instead |
| How far does one step move, and how long does it take? | Timing a few steps | Sets the step size and the 400 ms repeat interval |

Outcome of the check: the driver choice (`onvif`, `tapo`, or ONVIF for rotation
and Tapo for positions), recorded in this document.

#### Results (2026-11-26, from the Pi)

Camera: Tapo C510W, hardware 2.0, firmware 1.3.1 Build 260128, at
`192.168.1.120` (reserved in the router). Ports 554 (RTSP), 2020 (ONVIF), 443
and 8800 open; 80 closed. Ping from the Pi 32–54 ms over Wi-Fi.

| Question | Answer |
|---|---|
| RTSP on `stream1` and `stream2` | Both answer with the Camera Account |
| Video codec | **H.264** High on both: `stream1` 2304×1296 at 24.5 fps, `stream2` 1280×720 at 15 fps. No re-encoding |
| Audio codec | **G.711 A-law** (PCMA), 8 kHz mono, on both. Carried by WebRTC as is |
| go2rtc plays both streams | Yes (temporary run on the Pi, a Raspberry Pi 5, with the generated config): both RTSP sources deliver H.264 and PCMA as soon as a viewer arrives; go2rtc uses ~0% CPU and 26 MB. With no viewer left, the source closes and no RTSP connection to the camera remains. The picture itself is checked in A7 |
| ONVIF | Answers on `http://192.168.1.120:2020/onvif/service` (one endpoint for every service) with WS-Security digest. Media profiles `profile_1` (HD), `profile_2` (SD), `profile_3` (640×360), all sharing PTZ configuration `PTZTOKEN` |
| ONVIF rotation | `RelativeMove` in the generic translation space works on both axes. The camera answers in 86–162 ms and the move ends about 0.6 s later. A step of 0.05 moved pan by 0.048 and tilt by 0.047, and the opposite step came back to exactly the start. `ContinuousMove` and `AbsoluteMove` are also supported (default continuous timeout 180 s, which step-based rotation avoids). `GetStatus` reports the position (range −1…1 on both axes) but `MoveStatus` is always `UNKNOWN` |
| ONVIF positions | `SetPreset` (returns a token: `1`, `2`, …), `GetPresets` (name and position), `GotoPreset` (answers in ~150 ms, lands on the exact position) and `RemovePreset` all work. Names keep accents. At most **8** positions. The camera accepts **duplicate names**, and `RemovePreset` of an unknown token answers success, so the Pi's own checks (unique name, existing id) stay necessary |
| Tapo local API | Not needed |
| Step size and timing | One step = 0.05 in the generic space as a first value; the 400 ms repeat interval fits the ~0.6 s move with the next step sent only after the answer. Tuned in B6 |
| ONVIF positions shown in the Tapo app | Pending: one test position "Prueba Jardín" left on the camera to check |

Optional per-camera keys for this driver in the Pi's `cameras.json`:
`onvifPort` (default 2020), `onvifProfile` (default: the first profile the
camera lists, `profile_1`) and `stepSize` (default 0.05).

**Driver choice: `onvif` for rotation and positions.** The Tapo local API is not
used. The driver also enforces the camera's limit of 8 positions (a 9th save is
answered `409`).

### 6.3 Work

| Step | Work | Done when |
|---|---|---|
| B1 | The check of 6.2, results written here | Done 2026-11-26: `onvif` |
| B2 | The real driver behind the interface of 3.5, with tests against recorded responses | Done 2026-11-26: `drivers/onvif.js`, run against the camera from the Pi (Node 18.19) and tested on its recorded replies in `test/fixtures/onvif/` |
| B3 | Switch `cameras.json` from `fake` to the real driver and the real streams; deploy | Done 2026-11-26 (straight to `onvif`; the fake stage on the Pi was skipped since the camera was already there) |
| B4 | Try it at home, on a laptop and on a phone: video in SD and HD, sound, the four arrows, hold and release, save, go to and delete a position, fullscreen, the idle stop | Done 2026-11-26: video, sound, arrows and saved positions (save, go to, delete) confirmed at home by Antonio |
| B5 | Confirm nothing stays open: with every view closed, go2rtc shows no active source | Confirmed 2026-11-26: no consumers, no source, no RTSP or ONVIF connection |
| B6 | Tune the step size and repeat interval; update the documentation | — |

A second camera afterwards is one entry in each `cameras.json`, its credentials
in `.env` and a restart of `local-go2rtc` and the forwarder.

## 7. Phase C — viewing away from home

No code change. On the AWS server:

1. Install coturn. Configure the shared-secret mode with the value that goes in
   `CAMERA_TURN_SECRET`, the site's domain as realm, the site's certificate for
   TLS, and a small UDP relay port range.
2. Open in the security group: the TURN port over UDP and TCP, the TLS port, and
   the relay range over UDP.
3. Set `CAMERA_TURN_URLS` and `CAMERA_TURN_SECRET` in `backend/.env` and restart
   the backend.
4. Try it from a phone on mobile data.

#### As set up (2026-11-26)

- coturn 4.6.1 (Ubuntu package) on the t2.nano, `/etc/turnserver.conf`
  (root:turnserver 640; original kept as `.dist`). Listens on the private
  address 172.30.2.7 with `external-ip=34.254.228.23/172.30.2.7`: 3478
  UDP/TCP, 5349 TLS, relay ports 49160–49200 UDP. `use-auth-secret`, realm
  `villacautela.com`, quotas 20 sessions in total and 6 per user, and relaying
  to private, loopback, link-local and metadata addresses denied.
- TLS: coturn cannot read Let's Encrypt's key, so
  `/etc/letsencrypt/renewal-hooks/deploy/coturn-certs.sh` copies the
  certificate to `/etc/coturn/certs/` and restarts coturn on each renewal.
- Opened in ufw and in the security group `launch-wizard-5`: 3478/udp,
  3478/tcp, 5349/tcp, 49160–49200/udp.
- `backend/.env`: `CAMERA_TURN_URLS` uses the IPv4 address for plain TURN
  (the domain's AAAA record points to an address the server does not have) and
  the domain for `turns:`, whose certificate check needs the name.
- The Pi needed nothing: its answers already carry its Starlink address
  (`srflx 188.92.253.101`). Starlink maps each destination to a different
  port, which is why a direct connection from outside cannot work and the
  relay is needed; TURN permissions are per IP, so the relay accepts it.

Cost: relayed video leaves AWS as egress, about 0.25 GB per hour in SD and 1 GB
per hour in HD, only while someone watches from outside. Two small additions are
worth making in this phase, and they are the only code in it: default to SD when
the connection in use is relayed, and show that it is relayed.

## 8. Decisions taken

| Decision | Reason |
|---|---|
| WebRTC through go2rtc, not HLS or a stream pushed to AWS | Half a second of latency, which rotation needs to be usable; no re-encoding; no video through the AWS instance |
| The handshake over the existing long-poll channel | One request and one response; no new connection out of the house |
| Step-based rotation | No moving state that a lost message can leave running |
| Saved positions stored on the camera | One source, shared with the Tapo app, nothing to migrate |
| Camera state in memory, no table | Same as the Shelly LAN status; there is no history to keep |
| Every approved user can watch and move | Family app; each use is in the activity log |
| A fake driver and a test pattern | Lets Phase A finish before the camera exists, and stays as the test double |

## 9. Risks

| Risk | Effect | Answer |
|---|---|---|
| The camera sends H.265 only | No picture in most browsers | See 6.2; worst case SD only, re-encoded |
| ONVIF on this model does not cover positions | Positions need the Tapo local API | Planned as the fallback; the interface hides it |
| Neither route exposes saved positions | The feature as described cannot be built | Positions kept by the app instead, replayed as counted steps from a known corner: slower and less exact. Raised with Antonio before building |
| A firmware update changes the Tapo local API | Rotation or positions stop until the driver is updated | Prefer ONVIF wherever it is enough |
| The browser and the Pi do not connect directly on the LAN (Wi-Fi client isolation, mesh quirks) | No video at home | Found in A8, before the camera matters; go2rtc also accepts WebRTC over TCP on the same port |
| Chrome's Local Network Access asks permission before a public HTTPS site reaches a private address; it covers fetch and subresources today and WebRTC is planned | A permission prompt, or no video at home if it is refused | Found in A8 on Chrome desktop and Android; if it appears, the page explains the prompt |
| The camera's address changes | Camera offline | A reservation in the router, or one line in `cameras.json` |
| A seventh module does not fit the mobile bottom navigation | Cramped navigation | Checked in A6; decision taken with Antonio if it does not fit |
