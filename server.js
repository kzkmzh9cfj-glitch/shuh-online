const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static("public"));
app.get("/health", (_req, res) => res.json({ ok: true, service: "shuh-online" }));

const rooms = new Map();
const MAX_PLAYERS = 4;

function makeCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;
  do {
    code = Array.from({ length: 5 }, () => alphabet[crypto.randomInt(alphabet.length)]).join("");
  } while (rooms.has(code));
  return code;
}

function publicRoom(room) {
  return {
    code: room.code,
    players: room.players.map((p) => ({ id: p.id, nickname: p.nickname, host: p.host })),
    maxPlayers: MAX_PLAYERS,
    status: room.status
  };
}

function emitRoom(room) {
  io.to(room.code).emit("room:update", publicRoom(room));
}

io.on("connection", (socket) => {
  socket.on("room:create", ({ nickname } = {}, ack = () => {}) => {
    const cleanName = String(nickname || "Игрок").trim().slice(0, 24) || "Игрок";
    const code = makeCode();
    const room = {
      code,
      status: "waiting",
      players: [{ id: socket.id, nickname: cleanName, host: true }]
    };
    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;
    ack({ ok: true, room: publicRoom(room) });
    emitRoom(room);
  });

  socket.on("room:join", ({ code, nickname } = {}, ack = () => {}) => {
    const roomCode = String(code || "").trim().toUpperCase();
    const room = rooms.get(roomCode);
    if (!room) return ack({ ok: false, error: "Комната не найдена." });
    if (room.status !== "waiting") return ack({ ok: false, error: "Игра уже началась." });
    if (room.players.length >= MAX_PLAYERS) return ack({ ok: false, error: "Комната заполнена." });

    const cleanName = String(nickname || "Игрок").trim().slice(0, 24) || "Игрок";
    room.players.push({ id: socket.id, nickname: cleanName, host: false });
    socket.join(roomCode);
    socket.data.roomCode = roomCode;
    ack({ ok: true, room: publicRoom(room) });
    emitRoom(room);
  });

  socket.on("room:leave", () => {
    leaveRoom(socket);
  });

  socket.on("disconnect", () => {
    leaveRoom(socket);
  });
});

function leaveRoom(socket) {
  const code = socket.data.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  socket.leave(code);
  socket.data.roomCode = null;
  if (!room) return;

  room.players = room.players.filter((p) => p.id !== socket.id);
  if (room.players.length === 0) {
    rooms.delete(code);
    return;
  }
  if (!room.players.some((p) => p.host)) room.players[0].host = true;
  emitRoom(room);
}

const port = process.env.PORT || 3000;
server.listen(port, "0.0.0.0", () => {
  console.log(`ШУХ Online server listening on ${port}`);
});
