const $ = id => document.getElementById(id);
let socket = null, endTimer = null;
function stopAttack() {
  clearTimeout(endTimer); $("attackAudio").pause(); $("attackAudio").currentTime = 0;
  $("overlay").classList.add("hidden"); $("attackImage").hidden = true;
  $("attackImage").src = ""; $("attackAudio").removeAttribute("src");
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
document.addEventListener("keydown", e => { if (e.key === "Escape") stopAttack(); });
$("connect").onclick = () => {
  const url = $("server").value.trim().replace(/\/+$/, "");
  socket?.disconnect();
  socket = io(url, { auth: { role: "receiver", key: $("key").value, name: $("name").value, room: $("room").value } });
  socket.on("connect", () => { $("status").textContent = "已連線，待命中"; $("status").className = "status good"; });
  socket.on("connect_error", e => { $("status").textContent = e.message; $("status").className = "status bad"; });
  socket.on("receiver:busy", info => { $("status").textContent = info.message; $("status").className = "status bad"; });
  socket.on("disconnect", () => { $("status").textContent = "連線中斷"; $("status").className = "status bad"; stopAttack(); });
  socket.on("receiver:ready", () => { if (window.memeDesktop?.minimizeToTray) window.memeDesktop.minimizeToTray(); });
  socket.on("attack:incoming", data => {
    clearTimeout(endTimer);
    $("attackTitle").textContent = data.title || "MEME ATTACK!";
    $("attackBox").className = `attack-box ${data.effect || "pop"}`;
    if (data.image) { $("attackImage").src = data.image; $("attackImage").hidden = false; }
    $("overlay").classList.remove("hidden");
    // Overlay fills the browser viewport. Fullscreen requires prior user permission.
    if (data.audio) { $("attackAudio").src = data.audio; $("attackAudio").play().catch(() => {}); }
    endTimer = setTimeout(stopAttack, data.duration || 7000);
  });
};
$("enablePlayback").onclick = async () => {
  try {
    await document.documentElement.requestFullscreen();
    const audio = $("attackAudio");
    audio.muted = true;
    await audio.play().catch(() => {});
    audio.pause();
    audio.currentTime = 0;
    audio.muted = false;
    $("status").textContent = "已啟用全螢幕與音效，接收器待命中";
    $("status").className = "status good";
  } catch (e) {
    $("status").textContent = "瀏覽器未允許全螢幕，收到效果時仍會在頁面內顯示。";
    $("status").className = "status bad";
  }
};
