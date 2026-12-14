// Emoji picker data for the avenue chat: WhatsApp-style categories, plus keywords for search.
const S = (s) => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s.replace(/\s+/g, ''))].map((x) => x.segment);

export const CATEGORIES = [
  { id: 'smileys', icon: '😀', name: 'Smileys & people', list: S(`😀😃😄😁😆😅🤣😂🙂🙃🫠😉😊😇🥰😍🤩😘😗☺️😚😙🥲😋😛😜🤪😝🤑🤗🤭🫢🫣🤫🤔🫡🤐🤨😐😑😶🫥😏😒🙄😬🤥😌😔😪🤤😴😷🤒🤕🤢🤮🤧🥵🥶🥴😵🤯🤠🥳🥸😎🤓🧐😕🫤😟🙁☹️😮😯😲😳🥺🥹😦😧😨😰😥😢😭😱😖😣😞😓😩😫🥱😤😡😠🤬😈👿💀☠️💩🤡👹👺👻👽👾🤖😺😸😹😻😼😽🙀😿😾🙈🙉🙊💋💌💘💝💖💗💓💞💕💟❣️💔❤️‍🔥❤️‍🩹❤️🧡💛💚💙💜🤎🖤🤍💯💢💥💫💦💨🕳️💬👁️‍🗨️🗨️🗯️💭💤👋🤚🖐️✋🖖🫱🫲🫳🫴👌🤌🤏✌️🤞🫰🤟🤘🤙👈👉👆🖕👇☝️🫵👍👎✊👊🤛🤜👏🙌🫶👐🤲🤝🙏✍️💅🤳💪🦾🦿🦵🦶👂🦻👃🧠🫀🫁🦷🦴👀👁️👅👄🫦👶🧒👦👧🧑👱👨🧔👩🧓👴👵🙍🙎🙅🙆💁🙋🧏🙇🤦🤷👮🕵️💂🥷👷🫅🤴👸👳👲🧕🤵👰🤰🫃🤱👼🎅🤶🦸🦹🧙🧚🧛🧜🧝🧞🧟💆💇🚶🧍🧎🏃💃🕺👯🧖🧗🤺🏇⛷️🏂🏌️🏄🚣🏊⛹️🏋️🚴🚵🤸🤼🤽🤾🤹🧘🛀🛌👭👫👬💏💑👪👨‍👩‍👦👨‍👩‍👧‍👦👩‍👩‍👦👨‍👨‍👧🗣️👤👥🫂👣`) },
  { id: 'animals', icon: '🐶', name: 'Animals & nature', list: S(`🐶🐱🐭🐹🐰🦊🐻🐼🐻‍❄️🐨🐯🦁🐮🐷🐽🐸🐵🙈🐒🐔🐧🐦🐤🐣🐥🦆🦅🦉🦇🐺🐗🐴🦄🐝🪱🐛🦋🐌🐞🐜🪰🪲🪳🦟🦗🕷️🦂🐢🐍🦎🦖🦕🐙🦑🦐🦞🦀🐡🐠🐟🐬🐳🐋🦈🦭🐊🐅🐆🦓🦍🦧🦣🐘🦛🦏🐪🐫🦒🦘🦬🐃🐂🐄🐎🐖🐏🐑🦙🐐🦌🐕🐩🦮🐕‍🦺🐈🐈‍⬛🪶🐓🦃🦤🦚🦜🦢🦩🕊️🐇🦝🦨🦡🦫🦦🦥🐁🐀🐿️🦔🐾🐉🐲🌵🎄🌲🌳🌴🪵🌱🌿☘️🍀🎍🪴🎋🍃🍂🍁🍄🐚🪨🌾💐🌷🌹🥀🌺🌸🌼🌻🌞🌝🌛🌜🌚🌕🌖🌗🌘🌑🌒🌓🌔🌙🌎🌍🌏🪐💫⭐🌟✨⚡☄️💥🔥🌪️🌈☀️🌤️⛅🌥️☁️🌦️🌧️⛈️🌩️🌨️❄️☃️⛄🌬️💨💧💦☔☂️🌊🌫️`) },
  { id: 'food', icon: '🍔', name: 'Food & drink', list: S(`🍏🍎🍐🍊🍋🍌🍉🍇🍓🫐🍈🍒🍑🥭🍍🥥🥝🍅🍆🥑🥦🥬🥒🌶️🫑🌽🥕🫒🧄🧅🥔🍠🥐🥯🍞🥖🥨🧀🥚🍳🧈🥞🧇🥓🥩🍗🍖🌭🍔🍟🍕🫓🥪🥙🧆🌮🌯🫔🥗🥘🫕🥫🍝🍜🍲🍛🍣🍱🥟🦪🍤🍙🍚🍘🍥🥠🥮🍢🍡🍧🍨🍦🥧🧁🍰🎂🍮🍭🍬🍫🍿🍩🍪🌰🥜🍯🥛🍼🫖☕🍵🧃🥤🧋🍶🍺🍻🥂🍷🥃🍸🍹🧉🍾🧊🥄🍴🍽️🥣🥡🥢🧂`) },
  { id: 'activity', icon: '⚽', name: 'Activities', list: S(`⚽🏀🏈⚾🥎🎾🏐🏉🥏🎱🪀🏓🏸🏒🏑🥍🏏🪃🥅⛳🪁🏹🎣🤿🥊🥋🎽🛹🛼🛷⛸️🥌🎿⛷️🏂🪂🏋️🤼🤸⛹️🤺🤾🏌️🏇🧘🏄🏊🤽🚣🧗🚵🚴🏆🥇🥈🥉🏅🎖️🏵️🎗️🎫🎟️🎪🤹🎭🩰🎨🎬🎤🎧🎼🎹🥁🪘🎷🎺🪗🎸🪕🎻🎲♟️🎯🎳🎮🎰🧩🎉🎊🎈🎁🎀🪅🪩`) },
  { id: 'travel', icon: '🚗', name: 'Travel & places', list: S(`🚗🚕🚙🚌🚎🏎️🚓🚑🚒🚐🛻🚚🚛🚜🦯🦽🦼🛴🚲🛵🏍️🛺🚨🚔🚍🚘🚖🚡🚠🚟🚃🚋🚞🚝🚄🚅🚈🚂🚆🚇🚊🚉✈️🛫🛬🛩️💺🛰️🚀🛸🚁🛶⛵🚤🛥️🛳️⛴️🚢⚓🪝⛽🚧🚦🚥🚏🗺️🗿🗽🗼🏰🏯🏟️🎡🎢🎠⛲⛱️🏖️🏝️🏜️🌋⛰️🏔️🗻🏕️⛺🛖🏠🏡🏘️🏚️🏗️🏭🏢🏬🏣🏤🏥🏦🏨🏪🏫🏩💒🏛️⛪🕌🕍🛕🕋⛩️🛤️🛣️🗾🎑🏞️🌅🌄🌠🎇🎆🌇🌆🏙️🌃🌌🌉🌁`) },
  { id: 'objects', icon: '💡', name: 'Objects', list: S(`⌚📱📲💻⌨️🖥️🖨️🖱️🖲️💽💾💿📀📼📷📸📹🎥📽️🎞️📞☎️📟📠📺📻🎙️🎚️🎛️🧭⏱️⏲️⏰🕰️⌛⏳📡🔋🪫🔌💡🔦🕯️🪔🧯🛢️💸💵💴💶💷🪙💰💳💎⚖️🪜🧰🪛🔧🔨⚒️🛠️⛏️🪚🔩⚙️🪤🧱⛓️🧲🔫💣🧨🪓🔪🗡️⚔️🛡️🚬⚰️🪦⚱️🏺🔮📿🧿🪬💈⚗️🔭🔬🕳️🩹🩺🩻🩼💊💉🩸🧬🦠🧫🧪🌡️🧹🪠🧺🧻🚽🚰🚿🛁🛀🧼🪥🪒🧽🪣🧴🛎️🔑🗝️🚪🪑🛋️🛏️🛌🧸🪆🖼️🪞🪟🛍️🛒🎁🎈🎏🎀🪄🪅🎊🎉🎎🏮🎐🧧✉️📩📨📧💌📥📤📦🏷️🪧📪📫📬📭📮📯📜📃📄📑🧾📊📈📉🗒️🗓️📆📅🗑️📇🗃️🗳️🗄️📋📁📂🗂️🗞️📰📓📔📒📕📗📘📙📚📖🔖🧷🔗📎🖇️📐📏🧮📌📍✂️🖊️🖋️✒️🖌️🖍️📝✏️🔍🔎🔏🔐🔒🔓`) },
  { id: 'symbols', icon: '❤️', name: 'Symbols', list: S(`❤️🧡💛💚💙💜🖤🤍🤎💔❣️💕💞💓💗💖💘💝💟☮️✝️☪️🕉️☸️✡️🔯🕎☯️☦️🛐⛎♈♉♊♋♌♍♎♏♐♑♒♓🆔⚛️🉑☢️☣️📴📳🈶🈚🈸🈺🈷️✴️🆚💮🉐㊙️㊗️🈴🈵🈹🈲🅰️🅱️🆎🆑🅾️🆘❌⭕🛑⛔📛🚫💯💢♨️🚷🚯🚳🚱🔞📵🚭❗❕❓❔‼️⁉️🔅🔆〽️⚠️🚸🔱⚜️🔰♻️✅🈯💹❇️✳️❎🌐💠Ⓜ️🌀💤🏧🚾♿🅿️🛗🈳🈂️🛂🛃🛄🛅🚹🚺🚼⚧️🚻🚮🎦📶🈁🔣ℹ️🔤🔡🔠🆖🆗🆙🆒🆕🆓0️⃣1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣8️⃣9️⃣🔟🔢#️⃣*️⃣⏏️▶️⏸️⏯️⏹️⏺️⏭️⏮️⏩⏪⏫⏬◀️🔼🔽➡️⬅️⬆️⬇️↗️↘️↙️↖️↕️↔️↪️↩️⤴️⤵️🔀🔁🔂🔄🔃🎵🎶➕➖➗✖️🟰♾️💲💱™️©️®️👁️‍🗨️🔚🔙🔛🔝🔜〰️➰➿✔️☑️🔘🔴🟠🟡🟢🔵🟣⚫⚪🟤🔺🔻🔸🔹🔶🔷🔳🔲▪️▫️◾◽◼️◻️🟥🟧🟨🟩🟦🟪⬛⬜🟫🔈🔇🔉🔊🔔🔕📣📢💬💭🗯️♠️♣️♥️♦️🃏🎴🀄🕐🕑🕒🕓🕔🕕🕖🕗🕘🕙🕚🕛`) },
  { id: 'flags', icon: '🏳️', name: 'Flags', list: S(`🇰🇪🇺🇬🇹🇿🇷🇼🇧🇮🇪🇹🇸🇴🇸🇸🇳🇬🇬🇭🇿🇦🇿🇲🇿🇼🇲🇼🇪🇬🇲🇦🇬🇧🇺🇸🇨🇦🇩🇪🇫🇷🇮🇹🇪🇸🇵🇹🇳🇱🇧🇪🇸🇪🇳🇴🇩🇰🇫🇮🇮🇪🇨🇭🇦🇹🇵🇱🇷🇺🇺🇦🇹🇷🇸🇦🇦🇪🇶🇦🇮🇱🇮🇳🇵🇰🇨🇳🇯🇵🇰🇷🇦🇺🇳🇿🇧🇷🇦🇷🇲🇽🇯🇲🏁🚩🎌🏴🏳️🏳️‍🌈🏴‍☠️`) },
];

// Words people search for (WhatsApp-style search box).
const WORDS = {
  '😂': 'laugh joy tears lol funny', '🤣': 'rofl laugh rolling', '😀': 'smile grin happy', '😊': 'smile blush happy', '😍': 'love heart eyes',
  '🥰': 'love hearts adore', '😘': 'kiss love', '😎': 'cool sunglasses', '🤔': 'think hmm', '🙄': 'eyeroll', '😢': 'sad cry tear', '😭': 'cry sob sad',
  '😡': 'angry mad', '😱': 'scream shock', '😴': 'sleep tired', '🥳': 'party celebrate birthday', '🤗': 'hug', '🙏': 'pray thanks please amen asante',
  '👍': 'thumbs up yes ok like good', '👎': 'thumbs down no dislike', '👏': 'clap applause well done', '🙌': 'hands praise hooray', '💪': 'strong muscle power',
  '👋': 'wave hello hi bye jambo', '🤝': 'handshake deal agree', '✌️': 'peace victory', '👌': 'ok perfect', '❤️': 'love heart red', '💔': 'broken heart',
  '🔥': 'fire hot lit', '💯': 'hundred perfect', '✅': 'check done yes', '❌': 'cross no wrong', '⚠️': 'warning caution', '🚨': 'alarm siren police emergency',
  '🎉': 'party tada congratulations', '🎂': 'birthday cake', '🎁': 'gift present', '⚽': 'football soccer ball', '🏀': 'basketball', '⛳': 'golf',
  '🐶': 'dog puppy pet', '🐕': 'dog pet', '🐱': 'cat kitten pet', '🐾': 'paws pet', '🏠': 'house home', '🏡': 'home garden house', '🚗': 'car',
  '💡': 'light bulb idea power', '💧': 'water drop', '🗑️': 'bin trash garbage', '🔧': 'wrench fix repair', '🔑': 'key', '💰': 'money bag',
  '💵': 'money cash', '📱': 'phone mobile mpesa', '📅': 'calendar date', '📢': 'announcement loudspeaker', '☕': 'coffee tea', '🍽️': 'food dinner',
  '🙂': 'smile', '😅': 'sweat smile phew', '😇': 'angel innocent', '🤩': 'star struck wow', '😜': 'wink tongue', '🤫': 'shh quiet secret', '🥺': 'please puppy eyes',
  '🌧️': 'rain', '☀️': 'sun sunny', '🌙': 'moon night', '⭐': 'star', '🇰🇪': 'kenya flag',
};
export const searchEmoji = (q) => {
  const t = q.trim().toLowerCase();
  if (!t) return [];
  return Object.entries(WORDS).filter(([, w]) => w.includes(t)).map(([e]) => e);
};

export const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

const KEY = 'vhr.emoji.recent';
export const recent = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
export const remember = (e) => { try { localStorage.setItem(KEY, JSON.stringify([e, ...recent().filter((x) => x !== e)].slice(0, 32))); } catch { /* private */ } };

/** True when a message is only 1–3 emoji (shown large, like WhatsApp). */
export const onlyEmoji = (text) => {
  const t = String(text || '').trim();
  if (!t || t.length > 24) return false;
  const parts = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(t.replace(/\s+/g, ''))];
  return parts.length <= 3 && parts.every((p) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(p.segment));
};
