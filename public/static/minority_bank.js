/* ==========================================================================
   🤔 소수결 눈치게임 문제 은행 — 5개 카테고리 × 16문제 = 80문제 (A vs B 밸런스)
   카테고리를 고르면 5·7·10문제 덱이 자동으로 채워집니다.
   /host 와 /remote 설정 패널에서 공용으로 사용합니다.
   ========================================================================== */
(function () {
  "use strict";
  const Q = window.QRRec = window.QRRec || {};
  const esc = Q.escapeHtml || function (s) { return String(s == null ? "" : s); };
  const SET_SIZES = [5, 7, 10];
  const DEFAULT_TOTAL = 7;

  const MINORITY_BANK = [
    {
      id: "food", icon: "🍜", name: "음식·취향",
      questions: [
        { q: "짜장면 vs 짬뽕 — 오늘 당긴다면?", a: "짜장면", b: "짬뽕" },
        { q: "민트초코, 나는?", a: "먹는다", b: "못 먹는다" },
        { q: "탕수육은 어떻게 먹을까?", a: "부먹", b: "찍먹" },
        { q: "더 끌리는 한 끼는?", a: "아침 식사", b: "저녁 야식" },
        { q: "평생 한 계절만 산다면?", a: "여름", b: "겨울" },
        { q: "평생 하나만 고른다면?", a: "치킨", b: "피자" },
        { q: "라면에 하나만 넣는다면?", a: "파", b: "계란" },
        { q: "스트레스 풀 때 더 땡기는 맛은?", a: "매운맛", b: "단맛" },
        { q: "하루 한 잔만 마신다면?", a: "커피", b: "차" },
        { q: "평생 주식은?", a: "밥", b: "빵" },
        { q: "지금 마신다면?", a: "아이스 아메리카노", b: "따뜻한 아메리카노" },
        { q: "탄산 하나만 고른다면?", a: "콜라", b: "사이다" },
        { q: "오늘 저녁 찌개는?", a: "김치찌개", b: "된장찌개" },
        { q: "회식 메뉴 하나만 고른다면?", a: "삼겹살", b: "소고기" },
        { q: "아이스크림 하나만 고른다면?", a: "초코", b: "바닐라" },
        { q: "분식 하나만 고른다면?", a: "떡볶이", b: "순대" },
      ],
    },
    {
      id: "school", icon: "🏫", name: "학교·일상",
      questions: [
        { q: "나는 아침형일까, 밤형일까?", a: "아침형", b: "밤형" },
        { q: "더 좋은 점심은?", a: "급식", b: "도시락" },
        { q: "더 편한 과목은?", a: "수학", b: "국어" },
        { q: "더 좋아하는 수업은?", a: "체육", b: "미술" },
        { q: "학창 시절 내 자리는?", a: "앞자리", b: "뒷자리" },
        { q: "솔직히 더 좋은 건?", a: "방학", b: "개학" },
        { q: "쉬는 시간에 가고 싶은 곳은?", a: "도서관", b: "매점" },
        { q: "내 책상은?", a: "칼정리파", b: "그냥 놓는 파" },
        { q: "보통 핸드폰 알림은?", a: "소리", b: "무음" },
        { q: "숙제는 나는?", a: "미리 하는 편", b: "마감 직전" },
        { q: "등교는 이렇게!", a: "걸어서", b: "버스 타고" },
        { q: "시험 끝나고 나는?", a: "정답 확인", b: "잊고 쉬기" },
        { q: "조별과제에서 더 편한 역할은?", a: "발표자", b: "자료 만들기" },
        { q: "점심 메뉴는?", a: "한식", b: "양식" },
        { q: "더 좋은 방학은?", a: "여름방학", b: "겨울방학" },
        { q: "물 마실 때 나는?", a: "텀블러", b: "편의점 생수" },
      ],
    },
    {
      id: "love", icon: "💑", name: "연애·인간관계",
      questions: [
        { q: "연락 스타일은?", a: "바로바로", b: "몰아서" },
        { q: "데이트 하나만 고른다면?", a: "맛집 탐방", b: "집에서 영화" },
        { q: "기념일은?", a: "챙기는 편", b: "안 챙기는 편" },
        { q: "다툰 뒤 나는?", a: "먼저 연락", b: "시간을 두고" },
        { q: "선물은 더 좋은 게?", a: "실용적인 것", b: "로맨틱한 것" },
        { q: "약속 시간 스타일은?", a: "일찍 도착", b: "딱 맞춰" },
        { q: "쇼핑은 이렇게!", a: "같이 오래", b: "필요한 것만 빨리" },
        { q: "친구 생일 축하는?", a: "문자로", b: "전화로" },
        { q: "베프가 어색한 옷을 입었다면?", a: "솔직하게 말한다", b: "예쁘다고 말한다" },
        { q: "고민 상담에서 더 필요한 건?", a: "조언", b: "공감" },
        { q: "여행 스타일은?", a: "계획형", b: "즉흥형" },
        { q: "친구와 밥값은?", a: "더치페이", b: "한 명이 쏜다" },
        { q: "풍경을 볼 때 나는?", a: "많이 찍자", b: "눈으로만 보자" },
        { q: "갈등이 생기면?", a: "그 자리에서 이야기", b: "나중에 이야기" },
        { q: "단체 톡방에서 나는?", a: "읽으면 바로 답", b: "눈팅만" },
        { q: "누가 먼저 화해 요청을?", a: "내가 먼저", b: "상대가 먼저" },
      ],
    },
    {
      id: "imagine", icon: "⚡", name: "상상·밸런스",
      questions: [
        { q: "초능력 하나만 고른다면?", a: "투명 인간", b: "순간이동" },
        { q: "시간여행 한 번, 어디로?", a: "과거로", b: "미래로" },
        { q: "하나만 갖는다면?", a: "동물과 대화", b: "하늘을 나는 능력" },
        { q: "부자의 삶, 나는?", a: "유명한 부자", b: "조용한 부자" },
        { q: "하나만 완벽하게 갖는다면?", a: "기억력", b: "건강" },
        { q: "평생 면제 하나만?", a: "요리 면제", b: "청소 면제" },
        { q: "한 번 다녀온다면?", a: "우주 여행", b: "바다 속 탐험" },
        { q: "초능력 하나만!", a: "하늘을 나는 능력", b: "벽을 통과하는 능력" },
        { q: "평생 하나를 포기한다면?", a: "노래 포기", b: "춤 포기" },
        { q: "하루 동안 잃는다면?", a: "스마트폰 없이", b: "지갑 없이" },
        { q: "시간 능력 하나만?", a: "시간 멈추기", b: "시간 거꾸로" },
        { q: "더 힘든 세상은?", a: "냄새 없는 세상", b: "소리 없는 세상" },
        { q: "로봇 하나만 산다면?", a: "청소 로봇", b: "요리 로봇" },
        { q: "평생 무료 하나만?", a: "커피", b: "영화" },
        { q: "능력 하나만 고른다면?", a: "기억 지우기", b: "미래 미리 보기" },
        { q: "일주일 살아본다면?", a: "겨울왕국", b: "우주정거장" },
      ],
    },
    {
      id: "event", icon: "🎉", name: "행사·단체",
      questions: [
        { q: "단체 게임에서 더 중요한 건?", a: "이기는 것", b: "다 같이 웃는 것" },
        { q: "노래방에서 나는?", a: "18번 애창곡", b: "신곡 도전" },
        { q: "MT 하나만 고른다면?", a: "고기 파티", b: "레크리에이션" },
        { q: "행사에서 더 중요한 역할은?", a: "DJ", b: "사회자" },
        { q: "회식 시작, 나는?", a: "바로 한 잔", b: "맛있는 밥 먼저" },
        { q: "단체 사진은 이렇게!", a: "점프샷", b: "브이샷" },
        { q: "여행 버스에서 나는?", a: "창가 자리", b: "통로 자리" },
        { q: "퀴즈 대회는?", a: "혼자 도전", b: "팀으로 도전" },
        { q: "수련회에서 더 기대되는 건?", a: "찬양", b: "게임" },
        { q: "운동회 하나만 고른다면?", a: "계주", b: "줄다리기" },
        { q: "장기자랑 하나만 고른다면?", a: "춤", b: "노래" },
        { q: "송년회에서 더 신나는 건?", a: "시상식", b: "댄스 타임" },
        { q: "선물 교환, 나는?", a: "실용템", b: "웃긴템" },
        { q: "피크닉에 더 좋은 건?", a: "돗자리", b: "캠핑 의자" },
        { q: "공연 관람, 나는?", a: "앞줄", b: "뒷줄" },
        { q: "단체 티셔츠 색은?", a: "밝은 색", b: "어두운 색" },
      ],
    },
  ];

  function minorityCategory(id) {
    if (!id || id === "all") return null;
    return MINORITY_BANK.find(function (c) { return c.id === id; }) || null;
  }

  function minorityPool(catId) {
    if (catId && catId !== "all") {
      const c = minorityCategory(catId);
      if (!c) return [];
      return c.questions.map(function (q) { return { q: q.q, a: q.a, b: q.b, catId: c.id, catLabel: c.icon + " " + c.name }; });
    }
    const out = [];
    MINORITY_BANK.forEach(function (c) {
      c.questions.forEach(function (q) { out.push({ q: q.q, a: q.a, b: q.b, catId: c.id, catLabel: c.icon + " " + c.name }); });
    });
    return out;
  }

  function minorityDeckValid(md) {
    return !!(md && md.category && md.category !== "__custom__" && Array.isArray(md.deck) && md.deck.length
      && md.deck.every(function (x) { return x && x.q && x.a && x.b; }));
  }

  function minorityDeckItem(md) {
    if (!minorityDeckValid(md)) return null;
    const pos = Math.min(Math.max(0, Number(md.deckIndex) || 0), md.deck.length - 1);
    const q = md.deck[pos];
    if (!q) return null;
    const cat = minorityCategory(md.category);
    return {
      q: q.q, a: q.a, b: q.b, index: pos, deckPos: pos + 1, deckTotal: md.deck.length,
      categoryId: md.category,
      categoryLabel: (q.catLabel || (cat ? cat.icon + " " + cat.name : "🤔 소수결")),
    };
  }

  function minorityApplyDeckIndex(md, i) {
    if (!minorityDeckValid(md)) return null;
    const pos = Math.min(Math.max(0, i), md.deck.length - 1);
    md.deckIndex = pos;
    const item = minorityDeckItem(md);
    if (item) { md.question = item.q; md.a = item.a; md.b = item.b; }
    return item;
  }

  function minorityDrawAndApply(md, catId, total) {
    const cid = (catId && catId !== "__custom__") ? catId : (md.category && md.category !== "__custom__" ? md.category : "all");
    const n = SET_SIZES.indexOf(Number(total)) >= 0 ? Number(total) : (Number(md.total) || DEFAULT_TOTAL);
    const pool = minorityPool(cid);
    if (!pool.length) return null;
    const sh = pool.slice();
    for (let i = sh.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = sh[i]; sh[i] = sh[j]; sh[j] = t;
    }
    md.category = cid;
    md.total = n;
    md.deck = sh.slice(0, Math.min(n, sh.length)).map(function (x) { return { q: x.q, a: x.a, b: x.b, catLabel: x.catLabel }; });
    md.deckIndex = 0;
    return minorityApplyDeckIndex(md, 0);
  }

  function minoritySyncDraftToRound(md, r) {
    if (!r || r.key !== "minority" || !r.deckPos) return false;
    if (!minorityDeckValid(md)) {
      // 로컬 덱이 없으면(리모컨에서 시작 등) 실행 중인 라운드의 덱을 따라간다
      if (Array.isArray(r.deck) && r.deck.length > 1 && r.deck[0] && r.deck[0].q) {
        md.category = md.category === "__custom__" ? "all" : (md.category || "all");
        md.deck = r.deck.map(function (x) { return { q: x.q, a: x.a, b: x.b, catLabel: r.category || "" }; });
        md.deckIndex = Math.max(0, Math.min(md.deck.length - 1, Number(r.deckPos) - 1));
        md.total = md.deck.length;
        return true;
      }
      return false;
    }
    const pos = Number(r.deckPos) - 1;
    if (pos < 0 || pos >= md.deck.length) return false;
    const q = md.deck[pos];
    if (!q || q.q !== r.question) return false;
    if (Number(md.deckIndex) === pos && md.question === q.q) return false;
    minorityApplyDeckIndex(md, pos);
    return true;
  }

  function minorityRoundMeta(md) {
    md = md || {};
    const dur = Math.min(60, Math.max(3, Math.round(Number(md.duration) || 10)));
    if (md.category === "__custom__" || !minorityDeckValid(md)) {
      const q = String(md.question || "").trim().slice(0, 200);
      return {
        question: q, a: String(md.a || "A 선택").slice(0, 40) || "A 선택", b: String(md.b || "B 선택").slice(0, 40) || "B 선택",
        category: "✍️ 직접 입력", deckPos: 0, deckTotal: 0, deck: [], duration: dur,
      };
    }
    const item = minorityDeckItem(md);
    if (!item) return { question: "", a: "A 선택", b: "B 선택", category: "", deckPos: 0, deckTotal: 0, deck: [], duration: dur };
    const deckPayload = md.deck.map(function (x) { return { q: x.q, a: x.a, b: x.b }; });
    return {
      question: item.q, a: item.a, b: item.b, category: item.categoryLabel,
      deckPos: item.deckPos, deckTotal: item.deckTotal, deck: deckPayload, duration: dur,
    };
  }

  function minorityConfigHtml(prefix, md) {
    md = md || {};
    const isCustom = md.category === "__custom__";
    const hasDeck = minorityDeckValid(md);
    const item = hasDeck ? minorityDeckItem(md) : null;
    const total = SET_SIZES.indexOf(Number(md.total)) >= 0 ? Number(md.total) : DEFAULT_TOTAL;
    const dur = Math.min(60, Math.max(3, Math.round(Number(md.duration) || 10)));
    const curCat = isCustom ? "__custom__" : (hasDeck ? md.category : "all");

    const totalPills = SET_SIZES.map(function (n) {
      return `<button type="button" class="preset-chip mn-total-pill${!isCustom && total === n ? " active" : ""}" data-mn-total="${n}">${n}문제</button>`;
    }).join("");
    const catCounts = {};
    minorityPool("all").forEach(function (p) { catCounts[p.catId] = (catCounts[p.catId] || 0) + 1; });
    const catPills = [`<button type="button" class="ox-cat-pill mn-cat-pill${curCat === "all" ? " active" : ""}" data-mn-cat="all"><span class="oc-ico">🎲</span><span class="oc-name">전체</span><span class="oc-count">${minorityPool("all").length}</span></button>`]
      .concat(MINORITY_BANK.map(function (c) {
        return `<button type="button" class="ox-cat-pill mn-cat-pill${curCat === c.id ? " active" : ""}" data-mn-cat="${c.id}"><span class="oc-ico">${c.icon}</span><span class="oc-name">${esc(c.name)}</span><span class="oc-count">${catCounts[c.id] || c.questions.length}</span></button>`;
      }))
      .concat([`<button type="button" class="ox-cat-pill mn-cat-pill mn-cat-custom${curCat === "__custom__" ? " active" : ""}" data-mn-cat="__custom__"><span class="oc-ico">✍️</span><span class="oc-name">직접 입력</span><span class="oc-count">1</span></button>`])
      .join("");

    let deckHtml = "";
    if (isCustom) {
      deckHtml = `<div class="mn-custom-box">
          <label class="field-label" for="${prefix}Question">✍️ 질문</label>
          <input type="text" id="${prefix}Question" maxlength="200" placeholder="예: 한강 하면 떠오르는 음식은?" value="${esc(md.question || "")}">
          <div class="mn-custom-ab">
            <div><label class="field-label" for="${prefix}A">🔵 A 선택지</label><input type="text" id="${prefix}A" maxlength="40" placeholder="예: 치킨" value="${esc(md.a || "")}"></div>
            <div><label class="field-label" for="${prefix}B">🟠 B 선택지</label><input type="text" id="${prefix}B" maxlength="40" placeholder="예: 피자" value="${esc(md.b || "")}"></div>
          </div>
        </div>`;
    } else if (item) {
      const pos = item.deckPos, tot = item.deckTotal;
      const nextIdx = pos >= tot ? 1 : pos + 1;
      const nextLabel = pos >= tot ? `🔁 1번 문제 (1/${tot})` : `▶ 다음 문제 (${nextIdx}/${tot})`;
      const pills = md.deck.map(function (_, i) {
        return `<button type="button" class="ox-q-pill${i === item.index ? " active" : ""}" data-mn-qi="${i}" aria-label="${i + 1}번 문제">${i + 1}</button>`;
      }).join("");
      deckHtml = `<div class="ox-deck-box mn-deck-box">
          <div class="ox-deck-head">
            <span class="ox-deck-info">${esc(item.categoryLabel)} · <b>${pos}/${tot}</b> 문제</span>
            <button type="button" class="ox-next-btn" id="${prefix}NextBtn">${nextLabel}</button>
          </div>
          <div class="ox-q-pills" id="${prefix}DeckPills">${pills}</div>
          <div class="mn-q-preview">Q. ${esc(item.q)} <span class="mn-q-ab"><b>A</b> ${esc(item.a)} <i>vs</i> <b>B</b> ${esc(item.b)}</span></div>
        </div>`;
    }
    const durPresets = [5, 10, 15].map(function (sec) {
      return `<button type="button" class="preset-chip${dur === sec ? " active" : ""}" data-mn-dur="${sec}">${sec}초</button>`;
    }).join("");

    return `<div class="ox-bank mn-bank">
        <div class="ox-bank-head">
          <span class="ox-bank-title">🤔 소수결 질문 카테고리 <span class="ox-bank-sub">소수가 고른 쪽이 승리!</span></span>
          <button type="button" class="ox-shuffle-btn" id="${prefix}DeckShuffle">🔀 새로 뽑기</button>
        </div>
        <div class="ox-level-row mn-total-row">
          <span class="ox-level-label">🔢 문제 수</span>
          <div class="preset-row mn-total-pills" id="${prefix}TotalRow">${totalPills}</div>
        </div>
        <div class="ox-cat-row" id="${prefix}CatRow">${catPills}</div>
        ${deckHtml}
      </div>
      <div class="ox-dur-box">
        <span class="field-label" style="margin:0">⏱️ 문제 제한 시간 <span class="muted">(기본 10초 · 타이머 종료 시 선택 공개)</span></span>
        <div class="preset-row ox-dur-presets" id="${prefix}DurPresets">
          ${durPresets}
          <span class="ox-dur-custom-wrap"><input type="number" id="${prefix}DurCustom" class="ox-dur-custom" min="3" max="60" step="1" value="${dur}" aria-label="소수결 제한 시간(초)">초</span>
        </div>
      </div>
      <div class="config-note">🤔 두 선택 중 <b>적은 쪽(소수파)</b>을 고른 사람만 <b>+100P</b>! 정확히 <b>동점</b>이면 양쪽 모두 소수라 <b>전원 +50P</b>, 한쪽에 몰리면 <b>0P</b>. 타이머가 끝나기 전까지 A/B를 자유롭게 바꿀 수 있고 선택 현황은 공개 때 보여요!</div>`;
  }

  function bindMinorityConfig(prefix, md, handlers) {
    handlers = handlers || {};
    const edit = function () { if (handlers.onEdit) handlers.onEdit(); };
    const reload = function () { if (handlers.onRerender) handlers.onRerender(); };

    const totalRow = document.getElementById(prefix + "TotalRow");
    if (totalRow) {
      totalRow.querySelectorAll("[data-mn-total]").forEach(function (b) {
        b.addEventListener("click", function () {
          const n = Number(b.dataset.mnTotal) || DEFAULT_TOTAL;
          md.total = n;
          if (md.category !== "__custom__") minorityDrawAndApply(md, md.category || "all", n);
          edit(); reload();
        });
      });
    }
    const catRow = document.getElementById(prefix + "CatRow");
    if (catRow) {
      catRow.querySelectorAll("[data-mn-cat]").forEach(function (b) {
        b.addEventListener("click", function () {
          const cat = b.dataset.mnCat;
          if (cat === "__custom__") {
            md.category = "__custom__";
            md.deck = [];
            md.deckIndex = 0;
          } else {
            minorityDrawAndApply(md, cat, md.total || DEFAULT_TOTAL);
          }
          edit(); reload();
        });
      });
    }
    const shuf = document.getElementById(prefix + "DeckShuffle");
    if (shuf) shuf.addEventListener("click", function () {
      if (md.category === "__custom__") {
        md.category = "all";
      }
      minorityDrawAndApply(md, md.category || "all", md.total || DEFAULT_TOTAL);
      edit(); reload();
    });
    const next = document.getElementById(prefix + "NextBtn");
    if (next) next.addEventListener("click", function () {
      if (!minorityDeckValid(md)) return;
      const cur = Math.min(Math.max(0, Number(md.deckIndex) || 0), md.deck.length - 1);
      minorityApplyDeckIndex(md, cur >= md.deck.length - 1 ? 0 : cur + 1);
      edit(); reload();
    });
    const pills = document.getElementById(prefix + "DeckPills");
    if (pills) {
      pills.querySelectorAll("[data-mn-qi]").forEach(function (b) {
        b.addEventListener("click", function () {
          minorityApplyDeckIndex(md, Number(b.dataset.mnQi));
          edit(); reload();
        });
      });
    }
    const durBox = document.getElementById(prefix + "DurPresets");
    if (durBox) {
      durBox.querySelectorAll("[data-mn-dur]").forEach(function (b) {
        b.addEventListener("click", function () {
          md.duration = Number(b.dataset.mnDur) || 10;
          edit(); reload();
        });
      });
    }
    const durCustom = document.getElementById(prefix + "DurCustom");
    if (durCustom) {
      durCustom.addEventListener("input", function () {
        const v = Number(durCustom.value);
        if (Number.isFinite(v) && v >= 3 && v <= 60) md.duration = Math.round(v);
        edit();
      });
      durCustom.addEventListener("change", function () {
        const v = Math.min(60, Math.max(3, Math.round(Number(durCustom.value) || 10)));
        durCustom.value = String(v);
        md.duration = v;
        edit(); reload();
      });
    }
    ["Question", "A", "B"].forEach(function (suffix) {
      const el = document.getElementById(prefix + suffix);
      if (!el) return;
      el.addEventListener("input", function () {
        const key = suffix === "Question" ? "question" : (suffix === "A" ? "a" : "b");
        md[key] = el.value.slice(0, suffix === "Question" ? 200 : 40);
        edit();
      });
    });
  }

  // 세트 완료 후 '새 세트 시작' — 로컬 덱이 있으면 새로 뽑고, 없으면 방금 라운드의 덱을 섞어 재사용
  function minorityFreshSetCfg(md, lastRound) {
    if (minorityDeckValid(md)) {
      minorityDrawAndApply(md, md.category, md.total || DEFAULT_TOTAL);
      return minorityRoundMeta(md);
    }
    const deck = (lastRound && Array.isArray(lastRound.deck)) ? lastRound.deck.filter(function (x) { return x && x.q && x.a && x.b; }) : [];
    if (deck.length > 1) {
      const sh = deck.slice();
      for (let i = sh.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = sh[i]; sh[i] = sh[j]; sh[j] = t;
      }
      md.category = md.category === "__custom__" ? "all" : (md.category || "all");
      md.deck = sh;
      md.deckIndex = 0;
      md.total = SET_SIZES.indexOf(sh.length) >= 0 ? sh.length : (md.total || DEFAULT_TOTAL);
      return minorityRoundMeta(md);
    }
    return null;
  }

  Q.MINORITY_BANK = MINORITY_BANK;
  Q.MINORITY_SET_SIZES = SET_SIZES;
  Q.minorityCategory = minorityCategory;
  Q.minorityDeckValid = minorityDeckValid;
  Q.minorityDeckItem = minorityDeckItem;
  Q.minorityApplyDeckIndex = minorityApplyDeckIndex;
  Q.minorityDrawAndApply = minorityDrawAndApply;
  Q.minorityRoundMeta = minorityRoundMeta;
  Q.minorityFreshSetCfg = minorityFreshSetCfg;
  Q.minoritySyncDraftToRound = minoritySyncDraftToRound;
  Q.minorityConfigHtml = minorityConfigHtml;
  Q.bindMinorityConfig = bindMinorityConfig;
})();
