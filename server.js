require("dotenv").config();
const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const multer = require("multer");
const { Server } = require("socket.io");

const PORT = Number(process.env.PORT || 3000);
const ADMIN_KEY = process.env.ADMIN_KEY || "";
const RECEIVER_KEY = process.env.RECEIVER_KEY || "";
if (ADMIN_KEY.length < 32 || RECEIVER_KEY.length < 32) {
  console.error("ERROR: Set ADMIN_KEY and RECEIVER_KEY to different secrets of at least 32 characters in .env");
  process.exit(1);
}

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 10 * 1024 * 1024 });
const uploadDir = path.resolve(process.env.UPLOAD_DIR || "uploads");
fs.mkdirSync(uploadDir, { recursive: true });

app.use(express.json({ limit: "1mb" }));
app.get("/remote.html", (_req, res) => res.sendFile(path.join(__dirname, "remote.html")));
app.get("/receiver.html", (_req, res) => res.sendFile(path.join(__dirname, "receiver.html")));
app.get("/remote.js", (_req, res) => res.sendFile(path.join(__dirname, "remote.js")));
app.get("/receiver.js", (_req, res) => res.sendFile(path.join(__dirname, "receiver.js")));
app.get("/style.css", (_req, res) => res.sendFile(path.join(__dirname, "style.css")));
app.use("/uploads", express.static(uploadDir, { fallthrough: false, maxAge: "1h" }));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 10);
    cb(null, `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${ext}`);
  }
});
const allowed = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "audio/mpeg", "audio/wav", "audio/ogg", "audio/mp4"]);
const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024, files: 2 },
  fileFilter: (_req, file, cb) => cb(null, allowed.has(file.mimetype))
});

const devices = new Map();
const safeEqual = (a, b) => {
  const aa = Buffer.from(String(a || ""));
  const bb = Buffer.from(String(b || ""));
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
};
const clean = (s, n = 48) => String(s || "").replace(/[<>]/g, "").trim().slice(0, n);

io.use((socket, next) => {
  const { role, key } = socket.handshake.auth || {};
  const valid = role === "remote" ? safeEqual(key, ADMIN_KEY)
    : role === "receiver" ? safeEqual(key, RECEIVER_KEY) : false;
  if (!valid) return next(new Error("驗證失敗：請檢查金鑰"));
  if (role === "receiver" && devices.size > 0) return next(new Error("目前已有一台接收電腦在線，請先讓它離線。"));
  next();
});

io.on("connection", socket => {
  const role = socket.handshake.auth.role;
  if (role === "receiver") {
    // Classroom mode: the auth middleware permits exactly one active receiver.
    const name = clean(socket.handshake.auth.name || "課堂接收電腦");
    const room = clean(socket.handshake.auth.room || "classroom", 32) || "classroom";
    const device = { id: socket.id, name, room, connectedAt: Date.now(), type: "single-classroom-receiver" };
    devices.set(socket.id, device);
    socket.join(`room:${room}`);
    socket.emit("receiver:ready", { id: socket.id, name, room });
    broadcastDevices();
    socket.on("disconnect", () => {
      devices.delete(socket.id);
      broadcastDevices();
    });
  } else {
    socket.on("devices:request", () => socket.emit("devices:list", [...devices.values()]));
    socket.on("attack", payload => {
      const data = {
        title: clean(payload?.title || "MEME ATTACK!", 80),
        effect: ["pop", "shake", "glitch"].includes(payload?.effect) ? payload.effect : "pop",
        duration: Math.min(30000, Math.max(1000, Number(payload?.duration) || 7000)),
        image: typeof payload?.image === "string" ? payload.image : "",
        audio: typeof payload?.audio === "string" ? payload.audio : ""
      };
      if (!data.image && !data.audio) {
        socket.emit("attack:result", { ok: false, message: "請先上傳圖片/GIF 或音效。" });
        return;
      }
      const target = clean(payload?.target || "all", 100);
      if (target === "all") {
        const active = [...devices.keys()][0];
        if (!active) {
          socket.emit("attack:result", { ok: false, message: "目前沒有接收電腦在線。" });
          return;
        }
        io.to(active).emit("attack:incoming", data);
      } else if (devices.has(target)) {
        io.to(target).emit("attack:incoming", data);
      } else {
        socket.emit("attack:result", { ok: false, message: "目標裝置已離線，請重新整理裝置清單。" });
        return;
      }
      socket.emit("attack:result", { ok: true, message: "攻擊已送出！" });
    });
  }
});

function broadcastDevices() {
  const list = [...devices.values()];
  for (const s of io.sockets.sockets.values()) {
    if (s.handshake.auth?.role === "remote") s.emit("devices:list", list);
  }
}

app.get("/health", (_req, res) => res.json({ ok: true, version: "3.0.0-classroom", mode: "single-receiver" }));
app.post("/api/upload", upload.fields([{ name: "image", maxCount: 1 }, { name: "audio", maxCount: 1 }]), (req, res) => {
  if (!safeEqual(req.headers["x-admin-key"], ADMIN_KEY)) return res.status(401).json({ error: "管理金鑰錯誤" });
  const result = {};
  for (const field of ["image", "audio"]) {
    if (req.files?.[field]?.[0]) result[field] = `/uploads/${req.files[field][0].filename}`;
  }
  res.json(result);
});
app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "remote.html")));

server.listen(PORT, () => console.log(`Meme Attack v3 server listening on http://localhost:${PORT}`));
