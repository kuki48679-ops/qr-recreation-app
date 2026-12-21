/* ==========================================================================
   ⭕❌ OX 퀴즈 문제 은행 — 6개 카테고리 × 10문제 이상 (카테고리당 10문제씩 랜덤 출제)
   /host 와 /remote 설정 패널에서 공용으로 사용합니다.
   ========================================================================== */
(function () {
  "use strict";
  const Q = window.QRRec = window.QRRec || {};
  const esc = Q.escapeHtml || function (s) { return String(s == null ? "" : s); };
  const DECK_SIZE = 10;

  const OX_BANK = [
    {
      id: "nonsense", icon: "🤪", name: "넌센스",
      questions: [
        { q: "'소주'를 거꾸로 읽으면 '주소'가 된다.", answer: "O", explain: "소주를 뒤집어 읽으면 '주소'! 재미있는 말장난이에요." },
        { q: "'주전자'를 거꾸로 읽으면 '자전거'가 된다.", answer: "X", explain: "주전자를 거꾸로 읽으면 '자전주'가 돼요. '자전거'와 헷갈리면 안 돼요!" },
        { q: "토마토는 거꾸로 읽어도 토마토다.", answer: "O", explain: "토마토는 앞에서 읽나 뒤에서 읽나 똑같은 회문 단어예요." },
        { q: "달걀을 거꾸로 읽으면 '걀달'이다.", answer: "O", explain: "달걀을 뒤집으면 '걀달'! 말이 좀 이상하죠?" },
        { q: "12월 24일은 크리스마스 이브다.", answer: "O", explain: "이브는 하루 전날인 12월 24일! 25일은 크리스마스 당일이에요." },
        { q: "2월은 30일까지 있는 달이다.", answer: "X", explain: "2월은 보통 28일, 윤년에는 29일까지 있어요." },
        { q: "한글의 기본 자음은 모두 14개다.", answer: "O", explain: "ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ, 모두 14개예요." },
        { q: "'거꾸로'를 거꾸로 읽으면 '로꾸거'다.", answer: "O", explain: "거꾸로를 정말 거꾸로 읽으면 '로꾸거'! 어느새 말이 꼬이죠?" },
        { q: "1년은 12개월, 약 52주다.", answer: "O", explain: "1년은 12개월, 365일은 약 52주예요." },
        { q: "일주일은 7일이고, '월'요일을 빼면 6일이 남는다.", answer: "O", explain: "월·화·수·목·금·토·일 중 월요일을 빼면 6일이 남아요." },
        { q: "달걀과 계란은 서로 다른 뜻이다.", answer: "X", explain: "달걀은 순우리말, 계란은 한자어로 같은 뜻이에요." },
        { q: "'별빛'을 거꾸로 읽으면 '빛별'이다.", answer: "O", explain: "별빛을 거꾸로 읽으면 '빛별'! 운율이 귀엽죠?" },
        { q: "'세탁기'를 거꾸로 읽으면 '기탁세'다.", answer: "O", explain: "세탁기를 거꾸로 읽으면 '기탁세'가 돼요." },
      ],
    },
    {
      id: "life", icon: "🧠", name: "생활·상식",
      questions: [
        { q: "얼음은 물보다 무거워서 물속에 가라앉는다.", answer: "X", explain: "얼음은 물보다 가벼워서 물에 뜬답니다." },
        { q: "1기압에서 물은 섭씨 100도에서 끓는다.", answer: "O", explain: "1기압에서 물의 끓는점은 섭씨 100도예요." },
        { q: "피는 우리 몸에서 이산화탄소를 운반한다.", answer: "O", explain: "혈액은 산소를 실어 나르고, 이산화탄소를 폐로 운반해요." },
        { q: "하루에 물 2리터를 마시면 누구나 무조건 건강해진다.", answer: "X", explain: "필요한 물의 양은 체중과 활동량에 따라 달라요. 과하면 오히려 해로울 수 있어요." },
        { q: "번개가 친 곳은 같은 곳에 두 번 다시 치지 않는다.", answer: "X", explain: "높은 건물처럼 같은 곳에 번개가 여러 번 치기도 해요." },
        { q: "지구에서 가장 가까운 별은 태양이다.", answer: "O", explain: "태양도 별! 지구에서 가장 가까운 별이에요." },
        { q: "성인의 뼈는 모두 206개다.", answer: "O", explain: "어릴 때는 300개가 넘지만 자라면서 붙어 성인은 206개가 돼요." },
        { q: "우유는 칼슘이 풍부해 뼈 건강에 도움이 된다.", answer: "O", explain: "우유에는 칼슘이 풍부해 뼈와 치아 건강에 도움이 돼요." },
        { q: "비누로 30초 이상 손을 씻으면 세균 제거에 도움이 된다.", answer: "O", explain: "흐르는 물에 비누로 30초 이상 씻는 것이 세균 제거에 좋아요." },
        { q: "소리는 진공인 우주 공간에서도 전달된다.", answer: "X", explain: "소리는 공기 같은 매질이 있어야 전달돼요. 우주에서는 들리지 않아요." },
        { q: "사람의 체온은 항상 정확히 36.5도로 유지된다.", answer: "X", explain: "체온은 사람마다 다르고 시간과 부위에 따라 조금씩 변해요." },
        { q: "전자레인지는 음식 속 물 분자를 진동시켜 데운다.", answer: "O", explain: "전자레인지는 물 분자를 진동시켜 열을 만들어요." },
        { q: "손톱은 뼈와 같은 단단한 뼈 조직이다.", answer: "X", explain: "손톱은 뼈가 아니라 케라틴이라는 단백질로 되어 있어요." },
      ],
    },
    {
      id: "korea", icon: "🇰🇷", name: "한국사·지리",
      questions: [
        { q: "세종대왕이 만든 훈민정음은 1443년에 창제되었다.", answer: "O", explain: "훈민정음은 1443년에 만들어 1446년에 반포했어요." },
        { q: "한반도에서 가장 높은 산은 한라산이다.", answer: "X", explain: "한반도 최고봉은 백두산(2,744m)! 남한에서 가장 높은 산이 한라산이에요." },
        { q: "대한민국의 국화는 장미다.", answer: "X", explain: "대한민국의 국화는 무궁화예요." },
        { q: "백제의 마지막 수도는 사비(부여)다.", answer: "O", explain: "백제는 웅진을 거쳐 사비(지금의 부여)로 천도했어요." },
        { q: "신라의 수도는 경주(금성)였다.", answer: "O", explain: "신라는 경주를 수도로 삼았고, 그때는 금성이라고 불렀어요." },
        { q: "고구려를 세운 사람은 왕건이다.", answer: "X", explain: "고구려를 세운 사람은 주몽(동명성왕)이고, 왕건은 고려를 세웠어요." },
        { q: "3·1 운동은 1919년에 일어났다.", answer: "O", explain: "1919년 3월 1일, 전국 곳곳에서 독립을 외친 3·1 운동이 일어났어요." },
        { q: "광복절은 8월 15일이다.", answer: "O", explain: "1945년 8월 15일 광복을 맞이해, 이날을 광복절로 기념해요." },
        { q: "한국의 동쪽 바다는 황해라고 부른다.", answer: "X", explain: "동쪽 바다는 동해, 서쪽 바다는 황해예요." },
        { q: "한국 전쟁은 1950년 6월 25일에 발발했다.", answer: "O", explain: "1950년 6월 25일 새벽, 한국 전쟁이 시작됐어요." },
        { q: "경복궁의 정문은 숭례문이다.", answer: "X", explain: "경복궁의 정문은 광화문! 숭례문은 남대문이에요." },
        { q: "고려를 건국한 사람은 이성계다.", answer: "X", explain: "고려는 왕건이 세웠고, 이성계는 조선을 세웠어요." },
        { q: "제주도에서 가장 높은 산은 한라산이다.", answer: "O", explain: "한라산은 해발 1,947m로 제주도에서 가장 높은 산이에요." },
        { q: "대한민국 정부는 1948년에 수립되었다.", answer: "O", explain: "1948년 8월 15일 대한민국 정부가 수립됐어요." },
      ],
    },
    {
      id: "food", icon: "🍔", name: "음식·건강",
      questions: [
        { q: "매운 맛은 혀로 느끼는 기본 맛의 하나다.", answer: "X", explain: "매운맛은 맛이 아니라 혀가 느끼는 통증·열 감각이에요." },
        { q: "당근을 많이 먹으면 시력이 무조건 좋아진다.", answer: "X", explain: "당근은 시력 유지에 도움이 되지만, 시력 자체를 좋게 만들진 않아요." },
        { q: "밤에 먹는 탄수화물은 무조건 살이 찐다.", answer: "X", explain: "하루 동안 먹은 전체 열량이 더 중요해요. 밤이라고 무조건 찌는 건 아니에요." },
        { q: "커피는 한 잔도 마시면 안 된다.", answer: "X", explain: "성인은 적당량(하루 카페인 400mg 이하)이라면 즐겨도 괜찮아요." },
        { q: "뜨거운 물에 꿀을 타면 꿀의 영양소가 파괴될 수 있다.", answer: "O", explain: "꿀은 60도 이상의 뜨거운 물에서 영양소가 변할 수 있어 미지근한 물이 좋아요." },
        { q: "달걀을 하루 1개 먹으면 콜레스테롤이 위험할 정도로 오른다.", answer: "X", explain: "건강한 사람은 달걀을 적당히 먹어도 콜레스테롤에 큰 영향이 없다는 연구가 많아요." },
        { q: "오렌지에는 비타민C가 풍부하다.", answer: "O", explain: "오렌지는 비타민C가 풍부한 대표 과일이에요." },
        { q: "흰쌀밥에 잡곡을 섞으면 식이섬유 섭취에 좋다.", answer: "O", explain: "잡곡에는 식이섬유가 많아 흰쌀밥만 먹는 것보다 좋아요." },
        { q: "소금을 많이 먹을수록 혈압이 낮아진다.", answer: "X", explain: "나트륨을 많이 먹으면 혈압이 높아질 수 있어요." },
        { q: "땀을 많이 흘리면 물만 마셔도 항상 충분하다.", answer: "X", explain: "땀으로 빠져나간 전해질도 함께 보충해 주는 것이 좋아요." },
        { q: "삶은 달걀의 흰자는 단백질이 풍부하다.", answer: "O", explain: "달걀 흰자는 양질의 단백질이 풍부해요." },
        { q: "과일 주스는 통과일보다 식이섬유가 더 많다.", answer: "X", explain: "주스로 만들면 식이섬유가 줄어들어요. 통과일이 식이섬유가 더 많아요." },
        { q: "녹차에는 카페인이 전혀 없다.", answer: "X", explain: "녹차에도 카페인이 들어 있어요. 커피보다 적을 뿐이에요." },
      ],
    },
    {
      id: "kpop", icon: "🎬", name: "예능·K-POP·영화",
      questions: [
        { q: "BTS(방탄소년단)는 7명으로 구성된 보이 그룹이다.", answer: "O", explain: "RM, 진, 슈가, 제이홉, 지민, 뷔, 정국 7명으로 구성된 그룹이에요." },
        { q: "BLACKPINK는 4명으로 구성된 걸 그룹이다.", answer: "O", explain: "지수, 제니, 로제, 리사 4명으로 구성된 걸 그룹이에요." },
        { q: "영화 '기생충'을 연출한 감독은 봉준호다.", answer: "O", explain: "봉준호 감독의 영화 '기생충'은 세계적으로 큰 사랑을 받았어요." },
        { q: "영화 '기생충'은 아카데미 시상식에서 최우수 작품상을 받았다.", answer: "O", explain: "2020년 제92회 아카데미에서 최우수 작품상을 포함해 4관왕을 했어요." },
        { q: "걸 그룹 TWICE는 9명의 멤버로 데뷔했다.", answer: "O", explain: "나연, 정연, 모모, 사나, 지효, 미나, 다현, 채영, 쯔위 9명이에요." },
        { q: "드라마 '오징어 게임'은 네덜란드에서 제작되었다.", answer: "X", explain: "'오징어 게임'은 한국에서 제작한 넷플릭스 드라마예요." },
        { q: "싸이의 '강남스타일'은 전 세계적으로 큰 인기를 얻었다.", answer: "O", explain: "2012년 발표된 '강남스타일'은 유튜브 조회수 최초 10억 회를 돌파했어요." },
        { q: "K-POP 아이돌은 모두 한국 국적만 가져야 한다.", answer: "X", explain: "다양한 나라의 멤버들이 함께 활동하는 K-POP 그룹이 많아요." },
        { q: "영화 '타이타닉'의 감독은 제임스 카메론이다.", answer: "O", explain: "제임스 카메론 감독이 연출한 1997년 영화예요." },
        { q: "드라마 '대장금'은 이영애가 주연을 맡았다.", answer: "O", explain: "이영애 배우가 장금 역을 맡아 큰 인기를 끌었어요." },
        { q: "방탄소년단(BTS)의 팬덤 이름은 'ARMY'다.", answer: "O", explain: "BTS의 공식 팬덤 이름은 ARMY(아미)예요." },
        { q: "예능 프로그램 '런닝맨'은 KBS에서 방영한다.", answer: "X", explain: "'런닝맨'은 SBS에서 방영하는 예능 프로그램이에요." },
        { q: "가수 임영웅은 '미스터 트롯'의 우승자다.", answer: "O", explain: "임영웅은 2020년 TV조선 '미스터 트롯'에서 우승했어요." },
        { q: "BTS의 'Dynamite'는 영어 가사로 된 곡이다.", answer: "O", explain: "'Dynamite'는 BTS가 처음 선보인 영어 가사 곡이에요." },
        { q: "영화 '명량'에서 이순신 장군 역을 맡은 배우는 최민식이다.", answer: "O", explain: "'명량'에서 최민식 배우가 이순신 장군을 연기했어요." },
      ],
    },
    {
      id: "family", icon: "🎈", name: "어린이·가족",
      questions: [
        { q: "지구는 태양 주위를 돈다.", answer: "O", explain: "지구는 태양 주위를 1년에 한 바퀴 돌며 공전해요." },
        { q: "달은 스스로 빛을 내지 않는다.", answer: "O", explain: "달은 태양빛을 반사해서 밝게 보여요." },
        { q: "물은 섭씨 0도에서 얼음이 된다.", answer: "O", explain: "1기압에서 물은 0도에서 얼고, 100도에서 끓어요." },
        { q: "개미는 모두 날개가 있다.", answer: "X", explain: "일개미는 날개가 없어요. 여왕개미와 수개미만 날개가 있어요." },
        { q: "세계에서 가장 큰 바다는 태평양이다.", answer: "O", explain: "태평양은 지구에서 가장 넓고 깊은 바다예요." },
        { q: "대한민국의 초등학교는 보통 6년이다.", answer: "O", explain: "초등학교 6년, 중학교 3년, 고등학교 3년이에요." },
        { q: "무지개는 일곱 가지 색으로 보인다.", answer: "O", explain: "빨강·주황·노랑·초록·파랑·남색·보라, 일곱 색이에요." },
        { q: "1년에는 봄, 여름, 가을, 겨울 네 계절이 있다.", answer: "O", explain: "봄·여름·가을·겨울, 사계절이 차례로 찾아와요." },
        { q: "고래는 물고기다.", answer: "X", explain: "고래는 아가미 대신 폐로 숨 쉬는 포유동물이에요." },
        { q: "해바라기는 해를 따라 고개를 돌리며 자란다.", answer: "O", explain: "어린 해바라기는 해가 움직이는 쪽을 따라 고개를 돌려요." },
        { q: "대한민국의 국기는 태극기다.", answer: "O", explain: "태극기는 대한민국의 국기예요." },
        { q: "펭귄은 날 수 있는 새다.", answer: "X", explain: "펭귄은 날개가 있지만 하늘을 날지 못하고 헤엄을 잘 쳐요." },
        { q: "설날에는 떡국을 먹는다.", answer: "O", explain: "설날에 떡국을 먹으며 한 해 동안 건강하길 바라요." },
        { q: "지구의 유일한 자연 위성은 달이다.", answer: "O", explain: "지구 주위를 도는 자연 위성은 달 하나예요." },
      ],
    },
  ];

  function oxCategory(id) {
    for (let i = 0; i < OX_BANK.length; i++) if (OX_BANK[i].id === id) return OX_BANK[i];
    return null;
  }

  // Random deck of `size` questions from one category (stored as question indices).
  function oxDrawDeck(catId, size) {
    const cat = oxCategory(catId);
    if (!cat) return null;
    const total = cat.questions.length;
    const n = Math.min(Math.max(1, Number(size) || DECK_SIZE), total);
    const idx = cat.questions.map(function (_, i) { return i; });
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = idx[i]; idx[i] = idx[j]; idx[j] = tmp;
    }
    return { category: cat.id, indices: idx.slice(0, n) };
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
      q: q.q, answer: q.answer, explain: q.explain || "",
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

  function oxDrawAndApply(ox, catId) {
    const cid = catId || ox.category || (OX_BANK[0] && OX_BANK[0].id);
    const deck = oxDrawDeck(cid, DECK_SIZE);
    if (!deck) return null;
    ox.category = deck.category;
    ox.deck = deck.indices;
    ox.deckIndex = 0;
    return oxApplyDeckIndex(ox, 0);
  }

  // Extra round metadata sent to the server with game:start.
  function oxRoundMeta(ox) {
    const item = oxDeckValid(ox) ? oxDeckItem(ox) : null;
    const fromDeck = !!(item && String(ox.question || "").trim() === item.q);
    return {
      explain: (ox && ox.explain ? String(ox.explain) : ""),
      category: fromDeck ? item.categoryLabel : "",
      deckPos: fromDeck ? item.deckPos : 0,
      deckTotal: fromDeck ? item.deckTotal : 0,
    };
  }

  function oxConfigHtml(prefix, ox) {
    ox = ox || {};
    const hasDeck = oxDeckValid(ox);
    const catId = hasDeck ? ox.category : "";
    const item = hasDeck ? oxDeckItem(ox) : null;
    const cats = OX_BANK.map(function (c) {
      return `<button type="button" class="ox-cat-pill${c.id === catId ? " active" : ""}" data-ox-cat="${c.id}"><span class="oc-ico">${c.icon}</span><span class="oc-name">${esc(c.name)}</span><span class="oc-count">${c.questions.length}</span></button>`;
    }).join("");
    let deckHtml = "";
    if (item) {
      const total = item.deckTotal, pos = item.deckPos;
      const nextIdx = pos >= total ? 1 : pos + 1;
      const nextLabel = pos >= total ? `🔁 1번 문제 (1/${total})` : `▶ 다음 문제 (${nextIdx}/${total})`;
      const pills = ox.deck.map(function (_, i) {
        return `<button type="button" class="ox-q-pill${i === item.index ? " active" : ""}" data-ox-qi="${i}" aria-label="${i + 1}번 문제">${i + 1}</button>`;
      }).join("");
      deckHtml = `<div class="ox-deck-box">
          <div class="ox-deck-head">
            <span class="ox-deck-info">${item.categoryLabel} · <b>${pos}/${total}</b> 문제</span>
            <button type="button" class="ox-next-btn" id="${prefix}NextBtn">${nextLabel}</button>
          </div>
          <div class="ox-q-pills" id="${prefix}DeckPills">${pills}</div>
        </div>`;
    }
    const ans = ox.answer === "X" ? "X" : "O";
    return `<div class="ox-bank">
        <div class="ox-bank-head">
          <span class="ox-bank-title">📚 OX 문제 카테고리 <span class="ox-bank-sub">탭하면 10문제가 자동 출제!</span></span>
          <button type="button" class="ox-shuffle-btn" id="${prefix}DeckShuffle">🔀 10문제 새로 뽑기</button>
        </div>
        <div class="ox-cat-row" id="${prefix}CatRow">${cats}</div>
        ${deckHtml}
      </div>
      <label class="field-label" for="${prefix}Question">문제 <span class="muted">(직접 수정 가능)</span></label>
      <textarea id="${prefix}Question" maxlength="200" placeholder="예: 대한민국의 수도는 서울이다.">${esc(ox.question || "")}</textarea>
      <label class="field-label">정답</label>
      <div class="seg" id="${prefix}AnsSeg" style="width:100%">
        <button type="button" data-ans="O" class="${ans === "O" ? "active" : ""}" style="flex:1">⭕ O</button>
        <button type="button" data-ans="X" class="${ans === "X" ? "active" : ""}" style="flex:1">❌ X</button>
      </div>
      <label class="field-label" for="${prefix}Explain">💡 해설 <span class="muted">(정답 공개 때 무대·리모컨에 표시)</span></label>
      <input type="text" id="${prefix}Explain" maxlength="160" placeholder="정답 공개 때 함께 보여줄 짧은 해설" value="${esc(ox.explain || "")}">
      <div class="config-note">카테고리를 누르면 <b>10문제 덱</b>이 자동으로 채워져요. <b>▶ 다음 문제</b> 버튼이나 <b>1~10</b> 번호로 문제를 바꾸고, 문제·정답·해설은 직접 수정해도 됩니다.</div>`;
  }

  function bindOxConfig(prefix, ox, handlers) {
    handlers = handlers || {};
    const edit = function () { if (handlers.onEdit) handlers.onEdit(); };
    const reload = function () { if (handlers.onRerender) handlers.onRerender(); };

    const catRow = document.getElementById(prefix + "CatRow");
    if (catRow) {
      catRow.querySelectorAll("[data-ox-cat]").forEach(function (b) {
        b.addEventListener("click", function () {
          oxDrawAndApply(ox, b.dataset.oxCat);
          edit(); reload();
        });
      });
    }
    const shuf = document.getElementById(prefix + "DeckShuffle");
    if (shuf) shuf.addEventListener("click", function () {
      oxDrawAndApply(ox, ox.category || "");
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
  Q.OX_DECK_SIZE = DECK_SIZE;
  Q.oxCategory = oxCategory;
  Q.oxDrawDeck = oxDrawDeck;
  Q.oxDeckValid = oxDeckValid;
  Q.oxDeckItem = oxDeckItem;
  Q.oxApplyDeckIndex = oxApplyDeckIndex;
  Q.oxDrawAndApply = oxDrawAndApply;
  Q.oxRoundMeta = oxRoundMeta;
  Q.oxConfigHtml = oxConfigHtml;
  Q.bindOxConfig = bindOxConfig;
})();
