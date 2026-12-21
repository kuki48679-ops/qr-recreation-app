/* ==========================================================================
   🔤 초성 퀴즈 문제 은행 — 6개 카테고리 × 30문제 (난이도 하·중·상 각 10문제)
   카테고리 + 난이도(전체/하/중/상)를 고르면 10문제 덱이 자동으로 채워집니다.
   /host 와 /remote 설정 패널에서 공용으로 사용합니다.
   ========================================================================== */
(function () {
  "use strict";
  const Q = window.QRRec = window.QRRec || {};
  const esc = Q.escapeHtml || function (s) { return String(s == null ? "" : s); };
  const DECK_SIZE = 10;
  const CS_LEVELS = ["전체", "하", "중", "상"];
  const CS_DUR_PRESETS = [10, 15, 20];

  const CHOSUNG_BANK = [
    {
      id: "animal", icon: "🐾", name: "동물",
      items: [
        { level: "하", answer: "사자", chosung: "ㅅㅈ", hint: "백수의 왕이라 불리는 동물" },
        { level: "하", answer: "호랑이", chosung: "ㅎㄹㅇ", hint: "줄무늬 털을 가진 산속의 맹수" },
        { level: "하", answer: "토끼", chosung: "ㅌㄲ", hint: "긴 귀와 짧은 꼬리를 가진, 당근을 좋아하는 동물" },
        { level: "하", answer: "고양이", chosung: "ㄱㅇㅇ", hint: "쥐를 잡고 '야옹' 하고 우는 반려동물" },
        { level: "하", answer: "강아지", chosung: "ㄱㅇㅈ", hint: "사람과 친한 반려동물, '멍멍' 하고 짖어요" },
        { level: "하", answer: "코끼리", chosung: "ㅋㄲㄹ", hint: "긴 코와 큰 귀를 가진 지상 최대 동물" },
        { level: "하", answer: "기린", chosung: "ㄱㄹ", hint: "목이 아주 길어 높은 나뭇잎을 먹는 동물" },
        { level: "하", answer: "펭귄", chosung: "ㅍㄱ", hint: "남극에 사는, 날지 못하지만 헤엄을 잘 치는 새" },
        { level: "하", answer: "원숭이", chosung: "ㅇㅅㅇ", hint: "나무를 잘 타고 바나나를 좋아하는 동물" },
        { level: "하", answer: "사슴", chosung: "ㅅㅅ", hint: "머리에 멋진 뿔이 있는 온순한 동물" },
        { level: "중", answer: "다람쥐", chosung: "ㄷㄹㅈ", hint: "도토리를 좋아하고 나무를 잘 타는 작은 동물" },
        { level: "중", answer: "고슴도치", chosung: "ㄱㅅㄷㅊ", hint: "등에 뾰족한 가시가 있는 작은 동물" },
        { level: "중", answer: "악어", chosung: "ㅇㅇ", hint: "강가에 사는, 단단한 비늘로 덮인 파충류" },
        { level: "중", answer: "타조", chosung: "ㅌㅈ", hint: "달리기가 아주 빠른, 날지 못하는 큰 새" },
        { level: "중", answer: "낙타", chosung: "ㄴㅌ", hint: "사막에서 등에 혹을 달고 다니는 동물" },
        { level: "중", answer: "너구리", chosung: "ㄴㄱㄹ", hint: "눈 주위가 검고 꼬리에 줄무늬가 있는 야생동물" },
        { level: "중", answer: "두루미", chosung: "ㄷㄹㅁ", hint: "긴 목과 다리를 가진, 십장생의 하나인 새" },
        { level: "중", answer: "박쥐", chosung: "ㅂㅈ", hint: "동굴에 거꾸로 매달려 자는 야행성 포유동물" },
        { level: "중", answer: "수달", chosung: "ㅅㄷ", hint: "강에서 물고기를 잡아먹는 천연기념물 동물" },
        { level: "중", answer: "고래", chosung: "ㄱㄹ", hint: "바다에 사는, 폐로 숨 쉬는 가장 큰 포유동물" },
        { level: "상", answer: "오랑우탄", chosung: "ㅇㄹㅇㅌ", hint: "보르네오섬에 사는 붉은 털의 유인원" },
        { level: "상", answer: "카멜레온", chosung: "ㅋㅁㄹㅇ", hint: "몸 색깔을 주변에 맞게 바꾸는 파충류" },
        { level: "상", answer: "아르마딜로", chosung: "ㅇㄹㅁㄷㄹ", hint: "몸이 단단한 갑옷처럼 덮여 공 모양으로 마는 동물" },
        { level: "상", answer: "천산갑", chosung: "ㅊㅅㄱ", hint: "몸이 비늘로 덮여 있고 개미를 먹는 동물" },
        { level: "상", answer: "반달가슴곰", chosung: "ㅂㄷㄱㅅㄱ", hint: "가슴에 흰 반달 무늬가 있는 우리나라의 곰" },
        { level: "상", answer: "플라밍고", chosung: "ㅍㄹㅁㄱ", hint: "분홍색 깃털을 가진, 한 발로 서는 새" },
        { level: "상", answer: "도롱뇽", chosung: "ㄷㄹㄴ", hint: "꼬리가 있는, 물가에 사는 양서류" },
        { level: "상", answer: "가오리", chosung: "ㄱㅇㄹ", hint: "납작한 몸에 긴 꼬리를 가진 바다 물고기" },
        { level: "상", answer: "해파리", chosung: "ㅎㅍㄹ", hint: "우산 모양의 몸으로 떠다니는 바다 동물" },
        { level: "상", answer: "불가사리", chosung: "ㅂㄱㅅㄹ", hint: "바다 바닥에 사는 별 모양의 극피동물" },
      ],
    },
    {
      id: "fruitveg", icon: "🍎", name: "과일·채소",
      items: [
        { level: "하", answer: "사과", chosung: "ㅅㄱ", hint: "빨갛고 아삭한 대표 과일" },
        { level: "하", answer: "바나나", chosung: "ㅂㄴㄴ", hint: "노란 껍질을 벗겨 먹는 길쭉한 과일" },
        { level: "하", answer: "포도", chosung: "ㅍㄷ", hint: "송이송이 달린 보라색 과일" },
        { level: "하", answer: "수박", chosung: "ㅅㅂ", hint: "초록 줄무늬 껍질 속이 빨간 여름 과일" },
        { level: "하", answer: "딸기", chosung: "ㄸㄱ", hint: "빨간색에 씨가 겉에 박힌 봄 과일" },
        { level: "하", answer: "참외", chosung: "ㅊㅇ", hint: "노란 껍질에 달콤한 향이 나는 여름 과일" },
        { level: "하", answer: "오렌지", chosung: "ㅇㄹㅈ", hint: "주황색 껍질의 새콤달콤한 과일" },
        { level: "하", answer: "감", chosung: "ㄱ", hint: "가을에 주황색으로 익는 과일" },
        { level: "하", answer: "배", chosung: "ㅂ", hint: "수분이 많고 아삭한 가을 과일" },
        { level: "하", answer: "귤", chosung: "ㄱ", hint: "겨울에 많이 먹는 작고 주황색인 과일" },
        { level: "중", answer: "토마토", chosung: "ㅌㅁㅌ", hint: "빨간 열매를 채소로도 과일로도 먹는 식재료" },
        { level: "중", answer: "복숭아", chosung: "ㅂㅅㅇ", hint: "여름에 나는, 털이 난 분홍빛 과일" },
        { level: "중", answer: "자두", chosung: "ㅈㄷ", hint: "새콤달콤하고 씨가 큰 여름 과일" },
        { level: "중", answer: "키위", chosung: "ㅋㅇ", hint: "갈색 털 껍질 속이 초록색인 과일" },
        { level: "중", answer: "파인애플", chosung: "ㅍㅇㅇㅍ", hint: "겉이 껍질 같고 꼭지가 있는 열대 과일" },
        { level: "중", answer: "망고", chosung: "ㅁㄱ", hint: "달콤한 노란 속살의 열대 과일" },
        { level: "중", answer: "레몬", chosung: "ㄹㅁ", hint: "아주 신 노란색 과일" },
        { level: "중", answer: "체리", chosung: "ㅊㄹ", hint: "작고 빨간, 꼭지가 달린 과일" },
        { level: "중", answer: "블루베리", chosung: "ㅂㄹㅂㄹ", hint: "작고 파란색인 베리 과일" },
        { level: "중", answer: "고구마", chosung: "ㄱㄱㅁ", hint: "땅속에서 나는 달콤한 뿌리 식재료" },
        { level: "상", answer: "아보카도", chosung: "ㅇㅂㅋㄷ", hint: "버터처럼 부드러운 초록색 과일" },
        { level: "상", answer: "브로콜리", chosung: "ㅂㄹㅋㄹ", hint: "꽃송이처럼 생긴 초록색 채소" },
        { level: "상", answer: "파프리카", chosung: "ㅍㅍㄹㅋ", hint: "빨강·노랑·주황색의 단 피망" },
        { level: "상", answer: "셀러리", chosung: "ㅅㄹㄹ", hint: "향긋한 줄기를 먹는 초록색 채소" },
        { level: "상", answer: "비트", chosung: "ㅂㅌ", hint: "붉은 보라색 뿌리를 먹는 채소" },
        { level: "상", answer: "가지", chosung: "ㄱㅈ", hint: "보라색 껍질의 길쭉한 채소" },
        { level: "상", answer: "천도복숭아", chosung: "ㅊㄷㅂㅅㅇ", hint: "껍질에 털이 없고 매끈한 복숭아" },
        { level: "상", answer: "아스파라거스", chosung: "ㅇㅅㅍㄹㄱㅅ", hint: "새순을 먹는 초록색 서양 채소" },
        { level: "상", answer: "멜론", chosung: "ㅁㄹ", hint: "그물무늬 껍질에 향긋한 과육이 있는 과일" },
        { level: "상", answer: "석류", chosung: "ㅅㄹ", hint: "알갱이처럼 빨간 씨가 가득한 과일" },
      ],
    },
    {
      id: "food", icon: "🍜", name: "음식·간식",
      items: [
        { level: "하", answer: "김치", chosung: "ㄱㅊ", hint: "배추를 소금에 절여 양념에 버무린 한국 음식" },
        { level: "하", answer: "라면", chosung: "ㄹㅁ", hint: "면을 끓는 물에 넣어 먹는 즉석 음식" },
        { level: "하", answer: "떡볶이", chosung: "ㄸㅂㅇ", hint: "떡과 어묵을 매콤한 양념에 볶은 간식" },
        { level: "하", answer: "김밥", chosung: "ㄱㅂ", hint: "김에 밥과 채소를 말아 썰어 먹는 음식" },
        { level: "하", answer: "비빔밥", chosung: "ㅂㅂㅂ", hint: "밥에 여러 나물과 고추장을 비벼 먹는 음식" },
        { level: "하", answer: "불고기", chosung: "ㅂㄱㄱ", hint: "간장 양념에 재운 소고기를 구운 요리" },
        { level: "하", answer: "순대", chosung: "ㅅㄷ", hint: "돼지 창자에 당면 등을 넣어 만든 음식" },
        { level: "하", answer: "피자", chosung: "ㅍㅈ", hint: "둥근 빵 위에 치즈를 올려 구운 음식" },
        { level: "하", answer: "햄버거", chosung: "ㅎㅂㄱ", hint: "빵 사이에 고기 패티를 넣은 음식" },
        { level: "하", answer: "치킨", chosung: "ㅊㅋ", hint: "튀김옷을 입혀 바삭하게 튀긴 닭고기 요리" },
        { level: "중", answer: "냉면", chosung: "ㄴㅁ", hint: "시원한 육수에 면을 말아 먹는 여름 음식" },
        { level: "중", answer: "삼겹살", chosung: "ㅅㄱㅅ", hint: "돼지 뱃살을 불판에 구워 먹는 요리" },
        { level: "중", answer: "만두", chosung: "ㅁㄷ", hint: "밀가루 피에 고기와 채소 소를 넣어 찐 음식" },
        { level: "중", answer: "잡채", chosung: "ㅈㅊ", hint: "당면과 채소를 볶아 만든 음식" },
        { level: "중", answer: "부침개", chosung: "ㅂㅊㄱ", hint: "반죽에 채소를 넣어 프라이팬에 부친 음식" },
        { level: "중", answer: "어묵", chosung: "ㅇㅁ", hint: "물고기 살을 갈아 만든 사각형 어묵" },
        { level: "중", answer: "호떡", chosung: "ㅎㄸ", hint: "설탕 소가 들어간 달콤한 겨울 간식" },
        { level: "중", answer: "붕어빵", chosung: "ㅂㅇㅃ", hint: "물고기 모양 틀에 팥을 넣어 구운 간식" },
        { level: "중", answer: "아이스크림", chosung: "ㅇㅇㅅㅋㄹ", hint: "차갑고 달콤한 얼음 과자" },
        { level: "중", answer: "도넛", chosung: "ㄷㄴ", hint: "가운데 구멍이 뚫린 튀긴 빵" },
        { level: "상", answer: "팥빙수", chosung: "ㅍㅂㅅ", hint: "얼음 위에 팥과 떡을 올린 여름 간식" },
        { level: "상", answer: "식혜", chosung: "ㅅㅎ", hint: "밥으로 삭혀 만든 달콤한 전통 음료" },
        { level: "상", answer: "수정과", chosung: "ㅅㅈㄱ", hint: "계피와 생강으로 만든 전통 음료" },
        { level: "상", answer: "삼계탕", chosung: "ㅅㄱㅌ", hint: "닭 한 마리에 인삼과 찹쌀을 넣고 끓인 보양식" },
        { level: "상", answer: "갈비탕", chosung: "ㄱㅂㅌ", hint: "소갈비를 오래 끓여 만든 국" },
        { level: "상", answer: "짜장면", chosung: "ㅉㅈㅁ", hint: "검은 춘장 소스를 면에 비벼 먹는 중국풍 음식" },
        { level: "상", answer: "탕수육", chosung: "ㅌㅅㅇ", hint: "튀긴 고기에 새콤달콤한 소스를 부은 요리" },
        { level: "상", answer: "송편", chosung: "ㅅㅍ", hint: "추석에 먹는 반달 모양의 떡" },
        { level: "상", answer: "부대찌개", chosung: "ㅂㄷㅉㄱ", hint: "햄과 소시지, 김치를 넣고 끓인 찌개" },
        { level: "상", answer: "마카롱", chosung: "ㅁㅋㄹ", hint: "겉이 바삭하고 속이 쫀득한 색색의 과자" },
      ],
    },
    {
      id: "world", icon: "🌍", name: "나라·지역",
      items: [
        { level: "하", answer: "한국", chosung: "ㅎㄱ", hint: "태극기와 한글이 있는 우리나라" },
        { level: "하", answer: "일본", chosung: "ㅇㅂ", hint: "동쪽 이웃 나라, 후지산이 유명해요" },
        { level: "하", answer: "중국", chosung: "ㅈㄱ", hint: "만리장성이 있는 우리의 서쪽 이웃 나라" },
        { level: "하", answer: "미국", chosung: "ㅁㄱ", hint: "자유의 여신상과 50개의 주가 있는 나라" },
        { level: "하", answer: "영국", chosung: "ㅇㄱ", hint: "엘리자베스 여왕과 빅벤으로 유명한 나라" },
        { level: "하", answer: "프랑스", chosung: "ㅍㄹㅅ", hint: "에펠탑과 루브르 박물관이 있는 나라" },
        { level: "하", answer: "이탈리아", chosung: "ㅇㅌㄹㅇ", hint: "피자와 콜로세움이 유명한 나라" },
        { level: "하", answer: "캐나다", chosung: "ㅋㄴㄷ", hint: "단풍잎이 국기에 그려진 나라" },
        { level: "하", answer: "호주", chosung: "ㅎㅈ", hint: "캥거루와 코알라가 사는 나라" },
        { level: "하", answer: "독일", chosung: "ㄷㅇ", hint: "하켄크로이츠? 아니고, 맥주와 자동차의 나라" },
        { level: "중", answer: "브라질", chosung: "ㅂㄹㅈ", hint: "삼바와 축구, 아마존강으로 유명한 나라" },
        { level: "중", answer: "인도", chosung: "ㅇㄷ", hint: "타지마할과 커리, 갠지스강의 나라" },
        { level: "중", answer: "태국", chosung: "ㅌㄱ", hint: "쌀국수와 사원으로 유명한 동남아 나라" },
        { level: "중", answer: "베트남", chosung: "ㅂㅌㄴ", hint: "하롱베이와 쌀국수가 유명한 나라" },
        { level: "중", answer: "스페인", chosung: "ㅅㅍㅇ", hint: "투우와 플라멩코의 나라" },
        { level: "중", answer: "이집트", chosung: "ㅇㅈㅌ", hint: "피라미드와 스핑크스가 있는 나라" },
        { level: "중", answer: "멕시코", chosung: "ㅁㅅㅋ", hint: "타코와 아즈텍 문명의 나라" },
        { level: "중", answer: "러시아", chosung: "ㄹㅅㅇ", hint: "세계에서 가장 넓은 영토를 가진 나라" },
        { level: "중", answer: "그리스", chosung: "ㄱㄹㅅ", hint: "아테네와 파르테논 신전의 나라" },
        { level: "중", answer: "스위스", chosung: "ㅅㅇㅅ", hint: "알프스와 초콜릿으로 유명한 나라" },
        { level: "상", answer: "아르헨티나", chosung: "ㅇㄹㅎㅌㄴ", hint: "메시의 축구와 탱고로 유명한 남미 나라" },
        { level: "상", answer: "포르투갈", chosung: "ㅍㄹㅌㄱ", hint: "유럽 서쪽 끝, 항해왕의 나라" },
        { level: "상", answer: "네덜란드", chosung: "ㄴㄷㄹㄷ", hint: "풍차와 튤립이 유명한 나라" },
        { level: "상", answer: "스웨덴", chosung: "ㅅㅇㄷ", hint: "노벨상이 시작된 북유럽 나라" },
        { level: "상", answer: "노르웨이", chosung: "ㄴㄹㅇㅇ", hint: "피오르드 지형이 아름다운 북유럽 나라" },
        { level: "상", answer: "핀란드", chosung: "ㅍㄹㄷ", hint: "산타클로스 마을이 있다고 알려진 북유럽 나라" },
        { level: "상", answer: "뉴질랜드", chosung: "ㄴㅈㄹㄷ", hint: "키위새와 영화 '반지의 제왕' 촬영지인 나라" },
        { level: "상", answer: "덴마크", chosung: "ㄷㅁㅋ", hint: "동화작가 안데르센의 고향인 나라" },
        { level: "상", answer: "오스트리아", chosung: "ㅇㅅㅌㄹㅇ", hint: "음악의 도시 빈이 있는 나라" },
        { level: "상", answer: "벨기에", chosung: "ㅂㄱㅇ", hint: "와플과 초콜릿이 유명한 나라" },
      ],
    },
    {
      id: "movie", icon: "🎬", name: "영화·노래·예능",
      items: [
        { level: "하", answer: "기생충", chosung: "ㄱㅅㅊ", hint: "봉준호 감독의 아카데미 수상 영화" },
        { level: "하", answer: "타이타닉", chosung: "ㅌㅇㅌㄴ", hint: "빙산에 부딪힌 배 이야기를 그린 영화" },
        { level: "하", answer: "아바타", chosung: "ㅇㅂㅌ", hint: "판도라 행성을 배경으로 한 영화" },
        { level: "하", answer: "겨울왕국", chosung: "ㄱㅇㅇㄱ", hint: "'렛 잇 고' 노래가 유명한 애니메이션" },
        { level: "하", answer: "토이스토리", chosung: "ㅌㅇㅅㅌㄹ", hint: "장난감들이 움직이는 애니메이션" },
        { level: "하", answer: "해리포터", chosung: "ㅎㄹㅍㅌ", hint: "마법학교 호그와트에 다니는 소년의 이야기" },
        { level: "하", answer: "스파이더맨", chosung: "ㅅㅍㅇㄷㅁ", hint: "거미줄을 쏘는 빨간 슈트의 영웅" },
        { level: "하", answer: "배트맨", chosung: "ㅂㅌㅁ", hint: "고담시를 지키는 박쥐 가면의 영웅" },
        { level: "하", answer: "슈렉", chosung: "ㅅㄹ", hint: "초록색 못생긴 괴물의 동화 영화" },
        { level: "하", answer: "쿵푸팬더", chosung: "ㅋㅍㅍㄷ", hint: "중국 무술을 배우는 판다의 애니메이션" },
        { level: "중", answer: "오징어게임", chosung: "ㅇㅈㅇㄱㅇ", hint: "무궁화 꽃이 피었습니다로 시작하는 넷플릭스 드라마" },
        { level: "중", answer: "대장금", chosung: "ㄷㅈㄱ", hint: "조선시대 궁중 음식과 의녀 이야기를 그린 드라마" },
        { level: "중", answer: "무한도전", chosung: "ㅁㅎㄷㅈ", hint: "MBC에서 오랫동안 사랑받은 예능 프로그램" },
        { level: "중", answer: "런닝맨", chosung: "ㄹㄴㅁ", hint: "달리기와 미션을 하는 SBS 예능 프로그램" },
        { level: "중", answer: "강남스타일", chosung: "ㄱㄴㅅㅌㅇ", hint: "싸이의 말춤이 유명한 노래" },
        { level: "중", answer: "다이너마이트", chosung: "ㄷㅇㄴㅁㅇㅌ", hint: "BTS의 영어 가사 곡" },
        { level: "중", answer: "범죄도시", chosung: "ㅂㅈㄷㅅ", hint: "마동석 주연의 액션 영화" },
        { level: "중", answer: "명량", chosung: "ㅁㄹ", hint: "이순신 장군의 명량대첩을 그린 영화" },
        { level: "중", answer: "놀면뭐하니", chosung: "ㄴㅁㅁㅎㄴ", hint: "유재석이 나오는 MBC 음악 예능" },
        { level: "중", answer: "태극기휘날리며", chosung: "ㅌㄱㄱㅎㄴㄹㅁ", hint: "장동건과 원빈이 나온 한국 전쟁 영화" },
        { level: "상", answer: "인셉션", chosung: "ㅇㅅㅅ", hint: "꿈속의 꿈을 오가는 크리스토퍼 놀란 감독의 영화" },
        { level: "상", answer: "인터스텔라", chosung: "ㅇㅌㅅㅌㄹ", hint: "우주를 배경으로 한 크리스토퍼 놀란 감독의 영화" },
        { level: "상", answer: "어벤져스", chosung: "ㅇㅂㅈㅅ", hint: "마블 히어로들이 모인 영화" },
        { level: "상", answer: "해운대", chosung: "ㅎㅇㄷ", hint: "부산에 밀려온 쓰나미를 그린 재난 영화" },
        { level: "상", answer: "광해", chosung: "ㄱㅎ", hint: "이병헌이 광해군을 연기한 사극 영화" },
        { level: "상", answer: "국제시장", chosung: "ㄱㅈㅅㅈ", hint: "황정민이 나온, 부산을 배경으로 한 영화" },
        { level: "상", answer: "변호인", chosung: "ㅂㅎㅇ", hint: "송강호가 노무현을 모델로 연기한 영화" },
        { level: "상", answer: "살인의추억", chosung: "ㅅㅇㅇㅊㅇ", hint: "봉준호 감독의 실제 연쇄살인 사건 소재 영화" },
        { level: "상", answer: "올드보이", chosung: "ㅇㄷㅂㅇ", hint: "박찬욱 감독의 복수극 영화" },
        { level: "상", answer: "도깨비", chosung: "ㄷㄲㅂ", hint: "공유가 나온 tvN 판타지 드라마" },
      ],
    },
    {
      id: "object", icon: "🏠", name: "사물·생활",
      items: [
        { level: "하", answer: "냉장고", chosung: "ㄴㅈㄱ", hint: "음식을 차갑게 보관하는 가전제품" },
        { level: "하", answer: "텔레비전", chosung: "ㅌㄹㅂㅈ", hint: "방송을 보는 화면이 있는 가전제품" },
        { level: "하", answer: "컴퓨터", chosung: "ㅋㅍㅌ", hint: "키보드와 모니터로 작업하는 기계" },
        { level: "하", answer: "휴대폰", chosung: "ㅎㄷㅍ", hint: "손에 들고 통화하고 문자하는 기계" },
        { level: "하", answer: "의자", chosung: "ㅇㅈ", hint: "앉아서 쉬는 가구" },
        { level: "하", answer: "책상", chosung: "ㅊㅅ", hint: "공부하거나 글을 쓸 때 쓰는 가구" },
        { level: "하", answer: "침대", chosung: "ㅊㄷ", hint: "잠을 자는 가구" },
        { level: "하", answer: "우산", chosung: "ㅇㅅ", hint: "비를 막아 주는 도구" },
        { level: "하", answer: "가방", chosung: "ㄱㅂ", hint: "물건을 넣고 들고 다니는 것" },
        { level: "하", answer: "시계", chosung: "ㅅㄱ", hint: "시간을 알려 주는 기계" },
        { level: "중", answer: "세탁기", chosung: "ㅅㅌㄱ", hint: "빨래를 빠는 가전제품" },
        { level: "중", answer: "청소기", chosung: "ㅊㅅㄱ", hint: "바닥의 먼지를 빨아들이는 가전제품" },
        { level: "중", answer: "전자레인지", chosung: "ㅈㅈㄹㅇㅈ", hint: "음식을 데우는 가전제품" },
        { level: "중", answer: "에어컨", chosung: "ㅇㅇㅋ", hint: "여름에 실내를 시원하게 하는 가전제품" },
        { level: "중", answer: "선풍기", chosung: "ㅅㅍㄱ", hint: "바람을 일으켜 더위를 식히는 가전제품" },
        { level: "중", answer: "지우개", chosung: "ㅈㅇㄱ", hint: "연필로 쓴 글자를 지우는 문구" },
        { level: "중", answer: "가위", chosung: "ㄱㅇ", hint: "종이나 천을 자르는 도구" },
        { level: "중", answer: "연필", chosung: "ㅇㅍ", hint: "글씨를 쓰는 문구" },
        { level: "중", answer: "돋보기", chosung: "ㄷㅂㄱ", hint: "작은 글씨를 크게 보는 도구" },
        { level: "중", answer: "계산기", chosung: "ㄱㅅㄱ", hint: "숫자를 계산하는 기계" },
        { level: "상", answer: "엘리베이터", chosung: "ㅇㄹㅂㅇㅌ", hint: "층과 층 사이를 오르내리는 장치" },
        { level: "상", answer: "에스컬레이터", chosung: "ㅇㅅㅋㄹㅇㅌ", hint: "계단 형태로 자동으로 움직이는 장치" },
        { level: "상", answer: "소화기", chosung: "ㅅㅎㄱ", hint: "불을 끌 때 쓰는 장치" },
        { level: "상", answer: "프라이팬", chosung: "ㅍㄹㅇㅍ", hint: "기름을 두르고 음식을 부치는 도구" },
        { level: "상", answer: "전기밥솥", chosung: "ㅈㄱㅂㅅ", hint: "쌀로 밥을 짓는 가전제품" },
        { level: "상", answer: "믹서기", chosung: "ㅁㅅㄱ", hint: "재료를 갈아 주스를 만드는 가전제품" },
        { level: "상", answer: "다리미", chosung: "ㄷㄹㅁ", hint: "옷의 주름을 펴는 가전제품" },
        { level: "상", answer: "가습기", chosung: "ㄱㅅㄱ", hint: "실내에 물기를 뿌려 주는 가전제품" },
        { level: "상", answer: "보일러", chosung: "ㅂㅇㄹ", hint: "집 안을 따뜻하게 데우는 장치" },
        { level: "상", answer: "도어락", chosung: "ㄷㅇㄹ", hint: "비밀번호로 문을 여는 잠금장치" },
      ],
    }
  ];

  function chosungCategory(id) {
    for (let i = 0; i < CHOSUNG_BANK.length; i++) if (CHOSUNG_BANK[i].id === id) return CHOSUNG_BANK[i];
    return null;
  }

  function csNormLevel(level) {
    return (level === "하" || level === "중" || level === "상") ? level : "";
  }

  function chosungDrawDeck(catId, size, level) {
    const cat = chosungCategory(catId);
    if (!cat) return null;
    const lv = csNormLevel(level);
    let idx = cat.items.map(function (_, i) { return i; })
      .filter(function (i) { return !lv || cat.items[i].level === lv; });
    if (!idx.length) idx = cat.items.map(function (_, i) { return i; });
    const n = Math.min(Math.max(1, Number(size) || DECK_SIZE), idx.length);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = idx[i]; idx[i] = idx[j]; idx[j] = tmp;
    }
    return { category: cat.id, level: lv || "전체", indices: idx.slice(0, n) };
  }

  function chosungDeckValid(cs) {
    if (!cs || !cs.category || !Array.isArray(cs.deck) || !cs.deck.length) return false;
    const cat = chosungCategory(cs.category);
    if (!cat) return false;
    return cs.deck.every(function (i) { return Number.isInteger(i) && i >= 0 && i < cat.items.length; });
  }

  function chosungDeckItem(cs) {
    if (!chosungDeckValid(cs)) return null;
    const cat = chosungCategory(cs.category);
    const pos = Math.min(Math.max(0, Number(cs.deckIndex) || 0), cs.deck.length - 1);
    const it = cat.items[cs.deck[pos]];
    if (!it) return null;
    return {
      answer: it.answer, chosung: it.chosung, hint: it.hint || "", level: it.level || "",
      category: cat.id, categoryLabel: cat.icon + " " + cat.name,
      index: pos, deckPos: pos + 1, deckTotal: cs.deck.length,
    };
  }

  function chosungApplyDeckIndex(cs, i) {
    if (!chosungDeckValid(cs)) return null;
    const pos = Math.min(Math.max(0, i), cs.deck.length - 1);
    cs.deckIndex = pos;
    const item = chosungDeckItem(cs);
    if (item) {
      cs.answer = item.answer;
      cs.chosung = item.chosung;
      cs.hint = item.hint;
    }
    return item;
  }

  function chosungDrawAndApply(cs, catId, level) {
    const cid = catId || cs.category || (CHOSUNG_BANK[0] && CHOSUNG_BANK[0].id);
    const lv = level != null ? level : (cs.level || "전체");
    const deck = chosungDrawDeck(cid, DECK_SIZE, lv);
    if (!deck) return null;
    cs.category = deck.category;
    cs.level = deck.level;
    cs.deck = deck.indices;
    cs.deckIndex = 0;
    return chosungApplyDeckIndex(cs, 0);
  }

  // 자동/수동 다음 문제로 라운드가 넘어가면, 로컬 설정 덱 위치를 현재 라운드와 맞춥니다
  // (로컬 덱의 같은 위치 문제가 실행 중인 문제와 같을 때만).
  function chosungSyncDraftToRound(cs, r) {
    if (!r || r.key !== "chosung" || !r.deckPos || !chosungDeckValid(cs)) return false;
    const pos = Number(r.deckPos) - 1;
    if (pos < 0 || pos >= cs.deck.length) return false;
    const view = chosungDeckItem({ category: cs.category, deck: cs.deck, deckIndex: pos });
    if (!view || view.answer !== r.answer || view.chosung !== r.chosung) return false;
    if (Number(cs.deckIndex) === pos && cs.answer === view.answer && cs.chosung === view.chosung) return false;
    chosungApplyDeckIndex(cs, pos);
    return true;
  }

  function chosungRoundMeta(cs) {
    const valid = chosungDeckValid(cs);
    const item = valid ? chosungDeckItem(cs) : null;
    const fromDeck = !!(item && String(cs.answer || "").trim() === item.answer && String(cs.chosung || "").trim() === item.chosung);
    const cat = valid ? chosungCategory(cs.category) : null;
    let deckPayload = [];
    if (fromDeck && cat && Array.isArray(cs.deck)) {
      deckPayload = cs.deck.map(function (ii) {
        const it = cat.items[ii];
        return it ? { answer: it.answer, chosung: it.chosung, hint: it.hint || "", level: it.level || "" } : null;
      }).filter(Boolean);
    }
    const dur = Math.min(60, Math.max(3, Math.round(Number(cs && cs.duration) || 15)));
    return {
      hint: (cs && cs.hint ? String(cs.hint) : ""),
      category: fromDeck ? item.categoryLabel : "",
      level: fromDeck ? (item.level || "") : "",
      deckPos: fromDeck ? item.deckPos : 0,
      deckTotal: fromDeck ? item.deckTotal : 0,
      deck: fromDeck ? deckPayload : [],
      duration: dur,
    };
  }

  function chosungConfigHtml(prefix, cs) {
    cs = cs || {};
    const hasDeck = chosungDeckValid(cs);
    const catId = hasDeck ? cs.category : "";
    const item = hasDeck ? chosungDeckItem(cs) : null;
    const curLv = (cs.level === "하" || cs.level === "중" || cs.level === "상") ? cs.level : "전체";
    const lvFilter = curLv === "전체" ? "" : curLv;
    const cats = CHOSUNG_BANK.map(function (c) {
      const count = lvFilter ? c.items.filter(function (it) { return it.level === lvFilter; }).length : c.items.length;
      return `<button type="button" class="ox-cat-pill cs-cat-pill${c.id === catId ? " active" : ""}" data-cs-cat="${c.id}"><span class="oc-ico">${c.icon}</span><span class="oc-name">${esc(c.name)}</span><span class="oc-count">${count}</span></button>`;
    }).join("");
    const lvPills = CS_LEVELS.map(function (lv) {
      return `<button type="button" class="ox-lv-pill lv-${lv === "전체" ? "all" : lv}${curLv === lv ? " active" : ""}" data-cs-lv="${lv}">${lv}</button>`;
    }).join("");
    let deckHtml = "";
    if (item) {
      const total = item.deckTotal, pos = item.deckPos;
      const nextIdx = pos >= total ? 1 : pos + 1;
      const nextLabel = pos >= total ? `🔁 1번 문제 (1/${total})` : `▶ 다음 문제 (${nextIdx}/${total})`;
      const cat = chosungCategory(cs.category);
      const pills = cs.deck.map(function (_, i) {
        const it = cat ? cat.items[cs.deck[i]] : null;
        const lv = it && it.level ? it.level : "";
        return `<button type="button" class="ox-q-pill${i === item.index ? " active" : ""}${lv ? " lv-" + lv : ""}" data-cs-qi="${i}" aria-label="${i + 1}번 문제" title="${lv ? "난이도 " + lv : ""}">${i + 1}</button>`;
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
    const dur = Math.min(60, Math.max(3, Math.round(Number(cs.duration) || 15)));
    const durPresets = CS_DUR_PRESETS.map(function (sec) {
      return `<button type="button" class="preset-chip${dur === sec ? " active" : ""}" data-cs-dur="${sec}">${sec}초</button>`;
    }).join("");
    return `<div class="ox-bank cs-bank">
        <div class="ox-bank-head">
          <span class="ox-bank-title">📚 초성 문제 카테고리 <span class="ox-bank-sub">카테고리 + 난이도 → 10문제 자동 출제!</span></span>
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
        <span class="field-label" style="margin:0">⏱️ 문제 제한 시간 <span class="muted">(기본 15초 · 타임아웃 시 자동 정답 공개)</span></span>
        <div class="preset-row ox-dur-presets" id="${prefix}DurPresets">
          ${durPresets}
          <span class="ox-dur-custom-wrap"><input type="number" id="${prefix}DurCustom" class="ox-dur-custom" min="5" max="60" step="1" value="${dur}" aria-label="초성 제한 시간(초)">초</span>
        </div>
      </div>
      <label class="field-label" for="${prefix}Chars">초성 ${lvBadge} <span class="muted">(비워두면 정답에서 자동 생성)</span></label>
      <input type="text" id="${prefix}Chars" maxlength="30" placeholder="예: ㅅㅇㅌ" value="${esc(cs.chosung || "")}">
      <label class="field-label" for="${prefix}Hint">힌트</label>
      <input type="text" id="${prefix}Hint" maxlength="90" placeholder="예: 대한민국의 수도" value="${esc(cs.hint || "")}">
      <label class="field-label" for="${prefix}Answer">정답</label>
      <input type="text" id="${prefix}Answer" maxlength="40" placeholder="예: 서울" value="${esc(cs.answer || "")}">
      <div class="config-note">카테고리와 <b>난이도(전체/하/중/상)</b>를 누르면 <b>10문제 덱</b>이 자동으로 채워져요. 빠른 정답 순으로 <b>1위 +150P · 2위 +120P · 3위 +100P · 그 외 정답 +80P</b>! 오타/띄어쓰기는 일부 허용돼요.</div>`;
  }

  function bindChosungConfig(prefix, cs, handlers) {
    handlers = handlers || {};
    const edit = function () { if (handlers.onEdit) handlers.onEdit(); };
    const reload = function () { if (handlers.onRerender) handlers.onRerender(); };

    const lvRow = document.getElementById(prefix + "LevelRow");
    if (lvRow) {
      lvRow.querySelectorAll("[data-cs-lv]").forEach(function (b) {
        b.addEventListener("click", function () {
          const lv = b.dataset.csLv;
          cs.level = lv;
          if (cs.category) chosungDrawAndApply(cs, cs.category, lv);
          edit(); reload();
        });
      });
    }
    const catRow = document.getElementById(prefix + "CatRow");
    if (catRow) {
      catRow.querySelectorAll("[data-cs-cat]").forEach(function (b) {
        b.addEventListener("click", function () {
          chosungDrawAndApply(cs, b.dataset.csCat, cs.level || "전체");
          edit(); reload();
        });
      });
    }
    const shuf = document.getElementById(prefix + "DeckShuffle");
    if (shuf) shuf.addEventListener("click", function () {
      chosungDrawAndApply(cs, cs.category || "", cs.level || "전체");
      edit(); reload();
    });
    const next = document.getElementById(prefix + "NextBtn");
    if (next) next.addEventListener("click", function () {
      if (!chosungDeckValid(cs)) return;
      const cur = Math.min(Math.max(0, Number(cs.deckIndex) || 0), cs.deck.length - 1);
      chosungApplyDeckIndex(cs, cur >= cs.deck.length - 1 ? 0 : cur + 1);
      edit(); reload();
    });
    const pills = document.getElementById(prefix + "DeckPills");
    if (pills) {
      pills.querySelectorAll("[data-cs-qi]").forEach(function (b) {
        b.addEventListener("click", function () {
          chosungApplyDeckIndex(cs, Number(b.dataset.csQi));
          edit(); reload();
        });
      });
    }
    const durBox = document.getElementById(prefix + "DurPresets");
    if (durBox) {
      durBox.querySelectorAll("[data-cs-dur]").forEach(function (b) {
        b.addEventListener("click", function () {
          cs.duration = Number(b.dataset.csDur) || 15;
          edit(); reload();
        });
      });
    }
    const durCustom = document.getElementById(prefix + "DurCustom");
    if (durCustom) {
      durCustom.addEventListener("input", function () {
        const v = Number(durCustom.value);
        if (Number.isFinite(v) && v >= 5 && v <= 60) cs.duration = Math.round(v);
        edit();
      });
      durCustom.addEventListener("change", function () {
        const v = Math.min(60, Math.max(5, Math.round(Number(durCustom.value) || 15)));
        durCustom.value = String(v);
        cs.duration = v;
        edit(); reload();
      });
    }
    const c = document.getElementById(prefix + "Chars");
    if (c) c.addEventListener("input", function () { cs.chosung = c.value.slice(0, 30); edit(); });
    const h = document.getElementById(prefix + "Hint");
    if (h) h.addEventListener("input", function () { cs.hint = h.value.slice(0, 90); edit(); });
    const a = document.getElementById(prefix + "Answer");
    if (a) a.addEventListener("input", function () { cs.answer = a.value.slice(0, 40); edit(); });
  }

  // 세트 완료 후 '새 세트 시작'(한 판 더)용: 새 10문제 덱을 뽑아 1/10부터 시작하는 game:start 설정을 만듭니다.
  // 로컬 설정 덱이 없으면(원격에서 덱을 시작한 경우 등) 방금 끝난 라운드의 덱을 다시 섞어서 사용합니다.
  function chosungFreshSetCfg(cs, lastRound) {
    if (chosungDeckValid(cs)) {
      chosungDrawAndApply(cs, cs.category, cs.level === "하" || cs.level === "중" || cs.level === "상" ? cs.level : "전체");
      return Object.assign({ chosung: cs.chosung, hint: cs.hint, answer: cs.answer }, chosungRoundMeta(cs));
    }
    const deck = (lastRound && Array.isArray(lastRound.deck)) ? lastRound.deck.filter(function (x) { return x && x.answer; }) : [];
    if (deck.length > 1) {
      const sh = deck.slice();
      for (let i = sh.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = sh[i]; sh[i] = sh[j]; sh[j] = t;
      }
      const q = sh[0];
      const dur = Math.min(60, Math.max(3, Math.round(Number((lastRound && lastRound.duration) || 15))));
      return {
        answer: q.answer, chosung: q.chosung || "", hint: q.hint || "", level: q.level || "",
        category: (lastRound && lastRound.category) || "",
        deckPos: 1, deckTotal: sh.length, deck: sh, duration: dur,
      };
    }
    return null;
  }

  Q.CHOSUNG_BANK = CHOSUNG_BANK;
  Q.CS_LEVELS = CS_LEVELS;
  Q.CS_DECK_SIZE = DECK_SIZE;
  Q.chosungCategory = chosungCategory;
  Q.chosungDrawDeck = chosungDrawDeck;
  Q.chosungDeckValid = chosungDeckValid;
  Q.chosungDeckItem = chosungDeckItem;
  Q.chosungApplyDeckIndex = chosungApplyDeckIndex;
  Q.chosungDrawAndApply = chosungDrawAndApply;
  Q.chosungRoundMeta = chosungRoundMeta;
  Q.chosungFreshSetCfg = chosungFreshSetCfg;
  Q.chosungSyncDraftToRound = chosungSyncDraftToRound;
  Q.chosungConfigHtml = chosungConfigHtml;
  Q.bindChosungConfig = bindChosungConfig;
})();
