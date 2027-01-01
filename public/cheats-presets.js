/**
 * Shared verified cheat presets for GBA (mGBA) & NDS (DeSmuME2015 / melonDS) in EmulatorJS.
 *
 * Format guarantees:
 * - GBA (libretro mGBA): every line MUST be 13 chars (CodeBreaker 8/16-bit `32XXXXXX 00YY`,
 *   `33XXXXXX 00YY`, `02XXXXXX:YYYY`) or 17 chars (VBA 32-bit `02XXXXXX:YYYYYYYY`), joined by `+`.
 *   (11-char VBA 8-bit lines like `020041F4:FA` are silently dropped by mGBA libretro!)
 * - NDS (DeSmuME2015 / melonDS): Action Replay 8-hex words joined by `+` (official libretro-database format).
 */
(function (global) {
  'use strict';

  function readHeaderCode(platform, data) {
    try {
      if (!data || !data.byteLength) return '';
      var offset = platform === 'gba' ? 0xac : 0x0c;
      if (data.byteLength < offset + 4) return '';
      var view = new Uint8Array(data, offset, 4);
      return String.fromCharCode(view[0], view[1], view[2], view[3]);
    } catch (e) {
      return '';
    }
  }

  function normalizeTitle(record) {
    return (
      ((record && record.name) || '') +
      ' ' +
      ((record && record.fileName) || '') +
      ' ' +
      ((record && record.saveKey) || '')
    )
      .toLowerCase()
      .replace(/[_\-+.()[\]]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // ---------------------------------------------------------------------------
  // GBA: 목장이야기 - 미네랄 타운의 친구들 (A4NE / A4NJ / A4NP)
  // Includes all key codes from Naver blog k22a9/110091354568 + tools/pets/weather.
  // ---------------------------------------------------------------------------
  var GBA_FOMT_CHEATS = [
    // 기본 자원 & 능력치
    ['💰 소지금 최대 (10억G)', '02004080:3B9ACA00'],
    ['❤️ 체력 무한 + 피로도 0', '320041F4 00FF+320041F5 00FF+320041F6 0000'],
    ['💧 물뿌리개 물 무한', '320041F7 007F'],
    ['🎒 배낭 최대 (도구·소지품 8칸)', '32004210 0008+32004234 0008'],
    ['🧂 조미료 세트 획득', '020027D0:8000'],

    // 도구 숙련도 (6종 일괄)
    [
      '🛠️ 모든 도구 숙련도 최대 (6종)',
      '020041DC:FFFF+020041E0:FFFF+020041E4:FFFF+020041E8:FFFF+020041EC:FFFF+020041F0:FFFF',
    ],

    // 집·건물·가구·자재
    ['🏠 집 1차 증축', '320027CC 0001'],
    ['🏡 집 2차 증축', '320027CC 0002'],
    ['🏖️ 해변의 별장', '320025D8 0004'],
    ['🛏️ 큰 침대', '320027CD 0010'],
    ['💿 레코드 플레이어', '320027CD 0008'],
    ['🧦 양말', '320027CF 0020'],
    ['🐔 닭장 증축', '020029E8:000FFFCF'],
    ['🐄 소·양우리 증축', '02002BC8:7FFFFFCF'],
    ['🐑 송아지·양 태어남', '02002C1C:0529'],
    ['🪵 자재 무한 (블로그)', '020025FC:FFFF'],
    ['🪵 목재 999개 (말 얻기 전)', '020025FC:03E7'],
    ['🪵 목재 999개 (말 얻은 후)', '020025FC:17E7'],

    // 히로인 & 반려동물 호감도
    ['💖 포프리 빨간 하트', '02004358:FFFF'],
    ['💖 메리(마리) 빨간 하트', '02004414:FFFF'],
    ['💖 카렌 빨간 하트', '020044A4:FFFF'],
    ['💖 에리 빨간 하트', '020044D0:FFFF'],
    ['💖 란 빨간 하트', '02004524:FFFF'],
    ['🐶 강아지 애정도 최대', '02004262:FFFF'],
    ['🐴 말 애정도 최대', '02002618:FFFF'],

    // 코로보클 (난쟁이 7명 일괄)
    [
      '🍄 코로보클 7명 호감도 최대',
      '320045F0 00FF+32004614 00FF+32004638 00FF+3200465C 00FF+32004680 00FF+320046A4 00FF+320046C8 00FF',
    ],
    [
      '⭐ 코로보클 7명 일 레벨 최대',
      '320045FC 00FF+320045FD 00FF+320045FE 00FF+' +
        '32004620 00FF+32004621 00FF+32004622 00FF+' +
        '32004644 00FF+32004645 00FF+32004646 00FF+' +
        '32004668 00FF+32004669 00FF+3200466A 00FF+' +
        '3200468C 00FF+3200468D 00FF+3200468E 00FF+' +
        '320046B0 00FF+320046B1 00FF+320046B2 00FF+' +
        '320046D4 00FF+320046D5 00FF+320046D6 00FF',
    ],
    [
      '🌾 코로보클 7명 수확 7일 맡기기',
      '32004602 001C+32004626 001C+3200464A 001C+3200466E 001C+32004692 001C+320046B6 001C+320046DA 001C',
    ],
    [
      '💧 코로보클 7명 물주기 7일 맡기기',
      '32004602 001D+32004626 001D+3200464A 001D+3200466E 001D+32004692 001D+320046B6 001D+320046DA 001D',
    ],
    [
      '🐮 코로보클 7명 동물돌보기 7일 맡기기',
      '32004602 001E+32004626 001E+3200464A 001E+3200466E 001E+32004692 001E+320046B6 001E+320046DA 001E',
    ],

    // 날씨 & 시간 고정
    ['☀️ 내일 날씨: 맑음', '320025E4 0000'],
    ['🌧️ 내일 날씨: 비', '320025E4 0001'],
    ['❄️ 내일 날씨: 눈', '320025E4 0002'],
    ['⏱️ 시간 고정 (오전 6시)', '020025EB:7006'],
    ['⏱️ 시간 고정 (오전 9시)', '020025EB:7009'],
    ['⏱️ 시간 고정 (낮 12시)', '020025EB:700C'],
    ['⏱️ 시간 고정 (오후 3시)', '020025EB:700F'],
    ['⏱️ 시간 고정 (오후 6시)', '020025EB:7012'],
    ['⏱️ 시간 고정 (오후 9시)', '020025EB:7015'],

    // 소지품 1번 슬롯 인기 희귀·선물 아이템 (02004214:XXXX)
    ['💎 소지품1: 현자의 돌', '02004214:1C01'],
    ['💎 소지품1: 핑크 다이아몬드', '02004214:1A01'],
    ['🪨 소지품1: 미스릴', '02004214:1501'],
    ['🔮 소지품1: 여신님의 구슬', '02004214:2501'],
    ['🔮 소지품1: 캇파의 구슬', '02004214:2601'],
    ['🔮 소지품1: 진실의 구슬', '02004214:2701'],
    ['🏴‍☠️ 소지품1: 해적의 보물', '02004214:3601'],
    ['🦴 소지품1: 고대어의 화석', '02004214:3701'],
    ['✨ 소지품1: 황금의 자재', '02004214:5A01'],
    ['🧪 소지품1: 상당히 힘이 솟는다', '02004214:3A00'],
    ['🧪 소지품1: 상당히 피로가 풀린다', '02004214:3C00'],
    ['🌿 소지품1: 에리 풀', '02004214:9900'],
    ['🍵 소지품1: 릴렉스 차의 잎', '02004214:4600'],
    ['🥚 소지품1: 황금 알', '02004214:1200'],
    ['🍄 소지품1: 송이 버섯', '02004214:2E00'],
    ['🍷 소지품1: 와인', '02004214:3D00'],
    ['🍳 소지품1: 오므라이스', '02004214:6D00'],
    ['🥛 소지품1: 핫 밀크', '02004214:6F00'],
    ['🍪 소지품1: 초코 쿠키', '02004214:8C00'],
    ['🌸 소지품1: 핑크 캣풀', '02004214:0101'],
  ];

  // ---------------------------------------------------------------------------
  // GBA: 역전재판 1, 2, 3 (JP / 한글패치: ASJJ, A2GJ, A3JJ)
  // ---------------------------------------------------------------------------
  var GBA_GS1_CHEATS = [
    ['⚖️ 페널티(!) 마크 5개 고정 (줄어들지 않음)', '330037BF 0005'],
  ];

  var GBA_GS2_CHEATS = [
    ['⚖️ 정신력 게이지 최대 고정 (줄어들지 않음)', '33003848 0050+3300384A 0050'],
  ];

  var GBA_GS3_CHEATS = [
    ['⚖️ 정신력 게이지 최대 고정 (줄어들지 않음)', '33003856 0050+33003858 0050'],
    ['📖 모든 에피소드 개방', '33003872 0050'],
  ];

  // ---------------------------------------------------------------------------
  // NDS: 역전재판 1, 2, 3 (JP / US)
  // ---------------------------------------------------------------------------
  var NDS_GS1_JP_CHEATS = [
    ['⚖️ 페널티(!) 마크 최대 고정', '220CEE13+00000005'],
  ];
  var NDS_GS1_US_CHEATS = [
    ['⚖️ 페널티(!) 마크 최대 고정', '220CEB73+00000005'],
    ['📖 모든 에피소드 개방', '220CEB72+00000050'],
  ];

  var NDS_GS2_JP_CHEATS = [
    ['⚖️ 정신력 게이지 최대 고정', '120ABB96+00000050'],
  ];
  var NDS_GS2_US_CHEATS = [
    ['⚖️ 정신력 게이지 최대 고정', '220AB5F2+00000050+220AB5F4+00000050'],
    ['📖 모든 에피소드 개방', '220AB612+00000050'],
  ];

  var NDS_GS3_JP_CHEATS = [
    ['⚖️ 정신력 게이지 최대 고정', '220BF3FA+00000050+220BF3FC+00000050'],
    ['📖 모든 에피소드 개방', '220BF41A+00000050'],
  ];
  var NDS_GS3_US_CHEATS = [
    ['⚖️ 정신력 게이지 최대 고정', '220BD352+00000050+220BD354+00000050'],
    ['📖 모든 에피소드 개방', '220BD372+00000050'],
  ];

  // ---------------------------------------------------------------------------
  // NDS: 역전재판 4 (AGCJ / Y4GJ JP·한글패치, Y4GE US)
  // ---------------------------------------------------------------------------
  var NDS_GS4_JP_CHEATS = [
    ['⚖️ 심증 게이지 줄어들지 않음', '02018AB4+E3A05000'],
    [
      '💚 SELECT로 심증 게이지 최대 회복',
      '94000130+FFFB0000+220F10F6+0000000A+220F10F8+0000000A+D2000000+00000000',
    ],
    ['📖 모든 에피소드 개방', '220F110A+00000040'],
  ];
  var NDS_GS4_US_CHEATS = [
    ['⚖️ 페널티 감소 없음', '02018B04+E3A05000'],
    [
      '⚖️ 실수 무한 (게이지 최대 유지)',
      '920F2858+00000001+120F285A+0000000A+120F285C+0000000A+D2000000+00000000',
    ],
    [
      '💚 SELECT로 게이지 최대 회복',
      '94000130+FFFB0000+220F285A+0000000A+220F285C+0000000A+D2000000+00000000',
    ],
    ['📖 모든 에피소드 개방', '220F286E+00000040'],
  ];

  // ---------------------------------------------------------------------------
  // NDS: 역전검사 1 (C32J JP·한글패치, C32E / C32P US·EU)
  // ---------------------------------------------------------------------------
  var NDS_GK1_JP_CHEATS = [
    ['⚖️ 진상 게이지 줄어들지 않음', '1207192C+00001000'],
    [
      '💚 SELECT로 진상 게이지 회복',
      '94000130+FFFB0000+1207192C+00001000+D2000000+00000000',
    ],
    ['📖 모든 에피소드 개방', '221199F4+00000006'],
  ];
  var NDS_GK1_US_CHEATS = [
    [
      '⚖️ 진상 게이지 줄어들지 않음',
      '92071FA8+00001001+22071FA8+00000000+D2000000+00000000',
    ],
    [
      '⚖️ 진상 게이지 무한',
      'A2128EC8+00000000+22128EC8+00000032+D2000000+00000000',
    ],
    [
      '💚 SELECT로 진상 게이지 회복',
      '94000130+FFFB0000+22128EC8+00000032+D2000000+00000000',
    ],
    [
      '⚡ 대사 출력 속도 고속화',
      '5202D124+E5901038+0202D128+E28110FF+0202F58C+E1A00F80+D2000000+00000000',
    ],
    ['📖 모든 에피소드 개방', '2211F5A4+00000006'],
  ];

  // ---------------------------------------------------------------------------
  // NDS: 역전검사 2 (BXOJ JP·한글패치 — official libretro-database)
  // ---------------------------------------------------------------------------
  var NDS_GK2_JP_CHEATS = [
    [
      '⚖️ 진상 게이지 줄어들지 않음',
      '520D0ED8+4904030B+120D0ED8+00002300+D0000000+00000000',
    ],
    [
      '💚 SELECT로 진상 게이지 회복',
      '94000130+FFFB0000+020960A0+00064000+020DB748+00064000+D2000000+00000000',
    ],
    [
      '♟️ 로직 체스 제한시간 줄어들지 않음',
      '520E2F8C+B0C0B5F8+120E3F8C+00006941+120E4404+00002000+D0000000+00000000',
    ],
    [
      '♟️ SELECT로 로직 체스 시간 회복',
      '94000130+FFFB0000+D9000000+020E95D0+D7000000+020E95D4+D2000000+00000000',
    ],
    [
      '⚡ 대사 즉시 출력 (메시지 고속화)',
      '5200E118+F810F000+E2000100+00000018+F00EB502+2004F81B+30380200+1A099901+1C289101+46C0BD02+0200E118+FFF2F7F1+D0000000+00000000',
    ],
    [
      '⚡ 화면 전환(페이드) 고속화',
      '5200455C+1C50BD70+1200455E+00008928+D0000000+00000000+520C0400+3844E062+E2000170+00000010+D0022800+69096801+20064770+47704486+120C140E+0000F73E+120C1410+0000FEAF+D0000000+00000000',
    ],
    [
      '💾 중단 저장 후 타이틀로 안 돌아감',
      '520A8624+1C04F931+520A9624+B083B518+120A9794+0000E747+120A9792+00001C20+120A9690+0000BDFE+120A9624+0000B5FE+D2000000+00000000',
    ],
  ];

  // ---------------------------------------------------------------------------
  // NDS: 호텔 더스크의 비밀 (AWIE US only — AWIK KR has different memory map)
  // ---------------------------------------------------------------------------
  var NDS_HOTEL_DUSK_US_CHEATS = [
    ['⚡ 대사 빠르게 출력', '02043720+E3A020FF'],
    [
      '👆 화면 아무 곳이나 터치해 대화창 닫기',
      '0200947C+E1D130B0+927FFFAC+FEFF0100+0200947C+E3A030FE+D0000000+00000000',
    ],
  ];

  function getGbaPresets(code, title) {
    // 1. Exact ROM header Game Code match
    if (code === 'A4NE' || code === 'A4NJ' || code === 'A4NP') return GBA_FOMT_CHEATS;
    if (code === 'ASJJ') return GBA_GS1_CHEATS;
    if (code === 'A2GJ') return GBA_GS2_CHEATS;
    if (code === 'A3JJ') return GBA_GS3_CHEATS;

    // 2. Filename / title fallback
    if (
      title.indexOf('미네랄') >= 0 ||
      title.indexOf('목장이야기') >= 0 ||
      title.indexOf('mineral') >= 0 ||
      title.indexOf('harvest') >= 0
    ) {
      return GBA_FOMT_CHEATS;
    }
    if (
      title.indexOf('역전재판 3') >= 0 ||
      title.indexOf('역전재판3') >= 0 ||
      title.indexOf('gyakuten saiban 3') >= 0 ||
      title.indexOf('gyakuten saiban3') >= 0
    ) {
      return GBA_GS3_CHEATS;
    }
    if (
      title.indexOf('역전재판 2') >= 0 ||
      title.indexOf('역전재판2') >= 0 ||
      title.indexOf('gyakuten saiban 2') >= 0 ||
      title.indexOf('gyakuten saiban2') >= 0
    ) {
      return GBA_GS2_CHEATS;
    }
    if (
      title.indexOf('역전재판 1') >= 0 ||
      title.indexOf('역전재판1') >= 0 ||
      title.indexOf('gyakuten saiban 1') >= 0 ||
      title.indexOf('gyakuten saiban') >= 0
    ) {
      return GBA_GS1_CHEATS;
    }

    return [];
  }

  function getNdsPresets(code, title) {
    // 1. Exact ROM header Game Code match (prevents cross-region freezes!)
    if (code === 'BXOJ') return NDS_GK2_JP_CHEATS;
    if (code === 'C32J') return NDS_GK1_JP_CHEATS;
    if (code === 'C32E' || code === 'C32P') return NDS_GK1_US_CHEATS;
    if (code === 'AGCJ' || code === 'Y4GJ') return NDS_GS4_JP_CHEATS;
    if (code === 'Y4GE') return NDS_GS4_US_CHEATS;
    if (code === 'AGYJ') return NDS_GS1_JP_CHEATS;
    if (code === 'AGYE') return NDS_GS1_US_CHEATS;
    if (code === 'A2GJ') return NDS_GS2_JP_CHEATS;
    if (code === 'A2GE') return NDS_GS2_US_CHEATS;
    if (code === 'Y3GJ') return NDS_GS3_JP_CHEATS;
    if (code === 'Y3GE') return NDS_GS3_US_CHEATS;
    if (code === 'AWIE') return NDS_HOTEL_DUSK_US_CHEATS;
    if (code === 'AWIK' || code === 'AWIJ' || code === 'AWIP') {
      // Do NOT inject US AWIE addresses into KR/JP/EU ROMs (memory map differs)
      return [];
    }

    // 2. Fallback by title only when header code was unreadable/unknown
    if (title.indexOf('역전검사 2') >= 0 || title.indexOf('역전검사2') >= 0 || title.indexOf('kenji 2') >= 0) {
      return NDS_GK2_JP_CHEATS;
    }
    if (title.indexOf('역전검사') >= 0 || title.indexOf('kenji') >= 0) {
      return NDS_GK1_JP_CHEATS;
    }
    if (title.indexOf('miles edgeworth') >= 0 || title.indexOf('investigations') >= 0) {
      return NDS_GK1_US_CHEATS;
    }
    if (title.indexOf('역전재판 4') >= 0 || title.indexOf('역전재판4') >= 0 || title.indexOf('gyakuten saiban 4') >= 0) {
      return NDS_GS4_JP_CHEATS;
    }
    if (title.indexOf('apollo justice') >= 0) {
      return NDS_GS4_US_CHEATS;
    }
    if (title.indexOf('역전재판 3') >= 0 || title.indexOf('역전재판3') >= 0 || title.indexOf('gyakuten saiban 3') >= 0) {
      return NDS_GS3_JP_CHEATS;
    }
    if (title.indexOf('trials and tribulations') >= 0) {
      return NDS_GS3_US_CHEATS;
    }
    if (title.indexOf('역전재판 2') >= 0 || title.indexOf('역전재판2') >= 0 || title.indexOf('gyakuten saiban 2') >= 0) {
      return NDS_GS2_JP_CHEATS;
    }
    if (title.indexOf('justice for all') >= 0) {
      return NDS_GS2_US_CHEATS;
    }
    if (title.indexOf('역전재판 1') >= 0 || title.indexOf('역전재판1') >= 0 || title.indexOf('gyakuten saiban') >= 0) {
      return NDS_GS1_JP_CHEATS;
    }

    return [];
  }

  global.ArcadeCheatPresets = {
    readHeaderCode: readHeaderCode,
    getForRom: function (platform, record) {
      var code = readHeaderCode(platform, record && record.data);
      var title = normalizeTitle(record);
      return platform === 'gba' ? getGbaPresets(code, title) : getNdsPresets(code, title);
    },
  };
})(window);
