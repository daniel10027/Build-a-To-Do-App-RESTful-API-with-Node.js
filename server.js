const http = require('http');
const { URL } = require('url');

// ─── In-memory data store ──────────────────────────────────────────────────
let tasks = [];
let nextId = 1;

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Send a JSON response with a given status code.
 */
function sendJSON(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data, null, 2));
}

/**
 * Collect the full request body from the stream, then call cb(err, parsedBody).
 */
function parseBody(req, cb) {
  let raw = '';
  req.on('data', (chunk) => {
    raw += chunk.toString();
    // Basic protection against very large payloads
    if (raw.length > 1e6) {
      req.destroy();
      return cb(new Error('Payload too large'), null);
    }
  });
  req.on('end', () => {
    if (!raw) return cb(null, {});
    try {
      cb(null, JSON.parse(raw));
    } catch {
      cb(new Error('Invalid JSON'), null);
    }
  });
  req.on('error', (err) => cb(err, null));
}

/**
 * Extract a numeric :id from a URL pathname like /tasks/3.
 * Returns the id (number) or null if not found / not a number.
 */
function extractId(pathname) {
  const match = pathname.match(/^\/tasks\/(\d+)$/);
  return match ? parseInt(match[1], 10) : null;
}

// ─── Route Handlers ───────────────────────────────────────────────────────────

// GET /tasks — return all tasks
function getAllTasks(req, res) {
  sendJSON(res, 200, tasks);
}

// GET /tasks/:id — return a single task
function getTaskById(req, res, id) {
  const task = tasks.find((t) => t.id === id);
  if (!task) {
    return sendJSON(res, 404, { error: `Task with id ${id} not found.` });
  }
  sendJSON(res, 200, task);
}

// POST /tasks — create a new task
function createTask(req, res) {
  parseBody(req, (err, body) => {
    if (err) {
      return sendJSON(res, 400, { error: err.message });
    }

    const { title, completed } = body;

    // Validation: title is required and must be a non-empty string
    if (!title || typeof title !== 'string' || title.trim() === '') {
      return sendJSON(res, 400, {
        error: 'Validation error: "title" is required and must be a non-empty string.',
      });
    }

    const newTask = {
      id: nextId++,
      title: title.trim(),
      completed: typeof completed === 'boolean' ? completed : false,
    };

    tasks.push(newTask);
    sendJSON(res, 201, newTask);
  });
}

// PUT /tasks/:id — fully update an existing task
function updateTask(req, res, id) {
  const index = tasks.findIndex((t) => t.id === id);
  if (index === -1) {
    return sendJSON(res, 404, { error: `Task with id ${id} not found.` });
  }

  parseBody(req, (err, body) => {
    if (err) {
      return sendJSON(res, 400, { error: err.message });
    }

    const { title, completed } = body;

    // Validate title if provided
    if (title !== undefined) {
      if (typeof title !== 'string' || title.trim() === '') {
        return sendJSON(res, 400, {
          error: 'Validation error: "title" must be a non-empty string.',
        });
      }
    }

    // Validate completed if provided
    if (completed !== undefined && typeof completed !== 'boolean') {
      return sendJSON(res, 400, {
        error: 'Validation error: "completed" must be a boolean.',
      });
    }

    // Apply updates
    if (title !== undefined) tasks[index].title = title.trim();
    if (completed !== undefined) tasks[index].completed = completed;

    sendJSON(res, 200, tasks[index]);
  });
}

// DELETE /tasks/:id — remove a task
function deleteTask(req, res, id) {
  const index = tasks.findIndex((t) => t.id === id);
  if (index === -1) {
    return sendJSON(res, 404, { error: `Task with id ${id} not found.` });
  }

  const deleted = tasks.splice(index, 1)[0];
  sendJSON(res, 200, { message: `Task "${deleted.title}" deleted successfully.`, task: deleted });
}

// ─── Main Router ──────────────────────────────────────────────────────────────

const server = http.createServer((req, res) => {
  // Parse the URL to get a clean pathname (strips query string)
  const base = `http://${req.headers.host || 'localhost'}`;
  const { pathname } = new URL(req.url, base);
  const method = req.method.toUpperCase();

  // ── OPTIONS — CORS preflight (required for browser fetch from file://) ────
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin':  '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  // ── GET /tasks ────────────────────────────────────────────────────────────
  if (method === 'GET' && pathname === '/tasks') {
    return getAllTasks(req, res);
  }

  // ── GET /tasks/:id ────────────────────────────────────────────────────────
  if (method === 'GET' && extractId(pathname) !== null) {
    return getTaskById(req, res, extractId(pathname));
  }

  // ── POST /tasks ───────────────────────────────────────────────────────────
  if (method === 'POST' && pathname === '/tasks') {
    return createTask(req, res);
  }

  // ── PUT /tasks/:id ────────────────────────────────────────────────────────
  if (method === 'PUT' && extractId(pathname) !== null) {
    return updateTask(req, res, extractId(pathname));
  }

  // ── DELETE /tasks/:id ─────────────────────────────────────────────────────
  if (method === 'DELETE' && extractId(pathname) !== null) {
    return deleteTask(req, res, extractId(pathname));
  }

  // ── 404 — No route matched ────────────────────────────────────────────────
  sendJSON(res, 404, {
    error: `Route ${method} ${pathname} not found.`,
    availableRoutes: [
      'GET    /tasks',
      'GET    /tasks/:id',
      'POST   /tasks',
      'PUT    /tasks/:id',
      'DELETE /tasks/:id',
    ],
  });
});

// ─── Start ────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`To-Do API server running at http://localhost:${PORT}`);
  console.log('Available routes:');
  console.log('  GET    /tasks');
  console.log('  GET    /tasks/:id');
  console.log('  POST   /tasks');
  console.log('  PUT    /tasks/:id');
  console.log('  DELETE /tasks/:id');
});
