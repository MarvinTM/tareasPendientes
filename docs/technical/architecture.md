# Technical Architecture

## System Overview

Tareas Pendientes is a full-stack web application following a client-server architecture with real-time communication capabilities.

```
┌─────────────────────────────────────────────────────────────────┐
│                          Client Layer                            │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │              React SPA (Vite)                            │    │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────────────────┐   │    │
│  │  │  Pages   │  │Components│  │      Contexts        │   │    │
│  │  └──────────┘  └──────────┘  │  (Auth + Socket)     │   │    │
│  │                              └──────────────────────┘   │    │
│  └─────────────────────────────────────────────────────────┘    │
│                          │ HTTP/WebSocket                        │
└──────────────────────────┼──────────────────────────────────────┘
                           │
┌──────────────────────────┼──────────────────────────────────────┐
│                     Server Layer                                 │
│  ┌───────────────────────┼─────────────────────────────────┐    │
│  │              Express.js Server                           │    │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────────────────┐   │    │
│  │  │  Routes  │  │Middleware│  │      Services        │   │    │
│  │  │  (API)   │  │ (Auth)   │  │ (Email, Generator)   │   │    │
│  │  └──────────┘  └──────────┘  └──────────────────────┘   │    │
│  │                      │                                   │    │
│  │              ┌───────┴───────┐                          │    │
│  │              │   Socket.io   │                          │    │
│  │              └───────────────┘                          │    │
│  └─────────────────────────────────────────────────────────┘    │
│                          │ Prisma ORM                            │
└──────────────────────────┼──────────────────────────────────────┘
                           │
┌──────────────────────────┼──────────────────────────────────────┐
│                     Data Layer                                   │
│              ┌───────────┴───────────┐                          │
│              │     PostgreSQL        │                          │
│              └───────────────────────┘                          │
└─────────────────────────────────────────────────────────────────┘
```

## Technology Stack

### Frontend
| Technology | Version | Purpose |
|------------|---------|---------|
| React | 18.3.1 | UI component library |
| Vite | 5.4.10 | Build tool and dev server |
| Material-UI (MUI) | 6.1.6 | UI component framework |
| Emotion | 11.13.x | CSS-in-JS styling |
| React Router | 6.28.0 | Client-side routing |
| Axios | 1.7.7 | HTTP client |
| Socket.io Client | 4.8.3 | Real-time communication |
| @hello-pangea/dnd | 17.0.0 | Drag-and-drop functionality |

### Backend
| Technology | Version | Purpose |
|------------|---------|---------|
| Node.js | 18+ | JavaScript runtime |
| Express | 4.21.1 | Web framework |
| Prisma | 5.22.0 | ORM and database toolkit |
| PostgreSQL | - | Relational database |
| Passport | 0.7.0 | Authentication middleware |
| passport-google-oauth20 | 2.0.0 | Google OAuth strategy |
| JWT (jsonwebtoken) | 9.0.2 | Token-based authentication |
| Socket.io | 4.8.3 | Real-time server |
| Nodemailer | 7.0.12 | Email sending |

### DevOps
| Technology | Purpose |
|------------|---------|
| PM2 | Process management (production) |
| Nginx | Reverse proxy (production) |
| Let's Encrypt | SSL certificates |
| Nodemon | Development auto-reload |

## Project Structure

```
tareasPendientes/
├── backend/
│   ├── src/
│   │   ├── config/
│   │   │   └── passport.js       # OAuth configuration + Prisma client
│   │   ├── middleware/
│   │   │   ├── auth.js           # JWT authentication middleware
│   │   │   └── admin.js          # Admin authorization middleware
│   │   ├── routes/
│   │   │   ├── auth.js           # Authentication endpoints
│   │   │   ├── tasks.js          # Task CRUD operations
│   │   │   ├── periodicTasks.js  # Recurring task management
│   │   │   ├── categories.js     # Category management
│   │   │   ├── users.js          # User listing and scores
│   │   │   ├── admin.js          # Admin-only operations
│   │   │   └── history.js        # Task history queries
│   │   ├── services/
│   │   │   ├── email.js          # Email notification service
│   │   │   ├── taskGenerator.js  # Periodic task generation
│   │   │   └── taskHistory.js    # History logging service
│   │   ├── socket.js             # Socket.io management
│   │   └── index.js              # Server entry point
│   ├── prisma/
│   │   └── schema.prisma         # Database schema
│   └── package.json
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── TaskBoard.jsx     # Main Kanban board
│   │   │   ├── TaskColumn.jsx    # Status column container
│   │   │   ├── TaskCard.jsx      # Individual task card
│   │   │   ├── TaskDialog.jsx    # Task create/edit modal
│   │   │   ├── CategoryDialog.jsx# Category management modal
│   │   │   ├── Layout.jsx        # App shell with navigation
│   │   │   ├── AppLogo.jsx       # Logo component
│   │   │   └── UserAvatar.jsx    # User avatar display
│   │   ├── contexts/
│   │   │   ├── AuthContext.jsx   # Authentication state
│   │   │   └── SocketContext.jsx # WebSocket connection
│   │   ├── pages/
│   │   │   ├── MainPage.jsx      # Kanban board page
│   │   │   ├── LoginPage.jsx     # Login page
│   │   │   ├── AdminPage.jsx     # User management
│   │   │   ├── CategoriesAdminPage.jsx
│   │   │   ├── PeriodicTasksPage.jsx
│   │   │   ├── ScoreboardPage.jsx
│   │   │   ├── TaskHistoryPage.jsx
│   │   │   └── AllHistoryPage.jsx
│   │   ├── services/
│   │   │   └── api.js            # Axios HTTP client
│   │   ├── App.jsx               # Root component + routing
│   │   └── main.jsx              # React entry point
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
│
├── ecosystem.config.cjs          # PM2 configuration
├── nginx.example.conf            # Nginx template
├── deploy.sh                     # Deployment script
└── README.md
```

## Design Patterns

### Frontend Patterns

#### 1. Context Pattern (State Management)
The application uses React Context for global state:

```javascript
// AuthContext - Manages authentication state
const AuthContext = createContext(null);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // ... authentication logic
}

// SocketContext - Manages WebSocket connection
const SocketContext = createContext(null);
export function SocketProvider({ children }) {
  const [socket, setSocket] = useState(null);
  // ... socket management
}
```

**Usage**: Components access global state via custom hooks (`useAuth`, `useSocket`).

#### 2. Container/Presentational Pattern
- **Container Components** (Pages): Handle data fetching, state, business logic
- **Presentational Components**: Render UI based on props

#### 3. Compound Component Pattern
Used in the Kanban board structure:
- `TaskBoard` → `TaskColumn` → `TaskCard`

### Backend Patterns

#### 1. Route-Controller-Service Pattern
```
Request → Route → Middleware → Service → Database
                                ↓
Response ← Route ← Middleware ← Service ← Database
```

- **Routes**: Define endpoints and HTTP methods
- **Middleware**: Authentication, authorization, validation
- **Services**: Business logic (email, task generation, history)

#### 2. Repository Pattern (via Prisma)
Prisma provides a repository-like interface for database operations:
```javascript
// Direct database access through Prisma client
const tasks = await prisma.task.findMany({
  include: { createdBy: true, assignedTo: true }
});
```

#### 3. Middleware Chain Pattern
```javascript
router.post('/', authenticateToken, requireAdmin, async (req, res) => {
  // Only authenticated admins reach here
});
```

#### 4. Observer Pattern (Real-time Updates)
Socket.io implements publish-subscribe for real-time updates:
```javascript
// Publisher (backend)
emitTaskUpdate('task:created', task);

// Subscriber (frontend)
socket.on('task:created', (task) => {
  setTasks(prev => ({ ...prev, Nueva: [task, ...prev.Nueva] }));
});
```

#### 5. Lazy Initialization Pattern
Periodic tasks are generated lazily when the task board is loaded:
```javascript
router.get('/', authenticateToken, async (req, res) => {
  await generatePeriodicTasks(req.user);  // Lazy generation
  const tasks = await prisma.task.findMany({...});
});
```

## Security Architecture

### Authentication Flow
```
┌────────┐     ┌─────────┐     ┌────────┐     ┌─────────┐
│ Client │────►│ Backend │────►│ Google │────►│ Backend │
│        │     │ /google │     │ OAuth  │     │/callback│
└────────┘     └─────────┘     └────────┘     └────┬────┘
                                                   │
     ┌─────────────────────────────────────────────┘
     │ JWT in HTTP-only cookie
     ▼
┌────────┐
│ Client │ (Authenticated)
└────────┘
```

### Security Measures

1. **HTTP-Only Cookies**: JWT stored in HTTP-only cookies (not accessible via JavaScript)
2. **SameSite Cookies**: Protection against CSRF
3. **Secure Cookies**: HTTPS-only in production
4. **Admin Authorization**: Middleware checks admin status for restricted routes
5. **User Approval**: Two-step registration (register → admin approval)
6. **Input Validation**: Server-side validation for all inputs

## Data Flow

### Task Creation Flow
```
User Action: Create Task
        │
        ▼
┌───────────────┐
│  TaskDialog   │
│  (Frontend)   │
└───────┬───────┘
        │ POST /api/tasks
        ▼
┌───────────────┐     ┌───────────────┐
│  tasks.js     │────►│ taskHistory   │
│  (Route)      │     │ (Service)     │
└───────┬───────┘     └───────────────┘
        │
        ├───────────────────┐
        ▼                   ▼
┌───────────────┐   ┌───────────────┐
│   Prisma      │   │   email.js    │
│   (DB Save)   │   │ (Notification)│
└───────┬───────┘   └───────────────┘
        │
        ▼
┌───────────────┐
│   socket.js   │
│  (Broadcast)  │
└───────┬───────┘
        │ task:created
        ▼
┌───────────────┐
│ All Connected │
│    Clients    │
└───────────────┘
```

## Deployment Architecture

### Production Setup
```
Internet
    │
    ▼
┌─────────────────┐
│     Nginx       │
│ (Reverse Proxy) │
│  + SSL (Let's   │
│    Encrypt)     │
└────────┬────────┘
         │
    ┌────┴────┐
    │         │
    ▼         ▼
┌───────┐ ┌───────────┐
│Static │ │  Node.js  │
│Files  │ │  (PM2)    │
│(dist/)│ │Port 3001  │
└───────┘ └─────┬─────┘
                │
                ▼
         ┌────────────┐
         │ PostgreSQL │
         └────────────┘
```

### Environment Configuration

**Backend** (`backend/.env`):
```
DATABASE_URL=postgresql://...
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
JWT_SECRET=...
ADMIN_EMAILS=admin@example.com
FRONTEND_URL=https://yourdomain.com
PORT=3001
EMAIL_USER=...           # Optional
EMAIL_APP_PASSWORD=...   # Optional
```

**Frontend** (`frontend/.env`):
```
VITE_API_URL=https://yourdomain.com
VITE_GOOGLE_CLIENT_ID=...
```

### Shelly device metadata

`backend/config/shelly.json` is the source of truth for application-level device behavior. Devices default to persistent toggle control. Momentary relays use `controlMode: "pulse"`; the backend sends a one-shot `turn=on` command and does not interpret the relay's brief `on` state as a persistent device state. Set `showOnHome: true` to include a device on the Portada overview. Pulse devices cannot be assigned activation plans.

A device entry can also declare `kind: "sensor"` (default `"relay"`), which makes it read-only: toggle, pulse and activation-plan endpoints answer `400`, and `fetchAllStatuses()` skips the relay poll for it entirely. The only sensor family implemented is `sensor.type: "flow"` — a pulse water meter on the counter input of a Shelly Plus Uni — with `sensor.pulsesPerLitre` as the calibration factor and `sensor.maxLitresPerMinute` as the plausibility limit. See the README for the full field reference.

### Flow sensor data path

```
Shelly Plus Uni (input:2, type "count")
        │  GET /rpc/Input.GetStatus?id=2   (LAN, Raspberry Pi)
        ▼
localComponent/src/shellyForwarder.js
        │  POST /api/ingestion/flow        (API key, retries)
        ▼
backend/src/services/flowIngestion.js ──► PostgreSQL (FlowReading)
        │                              └─► flowStatus.js (in-memory cache)
        │  emitFlowData() → socket "flow:data"
        ▼
frontend: AguaPage, DevicesPage, PortadaPage
```

Design decisions worth keeping in mind:

- **Polling from the Pi, not webhooks from the Shelly.** No API key on the device, no dependency on the Shelly reaching the public backend, and it reuses the forwarder infrastructure `deploy-local.sh` already ships.
- **Raw counter in, litres out.** `FlowReading` stores `pulsesTotal` exactly as reported plus the `pulsesDelta` since the previous reading, so aggregations are a plain `SUM` and recalibration recomputes history instead of leaving a step in it.
- **Deltas are computed at ingest**, from the in-memory cache (or the database on a cold start). A counter that goes backwards is a device reset: `counterReset` is set and the whole total is attributed to that interval.
- **Implausible deltas are dropped** (`pulsesDelta = 0`, warning logged) rather than stored, the same defensive stance `forwarder.js` takes with inverter readings.
- **Offline is recorded, not implied.** An unreachable sensor stores a row with `online: false`, so "sin conexión" is distinguishable from "the forwarder was down".

### Camera live view

Design and decisions: `docs/plans/tapo-camera.md`.

```
Tapo C510W ── RTSP ──► go2rtc on the Pi ══ WebRTC, direct on the LAN ══► browser (CamaraPage)
     ▲                      ▲
     │ ONVIF                │ offer → answer
     │                      │
localComponent camera handler ◄── long-poll command channel ◄── backend routes/cameras.js ◄── REST
```

- **Video never passes through the backend.** The browser sends one WebRTC
  offer to `POST /api/cameras/:id/webrtc`; the backend queues it as a
  `type: "camera"` command on the existing long-poll channel
  (`services/localCommands.js`, now with per-command timeouts and a `data`
  result); the Pi hands it to go2rtc and returns the answer. The browser then
  connects straight to the Pi's LAN address.
- **Home-only by default.** The house is behind Starlink's CGNAT, so from
  outside the connection only works through a TURN relay. `GET /api/cameras/ice`
  adds one, with coturn shared-secret credentials, when `CAMERA_TURN_URLS` and
  `CAMERA_TURN_SECRET` are set; no code change is needed.
- **Step-based rotation.** Each arrow press is one ONVIF `RelativeMove`; a held
  arrow repeats, never sending the next step before the previous answered, and
  the backend refuses a second concurrent step per camera (`429`). No
  "move until stop" state exists that a lost message could leave running.
- **Saved positions live on the camera** (ONVIF presets, shared with the Tapo
  app, at most 8). The app keeps no copy.
- **State in memory only**: camera status (`services/cameraStatus.js`, 90 s
  freshness) and the step/activity-log throttles. No Prisma model.
- **Activity log**: `CAMERA_VIEWED` (first stream of a page visit),
  `CAMERA_MOVED` (at most once per user and camera per minute),
  `CAMERA_PRESET_USED`, `CAMERA_PRESET_SAVED`, `CAMERA_PRESET_DELETED`.
