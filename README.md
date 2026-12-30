<div align="center">

# Tokencords — Discord Token Checker

**Fully working • Vercel pe 1-click • VPS pe 1-command**

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/siddhantpashte123-hub/token-cheaker-dc)
![License MIT](https://img.shields.io/badge/license-MIT-green)

Tokens browser me hi rehte hain — koi server token store nahi karta.
Valid/invalid check, account details, phone-lock status, export — sab kuch ready hai.
**Profile tab (ProMax):** token load karo aur usi account ka **display name, bio/About-me
(380 chars), avatar (upload/remove), custom status, presence (online/idle/dnd/invisible),
app theme (dark/light)** aur **language** seedha change karo — ek baar me ek account,
sab requests browser se seedha Discord pe. Card pe banner/accent color, creation date,
2FA badge bhi dikhta hai.

**Checker extras:** .txt file ko **drag & drop** karo, live **token count**, **Valid first**
sort chip, account **creation date** + **accent avatar ring**, aur har action pe **toast
notifications**.

> Note: Discord kabhi-kabhi **display name** change pe captcha challenge bhejta hai
> (anti-abuse). Tool tab ek clear message dikhata hai — official Discord app me
> ek baar display name change karne se ye solve ho jata hai. Status/presence pe
> ye challenge nahi aata, aur ek field block ho to bhi baaki fields apply hote hain.

> 🔑 **Premium key gate:** Tool khulne se pehle 8-character activation key
> (`XXXX-XXXX` format) + "Slide to Enter" slider aata hai — black & silver
> premium lock screen. Bina sahi key ke tool open hi nahi hota.
> Header me **Lock** button se wapas lock bhi kar sakte ho.
> 📱 **Fully mobile-friendly** — phone/tablet pe bhi bada comfortable use.

</div>

---

## 🚀 Option 1 — Vercel (sabse easy, 1 minute)

1. Upar wale **Deploy with Vercel** button pe click karo
2. Apna GitHub account connect karke **Deploy** dabao — bas, ho gaya ✅
3. Vercel tumhe ek `https://...vercel.app` URL dega

> **CLI se:** `npm i -g vercel && vercel --prod`
>
> Note: is chat me Vercel app connected hai lekin **off** hai — agar tum chahte ho
> ki main yahin se deploy karun to chat settings me Vercel ko **on** kar do.
> Warna button/git-upload se deploy upar wale tareeke se hi chalega
> (`vercel.json` already sahi config ke saath ready hai).

## 🖥️ Option 2 — VPS (Docker, 1 command)

Ubuntu/Debian VPS pe Node/Docker kuch install nahi hai to bhi chalega —
script khud Docker install karke app chala degi:

```bash
curl -fsSL https://raw.githubusercontent.com/siddhantpashte123-hub/token-cheaker-dc/main/install.sh | bash
```

Phir browser me kholo: `http://tumhara-vps-ip:8080`

Port badalna hai? `PORT=3000 bash install.sh`

| Kaam | Command |
|---|---|
| Logs dekhna | `cd ~/token-cheaker-dc && docker compose logs -f` |
| Stop karna | `cd ~/token-cheaker-dc && docker compose down` |
| Update karna | `cd ~/token-cheaker-dc && git pull && docker compose up -d --build` |
| Status | `docker ps` (healthcheck `/healthz` pe hai) |

Agar repo pehle se clone hai to bas: `./install.sh`

## 🖥️ Option 3 — VPS bina Docker (Node + PM2)

```bash
git clone https://github.com/siddhantpashte123-hub/token-cheaker-dc.git
cd token-cheaker-dc
npm install
npm run build
npm i -g pm2
pm2 start ecosystem.config.cjs && pm2 save
# App: http://tumhara-vps-ip:4173
```

Ya bina PM2 ke bas Node server: `npm run build && PORT=4173 npm start`

## 💻 Local me chalana

```bash
npm install
npm run dev        # http://localhost:5173
```

## 🔒 HTTPS on VPS (important)

Tokens sensitive hote hain — VPS pe plain HTTP ki jagah HTTPS lagana best practice hai
(Vercel pe ye automatic hai). Sabse easy tareeka **Caddy**:

```bash
# Caddy install karke bas ye line ek Caddyfile me daal do (domain pehle DNS me VPS pe point karo):
#   token.example.com { reverse_proxy 127.0.0.1:8080 }
caddy reload --config Caddyfile
```

Caddy khud free SSL certificate le lega. Uske baad `https://token.example.com` khulega.

## ✨ Features

- ⚡ **Instant validation** — Discord API v10 (`discord.com/api/v10/users/@me`) se real-time check
- 📁 **File se load** — `.txt` file ke tokens UI me kabhi dikhte nahi (hidden rehte hain)
- 🖼️ **Account details** — tag, avatar (animated GIF bhi sahi), ID, email, verified, locale, phone
- 🔒 **Phone-lock status** — purani galti fix: pehle ye calculate ho ke UI me dikhta hi nahi tha
- 🛠️ **Masking + eye-toggle** — token hamesha masked; email/phone default hidden, 👁️ se show
- 📊 **Live stats + progress bar**, **Stop** button, ek saath 3 tokens check (rate-limit safe)
- 🚦 **429 rate-limit handling** — `retry_after` padh ke 1 baar auto-retry
- 🔍 **Filter (All/Valid/Invalid) + Search** (tag / ID / masked token)
- 📤 **Export JSON / CSV + Copy Valid** — export me **raw token kabhi nahi** hota
- 🧹 Paste karte hi duplicate/Bearer/quotes auto-clean

## 🔐 Security model (seedha sach)

- Tokens sirf browser memory me, disk/storage/server pe **kabhi nahi**
- Token sirf Discord ke official HTTPS API ko jaata hai — koi backend nahi
- Check ke baad input/file tokens wipe, copy/export me token excluded
- CSP + security headers Vercel/Docker dono pe
- ⚠️ Sirf **apne** tokens check karo. Dusre ke tokens check karna Discord ToS ke
  against hai — responsibility tumhari hai. Details: [SECURITY.md](SECURITY.md)

## ❓ Troubleshooting

| Problem | Hal |
|---|---|
| Page khul rahi hai par saare token "Request Failed" | Browser console dekho — aksar ad-blocker/VPN Discord API block karta hai. VPN band karke try karo |
| VPS pe site nahi khul rahi | Firewall me port kholo: `sudo ufw allow 8080` (ya apna port) |
| `docker: command not found` | `./install.sh` dobara chalao — ye Docker install kar dega (Ubuntu/Debian) |
| Bahut saare token daale to kuch "Rate Limited" aaye | 429 handling automatic hai; phir bhi aaye to kam tokens ek saath do, thoda gap do |
| Local pe `App must be served over HTTPS` error | Ye purana bug tha, fix ho gaya — ab localhost/HTTP VPS pe bhi chalega (warning sirf console me) |
| Build fail | `node -v` ≥ 18 hona chahiye; `rm -rf node_modules dist && npm install && npm run build` |

## 🛠️ Tech / Project structure

```
src/App.jsx            UI (check, results, export)
src/utils/checker.js   Discord API calls (timeout, 429-retry, abort)
src/utils/tokens.js    parse / mask / avatar / account format (tested)
src/utils/security.js  HTTPS + trusted-host checks
server.mjs             zero-dependency static server (PM2/VPS bina Docker)
Dockerfile + nginx.conf + docker-compose.yml   VPS/Docker deploy
vercel.json            Vercel deploy + security headers
install.sh             VPS one-command installer
tests/                 node --test unit tests
```

**Commands:** `npm run dev` • `npm run build` • `npm start` • `npm test`

## 📄 License

MIT — [LICENSE](LICENSE) dekho.
