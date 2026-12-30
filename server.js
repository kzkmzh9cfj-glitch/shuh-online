const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");
const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static("public"));
app.get("/health", (_req,res)=>res.json({ok:true,service:"shuh-online"}));
const rooms = new Map();
const MAX_PLAYERS=4;

function makeCode(){
 const chars="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
 let code;
 do{code=Array.from({length:5},()=>chars[crypto.randomInt(chars.length)]).join("");}while(rooms.has(code));
 return code;
}
function publicRoom(room){
 return {
  code:room.code,status:room.status,maxPlayers:MAX_PLAYERS,
  seats:room.seats.map((s,index)=>({
   index,nickname:s.nickname||null,playerId:s.playerId||null,
   host:!!s.host,bot:!!s.bot
  }))
 };
}
function emitRoom(room){io.to(room.code).emit("room:update",publicRoom(room));}
function removePlayerFromRoom(socket){
 const code=socket.data.roomCode;if(!code)return;
 const room=rooms.get(code);socket.leave(code);socket.data.roomCode=null;
 if(!room)return;
 const seat=room.seats.find(s=>s.playerId===socket.id);
 if(seat){seat.playerId=null;seat.nickname=null;seat.host=false;}
 if(!room.seats.some(s=>s.playerId)){
  rooms.delete(code);return;
 }
 if(!room.seats.some(s=>s.host&&s.playerId)){
  const next=room.seats.find(s=>s.playerId);
  if(next)next.host=true;
 }
 emitRoom(room);
}
io.on("connection",socket=>{
 socket.on("room:create",({nickname}={},ack=()=>{})=>{
  if(socket.data.roomCode)removePlayerFromRoom(socket);
  const code=makeCode(),name=String(nickname||"Игрок").trim().slice(0,24)||"Игрок";
  const seats=Array.from({length:MAX_PLAYERS},()=>({playerId:null,nickname:null,host:false,bot:false}));
  seats[0]={playerId:socket.id,nickname:name,host:true,bot:false};
  const room={code,status:"waiting",seats};
  rooms.set(code,room);socket.join(code);socket.data.roomCode=code;
  ack({ok:true,room:publicRoom(room)});emitRoom(room);
 });
 socket.on("room:join",({code,nickname}={},ack=()=>{})=>{
  const room=rooms.get(String(code||"").trim().toUpperCase());
  if(!room)return ack({ok:false,error:"Комната не найдена."});
  if(room.status!=="waiting")return ack({ok:false,error:"Игра уже началась."});
  if(room.seats.some(s=>s.playerId===socket.id))return ack({ok:true,room:publicRoom(room)});
  if(room.seats.every(s=>s.playerId))return ack({ok:false,error:"Все четыре места заняты."});
  if(socket.data.roomCode)removePlayerFromRoom(socket);
  const name=String(nickname||"Игрок").trim().slice(0,24)||"Игрок";
  socket.data.pendingNickname=name;
  socket.join(room.code);socket.data.roomCode=room.code;
  ack({ok:true,room:publicRoom(room),message:"Выбери свободное место за столом."});
  emitRoom(room);
 });
 socket.on("seat:select",({seat}={},ack=()=>{})=>{
  const room=rooms.get(socket.data.roomCode);
  if(!room)return ack({ok:false,error:"Сначала войди в комнату."});
  if(room.status!=="waiting")return ack({ok:false,error:"Партия уже подготовлена."});
  const index=Number(seat);
  if(!Number.isInteger(index)||index<0||index>=MAX_PLAYERS)return ack({ok:false,error:"Неверное место."});
  const target=room.seats[index];
  if(target.playerId&&target.playerId!==socket.id)return ack({ok:false,error:"Это место уже занято."});
  const current=room.seats.find(s=>s.playerId===socket.id);
  if(current){current.playerId=null;current.nickname=null;current.host=false;}
  target.playerId=socket.id;
  target.nickname=socket.data.pendingNickname||"Игрок";
  target.host=!room.seats.some(s=>s.host&&s.playerId&&s.playerId!==socket.id);
  ack({ok:true,room:publicRoom(room)});
  emitRoom(room);
 });
 socket.on("room:start",(_data={},ack=()=>{})=>{
  const room=rooms.get(socket.data.roomCode);
  if(!room)return ack({ok:false,error:"Комната не найдена."});
  const host=room.seats.find(s=>s.playerId===socket.id&&s.host);
  if(!host)return ack({ok:false,error:"Начать игру может только создатель комнаты."});
  if(room.status!=="waiting")return ack({ok:false,error:"Партия уже подготовлена."});
  room.seats.forEach((seat,index)=>{
   if(!seat.playerId){
    seat.bot=true;
    seat.nickname="Бот "+(index+1);
   }
  });
  room.status="playing";
  ack({ok:true,room:publicRoom(room)});
  emitRoom(room);
 });
 socket.on("room:leave",()=>removePlayerFromRoom(socket));
 socket.on("disconnect",()=>removePlayerFromRoom(socket));
});
const port=process.env.PORT||3000;
server.listen(port,"0.0.0.0",()=>console.log(`SHUH Online listening on ${port}`));
