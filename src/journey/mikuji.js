// The slips: a poem each and no verdict, good luck or bad, as at the shrines that give a poem in place of a fortune. All
// public domain; the English renderings are our own.
export const MIKUJI = [
  { jp: ['梅一輪', '一輪ほどの', '暖かさ'], en: ['One plum blossom —', 'and by that one blossom', 'it is warmer'], by: 'ransetsu' },
  { jp: ['花の陰', 'あかの他人は', 'なかりけり'], en: ['Under the blossoms', 'there is no such thing', 'as a stranger'], by: 'issa' },
  { jp: ['春の海', '終日のたり', 'のたりかな'], en: ['The sea in spring —', 'all day long it rolls,', 'and gently rolls'], by: 'buson' },
  { jp: ['雪とけて', '村一ぱいの', '子どもかな'], en: ['The snow melts,', 'and the village is brimming', 'with children'], by: 'issa' },
  { jp: ['梅が香に', 'のつと日の出る', '山路かな'], en: ['In the scent of plum', 'up pops the sun —', 'a mountain path'], by: 'basho' },
  { jp: ['よく見れば', '薺花咲く', '垣根かな'], en: ['Look closely:', 'a shepherd’s purse in flower', 'beneath the hedge'], by: 'basho' },
  { jp: ['しばらくは', '花の上なる', '月夜かな'], en: ['For a little while', 'the moonlit night will rest', 'upon the blossoms'], by: 'basho' },
  { jp: ['旅人と', '我が名呼ばれん', '初しぐれ'], en: ['Let my name', 'be “traveller” —', 'the first winter rain'], by: 'basho' },
  { jp: ['痩蛙', 'まけるな一茶', 'これにあり'], en: ['Skinny frog,', 'don’t give in — Issa', 'is on your side'], by: 'issa' },
  { jp: ['めでたさも', '中位なり', 'おらが春'], en: ['New Year’s blessings?', 'About so-so, I’d say —', 'and the spring is mine'], by: 'issa' },
  { jp: ['元日や', '晴れて雀の', 'ものがたり'], en: ['New Year’s Day —', 'the sky is clear, and the sparrows', 'are telling stories'], by: 'ransetsu' },
  { jp: ['百生や', '蔓一筋の', '心より'], en: ['A hundred gourds,', 'and all from the heart', 'of a single vine'], by: 'chiyo' },
  { jp: ['起きよ起きよ', '我が友にせん', '寝る胡蝶'], en: ['Wake up, wake up,', 'and I will make you my friend,', 'sleeping butterfly'], by: 'basho' },
  { jp: ['春もやや', 'けしきととのふ', '月と梅'], en: ['Little by little', 'spring puts on its look —', 'the moon and the plum'], by: 'basho' },
  { jp: ['春風や', '牛に引かれて', '善光寺'], en: ['The spring wind —', 'led along by an ox', 'to Zenkō-ji'], by: 'issa' },
  { jp: ['何の木の', '花とは知らず', '匂ひかな'], en: ['From what tree’s flowers', 'I do not know —', 'and yet, this scent'], by: 'basho' },
  { jp: ['名月を', '取つてくれろと', '泣く子かな'], en: ['“The harvest moon —', 'get it for me!”', 'cries the child'], by: 'issa' },
  { jp: ['遅き日の', 'つもりて遠き', 'むかしかな'], en: ['Slow days of spring', 'pile up, and how far off', 'the past becomes'], by: 'buson' },
];

// the four passages that open The Pillow Book (Sei Shōnagon, c. 1000), one for each season of the year's voyage
export const PILLOW = [
  { name: '春はあけぼの', kana: 'はるはあけぼの', jp: ['やうやう白くなりゆく', '山ぎは', 'すこしあかりて'], place: 'In spring, the dawn', en: ['the rim of the hills', 'growing slowly white,', 'and a little light'] },
  { name: '夏は夜', kana: 'なつはよる', jp: ['闇もなほ', '蛍の多く', '飛びちがひたる'], place: 'In summer, the night', en: ['and in the dark too,', 'fireflies, so many,', 'crossing one another'] },
  { name: '秋は夕暮れ', kana: 'あきはゆふぐれ', jp: ['夕日のさして', '山の端いと近う', 'なりたるに'], place: 'In autumn, the evening', en: ['when the sun slants in', 'and the edge of the hills', 'comes very near'] },
  { name: '冬はつとめて', kana: 'ふゆはつとめて', jp: ['雪の降りたるは', '言ふべきにも', 'あらず'], place: 'In winter, the early morning', en: ['when snow has fallen,', 'its loveliness', 'goes without saying'] },
];

// a slip is drawn at random, but not the one this visitor had last
export function drawSlip() {
  let last = -1; // a browser may refuse to keep anything, and some have no storage at all
  try { last = parseInt(sessionStorage.getItem('slip') ?? '-1'); } catch { /* any slip, then */ }
  let n = Math.floor(Math.random() * (MIKUJI.length - 1));
  if (n >= last && last >= 0) n++;
  n %= MIKUJI.length;
  try { sessionStorage.setItem('slip', n); } catch { /* it may come again */ }
  return n;
}
