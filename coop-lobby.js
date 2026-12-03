"use strict";
const el = id => document.getElementById(id);
const status = text => { el("status").textContent = text; };
const errors = {
  already_connected: "此帳號已在連線測試頁登入。",
  already_in_room: "請先離開目前的房間。",
  room_missing: "找不到此房間，請確認邀請碼。",
  room_full: "房間已滿（最多 4 人）。",
  not_in_room: "請先加入房間。",
  bad_message: "不支援的操作。"
};
let token = null, socket = null, myId = null, room = null;
function send(body) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(body));
}
function showRoom(replacement) {
  room = replacement;
  el("room").hidden = !room;
  el("create").disabled = !!room;
  el("join").disabled = !!room;
  el("code").disabled = !!room;
  if (!room) { el("members").replaceChildren(); return; }
  el("invite").textContent = room.code;
  const mine = room.members.find(p => p.id === myId);
  el("ready").textContent = mine?.ready ? "取消準備" : "準備完成";
  el("members").replaceChildren(...room.members.map(p => {
    const li = document.createElement("li");
    li.textContent = p.name + (p.id === room.leader ? "（隊長）" : "") +
      (p.id === myId ? "（你）" : "") + (p.ready ? " ✓ 已準備" : "・未準備");
    return li;
  }));
  const canvas = el("board"), ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  room.members.forEach((p, i) => {
    const x = 16 + p.x * (canvas.width - 32) / 1000;
    const y = 16 + p.y * (canvas.height - 32) / 1000;
    ctx.fillStyle = ["#61d6c5","#f6c26b","#a69df9","#ff9cac"][i];
    ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI*2); ctx.fill();
    ctx.font = "13px system-ui"; ctx.fillText(p.name, Math.min(x+14, canvas.width-100), y);
  });
}
function signedOut() {
  token = null; socket = null; myId = null; showRoom(null);
  el("sign-in").hidden = false; el("actions").hidden = true;
  el("login-button").disabled = false;
}
el("login").addEventListener("submit", async event => {
  event.preventDefault();
  el("login-button").disabled = true;
  status("登入中…");
  try {
    const response = await fetch("/api/login", {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({name:el("name").value,password:el("password").value})
    });
    const reply = await response.json();
    el("password").value = "";
    if (!response.ok || typeof reply.token !== "string") throw Error("login");
    token = reply.token;
    const url = new URL("/ws-coop", location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(url);
    socket = ws;
    ws.onopen = () => { if (socket === ws) send({op:"hello",token}); };
    ws.onmessage = event => {
      if (socket !== ws) return;
      const message = JSON.parse(event.data);
      if (message.type === "welcome") {
        myId = message.id; el("me").textContent = message.name;
        el("sign-in").hidden = true; el("actions").hidden = false;
        status("連線成功！建立房間或輸入邀請碼。");
      } else if (message.type === "room") {
        showRoom(message.room);
        status(room ? `房間人數：${room.members.length}/4` : "已離開房間。");
      } else if (message.type === "error") status(errors[message.code] || "操作失敗。");
    };
    ws.onclose = () => {
      if (socket !== ws) return;
      signedOut(); status("連線已結束，請重新登入。");
    };
    ws.onerror = () => status("WebSocket 連線失敗。");
  } catch {
    el("password").value = ""; signedOut(); status("登入失敗，請確認帳密及本機伺服器。");
  }
});
el("create").onclick = () => send({op:"create"});
el("join").onclick = () => send({op:"join",code:el("code").value.trim().toUpperCase()});
el("leave").onclick = () => send({op:"leave"});
el("ready").onclick = () => send({op:"ready",ready:!room?.members.find(p => p.id === myId)?.ready});
el("board").addEventListener("click", event => {
  if (!room) return;
  const box = el("board").getBoundingClientRect();
  const coordinate = (value, start, size) => Math.max(0,Math.min(1000,Math.round((value-start)*1000/size)));
  send({op:"move",x:coordinate(event.clientX,box.left,box.width),y:coordinate(event.clientY,box.top,box.height)});
});
el("logout").onclick = async () => {
  const currentToken = token, ws = socket;
  signedOut();
  ws?.close();
  try {
    await fetch("/api/logout",{method:"POST",headers:{"Content-Type":"application/json","X-Session":currentToken},body:"{}"});
  } catch { /* local socket has already been closed */ }
  status("已登出連線測試。");
};
