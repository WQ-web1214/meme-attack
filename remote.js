const $ = id => document.getElementById(id);
let socket = null;
function setStatus(text, cls="") { $("status").textContent = text; $("status").className = `status ${cls}`; }
$("connect").onclick = () => {
  const url = $("server").value.trim().replace(/\/+$/, "");
  const key = $("key").value;
  if (!url || !key) return setStatus("請填入網址與管理金鑰", "bad");
  if (socket) socket.disconnect();
  socket = io(url, { auth: { role: "remote", key }, transports: ["websocket", "polling"] });
  socket.on("connect", () => { setStatus("已連線", "good"); socket.emit("devices:request"); });
  socket.on("connect_error", e => setStatus(e.message || "連線失敗", "bad"));
  socket.on("disconnect", () => setStatus("連線中斷", "bad"));
  socket.on("devices:list", list => {
    const select = $("target"), previous = select.value;
    select.innerHTML = '<option value="all">所有在線裝置</option>';
    list.forEach(d => {
      const opt = document.createElement("option");
      opt.value = d.id; opt.textContent = `${d.name}（${d.room}）`;
      select.appendChild(opt);
    });
    if ([...select.options].some(o => o.value === previous)) select.value = previous;
  });
  socket.on("attack:result", r => $("message").textContent = r.message);
};
async function upload(field) {
  const file = $(field).files[0];
  if (!file) return "";
  const fd = new FormData(); fd.append(field, file);
  const response = await fetch(($("server").value.trim().replace(/\/+$/, "")) + "/api/upload", {
    method: "POST", headers: { "x-admin-key": $("key").value }, body: fd
  });
  if (!response.ok) throw new Error("上傳失敗，請檢查金鑰、檔案格式與 20MB 大小限制。");
  const result = await response.json(); return result[field] || "";
}
$("attack").onclick = async () => {
  if (!socket?.connected) return $("message").textContent = "請先連線。";
  $("attack").disabled = true; $("message").textContent = "正在上傳素材…";
  try {
    const [image, audio] = await Promise.all([upload("image"), upload("audio")]);
    socket.emit("attack", { target: $("target").value, title: $("title").value,
      effect: $("effect").value, duration: Number($("duration").value), image, audio });
  } catch (e) { $("message").textContent = e.message; }
  finally { $("attack").disabled = false; }
};