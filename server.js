const express=require('express');
const http=require('http');
const {Server}=require('socket.io');
const crypto=require('crypto');
const app=express();const server=http.createServer(app);const io=new Server(server);
app.use(express.static('public'));app.get('/health',(_q,r)=>r.json({ok:true,service:'shuh-online'}));
const rooms=new Map();const MAX=4;const suits=['♠','♣','♦','♥'];const ranks=[6,7,8,9,10,11,12,13,14];
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=crypto.randomInt(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;};
function code(){let s;do{s=Array.from({length:5},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[crypto.randomInt(32)]).join('')}while(rooms.has(s));return s;}
function rankName(r){return ({11:'J',12:'Q',13:'K',14:'A'})[r]||String(r)}
function cardLabel(c){return c.type==='certificate'?'СЕРТИФИКАТ':rankName(c.r)+c.s}
function nextRank(r){return r===14?6:r+1}
function plusOne(a,b){return a&&b&&a.type!=='certificate'&&b.type!=='certificate'&&a.r===nextRank(b.r)}
function top(p){return p.pile.at(-1)||null}
function next(i){return (i+1)%4}
function publicRoom(r){return {code:r.code,status:r.status,seats:r.seats.map((s,index)=>({index,nickname:s.nickname||null,playerId:s.playerId||null,host:!!s.host,bot:!!s.bot}))};}
function stateFor(r,socketId){const me=r.seats.findIndex(s=>s.playerId===socketId);return {phase:r.game?.phase||'lobby',current:r.game?.current??null,dealer:r.game?.dealer??null,deckCount:r.game?.deck.length??0,me,seats:r.seats.map((s,i)=>({index:i,nickname:s.nickname,bot:s.bot,host:s.host,pileCount:r.game?.players[i].pile.length||0,top:r.game?.players[i].pile.length?top(r.game.players[i]):null,certificates:r.game?.players[i].certificates||0,ducks:r.game?.players[i].ducks.length||0})),log:r.game?.log.slice(-12)||[],myDucks:r.game&&me>=0?r.game.players[me].ducks.length:0};}
function broadcast(r){for(const s of r.seats)if(s.playerId)io.to(s.playerId).emit('game:state',stateFor(r,s.playerId));}
function roomUpdate(r){io.to(r.code).emit('room:update',publicRoom(r));}
function log(r,t){r.game.log.push(t);if(r.game.log.length>60)r.game.log.shift();}
function findRecipient(g,c,from){if(!c||c.type==='certificate')return -1;for(let step=1;step<=3;step++){const i=(from+step)%4;if(plusOne(c,top(g.players[i])))return i;}return -1;}
function ownRecipient(g,i){const c=top(g.players[i]);if(!c||c.type==='certificate')return -1;for(let step=1;step<=3;step++){const j=(i+step)%4;if(plusOne(c,top(g.players[j])))return j;}return -1;}
function startDeal(r){const deck=[];for(const s of suits)for(const rank of ranks)deck.push({s,r:rank,id:s+rank});deck.push({type:'certificate',id:'certificate'});shuffle(deck);
 const players=r.seats.map(s=>({pile:[],ducks:[deck.pop(),deck.pop()],certificates:0}));const dealer=crypto.randomInt(4);
 r.game={phase:'deal',deck,players,dealer,current:dealer,log:[],botTimer:null,turnStarted:Date.now()};
 log(r,'Колода перемешана. Каждому выданы два закрытых дубка. Раздача начинается с '+r.seats[dealer].nickname+'.');broadcast(r);scheduleBot(r);
}
function advance(r){r.game.current=next(r.game.current);r.game.turnStarted=Date.now();broadcast(r);scheduleBot(r);}
function finishDeal(r){const g=r.game;if(g.phase!=='deal')return;g.phase='battle';log(r,'Раздача завершена. Карты из стопок переходят в руки. Следующий этап — подключение синхронного боя.');broadcast(r);}
function botTurn(r){const g=r.game;if(!g||g.phase!=='deal'||!r.seats[g.current].bot)return;const i=g.current;const required=ownRecipient(g,i);if(required!==-1){const c=g.players[i].pile.pop();g.players[required].pile.push(c);log(r,r.seats[i].nickname+' передал '+cardLabel(c)+' игроку '+r.seats[required].nickname+'.');broadcast(r);setTimeout(()=>{if(g.phase==='deal'&&g.current===i)scheduleBot(r)},900);return;}
 if(!g.deck.length)return finishDeal(r);const c=g.deck.pop();if(c.type==='certificate'){g.players[i].certificates++;log(r,r.seats[i].nickname+' получил сертификат.');advance(r);return;}
 const own=top(g.players[i]);const ownMatch=plusOne(c,own);const dest=findRecipient(g,c,i);const to=dest===-1?i:dest;g.players[to].pile.push(c);log(r,r.seats[i].nickname+' открыл '+cardLabel(c)+' и положил в стопку '+r.seats[to].nickname+'.');broadcast(r);
 if(dest!==-1||(dest===-1&&ownMatch)){g.turnStarted=Date.now();setTimeout(()=>{if(g.phase==='deal'&&g.current===i)scheduleBot(r)},900);}else advance(r);
}
function scheduleBot(r){const g=r.game;if(!g||g.phase!=='deal'||!r.seats[g.current].bot)return;clearTimeout(g.botTimer);g.botTimer=setTimeout(()=>botTurn(r),1300);}
function remove(socket){const c=socket.data.roomCode;if(!c)return;const r=rooms.get(c);socket.leave(c);socket.data.roomCode=null;if(!r)return;const s=r.seats.find(x=>x.playerId===socket.id);if(s){s.playerId=null;s.nickname=null;s.host=false;}if(!r.seats.some(x=>x.playerId)){clearTimeout(r.game?.botTimer);rooms.delete(c);return;}if(!r.seats.some(x=>x.host&&x.playerId)){const h=r.seats.find(x=>x.playerId);if(h)h.host=true;}roomUpdate(r);}
io.on('connection',socket=>{
 socket.on('room:create',({nickname}={},ack=()=>{})=>{if(socket.data.roomCode)remove(socket);const c=code(),name=String(nickname||'Игрок').trim().slice(0,24)||'Игрок';const seats=Array.from({length:4},()=>({playerId:null,nickname:null,host:false,bot:false}));seats[0]={playerId:socket.id,nickname:name,host:true,bot:false};const r={code:c,status:'waiting',seats,game:null};rooms.set(c,r);socket.join(c);socket.data.roomCode=c;ack({ok:true,room:publicRoom(r)});roomUpdate(r);});
 socket.on('room:join',({code:c,nickname}={},ack=()=>{})=>{const r=rooms.get(String(c||'').trim().toUpperCase());if(!r)return ack({ok:false,error:'Комната не найдена.'});if(r.status!=='waiting')return ack({ok:false,error:'Игра уже началась.'});if(r.seats.some(s=>s.playerId===socket.id))return ack({ok:true,room:publicRoom(r)});if(r.seats.every(s=>s.playerId))return ack({ok:false,error:'Все места заняты.'});if(socket.data.roomCode)remove(socket);socket.data.pendingNickname=String(nickname||'Игрок').trim().slice(0,24)||'Игрок';socket.join(r.code);socket.data.roomCode=r.code;ack({ok:true,room:publicRoom(r)});roomUpdate(r);});
 socket.on('seat:select',({seat}={},ack=()=>{})=>{const r=rooms.get(socket.data.roomCode);if(!r||r.status!=='waiting')return ack({ok:false,error:'Выбор места недоступен.'});const i=Number(seat);if(!Number.isInteger(i)||i<0||i>3)return ack({ok:false,error:'Неверное место.'});if(r.seats[i].playerId&&r.seats[i].playerId!==socket.id)return ack({ok:false,error:'Место занято.'});const old=r.seats.find(s=>s.playerId===socket.id);if(old){old.playerId=null;old.nickname=null;old.host=false;}r.seats[i]={playerId:socket.id,nickname:socket.data.pendingNickname||old?.nickname||'Игрок',host:!r.seats.some(s=>s.host&&s.playerId),bot:false};ack({ok:true,room:publicRoom(r)});roomUpdate(r);});
 socket.on('room:start',(_,ack=()=>{})=>{const r=rooms.get(socket.data.roomCode);if(!r)return ack({ok:false,error:'Комната не найдена.'});if(!r.seats.some(s=>s.playerId===socket.id&&s.host))return ack({ok:false,error:'Начать может создатель.'});if(r.status!=='waiting')return ack({ok:false,error:'Партия уже началась.'});r.seats.forEach((s,i)=>{if(!s.playerId)r.seats[i]={playerId:null,nickname:'Бот '+(i+1),host:false,bot:true};});r.status='playing';startDeal(r);ack({ok:true,room:publicRoom(r)});roomUpdate(r);});
 socket.on('deal:draw',(_,ack=()=>{})=>{const r=rooms.get(socket.data.roomCode),g=r?.game;if(!g||g.phase!=='deal')return ack({ok:false,error:'Раздача уже завершена.'});const i=r.seats.findIndex(s=>s.playerId===socket.id);if(i!==g.current||r.seats[i]?.bot)return ack({ok:false,error:'Сейчас не твой ход.'});if(ownRecipient(g,i)!==-1)return ack({ok:false,error:'Сначала передай верхнюю карту своей стопки.'});if(!g.deck.length){finishDeal(r);return ack({ok:true});}const c=g.deck.pop();if(c.type==='certificate'){g.players[i].certificates++;log(r,r.seats[i].nickname+' получил сертификат.');advance(r);return ack({ok:true});}const own=top(g.players[i]);const ownMatch=plusOne(c,own);const dest=findRecipient(g,c,i);const to=dest===-1?i:dest;g.players[to].pile.push(c);log(r,r.seats[i].nickname+' открыл '+cardLabel(c)+' и положил в стопку '+r.seats[to].nickname+'.');if(dest!==-1||(dest===-1&&ownMatch)){broadcast(r);scheduleBot(r);}else advance(r);ack({ok:true});});
 socket.on('deal:pass',({to}={},ack=()=>{})=>{const r=rooms.get(socket.data.roomCode),g=r?.game;if(!g||g.phase!=='deal')return ack({ok:false,error:'Раздача завершена.'});const i=r.seats.findIndex(s=>s.playerId===socket.id);if(i!==g.current)return ack({ok:false,error:'Сейчас не твой ход.'});const target=Number(to),required=ownRecipient(g,i);if(required<0||target!==required)return ack({ok:false,error:'Передать можно только в подходящую стопку по правилу +1.'});const c=g.players[i].pile.pop();g.players[target].pile.push(c);log(r,r.seats[i].nickname+' передал '+cardLabel(c)+' игроку '+r.seats[target].nickname+'.');broadcast(r);scheduleBot(r);ack({ok:true});});
 socket.on('room:leave',()=>remove(socket));socket.on('disconnect',()=>remove(socket));
});
server.listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('SHUH Online listening'));
