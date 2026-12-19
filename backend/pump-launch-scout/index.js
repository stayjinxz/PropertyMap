"use strict";

const http = require("node:http");
const WebSocket = require("ws");

const PORT = Number(process.env.PORT || 3000);
const FEED_URL = "wss://pumpportal.fun/api/data";
const RECONNECT_MS = 3000;
const SEEN_LIMIT = 5000;

let socket;
let reconnectTimer;
let lastMessageAt = null;
let connected = false;
let received = 0;
const seen = new Set();

function log(event, details = {}) {
  console.log(JSON.stringify({ time: new Date().toISOString(), event, ...details }));
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, RECONNECT_MS);
}

function connect() {
  log("feed_connecting", { url: FEED_URL });
  socket = new WebSocket(FEED_URL);

  socket.on("open", () => {
    connected = true;
    log("feed_connected");
    socket.send(JSON.stringify({ method: "subscribeNewToken" }));
    log("subscribed", { channel: "new_tokens" });
  });

  socket.on("message", (raw) => {
    lastMessageAt = new Date().toISOString();
    received += 1;
    let event;
    try {
      event = JSON.parse(raw.toString());
    } catch {
      log("feed_non_json_message");
      return;
    }

    const mint = event.mint || event.token?.mint || event.data?.mint;
    if (mint) {
      if (seen.has(mint)) return;
      seen.add(mint);
      if (seen.size > SEEN_LIMIT) seen.delete(seen.values().next().value);
    }

    // Intentionally logs discovery only. No trading or wallet signing is enabled.
    log("new_token_event", {
      mint: mint || null,
      name: event.name || event.token?.name || null,
      symbol: event.symbol || event.token?.symbol || null,
      signature: event.signature || null,
      uri: event.uri || null,
      raw: mint ? undefined : event
    });
  });

  socket.on("error", (error) => {
    log("feed_error", { message: error.message });
  });

  socket.on("close", (code, reason) => {
    connected = false;
    log("feed_closed", { code, reason: reason.toString() });
    scheduleReconnect();
  });
}

const server = http.createServer((req, res) => {
  if (req.url === "/health") {
    const body = {
      service: "PUMP LAUNCH SCOUT",
      status: connected ? "connected" : "disconnected",
      connected,
      lastMessageAt,
      messagesReceived: received,
      mode: "MONITOR_ONLY",
      tradingEnabled: false,
      approvalRequired: true
    };
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(body));
    return;
  }
  res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
  res.end("PUMP LAUNCH SCOUT is running. See /health.\n");
});

server.listen(PORT, () => {
  log("http_server_listening", { port: PORT });
  connect();
});

function shutdown() {
  log("shutdown");
  if (reconnectTimer) clearTimeout(reconnectTimer);
  if (socket && socket.readyState === WebSocket.OPEN) socket.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
