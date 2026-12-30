const express=require('express');
const http=require('http');
const {Server}=require('socket.io');
const crypto=require('crypto');
const gameRules=require('./game-rules');
const app=express();const server=http.createServer(app);const io=new Server(server);
app.use(express.static('public'));app.get('/health',(_q,r)=>r.json({ok:true,service:'shuh-online-v11',engineRules:{loaded:true,deckCards:gameRules.makeDeck().length,dealModule:true,battleModule:true}}));
const rooms=new Map();const MAX=4;
function makeCode(){let s;do{s=Array.from({length:5},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[crypto.randomInt(32)]).join('')}while(rooms.has(s));return s;}
function publicRoom(r){return {code:r.code,status:r.status,seats:r.seats.map(s=>({playerId:s.playerId||null,nickname:s.nickname||null,host:!!s.host,bot:!!s.bot}))};}
function update(r){io.to(r.code).emit('room:update',publicRoom(r));}
function remove(socket){const c=socket.data.roomCode;if(!c)return;const r=rooms.get(c);socket.leave(c);socket.data.roomCode=null;if(!r)return;const seat=r.seats.find(s=>s.playerId===socket.id);if(seat){seat.playerId=null;seat.nickname=null;seat.host=false;}if(!r.seats.some(s=>s.playerId)){rooms.delete(c);return;}if(!r.seats.some(s=>s.host&&s.playerId)){const h=r.seats.find(s=>s.playerId);if(h)h.host=true;}update(r);}
io.on('connection',socket=>{
 socket.on('room:create',({nickname}={},ack=()=>{})=>{if(socket.data.roomCode)remove(socket);const code=makeCode();const name=String(nickname||'Игрок').trim().slice(0,24)||'Игрок';const seats=Array.from({length:MAX},()=>({playerId:null,nickname:null,host:false,bot:false}));seats[0]={playerId:socket.id,nickname:name,host:true,bot:false};const r={code,status:'waiting',seats};rooms.set(code,r);socket.join(code);socket.data.roomCode=code;ack({ok:true,room:publicRoom(r)});update(r);});
 socket.on('room:join',({code,nickname}={},ack=()=>{})=>{const r=rooms.get(String(code||'').trim().toUpperCase());if(!r)return ack({ok:false,error:'Комната не найдена.'});if(r.status!=='waiting')return ack({ok:false,error:'Комната уже запущена.'});if(r.seats.some(s=>s.playerId===socket.id))return ack({ok:true,room:publicRoom(r)});if(socket.data.roomCode)remove(socket);socket.data.pendingNickname=String(nickname||'Игрок').trim().slice(0,24)||'Игрок';socket.join(r.code);socket.data.roomCode=r.code;ack({ok:true,room:publicRoom(r)});update(r);});
 socket.on('seat:select',({seat}={},ack=()=>{})=>{const r=rooms.get(socket.data.roomCode);if(!r||r.status!=='waiting')return ack({ok:false,error:'Выбор места недоступен.'});const i=Number(seat);if(!Number.isInteger(i)||i<0||i>3)return ack({ok:false,error:'Неверное место.'});if(r.seats[i].playerId||r.seats[i].bot)return ack({ok:false,error:'Место занято.'});const old=r.seats.find(s=>s.playerId===socket.id);if(old){old.playerId=null;old.nickname=null;old.host=false;}r.seats[i]={playerId:socket.id,nickname:socket.data.pendingNickname||'Игрок',host:!r.seats.some(s=>s.host&&s.playerId),bot:false};ack({ok:true,room:publicRoom(r)});update(r);});
 socket.on('room:start',(_,ack=()=>{})=>{const r=rooms.get(socket.data.roomCode);if(!r)return ack({ok:false,error:'Комната не найдена.'});if(!r.seats.some(s=>s.playerId===socket.id&&s.host))return ack({ok:false,error:'Только создатель может заполнить места ботами.'});if(r.status!=='waiting')return ack({ok:false,error:'Комната уже готова.'});r.seats.forEach((s,i)=>{if(!s.playerId)r.seats[i]={playerId:null,nickname:'Бот '+(i+1),host:false,bot:true};});r.status='ready';ack({ok:true,room:publicRoom(r)});update(r);});
 socket.on('room:leave',ack=>{remove(socket);if(typeof ack==='function')ack({ok:true});});socket.on('disconnect',()=>remove(socket));
});
server.listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('SHUH Online v11 room layer listening'));
