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
        { level: "하", q: "'소주'를 거꾸로 읽으면 '주소'가 된다.", answer: "O", explain: "소주를 뒤집어 읽으면 '주소'! 재미있는 말장난이에요." },
        { level: "하", q: "토마토는 거꾸로 읽어도 토마토다.", answer: "O", explain: "토마토는 앞에서 읽나 뒤에서 읽나 똑같은 회문 단어예요." },
        { level: "하", q: "달걀을 거꾸로 읽으면 '걀달'이다.", answer: "O", explain: "달걀을 뒤집으면 '걀달'! 말이 좀 이상하죠?" },
        { level: "하", q: "12월 24일은 크리스마스 이브다.", answer: "O", explain: "이브는 하루 전날인 12월 24일! 25일은 크리스마스 당일이에요." },
        { level: "하", q: "1년은 12개월, 약 52주다.", answer: "O", explain: "1년은 12개월, 365일은 약 52주예요." },
        { level: "하", q: "'눈사람'을 거꾸로 읽으면 '람사눈'이다.", answer: "O", explain: "눈사람을 거꾸로 읽으면 '람사눈'! 소리 내어 읽으면 웃겨요." },
        { level: "하", q: "'자전거'를 거꾸로 읽으면 '거전자'다.", answer: "O", explain: "자전거를 거꾸로 읽으면 '거전자'가 돼요." },
        { level: "하", q: "'가나다'를 거꾸로 읽으면 '다나가'다.", answer: "O", explain: "가나다를 뒤집으면 '다나가'! 아주 간단한 말장난이죠?" },
        { level: "하", q: "'우유'를 거꾸로 읽어도 '우유'다.", answer: "O", explain: "우유는 거꾸로 읽어도 똑같은 회문이에요." },
        { level: "하", q: "거울에 비친 내 오른손은 거울 속에서 왼손처럼 보인다.", answer: "O", explain: "거울은 좌우를 반대로 비추기 때문에 오른손이 왼손처럼 보여요." },
        /* ---- 중 (10) ---- */
        { level: "중", q: "'주전자'를 거꾸로 읽으면 '자전거'가 된다.", answer: "X", explain: "주전자를 거꾸로 읽으면 '자전주'가 돼요. '자전거'와 헷갈리면 안 돼요!" },
        { level: "중", q: "2월은 30일까지 있는 달이다.", answer: "X", explain: "2월은 보통 28일, 윤년에는 29일까지 있어요." },
        { level: "중", q: "한글의 기본 자음은 모두 14개다.", answer: "O", explain: "ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ, 모두 14개예요." },
        { level: "중", q: "'거꾸로'를 거꾸로 읽으면 '로꾸거'다.", answer: "O", explain: "거꾸로를 정말 거꾸로 읽으면 '로꾸거'! 어느새 말이 꼬이죠?" },
        { level: "중", q: "일주일은 7일이고, '월'요일을 빼면 6일이 남는다.", answer: "O", explain: "월·화·수·목·금·토·일 중 월요일을 빼면 6일이 남아요." },
        { level: "중", q: "달걀과 계란은 서로 다른 뜻이다.", answer: "X", explain: "달걀은 순우리말, 계란은 한자어로 같은 뜻이에요." },
        { level: "중", q: "'별빛'을 거꾸로 읽으면 '빛별'이다.", answer: "O", explain: "별빛을 거꾸로 읽으면 '빛별'! 운율이 귀엽죠?" },
        { level: "중", q: "'이상한'을 거꾸로 읽으면 '한상이'다.", answer: "O", explain: "이상한을 거꾸로 읽으면 '한상이'가 돼요." },
        { level: "중", q: "'컴퓨터'를 거꾸로 읽으면 '터퓨컴'이다.", answer: "O", explain: "컴퓨터를 거꾸로 읽으면 '터퓨컴'!" },
        { level: "중", q: "'아이스크림'을 거꾸로 읽으면 '림크스아이'다.", answer: "O", explain: "아·이·스·크·림을 뒤집으면 '림크스아이'가 돼요." },
        /* ---- 상 (10) ---- */
        { level: "상", q: "'세탁기'를 거꾸로 읽으면 '기탁세'다.", answer: "O", explain: "세탁기를 거꾸로 읽으면 '기탁세'가 돼요." },
        { level: "상", q: "'냉장고'를 거꾸로 읽으면 '고장냉'이다.", answer: "O", explain: "냉·장·고를 뒤집으면 '고장냉'! 왠지 냉장고가 고장 난 것 같죠?" },
        { level: "상", q: "'에스컬레이터'를 거꾸로 읽으면 '터레레컬스에'다.", answer: "X", explain: "에·스·컬·레·이·터를 뒤집으면 '터이레컬스에'가 돼요." },
        { level: "상", q: "'아이스아메리카노'를 거꾸로 읽으면 '노카리메아스이아'다.", answer: "O", explain: "아·이·스·아·메·리·카·노를 뒤집으면 '노카리메아스이아'예요." },
        { level: "상", q: "1부터 100까지의 모든 수를 더하면 5050이다.", answer: "O", explain: "(1+100)×100÷2 = 5050! 가우스의 계산법으로 유명해요." },
        { level: "상", q: "거울에 비친 시계가 3시처럼 보이면 실제 시각은 9시다.", answer: "O", explain: "거울은 좌우를 반대로 비추므로 3시는 9시처럼 보여요." },
        { level: "상", q: "367명이 모이면 생일이 같은 두 사람이 반드시 있다.", answer: "O", explain: "1년은 366일까지 있으므로 367명이면 비둘기집 원리로 생일이 겹치는 사람이 반드시 있어요." },
        { level: "상", q: "'초코칩쿠키'를 거꾸로 읽으면 '키쿠칩코초'다.", answer: "O", explain: "초·코·칩·쿠·키를 뒤집으면 '키쿠칩코초'가 돼요." },
        { level: "상", q: "'알파벳'을 거꾸로 읽으면 '벳파알'이다.", answer: "O", explain: "알파벳을 뒤집으면 '벳파알'!" },
        { level: "상", q: "종이를 42번 반으로 접으면 달까지 닿을 만큼 두꺼워진다.", answer: "O", explain: "종이는 한 번 접을 때마다 두 배! 42번 접으면 약 44만 km로 달까지의 거리(약 38만 km)를 넘어요." },
      ],
    },
    {
      id: "life", icon: "🧠", name: "생활·상식",
      questions: [
        /* ---- 하 (10) ---- */
        { level: "하", q: "얼음은 물보다 무거워서 물속에 가라앉는다.", answer: "X", explain: "얼음은 물보다 가벼워서 물에 뜬답니다." },
        { level: "하", q: "하루에 물 2리터를 마시면 누구나 무조건 건강해진다.", answer: "X", explain: "필요한 물의 양은 체중과 활동량에 따라 달라요. 과하면 오히려 해로울 수 있어요." },
        { level: "하", q: "우유는 칼슘이 풍부해 뼈 건강에 도움이 된다.", answer: "O", explain: "우유에는 칼슘이 풍부해 뼈와 치아 건강에 도움이 돼요." },
        { level: "하", q: "비누로 30초 이상 손을 씻으면 세균 제거에 도움이 된다.", answer: "O", explain: "흐르는 물에 비누로 30초 이상 씻는 것이 세균 제거에 좋아요." },
        { level: "하", q: "1분은 60초다.", answer: "O", explain: "1시간은 60분, 1분은 60초예요." },
        { level: "하", q: "밤하늘에 보이는 달은 스스로 빛을 낸다.", answer: "X", explain: "달은 태양빛을 반사해서 빛나 보여요." },
        { level: "하", q: "식물은 광합성을 위해 햇빛을 필요로 한다.", answer: "O", explain: "식물은 햇빛을 이용해 양분을 만들고 산소를 내보내요." },
        { level: "하", q: "개구리는 겨울에 겨울잠을 잔다.", answer: "O", explain: "개구리는 추운 겨울 동안 땅속이나 흙 속에서 겨울잠을 자요." },
        { level: "하", q: "차가운 물보다 따뜻한 물이 더 빨리 증발한다.", answer: "O", explain: "온도가 높을수록 물 분자가 활발하게 움직여 더 빨리 증발해요." },
        { level: "하", q: "물은 수소와 산소로 이루어져 있다.", answer: "O", explain: "물(H₂O)은 수소 원자 2개와 산소 원자 1개로 이루어져 있어요." },
        /* ---- 중 (10) ---- */
        { level: "중", q: "1기압에서 물은 섭씨 100도에서 끓는다.", answer: "O", explain: "1기압에서 물의 끓는점은 섭씨 100도예요." },
        { level: "중", q: "피는 우리 몸에서 이산화탄소를 운반한다.", answer: "O", explain: "혈액은 산소를 실어 나르고, 이산화탄소를 폐로 운반해요." },
        { level: "중", q: "번개가 친 곳은 같은 곳에 두 번 다시 치지 않는다.", answer: "X", explain: "높은 건물처럼 같은 곳에 번개가 여러 번 치기도 해요." },
        { level: "중", q: "지구에서 가장 가까운 별은 태양이다.", answer: "O", explain: "태양도 별! 지구에서 가장 가까운 별이에요." },
        { level: "중", q: "소리는 진공인 우주 공간에서도 전달된다.", answer: "X", explain: "소리는 공기 같은 매질이 있어야 전달돼요. 우주에서는 들리지 않아요." },
        { level: "중", q: "사람의 체온은 항상 정확히 36.5도로 유지된다.", answer: "X", explain: "체온은 사람마다 다르고 시간과 부위에 따라 조금씩 변해요." },
        { level: "중", q: "손톱은 뼈와 같은 단단한 뼈 조직이다.", answer: "X", explain: "손톱은 뼈가 아니라 케라틴이라는 단백질로 되어 있어요." },
        { level: "중", q: "빛은 소리보다 빠르게 이동한다.", answer: "O", explain: "진공에서 빛은 초속 약 30만 km, 소리는 공기 중에서 초속 약 340m로 빛이 훨씬 빨라요." },
        { level: "중", q: "인간의 심장은 주먹 크기 정도다.", answer: "O", explain: "심장은 대략 자기 주먹 크기만 한 장기예요." },
        { level: "중", q: "소금은 물에 녹지 않는다.", answer: "X", explain: "소금은 물에 잘 녹아요. 그래서 바닷물이 짠맛이 나는 거예요." },
        /* ---- 상 (10) ---- */
        { level: "상", q: "성인의 뼈는 모두 206개다.", answer: "O", explain: "어릴 때는 300개가 넘지만 자라면서 붙어 성인은 206개가 돼요." },
        { level: "상", q: "전자레인지는 음식 속 물 분자를 진동시켜 데운다.", answer: "O", explain: "전자레인지는 물 분자를 진동시켜 열을 만들어요." },
        { level: "상", q: "인체에서 가장 큰 기관은 피부다.", answer: "O", explain: "피부는 몸 전체를 덮는 가장 큰 기관이에요." },
        { level: "상", q: "사람의 몸은 약 60~70%가 물로 되어 있다.", answer: "O", explain: "사람의 몸은 약 60~70%가 물이에요." },
        { level: "상", q: "적혈구에 A·B 항원이 모두 없는 혈액형은 O형이다.", answer: "O", explain: "O형 적혈구에는 A·B 항원이 없어요." },
        { level: "상", q: "지구의 자전축이 기울어져 있어 계절이 생긴다.", answer: "O", explain: "자전축이 약 23.5도 기울어져 있어 태양이 비추는 각도가 달라지고 계절이 생겨요." },
        { level: "상", q: "무지개는 빛이 물방울에 굴절·반사되며 생긴다.", answer: "O", explain: "햇빛이 공기 중 물방울에 들어가 굴절·반사되면서 일곱 빛깔로 나뉘어 무지개가 보여요." },
        { level: "상", q: "소리는 공기 중에서보다 물속에서 더 빠르게 전달된다.", answer: "O", explain: "소리는 물속에서 초속 약 1,500m로, 공기 중(약 340m)보다 훨씬 빠르게 전달돼요." },
        { level: "상", q: "사람의 눈에서 빛이 상을 맺는 곳은 망막이다.", answer: "O", explain: "빛은 각막과 수정체를 지나 망막에 상을 맺어요." },
        { level: "상", q: "공기 중에서 가장 많은 기체는 산소다.", answer: "X", explain: "공기의 약 78%는 질소이고, 산소는 약 21%예요." },
      ],
    },
    {
      id: "korea", icon: "🇰🇷", name: "한국사·지리",
      questions: [
        /* ---- 하 (10) ---- */
        { level: "하", q: "한반도에서 가장 높은 산은 한라산이다.", answer: "X", explain: "한반도 최고봉은 백두산(2,744m)! 남한에서 가장 높은 산이 한라산이에요." },
        { level: "하", q: "대한민국의 국화는 장미다.", answer: "X", explain: "대한민국의 국화는 무궁화예요." },
        { level: "하", q: "신라의 수도는 경주(금성)였다.", answer: "O", explain: "신라는 경주를 수도로 삼았고, 그때는 금성이라고 불렀어요." },
        { level: "하", q: "고구려를 세운 사람은 왕건이다.", answer: "X", explain: "고구려를 세운 사람은 주몽(동명성왕)이고, 왕건은 고려를 세웠어요." },
        { level: "하", q: "광복절은 8월 15일이다.", answer: "O", explain: "1945년 8월 15일 광복을 맞이해, 이날을 광복절로 기념해요." },
        { level: "하", q: "한국의 동쪽 바다는 황해라고 부른다.", answer: "X", explain: "동쪽 바다는 동해, 서쪽 바다는 황해예요." },
        { level: "하", q: "제주도에서 가장 높은 산은 한라산이다.", answer: "O", explain: "한라산은 해발 1,947m로 제주도에서 가장 높은 산이에요." },
        { level: "하", q: "대한민국의 수도는 서울이다.", answer: "O", explain: "대한민국의 수도는 서울이에요." },
        { level: "하", q: "독도는 우리나라 동해에 있다.", answer: "O", explain: "독도는 동해에 있는 우리나라의 섬이에요." },
        { level: "하", q: "설날과 추석은 모두 음력 날짜를 기준으로 한다.", answer: "O", explain: "설날은 음력 1월 1일, 추석은 음력 8월 15일이에요." },
        /* ---- 중 (10) ---- */
        { level: "중", q: "세종대왕이 만든 훈민정음은 1443년에 창제되었다.", answer: "O", explain: "훈민정음은 1443년에 만들어 1446년에 반포했어요." },
        { level: "중", q: "3·1 운동은 1919년에 일어났다.", answer: "O", explain: "1919년 3월 1일, 전국 곳곳에서 독립을 외친 3·1 운동이 일어났어요." },
        { level: "중", q: "한국 전쟁은 1950년 6월 25일에 발발했다.", answer: "O", explain: "1950년 6월 25일 새벽, 한국 전쟁이 시작됐어요." },
        { level: "중", q: "경복궁의 정문은 숭례문이다.", answer: "X", explain: "경복궁의 정문은 광화문! 숭례문은 남대문이에요." },
        { level: "중", q: "고려를 건국한 사람은 이성계다.", answer: "X", explain: "고려는 왕건이 세웠고, 이성계는 조선을 세웠어요." },
        { level: "중", q: "조선을 건국한 사람은 이성계다.", answer: "O", explain: "1392년 이성계가 조선을 세웠어요." },
        { level: "중", q: "훈민정음은 1446년에 반포되었다.", answer: "O", explain: "세종대왕은 1443년에 훈민정음을 만들고 1446년에 반포했어요." },
        { level: "중", q: "고구려, 백제, 신라는 삼국이라 불린다.", answer: "O", explain: "고구려·백제·신라 세 나라를 함께 삼국이라고 불러요." },
        { level: "중", q: "남한에서 가장 긴 강은 낙동강이다.", answer: "O", explain: "남한에서 가장 긴 강은 낙동강(약 510km)이에요." },
        { level: "중", q: "제주도는 화산 활동으로 만들어진 섬이다.", answer: "O", explain: "제주도는 화산이 분출하면서 만들어진 화산섬이에요." },
        /* ---- 상 (10) ---- */
        { level: "상", q: "백제의 마지막 수도는 사비(부여)다.", answer: "O", explain: "백제는 웅진을 거쳐 사비(지금의 부여)로 천도했어요." },
        { level: "상", q: "대한민국 정부는 1948년에 수립되었다.", answer: "O", explain: "1948년 8월 15일 대한민국 정부가 수립됐어요." },
        { level: "상", q: "발해를 세운 사람은 대조영이다.", answer: "O", explain: "고구려 유민 대조영이 698년에 발해를 세웠어요." },
        { level: "상", q: "임진왜란은 1592년에 일어났다.", answer: "O", explain: "1592년 일본이 조선을 침략해 7년간 이어진 전쟁이에요." },
        { level: "상", q: "직지심체요절은 고려시대에 금속 활자로 찍은 책이다.", answer: "O", explain: "1377년 청주 흥덕사에서 금속 활자로 찍은 세계에서 가장 오래된 금속 활자본이에요." },
        { level: "상", q: "백두산은 한반도에서 가장 높은 산으로 해발 약 2,744m다.", answer: "O", explain: "백두산은 한반도 최고봉으로 높이는 약 2,744m예요." },
        { level: "상", q: "신라는 삼국 중 가장 먼저 멸망했다.", answer: "X", explain: "백제가 660년에 가장 먼저 멸망했고, 고구려가 668년에 멸망했어요. 신라는 삼국을 통일했어요." },
        { level: "상", q: "고구려의 광개토대왕은 영토를 크게 넓힌 왕이다.", answer: "O", explain: "광개토대왕은 고구려의 영토를 크게 넓혀 전성기를 이끌었어요." },
        { level: "상", q: "대한민국의 영토는 한반도와 그 부속 도서로 한다.", answer: "O", explain: "헌법 제3조에 규정된 대한민국의 영토예요." },
        { level: "상", q: "고구려의 수도였던 평양은 지금도 북한의 수도다.", answer: "O", explain: "고구려는 평양으로 천도했고, 지금 평양은 북한의 수도예요." },
      ],
    },
    {
      id: "food", icon: "🍔", name: "음식·건강",
      questions: [
        /* ---- 하 (10) ---- */
        { level: "하", q: "당근을 많이 먹으면 시력이 무조건 좋아진다.", answer: "X", explain: "당근은 시력 유지에 도움이 되지만, 시력 자체를 좋게 만들진 않아요." },
        { level: "하", q: "커피는 한 잔도 마시면 안 된다.", answer: "X", explain: "성인은 적당량(하루 카페인 400mg 이하)이라면 즐겨도 괜찮아요." },
        { level: "하", q: "오렌지에는 비타민C가 풍부하다.", answer: "O", explain: "오렌지는 비타민C가 풍부한 대표 과일이에요." },
        { level: "하", q: "흰쌀밥에 잡곡을 섞으면 식이섬유 섭취에 좋다.", answer: "O", explain: "잡곡에는 식이섬유가 많아 흰쌀밥만 먹는 것보다 좋아요." },
        { level: "하", q: "소금을 많이 먹을수록 혈압이 낮아진다.", answer: "X", explain: "나트륨을 많이 먹으면 혈압이 높아질 수 있어요." },
        { level: "하", q: "김치는 배추를 소금에 절여 양념에 버무린 음식이다.", answer: "O", explain: "배추를 소금에 절인 뒤 고춧가루, 마늘 등 양념에 버무린 한국의 전통 음식이에요." },
        { level: "하", q: "우유는 단백질과 칼슘이 풍부하다.", answer: "O", explain: "우유에는 단백질과 칼슘이 풍부해 성장기 어린이에게도 좋아요." },
        { level: "하", q: "과일에는 비타민이 풍부하다.", answer: "O", explain: "과일에는 비타민과 식이섬유가 풍부해요." },
        { level: "하", q: "빵은 밀가루로 만드는 경우가 많다.", answer: "O", explain: "대부분의 빵은 밀가루 반죽을 발효시켜 구워 만들어요." },
        { level: "하", q: "포도는 가을에 많이 나는 과일이다.", answer: "O", explain: "포도는 늦여름부터 가을까지 많이 나는 과일이에요." },
        /* ---- 중 (10) ---- */
        { level: "중", q: "매운 맛은 혀로 느끼는 기본 맛의 하나다.", answer: "X", explain: "매운맛은 맛이 아니라 혀가 느끼는 통증·열 감각이에요." },
        { level: "중", q: "밤에 먹는 탄수화물은 무조건 살이 찐다.", answer: "X", explain: "하루 동안 먹은 전체 열량이 더 중요해요. 밤이라고 무조건 찌는 건 아니에요." },
        { level: "중", q: "달걀을 하루 1개 먹으면 콜레스테롤이 위험할 정도로 오른다.", answer: "X", explain: "건강한 사람은 달걀을 적당히 먹어도 콜레스테롤에 큰 영향이 없다는 연구가 많아요." },
        { level: "중", q: "땀을 많이 흘리면 물만 마셔도 항상 충분하다.", answer: "X", explain: "땀으로 빠져나간 전해질도 함께 보충해 주는 것이 좋아요." },
        { level: "중", q: "삶은 달걀의 흰자는 단백질이 풍부하다.", answer: "O", explain: "달걀 흰자는 양질의 단백질이 풍부해요." },
        { level: "중", q: "과일 주스는 통과일보다 식이섬유가 더 많다.", answer: "X", explain: "주스로 만들면 식이섬유가 줄어들어요. 통과일이 식이섬유가 더 많아요." },
        { level: "중", q: "녹차에는 카페인이 전혀 없다.", answer: "X", explain: "녹차에도 카페인이 들어 있어요. 커피보다 적을 뿐이에요." },
        { level: "중", q: "신맛은 혀의 미각으로 느끼는 기본 맛 중 하나다.", answer: "O", explain: "단맛·신맛·쓴맛·짠맛·감칠맛은 혀로 느끼는 기본 맛이에요." },
        { level: "중", q: "우리 몸의 주요 에너지원은 탄수화물, 지방, 단백질이다.", answer: "O", explain: "세 영양소는 몸을 움직이는 데 필요한 에너지를 내요." },
        { level: "중", q: "비타민D는 햇빛을 쬐면 피부에서 합성된다.", answer: "O", explain: "햇빛 속 자외선을 받으면 피부에서 비타민D가 만들어져요." },
        /* ---- 상 (10) ---- */
        { level: "상", q: "뜨거운 물에 꿀을 타면 꿀의 영양소가 파괴될 수 있다.", answer: "O", explain: "꿀은 60도 이상의 뜨거운 물에서 영양소가 변할 수 있어 미지근한 물이 좋아요." },
        { level: "상", q: "트랜스지방은 혈액의 나쁜 콜레스테롤(LDL)을 높일 수 있다.", answer: "O", explain: "트랜스지방은 LDL 콜레스테롤을 높이고 좋은 콜레스테롤(HDL)을 낮출 수 있어요." },
        { level: "상", q: "식이섬유는 장 건강과 배변 활동에 도움이 된다.", answer: "O", explain: "식이섬유는 장운동을 도와 배변 활동을 원활하게 해요." },
        { level: "상", q: "세계보건기구(WHO)의 하루 나트륨 섭취 권장량은 5,000mg 미만이다.", answer: "X", explain: "WHO 권장량은 하루 2,000mg 미만(소금 약 5g)이에요." },
        { level: "상", q: "단백질 1g은 탄수화물 1g보다 열량이 두 배 이상 높다.", answer: "X", explain: "단백질과 탄수화물은 모두 1g당 약 4kcal로 같아요. 지방이 1g당 9kcal로 더 높아요." },
        { level: "상", q: "비타민C는 기름에 잘 녹는 지용성 비타민이다.", answer: "X", explain: "비타민C는 물에 녹는 수용성 비타민이에요." },
        { level: "상", q: "마늘의 매운 성분은 알리신이다.", answer: "O", explain: "마늘을 다지면 생기는 알리신이 마늘의 매운맛과 냄새를 내요." },
        { level: "상", q: "고추의 매운 성분은 캡사이신이다.", answer: "O", explain: "고추의 매운 성분은 캡사이신이에요." },
        { level: "상", q: "생선에 많은 오메가-3 지방산은 심혈관 건강에 도움이 된다.", answer: "O", explain: "등푸른생선에 많은 오메가-3는 혈액순환과 심혈관 건강에 도움이 돼요." },
        { level: "상", q: "음식이 검게 타는 것은 주로 탄소 때문이다.", answer: "O", explain: "음식이 타면서 탄소가 남아 검게 변해요." },
      ],
    },
    {
      id: "kpop", icon: "🎬", name: "예능·K-POP·영화",
      questions: [
        /* ---- 하 (10) ---- */
        { level: "하", q: "BTS(방탄소년단)는 7명으로 구성된 보이 그룹이다.", answer: "O", explain: "RM, 진, 슈가, 제이홉, 지민, 뷔, 정국 7명으로 구성된 그룹이에요." },
        { level: "하", q: "BLACKPINK는 4명으로 구성된 걸 그룹이다.", answer: "O", explain: "지수, 제니, 로제, 리사 4명으로 구성된 걸 그룹이에요." },
        { level: "하", q: "드라마 '오징어 게임'은 네덜란드에서 제작되었다.", answer: "X", explain: "'오징어 게임'은 한국에서 제작한 넷플릭스 드라마예요." },
        { level: "하", q: "싸이의 '강남스타일'은 전 세계적으로 큰 인기를 얻었다.", answer: "O", explain: "2012년 발표된 '강남스타일'은 유튜브 조회수 최초 10억 회를 돌파했어요." },
        { level: "하", q: "K-POP 아이돌은 모두 한국 국적만 가져야 한다.", answer: "X", explain: "다양한 나라의 멤버들이 함께 활동하는 K-POP 그룹이 많아요." },
        { level: "하", q: "넷플릭스는 인터넷으로 영화와 드라마를 보는 스트리밍 서비스다.", answer: "O", explain: "넷플릭스는 인터넷으로 영화·드라마를 볼 수 있는 스트리밍 서비스예요." },
        { level: "하", q: "드라마 '오징어 게임'은 넷플릭스에서 공개되었다.", answer: "O", explain: "'오징어 게임'은 넷플릭스 오리지널 시리즈로 전 세계에 공개됐어요." },
        { level: "하", q: "가수 싸이는 '강남스타일'로 말춤을 선보였다.", answer: "O", explain: "싸이의 '강남스타일' 하면 역시 말춤이죠!" },
        { level: "하", q: "애니메이션 '뽀로로'는 한국에서 만든 작품이다.", answer: "O", explain: "'뽀롱뽀롱 뽀로로'는 한국에서 만든 인기 애니메이션이에요." },
        { level: "하", q: "K-POP은 한국 대중음악을 일컫는 말이다.", answer: "O", explain: "K-POP은 한국의 대중음악을 뜻하는 말이에요." },
        /* ---- 중 (10) ---- */
        { level: "중", q: "영화 '기생충'을 연출한 감독은 봉준호다.", answer: "O", explain: "봉준호 감독의 영화 '기생충'은 세계적으로 큰 사랑을 받았어요." },
        { level: "중", q: "걸 그룹 TWICE는 9명의 멤버로 데뷔했다.", answer: "O", explain: "나연, 정연, 모모, 사나, 지효, 미나, 다현, 채영, 쯔위 9명이에요." },
        { level: "중", q: "영화 '타이타닉'의 감독은 제임스 카메론이다.", answer: "O", explain: "제임스 카메론 감독이 연출한 1997년 영화예요." },
        { level: "중", q: "드라마 '대장금'은 이영애가 주연을 맡았다.", answer: "O", explain: "이영애 배우가 장금 역을 맡아 큰 인기를 끌었어요." },
        { level: "중", q: "방탄소년단(BTS)의 팬덤 이름은 'ARMY'다.", answer: "O", explain: "BTS의 공식 팬덤 이름은 ARMY(아미)예요." },
        { level: "중", q: "예능 프로그램 '런닝맨'은 KBS에서 방영한다.", answer: "X", explain: "'런닝맨'은 SBS에서 방영하는 예능 프로그램이에요." },
        { level: "중", q: "가수 임영웅은 '미스터 트롯'의 우승자다.", answer: "O", explain: "임영웅은 2020년 TV조선 '미스터 트롯'에서 우승했어요." },
        { level: "중", q: "드라마 '대장금'은 조선시대 궁중 음식과 의녀 이야기를 다룬다.", answer: "O", explain: "궁중 음식과 의녀 장금의 이야기를 그린 드라마예요." },
        { level: "중", q: "방탄소년단(BTS)의 리더는 RM이다.", answer: "O", explain: "BTS의 리더는 RM이에요." },
        { level: "중", q: "예능 프로그램 '무한도전'은 MBC에서 방영되었다.", answer: "O", explain: "'무한도전'은 MBC에서 오랫동안 사랑받은 예능이에요." },
        /* ---- 상 (10) ---- */
        { level: "상", q: "영화 '기생충'은 아카데미 시상식에서 최우수 작품상을 받았다.", answer: "O", explain: "2020년 제92회 아카데미에서 최우수 작품상을 포함해 4관왕을 했어요." },
        { level: "상", q: "BTS의 'Dynamite'는 영어 가사로 된 곡이다.", answer: "O", explain: "'Dynamite'는 BTS가 처음 선보인 영어 가사 곡이에요." },
        { level: "상", q: "영화 '명량'에서 이순신 장군 역을 맡은 배우는 최민식이다.", answer: "O", explain: "'명량'에서 최민식 배우가 이순신 장군을 연기했어요." },
        { level: "상", q: "그룹 방탄소년단(BTS)은 2013년에 데뷔했다.", answer: "O", explain: "BTS는 2013년 6월에 데뷔했어요." },
        { level: "상", q: "영화 '기생충'은 2019년에 개봉했다.", answer: "O", explain: "'기생충'은 2019년 5월에 개봉했어요." },
        { level: "상", q: "드라마 '오징어 게임'에서 이정재는 '성기훈' 역을 맡았다.", answer: "O", explain: "이정재 배우가 '성기훈' 역을 맡아 큰 인기를 얻었어요." },
        { level: "상", q: "영화 '기생충'에서 송강호는 '김기택' 역을 맡았다.", answer: "O", explain: "송강호 배우가 기택 가족의 아버지 '김기택' 역을 맡았어요." },
        { level: "상", q: "영화 '타이타닉'은 1997년이 아니라 2007년에 개봉했다.", answer: "X", explain: "'타이타닉'은 1997년에 개봉했어요." },
        { level: "상", q: "가수 임영웅의 팬덤 이름은 '영웅시대'다.", answer: "O", explain: "임영웅의 팬덤 이름은 '영웅시대'예요." },
        { level: "상", q: "싸이의 '강남스타일'은 2012년에 발표되었다.", answer: "O", explain: "'강남스타일'은 2012년 7월에 발표됐어요." },
      ],
    },
    {
      id: "family", icon: "🎈", name: "어린이·가족",
      questions: [
        /* ---- 하 (10) ---- */
        { level: "하", q: "지구는 태양 주위를 돈다.", answer: "O", explain: "지구는 태양 주위를 1년에 한 바퀴 돌며 공전해요." },
        { level: "하", q: "달은 스스로 빛을 내지 않는다.", answer: "O", explain: "달은 태양빛을 반사해서 밝게 보여요." },
        { level: "하", q: "물은 섭씨 0도에서 얼음이 된다.", answer: "O", explain: "1기압에서 물은 0도에서 얼고, 100도에서 끓어요." },
        { level: "하", q: "대한민국의 초등학교는 보통 6년이다.", answer: "O", explain: "초등학교 6년, 중학교 3년, 고등학교 3년이에요." },
        { level: "하", q: "무지개는 일곱 가지 색으로 보인다.", answer: "O", explain: "빨강·주황·노랑·초록·파랑·남색·보라, 일곱 색이에요." },
        { level: "하", q: "1년에는 봄, 여름, 가을, 겨울 네 계절이 있다.", answer: "O", explain: "봄·여름·가을·겨울, 사계절이 차례로 찾아와요." },
        { level: "하", q: "대한민국의 국기는 태극기다.", answer: "O", explain: "태극기는 대한민국의 국기예요." },
        { level: "하", q: "설날에는 떡국을 먹는다.", answer: "O", explain: "설날에 떡국을 먹으며 한 해 동안 건강하길 바라요." },
        { level: "하", q: "코끼리는 코로 물을 마신다.", answer: "O", explain: "코끼리는 긴 코로 물을 빨아 올려 입으로 마셔요." },
        { level: "하", q: "하늘은 낮에 파랗게 보인다.", answer: "O", explain: "낮에는 햇빛이 공기 분자에 산란되어 하늘이 파랗게 보여요." },
        /* ---- 중 (10) ---- */
        { level: "중", q: "개미는 모두 날개가 있다.", answer: "X", explain: "일개미는 날개가 없어요. 여왕개미와 수개미만 날개가 있어요." },
        { level: "중", q: "세계에서 가장 큰 바다는 태평양이다.", answer: "O", explain: "태평양은 지구에서 가장 넓고 깊은 바다예요." },
        { level: "중", q: "고래는 물고기다.", answer: "X", explain: "고래는 아가미 대신 폐로 숨 쉬는 포유동물이에요." },
        { level: "중", q: "해바라기는 해를 따라 고개를 돌리며 자란다.", answer: "O", explain: "어린 해바라기는 해가 움직이는 쪽을 따라 고개를 돌려요." },
        { level: "중", q: "펭귄은 날 수 있는 새다.", answer: "X", explain: "펭귄은 날개가 있지만 하늘을 날지 못하고 헤엄을 잘 쳐요." },
        { level: "중", q: "세계에서 가장 높은 산은 에베레스트산이다.", answer: "O", explain: "에베레스트산은 해발 약 8,849m로 세계에서 가장 높은 산이에요." },
        { level: "중", q: "거미는 곤충이다.", answer: "X", explain: "거미는 다리가 8개인 절지동물이에요. 곤충은 다리가 6개예요." },
        { level: "중", q: "박쥐는 알을 낳는다.", answer: "X", explain: "박쥐는 포유동물이어서 새끼를 낳아 기르고 젖을 먹여요." },
        { level: "중", q: "지구는 하루에 한 번 자전한다.", answer: "O", explain: "지구는 하루에 한 번 스스로 돌며 낮과 밤이 생겨요." },
        { level: "중", q: "나무는 낮에 산소를 내보낸다.", answer: "O", explain: "나무는 낮에 광합성을 하며 산소를 만들어 내보내요." },
        /* ---- 상 (10) ---- */
        { level: "상", q: "지구의 유일한 자연 위성은 달이다.", answer: "O", explain: "지구 주위를 도는 자연 위성은 달 하나예요." },
        { level: "상", q: "태양계에서 가장 큰 행성은 목성이다.", answer: "O", explain: "목성은 태양계에서 가장 큰 행성이에요." },
        { level: "상", q: "태양계에서 가장 뜨거운 행성은 금성이다.", answer: "O", explain: "금성은 짙은 이산화탄소 대기 때문에 온실 효과가 강해 가장 뜨거워요." },
        { level: "상", q: "물은 수소 원자 2개와 산소 원자 1개로 이루어진다.", answer: "O", explain: "물(H₂O)은 수소 2개, 산소 1개가 결합한 것이에요." },
        { level: "상", q: "빛의 속도는 진공에서 초속 약 30만 킬로미터다.", answer: "O", explain: "빛은 1초에 약 30만 km를 가요." },
        { level: "상", q: "소리는 진공에서 전달되지 않는다.", answer: "O", explain: "소리는 공기 같은 매질이 필요해서 진공에서는 전달되지 않아요." },
        { level: "상", q: "곤충의 다리는 6개다.", answer: "O", explain: "곤충은 다리가 6개, 몸이 머리·가슴·배 세 부분으로 나뉘어요." },
        { level: "상", q: "태양계에는 8개의 행성이 있다.", answer: "O", explain: "수성·금성·지구·화성·목성·토성·천왕성·해왕성, 8개 행성이 있어요." },
        { level: "상", q: "지구는 1년에 한 바퀴 자전한다.", answer: "X", explain: "자전은 하루에 한 번이고, 1년에 한 바퀴 도는 것은 공전이에요." },
        { level: "상", q: "무지개가 생기는 까닭은 햇빛이 물방울에 의해 굴절·반사되기 때문이다.", answer: "O", explain: "햇빛이 물방울에 굴절·반사되며 색깔별로 나뉘어 무지개가 보여요." },
      ],
    },
    {
      id: "wonkwang", icon: "🎓", name: "원광대학교",
      questions: [
        /* ---- 하 (10) ---- */
        { level: "하", q: "원광대학교는 전북특별자치도 익산시에 있다.", answer: "O", explain: "원광대학교는 전북특별자치도 익산시 익산대로 460에 있는 사립 종합대학이에요." },
        { level: "하", q: "원광대학교는 국립대학교다.", answer: "X", explain: "원광대학교는 원불교 재단이 세운 사립 종합대학이에요." },
        { level: "하", q: "원광대학교의 주소는 익산대로 460이다.", answer: "O", explain: "주소는 전북특별자치도 익산시 익산대로 460, 우편번호 54538이에요." },
        { level: "하", q: "원광대학교의 교화(학교를 상징하는 꽃)는 장미다.", answer: "X", explain: "원광대학교 교화는 백목련이에요. 하얀 목련처럼 높고 깨끗한 정신을 상징해요." },
        { level: "하", q: "원광대학교 캠퍼스 중심에는 '수덕호'라는 인공호수가 있다.", answer: "O", explain: "수덕호는 캠퍼스 한가운데 있는 인공호수로, 분수와 봄철 벚꽃으로 유명해요." },
        { level: "하", q: "원광대학교의 교목은 소나무다.", answer: "X", explain: "원광대학교 교목은 은행나무예요. 교색인 황금색과 잘 어울리죠!" },
        { level: "하", q: "원광대학교의 상징 동물(교조)은 봉황이다.", answer: "O", explain: "원광대학교 교조는 봉황! 학교 로고와 캐릭터 '아시'도 봉황을 형상화했어요." },
        { level: "하", q: "원광대학교는 의과대학·치과대학·한의과대학·약학대학을 모두 갖고 있다.", answer: "O", explain: "의·치·한·약을 모두 갖춘 대학으로 유명해요. 약대 1971년, 한의대 1973년, 치대 1980년, 의대 1982년에 신설됐어요." },
        { level: "하", q: "원광대학교에는 대학원이 없다.", answer: "X", explain: "원광대학교에는 1967년에 설치된 대학원이 있고, 석사·박사 과정이 운영되고 있어요." },
        { level: "하", q: "원광대학교의 교훈은 '홍익인간'이다.", answer: "X", explain: "원광대학교의 교훈은 '지덕겸수(知德兼修) · 도의실천(道義實踐)'이에요." },
        /* ---- 중 (10) ---- */
        { level: "중", q: "수덕호 한가운데에는 '봉황각'이라는 건물이 있다.", answer: "O", explain: "수덕호 중앙 다리 위에 봉황각이 있어요. 학생들은 '닭다방'이라는 별명으로 부른답니다." },
        { level: "중", q: "봉황각은 학생들 사이에서 '닭다방'이라는 별명으로 불린다.", answer: "O", explain: "수덕호 가운데에 있는 봉황각은 학생들 사이에서 '닭다방'이라는 별명으로 불려요." },
        { level: "중", q: "수덕호 주변에는 벚나무가 많아 봄철 벚꽃 명소로 유명하다.", answer: "O", explain: "수덕호 둘레의 벚나무가 4월 중순~5월 중순에 만개해 봄철 나들이 명소가 돼요." },
        { level: "중", q: "원광대학교 자연식물원은 1997년에 조성되었다.", answer: "X", explain: "자연식물원은 1987년에 식물 교육·연구 공간으로 조성됐어요." },
        { level: "중", q: "원광대학교 학생축제는 'WONSTIVAL'이라는 이름으로 열린다.", answer: "O", explain: "예전 '원탑대동제'에서 이름이 바뀌어 최근에는 'WONSTIVAL'로 열리고 있어요." },
        { level: "중", q: "원광대학교에는 법학전문대학원(로스쿨)이 없다.", answer: "X", explain: "원광대학교는 2009년에 법학전문대학원을 설립했어요." },
        { level: "중", q: "원광대학교 캠퍼스에는 '60주년기념관'과 '프라임관'이 있다.", answer: "O", explain: "60주년기념관, 프라임관 등 여러 건물이 캠퍼스 안에 있어요." },
        { level: "중", q: "원광대학교 자연식물원은 제주도에 있다.", answer: "X", explain: "자연식물원은 익산 캠퍼스 안에 있어요. 약 10만 ㎡ 규모에 1,600종이 넘는 식물이 자라요." },
        { level: "중", q: "원광대학교 학생축제는 매년 12월에 열린다.", answer: "X", explain: "최근 축제는 5월 중순에 열렸어요. 2025년과 2026년 모두 5월 12일~14일이었어요." },
        { level: "중", q: "원광대학교병원은 익산에 있는 상급종합병원이다.", answer: "O", explain: "원광대학교병원은 익산에 있는 상급종합병원으로, 의료와 의학교육의 중심이에요." },
        /* ---- 상 (10) ---- */
        { level: "상", q: "원광대학교의 뿌리인 '유일학림'은 1946년에 개설되었다.", answer: "O", explain: "1946년 5월 1일 원불교 중앙총부가 유일학림을 개설한 것이 원광대학교의 시작이에요." },
        { level: "상", q: "원광대학교는 1953년에 종합대학교로 승격되었다.", answer: "X", explain: "1953년은 4년제 '원광대학' 설립! 종합대학교 승격은 1971년 12월이에요." },
        { level: "상", q: "원광대학교의 초대 총장은 박길진 박사다.", answer: "O", explain: "박길진 박사는 초대 학장에 이어 1971년 종합대학 승격 때 초대 총장을 맡았어요." },
        { level: "상", q: "원광대학교가 1971년 종합대학으로 승격될 당시 단과대학은 의과대학·치과대학·한의과대학·약학대학 4개였다.", answer: "X", explain: "승격 당시에는 문리과대학·법경대학·약학대학·사범대학 4개였어요. 의대·치대·한의대는 이후 신설됐어요." },
        { level: "상", q: "원광대학교 치과대학은 1980년에 신설되었다.", answer: "O", explain: "치과대학은 1980년 12월에, 의과대학은 1982년에 신설됐어요." },
        { level: "상", q: "원광대학교 한의과대학은 1980년에, 치과대학은 1973년에 신설되었다.", answer: "X", explain: "거꾸로예요! 한의과대학은 1973년, 치과대학은 1980년에 신설됐어요." },
        { level: "상", q: "원광대학교 의과대학은 1982년에 신설되었다.", answer: "O", explain: "1980년 의예과 신설에 이어 1982년 의과대학이 신설됐어요." },
        { level: "상", q: "원광대학교 교가는 김동진이 작사하고 이은상이 작곡했다.", answer: "X", explain: "반대예요! 이은상이 작사하고 김동진이 작곡했어요." },
        { level: "상", q: "원광대학교 캐릭터 '아시'는 봉황의 알을, '아리'는 봉황을 형상화했다.", answer: "X", explain: "아시는 황금 봉황, 아리는 분홍색 봉황의 알을 형상화했어요." },
        { level: "상", q: "원광대학교는 2024년 '글로컬대학30' 사업에 선정되었다.", answer: "O", explain: "2024년 원광대·원광보건대가 글로컬대학30에 함께 선정됐어요." },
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
      <div class="config-note">카테고리와 <b>난이도(전체/하/중/상)</b>를 누르면 <b>10문제 덱</b>이 자동으로 채워져요. 기본 <b>10초</b> 타이머가 끝나거나 전원이 답하면 정답·해설 공개 후 <b>⏭️ 자동 다음 문제</b>로 이어져요!</div>`;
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
  Q.oxSyncDraftToRound = oxSyncDraftToRound;
  Q.oxConfigHtml = oxConfigHtml;
  Q.bindOxConfig = bindOxConfig;
})();
