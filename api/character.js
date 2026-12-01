// 小紅帽角色生成：把孩子的選項組成提示詞，呼叫 fal.ai 的 FLUX.1 Kontext [pro]
// 參考圖是作者自己畫的四個小紅帽角色（characters/ 資料夾），依孩子的選項挑最接近的一張。
const REFIMG = require('./_refs.js');
const FAL_URL = 'https://fal.run/fal-ai/flux-pro/kontext';
const ASPECT = '3:4'; // 直式，之後印成小書每頁的比例。想維持正方形可改成 '1:1'

const SKIN = {
  fair: 'fair light pink skin',
  tan: 'light warm tan skin',
  brown: 'warm medium-brown skin',
  deep: 'deep brown skin',
};
const HAIRCOLOR = { fair: 'light brown', tan: 'brown', brown: 'dark brown', deep: 'dark black' };
const COLOR = { blue: 'blue', yellow: 'yellow', pink: 'pink', green: 'green' };
const TOP = {}; for (const k in COLOR) { TOP[k + '_s'] = `${COLOR[k]} short-sleeved shirt`; TOP[k + '_l'] = `${COLOR[k]} long-sleeved shirt`; }
const BOTTOM = { shorts: 'black shorts', pants: 'long black trousers', flare: 'bell-bottom flared trousers', jeans: 'blue jeans', aline: 'an A-line skirt', tutu: 'a puffy tutu skirt' };
const HAIR = ['long', 'braid', 'pony', 'twin', 'buzz', 'bob', 'curl', 'short'];

// 作者畫的四個角色。red = 角色身上固定不變的紅色符號。
const REF = {
  'girl-hat':  { file: 'characters/ref-girl-hat.png',  red: 'A wide-brimmed red hat sits on her head.' },
  'boy-cap':   { file: 'characters/ref-boy-cap.png',   red: 'A red-orange baseball cap sits on his head.' },
  'girl-hood': { file: 'characters/ref-girl-hood.png', red: 'A red hood covers the top of her head and rests around her shoulders (the red is a hood, not her hair); her hair shows in front of the hood.' },
  'girl-blue': { file: 'characters/ref-girl-blue.png', red: '' }, // 紅色符號是頭髮本身
};
// 依孩子的選項挑最接近的一張參考圖
function pickRef({ gender, skin, hair }) {
  if (gender === 'boy') return 'boy-cap';
  if (skin === 'brown' || skin === 'deep') return 'girl-hat';
  if (hair === 'long' || hair === 'braid') return 'girl-blue';
  return 'girl-hood';
}

function buildPrompt({ gender, hair, skin, top, bottom }, ref) {
  const blue = ref === 'girl-blue';
  const c = blue ? 'red' : HAIRCOLOR[skin];
  const g = gender === 'girl';
  const H = {
    long: `very long ${c} hair that falls past the shoulders and hangs in front of both shoulders, symmetrical on both sides of the face`,
    braid: `${c} hair in two neat braids that hang in front of both shoulders`,
    pony: `${c} hair tied up in one ponytail that swings behind the head`,
    twin: `${c} hair tied in two pigtails, one on each side of the head, hanging down`,
    buzz: `a very short ${c} buzz cut, close-cropped hair`,
    bob: `a ${c} chin-length bob haircut with straight bangs`,
    curl: `short ${c} hair with the ends curling inward, a neat inward-curled short cut`,
    short: `short ${c} hair`,
  }[hair] + (blue ? ', with yellow bangs (the yellow is her bangs, not a headband)' : '');
  const topT = TOP[top] || 'light blue short-sleeved shirt';
  const botT = BOTTOM[bottom] || (g ? 'an A-line skirt' : 'brown shorts');
  const clothes = `${g ? 'She' : 'He'} wears a ${topT} and ${botT}; the whole outfit, the sleeves and the legs are clearly visible`;
  const red = REF[ref].red ? REF[ref].red + ' ' : '';
  const who = g
    ? `a girl with ${H} and ${SKIN[skin]}. ${red}${clothes}. She holds a wicker basket in front of her`
    : `a boy with ${H} and ${SKIN[skin]}. Simple small black dot eyes with NO eyelashes at all, a cheerful smile. ${red}${clothes}. He holds a wicker basket in front of him`;
  return (
    `Redraw the child in the reference image as ${who}. The basket holds a few apples and bread. ` +
    `Facing the viewer, full body, standing on the forest path, face clearly visible. ` +
    `Keep exactly the same drawing style as the reference image: soft waxy crayon texture, flat simple colors, ` +
    `rounded simple proportions, simple dot eyes and a small smile. No signature, no stamp, no text`
  );
}

const normCode = s => String(s||'').normalize('NFKC').trim().toLowerCase();
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!process.env.FAL_KEY) return res.status(500).json({ error: '伺服器還沒設定 FAL_KEY' });
  const code = process.env.ACCESS_CODE;
  if (code && normCode(req.headers['x-access-code']) !== normCode(code)) return res.status(401).json({ error: '通行碼不對（伺服器收到 '+String(req.headers['x-access-code']||'').length+' 個字，應為 '+String(code).trim().length+' 個字）' });

  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};
  if (b.check) return res.status(200).json({ ok: true });
  const a = { gender: b.gender, hair: b.hair, skin: b.skin, top: b.top, bottom: b.bottom };
  if (!['girl', 'boy'].includes(a.gender) || !HAIR.includes(a.hair) || !SKIN[a.skin]) {
    return res.status(400).json({ error: '選項不完整' });
  }

  const ref = pickRef(a);
  const image_url = REFIMG[ref];
  const prompt = buildPrompt(a, ref);
  const call = () =>
    fetch(FAL_URL, {
      method: 'POST',
      headers: { Authorization: `Key ${process.env.FAL_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, image_url, aspect_ratio: ASPECT, output_format: 'jpeg' }),
    }).then((r) => r.json());

  try {
    const results = await Promise.all([call(), call()]); // 一次畫兩張，讓孩子挑
    const images = results.map((r) => r && r.images && r.images[0] && r.images[0].url).filter(Boolean);
    if (!images.length) return res.status(502).json({ error: '這次沒畫出來，再試一次（' + JSON.stringify(results[0] || {}).slice(0, 200) + '）', detail: results[0] });
    return res.status(200).json({ images, prompt, ref });
  } catch (e) {
    return res.status(500).json({ error: '生成時發生錯誤：' + e.message });
  }
};
