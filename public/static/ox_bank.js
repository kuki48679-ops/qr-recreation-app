/* ==========================================================================
   ⭕❌ OX 퀴즈 문제 은행 — 7개 카테고리 × 30문제 (난이도 하·중·상 각 10문제)
   카테고리 + 난이도(전체/하/중/상)를 고르면 10문제 덱이 자동으로 채워집니다.
   /host 와 /remote 설정 패널에서 공용으로 사용합니다.
   ========================================================================== */
(function () {
  "use strict";
  const Q = window.QRRec = window.QRRec || {};
  const esc = Q.escapeHtml || function (s) { return String(s == null ? "" : s); };
  const DECK_SIZE = 10;
  const OX_LEVELS = ["전체", "하", "중", "상"];

  const OX_BANK = [
    {
      id: "nonsense", icon: "🤪", name: "넌센스",
      questions: [
        /* ---- 하 (10) ---- */
        { level: "하", q: "‘소주’를 거꾸로 읽으면 ‘주소’가 된다.", answer: "O", explain: "글자 순서만 바꿔도 ‘주소’! 이 세트의 유일한 거꾸로 문제예요 😆" },
        { level: "하", q: "‘왕’이 넘어지면 ‘왕자’가 된다.", answer: "X", explain: "왕이 ‘콩’ 하고 넘어지면 ‘킹콩’! 😂 왕자는 그냥 왕의 아들이에요." },
        { level: "하", q: "‘개’가 웃으면 ‘개그’다.", answer: "O", explain: "개가 웃으니 개그! 말장난 한 번 하고 가시죠 😄" },
        { level: "하", q: "한 시간은 100분이다.", answer: "X", explain: "1시간은 60분! 100분은 1시간 40분이에요." },
        { level: "하", q: "12월 24일은 크리스마스 이브다.", answer: "O", explain: "25일 크리스마스 하루 전날 밤이 바로 이브예요 🎄" },
        { level: "하", q: "1주일은 5일이다.", answer: "X", explain: "일주일은 월·화·수·목·금·토·일, 7일이에요!" },
        { level: "하", q: "1년은 12개월로 되어 있다.", answer: "O", explain: "1월부터 12월까지, 12개월이 한 해를 이뤄요." },
        { level: "하", q: "1년 중 날이 가장 적은 달은 1월이다.", answer: "X", explain: "날이 가장 적은 달은 2월(28일, 윤년 29일)이에요." },
        { level: "하", q: "‘사탕’은 달고 ‘소금’은 짜다.", answer: "O", explain: "단짠의 기본! 사탕은 달고 소금은 짜죠." },
        { level: "하", q: "‘해’는 밤에 뜬다.", answer: "X", explain: "해는 낮에 보이는 거예요! 밤에 보이는 건 달과 별이죠 ☀️" },
        /* ---- 중 (10) ---- */
        { level: "중", q: "‘사과’와 ‘사과(미안)’는 소리가 같지만 뜻이 다르다.", answer: "O", explain: "동음이의어! 먹는 사과와 ‘미안해’라는 사과는 서로 다른 말이에요." },
        { level: "중", q: "고양이는 ‘멍멍’ 하고 울고, 강아지는 ‘야옹’ 하고 운다.", answer: "X", explain: "거꾸로예요! 고양이는 야옹, 강아지는 멍멍 🐱🐶" },
        { level: "중", q: "‘바나나’는 겉이 노란색인 과일이다.", answer: "O", explain: "노란 껍질을 벗기면 달콤한 바나나가 짠! 🍌" },
        { level: "중", q: "‘얼음’은 따뜻한 곳에 둘수록 더 빨리 언다.", answer: "X", explain: "얼음은 차가운 곳에서 얼고, 따뜻한 곳에 두면 녹아요." },
        { level: "중", q: "‘시계’가 없어도 시간은 흐른다.", answer: "O", explain: "시계는 시간을 보여 줄 뿐! 시간은 저절로 흘러요 ⏰" },
        { level: "중", q: "‘연필’로는 글씨를 쓸 수 없다.", answer: "X", explain: "연필은 글씨 쓰는 도구! 지우개로 지울 수도 있어요 ✏️" },
        { level: "중", q: "‘거울’에 비친 내 모습은 좌우가 바뀌어 보인다.", answer: "O", explain: "거울은 좌우를 바꿔 보여 줘요. 오른손을 들면 왼손처럼 보이죠!" },
        { level: "중", q: "‘한 달’은 항상 30일이다.", answer: "X", explain: "1월은 31일, 2월은 28일(윤년 29일)… 달마다 날수가 달라요." },
        { level: "중", q: "‘수박’은 90% 이상이 물인 과일이다.", answer: "O", explain: "수박은 약 92%가 물! 더위에 딱이죠 🍉" },
        { level: "중", q: "‘거북이’는 토끼보다 빠르게 달리는 동물이다.", answer: "X", explain: "거북이는 느릿느릿! 토끼가 훨씬 빠르죠 🐢🐰" },
        /* ---- 상 (10) ---- */
        { level: "상", q: "세상에서 가장 빠른 육상 동물은 코끼리다.", answer: "X", explain: "가장 빠른 육상 동물은 치타! 시속 약 110km까지 달려요 🐆" },
        { level: "상", q: "세상에서 가장 큰 동물은 대왕고래(흰긴수염고래)다.", answer: "O", explain: "대왕고래는 몸길이 30m까지 자라는 지구 최대 동물이에요 🐋" },
        { level: "상", q: "코끼리는 코로 물을 마실 수 없다.", answer: "X", explain: "코끼리는 코로 물을 빨아 입으로 옮겨 마셔요. 샤워도 코로 하죠 🐘" },
        { level: "상", q: "1부터 10까지 모두 더하면 55다.", answer: "O", explain: "1+2+…+10 = 55! (1+10)×5 = 55로 순식간에 계산돼요." },
        { level: "상", q: "평균을 구할 때는 모두 더한 뒤 개수만큼 곱한다.", answer: "X", explain: "모두 더한 뒤 개수만큼 ‘나눠야’ 평균이 돼요!" },
        { level: "상", q: "거울에 비친 시계가 3시처럼 보이면 실제 시각은 9시다.", answer: "O", explain: "거울 시계는 좌우가 바뀌어 3↔9! 비친 시각과 실제 시각의 합은 12시예요." },
        { level: "상", q: "0으로 나누면 답이 항상 0이다.", answer: "X", explain: "어떤 수든 0으로 나누는 건 수학에서 정할 수 없어요!" },
        { level: "상", q: "별은 낮에도 하늘에 있지만 태양이 밝아 잘 보이지 않는다.", answer: "O", explain: "별은 낮에도 있지만 태양 빛에 가려 보이지 않아요 ✨" },
        { level: "상", q: "다섯 명이 모이면 생일이 모두 다르다고 반드시 말할 수 있다.", answer: "X", explain: "5명이면 생일이 겹칠 수도, 다를 수도 있어요. 367명이면 반드시 겹쳐요!" },
        { level: "상", q: "동전을 10번 던져 앞면만 10번 나올 수도 있다.", answer: "O", explain: "확률은 낮지만 불가능하지는 않아요! 매번 앞면이 10번 연속 나올 확률은 1/1024예요." },
      ],
    },
    {
      id: "life", icon: "🧠", name: "생활·상식",
      questions: [
        /* ---- 하 (10) ---- */
        { level: "하", q: "얼음은 물보다 무거워서 물속에 가라앉는다.", answer: "X", explain: "얼음은 물보다 가벼워서 물 위에 둥둥 떠요! 🧊" },
        { level: "하", q: "우유에는 칼슘이 풍부해 뼈 건강에 도움이 된다.", answer: "O", explain: "우유엔 칼슘이 듬뿍! 뼈와 치아를 튼튼하게 해 줘요." },
        { level: "하", q: "비누로 30초 이상 손을 씻으면 세균 제거에 도움이 된다.", answer: "O", explain: "손 씻기는 30초 이상, 흐르는 물에 꼼꼼히!" },
        { level: "하", q: "1분은 60초다.", answer: "O", explain: "시계의 긴바늘이 한 바퀴 도는 시간이 1분, 60초예요." },
        { level: "하", q: "밤하늘에 보이는 달은 스스로 빛을 낸다.", answer: "X", explain: "달은 스스로 빛을 내지 않고 태양 빛을 반사해서 빛나 보여요." },
        { level: "하", q: "식물은 광합성을 위해 햇빛이 필요하다.", answer: "O", explain: "식물은 햇빛으로 양분을 만들며 산소를 내보내요." },
        { level: "하", q: "차가운 물보다 따뜻한 물이 더 늦게 증발한다.", answer: "X", explain: "따뜻한 물이 더 빨리 증발해요! 빨래도 따뜻하면 빨리 말라요." },
        { level: "하", q: "전기는 구리 같은 금속을 통해 잘 흐른다.", answer: "O", explain: "금속은 전기가 잘 통하는 도체예요. 그래서 전선에 구리를 씁니다." },
        { level: "하", q: "1월은 봄에 속하는 달이다.", answer: "X", explain: "1월은 겨울! 봄은 보통 3~5월이에요." },
        { level: "하", q: "책을 어두운 곳에서 가까이 보면 눈에 좋다.", answer: "X", explain: "어두운 곳에서 가까이 보면 눈이 쉽게 피로해져요. 밝은 조명과 30~40cm 거리를 지켜요!" },
        /* ---- 중 (10) ---- */
        { level: "중", q: "1기압에서 물은 섭씨 100도에서 끓는다.", answer: "O", explain: "1기압 기준 물의 끓는점은 100℃, 어는점은 0℃예요." },
        { level: "중", q: "혈액은 몸 곳곳에 산소를 운반한다.", answer: "O", explain: "적혈구가 폐에서 받은 산소를 온몸에 전달해요." },
        { level: "중", q: "번개가 친 곳은 같은 곳에 두 번 다시 치지 않는다.", answer: "X", explain: "같은 곳에 번개가 다시 칠 수 있어요! 피뢰침이 전기를 땅으로 흘려보내죠 ⚡" },
        { level: "중", q: "지구에서 가장 가까운 별은 태양이다.", answer: "O", explain: "태양도 별! 지구에서 가장 가까운 항성이죠 ☀️" },
        { level: "중", q: "소리는 진공인 우주 공간에서도 전달된다.", answer: "X", explain: "소리는 공기 같은 매질이 있어야 전달돼요. 우주는 고요해요!" },
        { level: "중", q: "사람의 체온은 항상 정확히 36.5도로 유지된다.", answer: "X", explain: "체온은 36~37도 사이에서 조금씩 변해요. 항상 36.5도 딱 그대로는 아니죠." },
        { level: "중", q: "빛은 소리보다 빠르게 이동한다.", answer: "O", explain: "빛은 초속 약 30만 km, 소리는 공기 중 초속 약 340m예요." },
        { level: "중", q: "인간의 심장은 주먹 크기 정도다.", answer: "O", explain: "심장은 대략 자기 주먹만 한 크기로, 하루 10만 번 정도 뛰어요." },
        { level: "중", q: "소금은 물에 녹지 않는다.", answer: "X", explain: "소금은 물에 잘 녹아서 바닷물처럼 짜게 만들어요." },
        { level: "중", q: "하루에 필요한 물의 양은 날씨나 활동량과 상관없이 항상 똑같다.", answer: "X", explain: "활동량과 날씨, 몸 크기에 따라 필요한 물의 양은 달라져요!" },
        /* ---- 상 (10) ---- */
        { level: "상", q: "성인의 뼈는 모두 206개다.", answer: "O", explain: "어른 뼈는 206개! 아기 때는 300개 넘게 있다가 자라며 붙어요." },
        { level: "상", q: "전자레인지는 음식을 불꽃으로 직접 굽는 기계다.", answer: "X", explain: "전자레인지는 전자기로 음식 속 물 분자를 진동시켜 데워요. 불꽃이 없어요!" },
        { level: "상", q: "인체에서 가장 큰 기관은 피부다.", answer: "O", explain: "피부는 인체에서 가장 큰 기관! 어른 기준 약 2㎡, 3~4kg이나 돼요." },
        { level: "상", q: "공기 중에서 가장 많은 기체는 산소다.", answer: "X", explain: "공기의 약 78%는 질소! 산소는 약 21%예요." },
        { level: "상", q: "적혈구에 A·B 항원이 모두 없는 혈액형은 AB형이다.", answer: "X", explain: "A·B 항원이 모두 없는 건 O형! AB형은 둘 다 가지고 있어요." },
        { level: "상", q: "지구의 자전축이 기울어져 있어 계절이 생긴다.", answer: "O", explain: "자전축이 23.5도 기울어 태양을 받는 양이 달라지며 사계절이 생겨요." },
        { level: "상", q: "소리는 물속에서 공기 중보다 더 느리게 전달된다.", answer: "X", explain: "반대! 소리는 물속에서 초속 약 1,500m, 공기 중에서 약 340m로 물속이 더 빨라요." },
        { level: "상", q: "사람의 눈에서 빛이 상을 맺는 곳은 망막이다.", answer: "O", explain: "빛은 각막·수정체를 지나 망막에 상을 맺어요." },
        { level: "상", q: "지구에서 달까지 비행기로 한 시간이면 갈 수 있다.", answer: "X", explain: "달은 지구에서 약 38만 km! 여객기로는 20일 가까이 걸려요 🌕" },
        { level: "상", q: "물 100mL를 얼리면 100mL보다 부피가 커진다.", answer: "O", explain: "물은 얼면 부피가 약 9% 커져요. 그래서 얼음이 위로 떠요!" },
      ],
    },
    {
      id: "korea", icon: "🇰🇷", name: "한국사·지리",
      questions: [
        /* ---- 하 (10) ---- */
        { level: "하", q: "한반도에서 가장 높은 산은 한라산이다.", answer: "X", explain: "한반도에서 가장 높은 산은 백두산! 한라산은 남한에서 가장 높은 산이에요." },
        { level: "하", q: "대한민국의 국화는 장미다.", answer: "X", explain: "대한민국의 국화는 무궁화! 🌺" },
        { level: "하", q: "신라의 수도는 경주(금성)였다.", answer: "O", explain: "신라의 수도 금성, 오늘날의 경주! 첨성대와 불국사가 있어요." },
        { level: "하", q: "고려의 수도는 서울이었다.", answer: "X", explain: "고려의 수도는 개성! 서울(한양)은 조선의 수도였어요." },
        { level: "하", q: "광복절은 8월 15일이다.", answer: "O", explain: "1945년 8월 15일 광복! 우리는 이날을 기념해요." },
        { level: "하", q: "한국의 동쪽 바다는 황해라고 부른다.", answer: "X", explain: "동쪽 바다는 동해! 서쪽 바다가 황해예요." },
        { level: "하", q: "제주도에서 가장 높은 산은 한라산이다.", answer: "O", explain: "한라산은 해발 1,947m로 제주도 한가운데 우뚝 솟아 있어요." },
        { level: "하", q: "대한민국의 수도는 서울이다.", answer: "O", explain: "대한민국 수도 서울! 한강이 도시를 가로질러요." },
        { level: "하", q: "독도는 우리나라 서해에 있다.", answer: "X", explain: "독도는 동해에 있어요! 울릉도에서 동쪽으로 더 가면 보여요." },
        { level: "하", q: "설날과 추석은 모두 음력 날짜를 기준으로 한다.", answer: "O", explain: "설날은 음력 1월 1일, 추석은 음력 8월 15일이에요." },
        /* ---- 중 (10) ---- */
        { level: "중", q: "세종대왕이 만든 훈민정음은 1443년에 창제되었다.", answer: "O", explain: "1443년 창제, 1446년 반포! 과학과 문화를 꽃피운 세종대왕 👑" },
        { level: "중", q: "3·1 운동은 1919년이 아니라 1945년에 일어났다.", answer: "X", explain: "3·1 운동은 1919년 3월 1일! 독립 만세를 외쳤어요." },
        { level: "중", q: "한국 전쟁은 1950년 6월 25일에 발발했다.", answer: "O", explain: "1950년 6월 25일 새벽, 한국 전쟁이 시작됐어요." },
        { level: "중", q: "경복궁의 정문은 숭례문이다.", answer: "X", explain: "경복궁 정문은 광화문! 숭례문은 남대문이에요." },
        { level: "중", q: "고려를 건국한 사람은 이성계다.", answer: "X", explain: "고려는 왕건이 918년에 세웠어요. 이성계는 조선의 건국자!" },
        { level: "중", q: "조선을 건국한 사람은 이성계다.", answer: "O", explain: "1392년 이성계가 조선을 세웠어요." },
        { level: "중", q: "훈민정음은 1446년에 반포되었다.", answer: "O", explain: "1443년에 만들고 1446년에 널리 알린 한글!" },
        { level: "중", q: "고구려, 백제, 신라는 삼국이라 불린다.", answer: "O", explain: "삼국시대! 고구려·백제·신라가 한반도를 나누어 다스렸어요." },
        { level: "중", q: "남한에서 가장 긴 강은 한강이다.", answer: "X", explain: "남한에서 가장 긴 강은 낙동강(약 510km)! 한강은 약 494km로 2위예요." },
        { level: "중", q: "제주도는 화산 활동이 아니라 바람으로만 만들어진 섬이다.", answer: "X", explain: "제주도는 화산 활동으로 만들어진 섬! 한라산이 그 증거예요." },
        /* ---- 상 (10) ---- */
        { level: "상", q: "백제의 마지막 수도는 사비(부여)다.", answer: "O", explain: "백제는 웅진에서 사비(지금의 부여)로 수도를 옮겼어요." },
        { level: "상", q: "대한민국 정부는 1948년이 아니라 1950년에 수립되었다.", answer: "X", explain: "1948년 8월 15일 대한민국 정부 수립! 1950년은 한국 전쟁이 일어난 해예요." },
        { level: "상", q: "발해를 세운 사람은 대조영이다.", answer: "O", explain: "698년 대조영이 발해를 세우고 고구려의 후손임을 자처했어요." },
        { level: "상", q: "임진왜란은 1592년이 아니라 1692년에 일어났다.", answer: "X", explain: "임진왜란은 1592년! 이순신 장군이 활약한 ‘임진년’의 전쟁이에요." },
        { level: "상", q: "직지심체요절은 고려시대에 금속 활자로 찍은 책이다.", answer: "O", explain: "1377년 청주 흥덕사에서 찍은 직지! 세계에서 가장 오래된 금속 활자 책이에요." },
        { level: "상", q: "백두산은 한반도에서 가장 높은 산이 아니라 두 번째로 높은 산이다.", answer: "X", explain: "백두산은 해발 약 2,744m로 한반도에서 가장 높은 산이에요." },
        { level: "상", q: "신라는 삼국 중 가장 먼저 멸망했다.", answer: "X", explain: "가장 먼저 멸망한 건 백제(660년), 그다음 고구려(668년), 신라가 마지막(935년)이에요." },
        { level: "상", q: "고구려의 광개토대왕은 영토를 크게 넓힌 왕이다.", answer: "O", explain: "광개토대왕은 만주와 한반도에 걸친 큰 영토를 이뤘어요." },
        { level: "상", q: "대한민국의 영토는 한반도만이며 부속 도서는 포함되지 않는다.", answer: "X", explain: "헌법 제3조: 영토는 한반도와 그 부속 도서예요!" },
        { level: "상", q: "평양은 고구려의 수도였고, 지금은 북한의 수도다.", answer: "O", explain: "고구려의 수도였던 평양은 오늘날 북한의 수도예요." },
      ],
    },
    {
      id: "food", icon: "🍔", name: "음식·건강",
      questions: [
        /* ---- 하 (10) ---- */
        { level: "하", q: "당근을 많이 먹으면 시력이 무조건 좋아진다.", answer: "X", explain: "당근의 비타민A는 눈에 좋지만, 먹는다고 시력이 ‘무조건’ 좋아지진 않아요." },
        { level: "하", q: "오렌지에는 비타민C가 풍부하다.", answer: "O", explain: "오렌지 한 개면 하루 비타민C 권장량을 채우기 쉬워요 🍊" },
        { level: "하", q: "흰쌀밥에 잡곡을 섞으면 식이섬유 섭취에 좋다.", answer: "O", explain: "잡곡밥은 식이섬유가 더 많아 소화와 포만감에 좋아요." },
        { level: "하", q: "소금을 많이 먹을수록 혈압이 낮아진다.", answer: "X", explain: "소금(나트륨)을 많이 먹으면 혈압이 높아질 수 있어요!" },
        { level: "하", q: "김치는 배추를 소금에 절여 양념에 버무린 음식이다.", answer: "O", explain: "배추를 소금에 절이고 고춧가루·마늘 등 양념에 버무린 한국의 대표 발효 음식!" },
        { level: "하", q: "우유는 단백질과 칼슘이 풍부하다.", answer: "O", explain: "우유 한 컵에 단백질과 칼슘이 듬뿍!" },
        { level: "하", q: "과일에는 비타민이 전혀 들어 있지 않다.", answer: "X", explain: "과일은 비타민과 식이섬유가 풍부해요!" },
        { level: "하", q: "빵은 밀가루로 만드는 경우가 많다.", answer: "O", explain: "식빵·바게트 대부분은 밀가루 반죽을 구워 만든 빵이에요." },
        { level: "하", q: "포도는 겨울에만 나는 과일이다.", answer: "X", explain: "포도는 주로 여름 끝~가을에 많이 나요 🍇" },
        { level: "하", q: "밥은 보리로만 짓는 음식이다.", answer: "X", explain: "밥은 쌀로 짓는 게 기본! 보리를 섞으면 보리밥이 돼요." },
        /* ---- 중 (10) ---- */
        { level: "중", q: "매운 맛은 혀로 느끼는 기본 맛의 하나다.", answer: "X", explain: "기본 맛은 단맛·신맛·짠맛·쓴맛·감칠맛! 매운맛은 통증에 가까운 감각이에요." },
        { level: "중", q: "밤에 먹는 탄수화물은 무조건 살이 찐다.", answer: "X", explain: "총 섭취량과 활동량이 중요해요. 밤에 먹는다고 ‘무조건’ 찌는 건 아니에요." },
        { level: "중", q: "달걀을 하루 1개 먹으면 콜레스테롤이 위험할 정도로 오른다.", answer: "X", explain: "건강한 사람은 하루 1~2개 정도 괜찮아요. 콜레스테롤 수치를 꼭 올리지는 않아요." },
        { level: "중", q: "땀을 많이 흘리면 물과 함께 염분도 보충해야 한다.", answer: "O", explain: "땀에는 물과 염분이 함께 빠져나가요. 물만큼 전해질 보충도 중요!" },
        { level: "중", q: "삶은 달걀의 흰자는 단백질이 풍부하다.", answer: "O", explain: "달걀흰자에는 거의 순수한 단백질이 있어요." },
        { level: "중", q: "과일 주스는 통과일보다 식이섬유가 더 많다.", answer: "X", explain: "주스에는 식이섬유가 거의 빠지고 당이 진해요. 통과일이 더 좋아요!" },
        { level: "중", q: "녹차에는 카페인이 전혀 없다.", answer: "X", explain: "녹차에는 카페인이 들어 있어요! 커피보다 적지만 있을 건 있어요." },
        { level: "중", q: "신맛은 혀의 미각으로 느끼는 기본 맛 중 하나다.", answer: "O", explain: "단·신·짠·쓴·감칠, 다섯 기본 맛 중 하나가 신맛!" },
        { level: "중", q: "우리 몸의 주요 에너지원은 탄수화물, 지방, 단백질이다.", answer: "O", explain: "3대 영양소라고 불러요!" },
        { level: "중", q: "비타민D는 햇빛을 쬐면 피부에서 합성된다.", answer: "O", explain: "햇빛 속 자외선이 피부에서 비타민D 합성을 도와요 ☀️" },
        /* ---- 상 (10) ---- */
        { level: "상", q: "뜨거운 물에 꿀을 타면 꿀의 영양소가 파괴될 수 있다.", answer: "O", explain: "꿀은 40~60도 미지근한 물에 타는 게 영양소 보존에 좋아요." },
        { level: "상", q: "트랜스지방은 혈액의 나쁜 콜레스테롤(LDL)을 높일 수 있다.", answer: "O", explain: "트랜스지방은 LDL을 높이고 HDL을 낮춰 식습관 관리가 필요해요." },
        { level: "상", q: "식이섬유는 장 건강과 배변 활동에 도움이 된다.", answer: "O", explain: "채소·통곡물·과일의 식이섬유가 장 운동을 도와줘요." },
        { level: "상", q: "세계보건기구(WHO)의 하루 나트륨 섭취 권장량은 5,000mg 미만이다.", answer: "X", explain: "WHO 권장량은 하루 2,000mg 미만! 소금으로 약 5g이에요." },
        { level: "상", q: "단백질 1g은 탄수화물 1g보다 열량이 두 배 이상 높다.", answer: "X", explain: "단백질과 탄수화물은 모두 1g당 약 4kcal! 지방은 1g당 9kcal예요." },
        { level: "상", q: "비타민C는 기름에 잘 녹는 지용성 비타민이다.", answer: "X", explain: "비타민C는 물에 녹는 수용성! 지용성은 비타민A·D·E·K예요." },
        { level: "상", q: "마늘의 매운 성분은 알리신이다.", answer: "O", explain: "마늘을 다치면 생기는 알리신이 매운 맛과 향의 주인공!" },
        { level: "상", q: "고추의 매운 성분은 캡사이신이다.", answer: "O", explain: "고추의 캡사이신은 먹으면 땀을 나게 해요 🌶️" },
        { level: "상", q: "생선에 많은 오메가-3 지방산은 심혈관 건강에 좋지 않다.", answer: "X", explain: "오메가-3는 혈관과 두뇌 건강에 도움을 주는 착한 지방이에요!" },
        { level: "상", q: "음식이 검게 타는 것은 수분이 많아져서 생기는 것이다.", answer: "X", explain: "열에 수분이 날아가며 탄소가 생겨 검게 타요. 탄 부분은 덜어내요." },
      ],
    },
    {
      id: "kpop", icon: "🎬", name: "예능·K-POP·영화",
      questions: [
        /* ---- 하 (10) ---- */
        { level: "하", q: "K-POP은 한국 대중음악을 일컫는 말이다.", answer: "O", explain: "K-POP = Korean Pop! 한국 대중음악을 부르는 이름이에요." },
        { level: "하", q: "K-POP 아이돌은 모두 한국 국적만 가져야 한다.", answer: "X", explain: "국적은 상관없어요! 세계 각국 출신 멤버들이 함께 활동해요." },
        { level: "하", q: "넷플릭스는 인터넷으로 영화와 드라마를 보는 스트리밍 서비스다.", answer: "O", explain: "인터넷이 연결되면 언제 어디서든 볼 수 있는 스트리밍 서비스예요." },
        { level: "하", q: "애니메이션 ‘뽀로로’는 영국에서 만든 작품이다.", answer: "X", explain: "뽀로로는 한국에서 만든 애니메이션! 2003년부터 방영했어요." },
        { level: "하", q: "걸 그룹 소녀시대는 9명으로 데뷔했다.", answer: "O", explain: "2007년 ‘다시 만난 세계’로 데뷔! ‘국민 걸그룹’ 소녀시대예요." },
        { level: "하", q: "BLACKPINK는 9명으로 구성된 걸 그룹이다.", answer: "X", explain: "BLACKPINK는 4명(지수, 제니, 로제, 리사)! 9명은 TWICE예요." },
        { level: "하", q: "‘오징어 게임’은 넷플릭스에서 공개된 드라마이다.", answer: "O", explain: "2021년 공개된 ‘오징어 게임’은 전 세계적인 폭발적 인기를 얻었어요." },
        { level: "하", q: "가수 싸이는 ‘강남스타일’로 ‘점프춤’을 췄다.", answer: "X", explain: "‘강남스타일’ 하면 바로 그 ‘말춤’! 🐴" },
        { level: "하", q: "영화관에서는 영화를 큰 스크린으로 볼 수 있다.", answer: "O", explain: "빅스크린과 큰 소리로 몰입감 있게 보는 게 영화관의 매력!" },
        { level: "하", q: "영화 ‘극한직업’은 2019년이 아니라 2023년에 개봉했다.", answer: "X", explain: "‘극한직업’은 2019년 개봉! 1,600만 관객을 동원한 코미디 영화예요." },
        /* ---- 중 (10) ---- */
        { level: "중", q: "영화 ‘기생충’을 연출한 감독은 봉준호다.", answer: "O", explain: "봉준호 감독! ‘기생충’으로 아카데미 최우수 작품상도 받았어요." },
        { level: "중", q: "걸 그룹 TWICE는 9명의 멤버로 데뷔했다.", answer: "O", explain: "나연, 정연, 모모, 사나, 지효, 미나, 다현, 채영, 쯔위 — 9명으로 데뷔!" },
        { level: "중", q: "영화 ‘타이타닉’의 감독은 스티븐 스필버그다.", answer: "X", explain: "‘타이타닉’은 제임스 카메론 감독! 스필버그는 ‘쥬라기 공원’을 연출했어요." },
        { level: "중", q: "드라마 ‘대장금’은 이영애가 주연을 맡았다.", answer: "O", explain: "이영애가 ‘장금이’ 역으로 큰 인기를 끌었죠!" },
        { level: "중", q: "BTS의 팬덤 이름은 ‘BLINK’다.", answer: "X", explain: "BTS 팬덤은 ‘ARMY’! ‘BLINK’는 BLACKPINK의 팬덤이에요." },
        { level: "중", q: "예능 프로그램 ‘런닝맨’은 KBS에서 방영한다.", answer: "X", explain: "‘런닝맨’은 SBS 예능! 2010년부터 이어져 온 장수 프로그램이에요." },
        { level: "중", q: "가수 임영웅은 ‘미스터 트롯’의 우승자다.", answer: "O", explain: "2020년 ‘미스터 트롯’ 진(1위)! 트로트의 영웅이죠." },
        { level: "중", q: "드라마 ‘대장금’은 현대 서울을 배경으로 한 법정 드라마다.", answer: "X", explain: "‘대장금’은 조선시대 궁중 요리사·의녀 이야기! 현대 법정이 아니에요." },
        { level: "중", q: "예능 프로그램 ‘무한도전’은 SBS에서 방영되었다.", answer: "X", explain: "‘무한도전’은 MBC! 2005~2018년 큰 사랑을 받았어요." },
        { level: "중", q: "가수 아이유는 가수이자 배우로도 활동한다.", answer: "O", explain: "아이유(이지은)는 노래와 연기 모두 잘하는 만능 엔터테이너!" },
        /* ---- 상 (10) ---- */
        { level: "상", q: "영화 ‘기생충’은 아카데미 시상식에서 최우수 작품상을 받았다.", answer: "O", explain: "2020년 아카데미 작품상·감독상 등 4관왕! 한국 영화 최초예요." },
        { level: "상", q: "BTS의 ‘Dynamite’는 영어 가사로 된 곡이다.", answer: "O", explain: "다이너마이트는 BTS 첫 영어 싱글! 빌보드 핫100 1위를 차지했어요." },
        { level: "상", q: "영화 ‘명량’에서 이순신 장군 역을 맡은 배우는 최민식이다.", answer: "O", explain: "최민식 배우의 열연! 1,700만 관객을 동원했어요." },
        { level: "상", q: "방탄소년단은 2013년이 아니라 2010년에 데뷔했다.", answer: "X", explain: "BTS 데뷔는 2013년! 2010년은 데뷔 전 연습생 시절이에요." },
        { level: "상", q: "드라마 ‘오징어 게임’에서 이정재는 ‘조상우’ 역을 맡았다.", answer: "X", explain: "이정재는 주인공 ‘성기훈’ 역! ‘조상우’는 박해수 배우가 맡았어요." },
        { level: "상", q: "영화 ‘타이타닉’은 1997년이 아니라 2007년에 개봉했다.", answer: "X", explain: "‘타이타닉’은 1997년 개봉! 거대한 흥행을 기록했어요." },
        { level: "상", q: "가수 임영웅의 팬덤 이름은 ‘영웅시대’다.", answer: "O", explain: "임영웅 팬덤은 ‘영웅시대’! 이름부터 든든하죠." },
        { level: "상", q: "싸이의 ‘강남스타일’은 2012년에 발표되었다.", answer: "O", explain: "2012년 여름! 유튜브 최초로 10억 조회수를 넘긴 뮤직비디오예요." },
        { level: "상", q: "영화 ‘기생충’에서 송강호는 ‘박 사장’ 역을 맡았다.", answer: "X", explain: "송강호는 ‘김기택’ 역! ‘박 사장’은 이선균 배우가 맡았어요." },
        { level: "상", q: "K-POP 그룹의 ‘리더’는 항상 가장 나이가 많은 멤버가 맡는다.", answer: "X", explain: "리더는 나이와 다를 수 있어요! 멤버들이 정하거나 회사와 상의해 정해요." },
      ],
    },
    {
      id: "family", icon: "🎈", name: "어린이·가족",
      questions: [
        /* ---- 하 (10) ---- */
        { level: "하", q: "지구는 태양 주위를 돈다.", answer: "O", explain: "지구는 1년에 한 바퀴 태양 주위를 공전해요 🌍" },
        { level: "하", q: "달은 스스로 빛을 내서 밤을 밝힌다.", answer: "X", explain: "달은 스스로 빛을 내지 않고 태양 빛을 반사해요 🌙" },
        { level: "하", q: "물은 섭씨 0도에서 얼음이 된다.", answer: "O", explain: "0℃에서 물이 얼음으로 변해요 ❄️" },
        { level: "하", q: "대한민국의 초등학교는 보통 4년이다.", answer: "X", explain: "초등학교는 6년! 1~6학년이 있어요." },
        { level: "하", q: "무지개는 일곱 가지 색으로 보인다.", answer: "O", explain: "빨·주·노·초·파·남·보, 무지개 일곱 빛깔 🌈" },
        { level: "하", q: "1년에는 봄, 여름, 가을 세 계절만 있다.", answer: "X", explain: "봄·여름·가을·겨울, 네 계절이 있어요!" },
        { level: "하", q: "대한민국의 국기는 태극기다.", answer: "O", explain: "태극 문양과 건곤감리 네 괘가 있는 태극기!" },
        { level: "하", q: "설날에는 팥죽을 먹는다.", answer: "X", explain: "설날에는 떡국! 동지는 팥죽을 먹는 날이에요." },
        { level: "하", q: "거북이는 등딱지가 단단하다.", answer: "O", explain: "거북이 등딱지는 갈비뼈가 변한 단단한 껍데기예요 🐢" },
        { level: "하", q: "하늘은 낮에 초록색으로 보인다.", answer: "X", explain: "낮 하늘은 파랗게 보여요! 빛이 공기 입자에 퍼지며 파란빛이 더 많이 보여요." },
        /* ---- 중 (10) ---- */
        { level: "중", q: "개미는 모두 날개가 있다.", answer: "X", explain: "대부분의 일개미는 날개가 없어요! 여왕개미와 수개미만 날개가 있답니다." },
        { level: "중", q: "세계에서 가장 큰 바다는 태평양이다.", answer: "O", explain: "태평양은 지구 바다 면적의 절반에 가까워요!" },
        { level: "중", q: "고래는 물고기다.", answer: "X", explain: "고래는 포유류! 폐로 숨을 쉬고 새끼에게 젖을 먹여요 🐋" },
        { level: "중", q: "해바라기는 해를 따라 고개를 돌리며 자란다.", answer: "O", explain: "어린 해바라기는 해를 따라 움직여요 🌻" },
        { level: "중", q: "펭귄은 날 수 있는 새다.", answer: "X", explain: "펭귄은 날지 못하지만 헤엄은 아주 잘 치는 새예요 🐧" },
        { level: "중", q: "세계에서 가장 높은 산은 에베레스트산이다.", answer: "O", explain: "해발 8,848m! 히말라야산맥에 있어요." },
        { level: "중", q: "거미는 곤충이다.", answer: "X", explain: "거미는 다리가 8개인 거미강! 곤충은 다리가 6개예요." },
        { level: "중", q: "박쥐는 알을 낳는다.", answer: "X", explain: "박쥐는 포유류라 새끼를 낳고 젖을 먹여요 🦇" },
        { level: "중", q: "지구는 하루에 한 번 자전한다.", answer: "O", explain: "한 바퀴 도는 데 약 24시간! 그래서 낮과 밤이 생겨요." },
        { level: "중", q: "나무는 낮에 광합성으로 산소를 내보낸다.", answer: "O", explain: "나무는 햇빛으로 양분을 만들며 산소를 내보내요." },
        /* ---- 상 (10) ---- */
        { level: "상", q: "지구의 자연 위성은 달과 화성 두 개다.", answer: "X", explain: "지구의 자연 위성은 달 하나뿐! 화성은 행성이에요." },
        { level: "상", q: "태양계에서 가장 큰 행성은 지구다.", answer: "X", explain: "태양계에서 가장 큰 행성은 목성! 지구보다 지름이 11배나 커요." },
        { level: "상", q: "태양계에서 가장 뜨거운 행성은 금성이다.", answer: "O", explain: "금성은 짙은 이산화탄소 대기로 표면이 섭씨 460도가 넘어요." },
        { level: "상", q: "물은 수소 원자 2개와 산소 원자 1개로 이루어진다.", answer: "O", explain: "H₂O! 산소 1개에 수소 2개가 붙어 있어요." },
        { level: "상", q: "빛의 속도는 진공에서 초속 약 30만 킬로미터다.", answer: "O", explain: "빛은 1초에 약 30만 km! 지구를 7바퀴 반 돕니다." },
        { level: "상", q: "소리는 진공에서 더 크게 들린다.", answer: "X", explain: "소리는 전달할 매질이 없으면 진공에서 들리지 않아요." },
        { level: "상", q: "곤충의 다리는 6개다.", answer: "O", explain: "곤충은 머리·가슴·배 세 부분에 다리 6개! 거미는 8개예요." },
        { level: "상", q: "태양계에는 9개의 행성이 있다.", answer: "X", explain: "2006년 이후 태양계 행성은 8개! 명왕성은 왜소행성으로 분류됐어요." },
        { level: "상", q: "토성은 거대한 고리를 가진 행성이다.", answer: "O", explain: "토성의 고리는 얼음과 바위 조각들이 모인 거예요 🪐" },
        { level: "상", q: "달에서는 몸무게가 지구와 똑같이 나간다.", answer: "X", explain: "달의 중력은 지구의 약 1/6! 달에서는 몸무게가 약 6분의 1로 줄어요." },
      ],
    },
    {
      id: "church", icon: "✝️", name: "기독교·교회",
      questions: [
        /* ---- 하 (10) ---- */
        { level: "하", q: "예수님은 베들레헴에서 태어나셨다.", answer: "O", explain: "예수님은 유대 베들레헴에서 태어나 말구유에 누이셨어요. 🎄 (누가복음 2:7)" },
        { level: "하", q: "예수님은 열두 제자를 부르셨다.", answer: "O", explain: "베드로, 안드레, 야고보, 요한 등 열두 제자를 부르셨어요. (마태복음 10장)" },
        { level: "하", q: "노아는 하나님의 말씀대로 방주를 지었다.", answer: "O", explain: "창세기 6~8장: 노아는 방주를 지어 가족과 동물들을 홍수에서 구했어요." },
        { level: "하", q: "성경의 첫 번째 책은 창세기다.", answer: "O", explain: "천지 창조부터 시작하는 성경의 첫 번째 책이에요." },
        { level: "하", q: "모세는 홍해를 가르고 이스라엘을 이끌었다.", answer: "O", explain: "출애굽기 14장: 모세가 홍해를 가르자 이스라엘 백성이 마른 땅으로 건넜어요." },
        { level: "하", q: "크리스마스는 예수님의 부활을 기념하는 날이다.", answer: "X", explain: "크리스마스는 예수님의 탄생을 기념하는 날! 부활은 부활절에 기념해요. 🎄" },
        { level: "하", q: "모세의 형은 요셉이다.", answer: "X", explain: "모세의 형은 아론, 누이는 미리암이에요. (출애굽기 6:20)" },
        { level: "하", q: "십계명은 모두 열두 계명이다.", answer: "X", explain: "십계명은 ‘열 가지 계명’! 출애굽기 20장에 나와요." },
        { level: "하", q: "다윗은 골리앗을 칼로 쓰러뜨렸다.", answer: "X", explain: "다윗은 물매에 돌을 넣어 던져 골리앗을 쓰러뜨렸어요. (사무엘상 17:49)" },
        { level: "하", q: "예수님의 어머니는 마르다이다.", answer: "X", explain: "예수님의 어머니는 마리아예요. 마르다는 예수님을 섬긴 베다니의 자매예요. (누가복음 10:38~42)" },
        /* ---- 중 (10) ---- */
        { level: "중", q: "개신교 성경은 모두 66권이다.", answer: "O", explain: "구약 39권 + 신약 27권 = 66권이에요." },
        { level: "중", q: "복음서는 마태·마가·누가·요한 네 권이다.", answer: "O", explain: "예수님의 생애와 가르침을 전한 네 복음서예요." },
        { level: "중", q: "사도 바울은 로마서를 썼다.", answer: "O", explain: "로마서는 바울이 로마 교회에 보낸 편지예요. (로마서 1:1)" },
        { level: "중", q: "오순절에 성령이 제자들에게 임하셨다.", answer: "O", explain: "사도행전 2장: 오순절에 성령이 임하고 제자들이 복음을 전했어요." },
        { level: "중", q: "이스라엘의 첫 번째 왕은 사울이다.", answer: "O", explain: "사무엘상 10장: 이스라엘의 첫 왕은 사울, 다음 왕은 다윗이에요." },
        { level: "중", q: "구약성경은 27권이다.", answer: "X", explain: "구약은 39권, 신약이 27권이에요. 합하면 66권!" },
        { level: "중", q: "예수님을 은 30개에 판 제자는 베드로다.", answer: "X", explain: "예수님을 판 제자는 가룟 유다! 은 30개를 받았어요. (마태복음 26:15)" },
        { level: "중", q: "예수님은 가나 혼인 잔치에서 물을 기름으로 만드셨다.", answer: "X", explain: "물을 포도주로 만드신 것이 예수님의 첫 기적이에요. (요한복음 2:11)" },
        { level: "중", q: "사도 바울의 본래 이름은 시몬이다.", answer: "X", explain: "바울의 본래 이름은 사울! 시몬은 베드로의 본래 이름이에요." },
        { level: "중", q: "베드로는 원래 세리로 일했다.", answer: "X", explain: "베드로는 어부였어요. 세리였던 제자는 마태(레위)예요. (마태복음 4:18, 9:9)" },
        /* ---- 상 (10) ---- */
        { level: "상", q: "미가는 예수님이 베들레헴에서 나신다고 예언했다.", answer: "O", explain: "미가 5장 2절: 메시아가 베들레헴에서 나실 것을 미리 예언했어요. 🎄" },
        { level: "상", q: "신약에서 바울의 이름으로 된 편지는 13통이다.", answer: "O", explain: "로마서부터 빌레몬서까지 13통! 히브리서는 저자 이름이 적혀 있지 않아요." },
        { level: "상", q: "1885년 한국에 온 개신교 선교사는 언더우드와 아펜젤러다.", answer: "O", explain: "언더우드(장로교)와 아펜젤러(감리교)가 1885년 부활절에 제물포에 도착했어요." },
        { level: "상", q: "예수님은 부활 후 사십 일 동안 제자들을 만나신 뒤 승천하셨다.", answer: "O", explain: "사도행전 1장 3절: 부활 후 사십 일 동안 제자들을 만나시고 승천하셨어요." },
        { level: "상", q: "시편 23편은 ‘여호와는 나의 목자시니’로 시작한다.", answer: "O", explain: "시편 23편 1절: ‘여호와는 나의 목자시니 내게 부족함이 없으리로다’" },
        { level: "상", q: "이사야 7:14의 ‘임마누엘’은 ‘평화의 왕’이라는 뜻이다.", answer: "X", explain: "임마누엘은 ‘하나님이 우리와 함께 계시다’라는 뜻이에요! (마태복음 1:23)" },
        { level: "상", q: "요나는 큰 물고기 뱃속에 하룻밤만 있었다.", answer: "X", explain: "요나는 밤낮 사흘 동안 큰 물고기 뱃속에 있었어요. (요나 1:17)" },
        { level: "상", q: "노아 홍수 후 감람나무 잎을 물어 온 새는 까마귀다.", answer: "X", explain: "감람나무(올리브) 잎을 물어 온 것은 비둘기예요! (창세기 8:11)" },
        { level: "상", q: "한국에 개신교를 전한 언더우드는 감리교 선교사다.", answer: "X", explain: "언더우드는 장로교, 함께 온 아펜젤러는 감리교 선교사예요!" },
        { level: "상", q: "개역개정 성경은 1900년에 나왔다.", answer: "X", explain: "개역개정 성경은 1998년에 나왔어요. 1900년은 ‘신약젼셔’가 나온 해예요!" },
      ],
    },
  ];

  function oxCategory(id) {
    for (let i = 0; i < OX_BANK.length; i++) if (OX_BANK[i].id === id) return OX_BANK[i];
    return null;
  }

  function oxNormLevel(level) {
    return (level === "하" || level === "중" || level === "상") ? level : "";
  }

  // Random deck of `size` questions from one category (optionally filtered by difficulty 하/중/상).
  function oxDrawDeck(catId, size, level) {
    const cat = oxCategory(catId);
    if (!cat) return null;
    const lv = oxNormLevel(level);
    let idx = cat.questions.map(function (_, i) { return i; })
      .filter(function (i) { return !lv || cat.questions[i].level === lv; });
    if (!idx.length) idx = cat.questions.map(function (_, i) { return i; });
    const n = Math.min(Math.max(1, Number(size) || DECK_SIZE), idx.length);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = idx[i]; idx[i] = idx[j]; idx[j] = tmp;
    }
    return { category: cat.id, level: lv || "전체", indices: idx.slice(0, n) };
  }

  function oxDeckValid(ox) {
    if (!ox || !ox.category || !Array.isArray(ox.deck) || !ox.deck.length) return false;
    const cat = oxCategory(ox.category);
    if (!cat) return false;
    return ox.deck.every(function (i) { return Number.isInteger(i) && i >= 0 && i < cat.questions.length; });
  }

  function oxDeckItem(ox) {
    if (!oxDeckValid(ox)) return null;
    const cat = oxCategory(ox.category);
    const pos = Math.min(Math.max(0, Number(ox.deckIndex) || 0), ox.deck.length - 1);
    const q = cat.questions[ox.deck[pos]];
    if (!q) return null;
    return {
      q: q.q, answer: q.answer, explain: q.explain || "", level: q.level || "",
      category: cat.id, categoryLabel: cat.icon + " " + cat.name,
      index: pos, deckPos: pos + 1, deckTotal: ox.deck.length,
    };
  }

  function oxApplyDeckIndex(ox, i) {
    if (!oxDeckValid(ox)) return null;
    const pos = Math.min(Math.max(0, i), ox.deck.length - 1);
    ox.deckIndex = pos;
    const item = oxDeckItem(ox);
    if (item) {
      ox.question = item.q;
      ox.answer = item.answer;
      ox.explain = item.explain;
    }
    return item;
  }

  function oxDrawAndApply(ox, catId, level) {
    const cid = catId || ox.category || (OX_BANK[0] && OX_BANK[0].id);
    const lv = level != null ? level : (ox.level || "전체");
    const deck = oxDrawDeck(cid, DECK_SIZE, lv);
    if (!deck) return null;
    ox.category = deck.category;
    ox.level = deck.level;
    ox.deck = deck.indices;
    ox.deckIndex = 0;
    return oxApplyDeckIndex(ox, 0);
  }

  // 자동/수동 다음 문제로 라운드가 넘어가면, 로컬 설정 덱 위치를 현재 라운드와 맞춥니다
  // (로컬 덱의 같은 위치 문제가 실행 중인 문제와 같을 때만).
  function oxSyncDraftToRound(ox, r) {
    if (!r || r.key !== "ox" || !r.deckPos || !oxDeckValid(ox)) return false;
    const pos = Number(r.deckPos) - 1;
    if (pos < 0 || pos >= ox.deck.length) return false;
    const view = oxDeckItem({ category: ox.category, deck: ox.deck, deckIndex: pos });
    if (!view || view.q !== r.question) return false;
    if (Number(ox.deckIndex) === pos && ox.question === view.q) return false;
    oxApplyDeckIndex(ox, pos);
    return true;
  }

  // Extra round metadata sent to the server with game:start.
  function oxRoundMeta(ox) {
    const valid = oxDeckValid(ox);
    const item = valid ? oxDeckItem(ox) : null;
    const fromDeck = !!(item && String(ox.question || "").trim() === item.q);
    const cat = valid ? oxCategory(ox.category) : null;
    let deckPayload = [];
    if (fromDeck && cat && Array.isArray(ox.deck)) {
      deckPayload = ox.deck.map(function (qi) {
        const q = cat.questions[qi];
        return q ? { q: q.q, answer: q.answer, explain: q.explain || "", level: q.level || "" } : null;
      }).filter(Boolean);
    }
    const dur = Math.min(60, Math.max(3, Math.round(Number(ox && ox.duration) || 10)));
    return {
      explain: (ox && ox.explain ? String(ox.explain) : ""),
      category: fromDeck ? item.categoryLabel : "",
      level: fromDeck ? (item.level || "") : "",
      deckPos: fromDeck ? item.deckPos : 0,
      deckTotal: fromDeck ? item.deckTotal : 0,
      deck: fromDeck ? deckPayload : [],
      duration: dur,
    };
  }

  function oxConfigHtml(prefix, ox) {
    ox = ox || {};
    const hasDeck = oxDeckValid(ox);
    const catId = hasDeck ? ox.category : "";
    const item = hasDeck ? oxDeckItem(ox) : null;
    const curLv = (ox.level === "하" || ox.level === "중" || ox.level === "상") ? ox.level : "전체";
    const lvFilter = curLv === "전체" ? "" : curLv;
    const cats = OX_BANK.map(function (c) {
      const count = lvFilter ? c.questions.filter(function (q) { return q.level === lvFilter; }).length : c.questions.length;
      return `<button type="button" class="ox-cat-pill${c.id === catId ? " active" : ""}" data-ox-cat="${c.id}"><span class="oc-ico">${c.icon}</span><span class="oc-name">${esc(c.name)}</span><span class="oc-count">${count}</span></button>`;
    }).join("");
    const lvPills = OX_LEVELS.map(function (lv) {
      return `<button type="button" class="ox-lv-pill lv-${lv === "전체" ? "all" : lv}${curLv === lv ? " active" : ""}" data-ox-lv="${lv}">${lv}</button>`;
    }).join("");
    let deckHtml = "";
    if (item) {
      const total = item.deckTotal, pos = item.deckPos;
      const nextIdx = pos >= total ? 1 : pos + 1;
      const nextLabel = pos >= total ? `🔁 1번 문제 (1/${total})` : `▶ 다음 문제 (${nextIdx}/${total})`;
      const pills = ox.deck.map(function (_, i) {
        const qq = oxCategory(ox.category).questions[ox.deck[i]];
        const lv = qq && qq.level ? qq.level : "";
        return `<button type="button" class="ox-q-pill${i === item.index ? " active" : ""}${lv ? " lv-" + lv : ""}" data-ox-qi="${i}" aria-label="${i + 1}번 문제" title="${lv ? "난이도 " + lv : ""}">${i + 1}</button>`;
      }).join("");
      deckHtml = `<div class="ox-deck-box">
          <div class="ox-deck-head">
            <span class="ox-deck-info">${item.categoryLabel}${item.level ? ` · 난이도 <b class="ox-lv-txt lv-${item.level}">${item.level}</b>` : ""} · <b>${pos}/${total}</b> 문제</span>
            <button type="button" class="ox-next-btn" id="${prefix}NextBtn">${nextLabel}</button>
          </div>
          <div class="ox-q-pills" id="${prefix}DeckPills">${pills}</div>
        </div>`;
    }
    const curLevel = item && item.level ? item.level : "";
    const lvBadge = curLevel
      ? `<span class="ox-q-lv lv-${curLevel}" id="${prefix}QLv">난이도 ${curLevel}</span>`
      : `<span class="ox-q-lv none" id="${prefix}QLv">난이도 -</span>`;
    const ans = ox.answer === "X" ? "X" : "O";
    const dur = Math.min(60, Math.max(3, Math.round(Number(ox.duration) || 10)));
    const durPresets = [5, 10, 15, 20].map(function (sec) {
      return `<button type="button" class="preset-chip${dur === sec ? " active" : ""}" data-ox-dur="${sec}">${sec}초</button>`;
    }).join("");
    return `<div class="ox-bank">
        <div class="ox-bank-head">
          <span class="ox-bank-title">📚 OX 문제 카테고리 <span class="ox-bank-sub">카테고리 + 난이도 → 10문제 자동 출제!</span></span>
          <button type="button" class="ox-shuffle-btn" id="${prefix}DeckShuffle">🔀 10문제 새로 뽑기</button>
        </div>
        <div class="ox-level-row">
          <span class="ox-level-label">🎚️ 난이도</span>
          <div class="ox-lv-pills" id="${prefix}LevelRow">${lvPills}</div>
        </div>
        <div class="ox-cat-row" id="${prefix}CatRow">${cats}</div>
        ${deckHtml}
      </div>
      <div class="ox-dur-box">
        <span class="field-label" style="margin:0">⏱️ 문제 제한 시간 <span class="muted">(기본 10초 · 타임아웃 시 자동 정답 공개)</span></span>
        <div class="preset-row ox-dur-presets" id="${prefix}DurPresets">
          ${durPresets}
          <span class="ox-dur-custom-wrap"><input type="number" id="${prefix}DurCustom" class="ox-dur-custom" min="3" max="60" step="1" value="${dur}" aria-label="OX 제한 시간(초)">초</span>
        </div>
      </div>
      <label class="field-label" for="${prefix}Question">문제 ${lvBadge} <span class="muted">(직접 수정 가능)</span></label>
      <textarea id="${prefix}Question" maxlength="200" placeholder="예: 대한민국의 수도는 서울이다.">${esc(ox.question || "")}</textarea>
      <label class="field-label">정답</label>
      <div class="seg" id="${prefix}AnsSeg" style="width:100%">
        <button type="button" data-ans="O" class="${ans === "O" ? "active" : ""}" style="flex:1">⭕ O</button>
        <button type="button" data-ans="X" class="${ans === "X" ? "active" : ""}" style="flex:1">❌ X</button>
      </div>
      <label class="field-label" for="${prefix}Explain">💡 해설 <span class="muted">(정답 공개 때 무대·리모컨에 표시)</span></label>
      <input type="text" id="${prefix}Explain" maxlength="160" placeholder="정답 공개 때 함께 보여줄 짧은 해설" value="${esc(ox.explain || "")}">
      <div class="config-note">카테고리와 <b>난이도(전체/하/중/상)</b>를 누르면 <b>10문제 덱</b>이 자동으로 채워져요. 기본 <b>10초</b> 타이머가 끝나면 정답·해설 공개 후 <b>⏭️ 자동 다음 문제</b>로 이어져요! 먼저 정답을 누른 순서대로 <b>1번째 +150P · 2번째 +120P · 3번째 +100P · 4번째 이후 +80P</b> · 오답/미응답 0P!</div>`;
  }

  function bindOxConfig(prefix, ox, handlers) {
    handlers = handlers || {};
    const edit = function () { if (handlers.onEdit) handlers.onEdit(); };
    const reload = function () { if (handlers.onRerender) handlers.onRerender(); };

    const lvRow = document.getElementById(prefix + "LevelRow");
    if (lvRow) {
      lvRow.querySelectorAll("[data-ox-lv]").forEach(function (b) {
        b.addEventListener("click", function () {
          const lv = b.dataset.oxLv;
          ox.level = lv;
          if (ox.category) oxDrawAndApply(ox, ox.category, lv);
          edit(); reload();
        });
      });
    }
    const catRow = document.getElementById(prefix + "CatRow");
    if (catRow) {
      catRow.querySelectorAll("[data-ox-cat]").forEach(function (b) {
        b.addEventListener("click", function () {
          oxDrawAndApply(ox, b.dataset.oxCat, ox.level || "전체");
          edit(); reload();
        });
      });
    }
    const shuf = document.getElementById(prefix + "DeckShuffle");
    if (shuf) shuf.addEventListener("click", function () {
      oxDrawAndApply(ox, ox.category || "", ox.level || "전체");
      edit(); reload();
    });
    const next = document.getElementById(prefix + "NextBtn");
    if (next) next.addEventListener("click", function () {
      if (!oxDeckValid(ox)) return;
      const cur = Math.min(Math.max(0, Number(ox.deckIndex) || 0), ox.deck.length - 1);
      oxApplyDeckIndex(ox, cur >= ox.deck.length - 1 ? 0 : cur + 1);
      edit(); reload();
    });
    const pills = document.getElementById(prefix + "DeckPills");
    if (pills) {
      pills.querySelectorAll("[data-ox-qi]").forEach(function (b) {
        b.addEventListener("click", function () {
          oxApplyDeckIndex(ox, Number(b.dataset.oxQi));
          edit(); reload();
        });
      });
    }
    const durBox = document.getElementById(prefix + "DurPresets");
    if (durBox) {
      durBox.querySelectorAll("[data-ox-dur]").forEach(function (b) {
        b.addEventListener("click", function () {
          ox.duration = Number(b.dataset.oxDur) || 10;
          edit(); reload();
        });
      });
    }
    const durCustom = document.getElementById(prefix + "DurCustom");
    if (durCustom) {
      durCustom.addEventListener("input", function () {
        const v = Number(durCustom.value);
        if (Number.isFinite(v) && v >= 3 && v <= 60) ox.duration = Math.round(v);
        edit();
      });
      durCustom.addEventListener("change", function () {
        const v = Math.min(60, Math.max(3, Math.round(Number(durCustom.value) || 10)));
        durCustom.value = String(v);
        ox.duration = v;
        edit(); reload();
      });
    }
    const q = document.getElementById(prefix + "Question");
    if (q) q.addEventListener("input", function () { ox.question = q.value.slice(0, 200); edit(); });
    const ex = document.getElementById(prefix + "Explain");
    if (ex) ex.addEventListener("input", function () { ox.explain = ex.value.slice(0, 160); edit(); });
    const seg = document.getElementById(prefix + "AnsSeg");
    if (seg) seg.querySelectorAll("button").forEach(function (b) {
      b.addEventListener("click", function () {
        ox.answer = b.dataset.ans;
        seg.querySelectorAll("button").forEach(function (x) { x.classList.toggle("active", x === b); });
        edit();
      });
    });
  }

  // 세트 완료 후 '새 세트 시작'(한 판 더)용: 새 10문제 덱을 뽑아 1/10부터 시작하는 game:start 설정을 만듭니다.
  // 로컬 설정 덱이 없으면(원격에서 덱을 시작한 경우 등) 방금 끝난 라운드의 덱을 다시 섞어서 사용합니다.
  function oxFreshSetCfg(ox, lastRound) {
    if (oxDeckValid(ox)) {
      oxDrawAndApply(ox, ox.category, ox.level === "하" || ox.level === "중" || ox.level === "상" ? ox.level : "전체");
      return Object.assign({ question: ox.question, answer: ox.answer }, oxRoundMeta(ox));
    }
    const deck = (lastRound && Array.isArray(lastRound.deck)) ? lastRound.deck.filter(function (x) { return x && x.q && (x.answer === "O" || x.answer === "X"); }) : [];
    if (deck.length > 1) {
      const sh = deck.slice();
      for (let i = sh.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = sh[i]; sh[i] = sh[j]; sh[j] = t;
      }
      const q = sh[0];
      const dur = Math.min(60, Math.max(3, Math.round(Number((lastRound && lastRound.duration) || 10))));
      return {
        question: q.q, answer: q.answer, explain: q.explain || "", level: q.level || "",
        category: (lastRound && lastRound.category) || "",
        deckPos: 1, deckTotal: sh.length, deck: sh, duration: dur,
      };
    }
    return null;
  }

  Q.OX_BANK = OX_BANK;
  Q.OX_LEVELS = OX_LEVELS;
  Q.OX_DECK_SIZE = DECK_SIZE;
  Q.oxCategory = oxCategory;
  Q.oxDrawDeck = oxDrawDeck;
  Q.oxDeckValid = oxDeckValid;
  Q.oxDeckItem = oxDeckItem;
  Q.oxApplyDeckIndex = oxApplyDeckIndex;
  Q.oxDrawAndApply = oxDrawAndApply;
  Q.oxRoundMeta = oxRoundMeta;
  Q.oxFreshSetCfg = oxFreshSetCfg;
  Q.oxSyncDraftToRound = oxSyncDraftToRound;
  Q.oxConfigHtml = oxConfigHtml;
  Q.bindOxConfig = bindOxConfig;
})();
