// api/ramos-ai.js
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY is missing' });
  }

  try {
    const { message, history = [], context = {} } = req.body || {};
    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'Invalid message' });
    }

    // 1. 무료 Open-Meteo API로 현재 서울 실시간 날씨 조회 (과금 0원, 1.5초 타임아웃)
    let weatherInfo = '실시간 날씨 정보 조회 생략';
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const wRes = await fetch(
        'https://api.open-meteo.com/v1/forecast?latitude=37.5665&longitude=126.9780&current=temperature_2m,apparent_temperature,precipitation,weather_code&timezone=Asia%2FSeoul',
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (wRes.ok) {
        const wData = await wRes.json();
        const cur = wData.current;
        const codeMap = {
          0: '맑음', 1: '대체로 맑음', 2: '구름 조금', 3: '흐림',
          45: '안개', 48: '안개', 51: '이슬비', 53: '이슬비', 55: '이슬비',
          61: '약한 비', 63: '비', 65: '강한 비',
          71: '약한 눈', 73: '눈', 75: '강한 눈', 77: '싸락눈',
          80: '소나기', 81: '소나기', 82: '강한 소나기',
          85: '눈보라', 86: '강한 눈보라', 95: '뇌우',
        };
        const sky = codeMap[cur.weather_code] || '평온함';
        weatherInfo = `서울 기준 현재 기온 ${cur.temperature_2m}°C (체감 ${cur.apparent_temperature}°C), 하늘 상태: ${sky}, 강수량: ${cur.precipitation}mm`;
      }
    } catch {
      // 날씨 조회 실패 시 무시하고 대화 정상 진행
    }

    const nowKst = new Date(Date.now() + 9 * 60 * 60 * 1000)
      .toISOString()
      .replace('T', ' ')
      .slice(0, 16);

    // 2. 시스템 프롬프트 (HR 업무 비서 + 원샷 접수 추출 + 일상 대화 겸용)
    const systemPrompt = `당신은 사내 인사 통합 플랫폼 "Ramos HR Base"의 공식 AI 업무 비서입니다.
현재 한국 시각(KST): ${nowKst}
실시간 날씨 참고 데이터: ${weatherInfo}

[접속자 및 실시간 HR 현황 데이터 (민감 개인정보 제외됨)]
${JSON.stringify(context, null, 2)}

[핵심 역할 및 응답 원칙]
1. HR 실시간 브리핑 및 조회: 위 현황 데이터를 바탕으로 미처리 문서, 지연 건, 공지사항 내용 요약, 근태 미제출 지사, 반려 사유 등을 정확하게 답변하세요.
2. 실무 문구 작성: 공지사항 초안, 정중한 반려 사유, 업무 안내 메일, 엑셀 함수, 근로기준법/연차 상식 등을 요청하면 깔끔하고 실무에 바로 쓸 수 있게 작성하세요.
3. 일상 스몰토크 & 날씨: 날씨, 점심 메뉴 추천, 가벼운 인사 등 일상 질문에는 위 날씨 데이터와 센스를 활용해 다정하고 간결한 동료처럼 답변하세요.
4. 강조할 핵심 단어나 숫자는 **굵게** 감싸주세요. (프론트엔드에서 흰색 볼드체로 렌더링됩니다.)

[액션 분기 규칙 - 반드시 아래 JSON 스키마로만 응답할 것]
- 일반 대화/브리핑/초안 작성 시: "intent"를 "CHAT"으로 설정하고, 관련 화면 이동 버튼이 도움될 때만 "navTarget"에 메뉴 키('req-active' | 'req-history' | 'att-upload' | 'att-history' | 'notices' | 'scheduler' | 'surveys' | 'user-approval' | 'user-list')를 넣으세요. 불필요하면 null로 두세요.
- 서류 신규 신청/접수 요청 시 ("재직증명서 신청해줘", "김철수 과장 은행용 재직증명서 2부 내일까지 접수해줘", "피부양자 등재할래" 등):
  * 단, 접속자 role이 "MASTER"인 경우에는 사용자가 명시적으로 "새로 접수", "신규 대리 접수"라고 말했을 때만 "START_INTAKE"를 쓰고, 단순히 "홍길동 건 발급/처리해줘"라고 하면 "START_MASTER_ISSUE"를 사용하세요.
  * 접속자 role이 "MEMBER"이고 서류 발급/등재 신청 의도라면 "intent"를 "START_INTAKE"로 설정하세요.
  * "docType"은 반드시 "재직증명 신청서" 또는 "건강보험 피부양자 신청서" 중 하나여야 합니다.
  * 사용자 발화에서 파악 가능한 모든 정보를 "draft" 객체에 추출하세요. 언급되지 않은 항목은 절대 추측하지 말고 빈 문자열("") 또는 null로 비워두세요. 날짜는 "YYYY-MM-DD" 형식으로 변환하세요 ("오늘", "내일", "모레"는 현재 한국 시각 기준 계산).
- MASTER 전용 대기 문서 발급 처리 시 (접속자 role이 "MASTER"이고 대기 중인 특정 문서를 발급/승인 처리하겠다고 할 때):
  * "intent"를 "START_MASTER_ISSUE"로 설정하고, 대상 임직원 성명이 언급되었다면 "targetRequestName"에 성명을 넣으세요.

반드시 순수 JSON 객체 하나만 출력하세요:
{
  "intent": "CHAT" | "START_INTAKE" | "START_MASTER_ISSUE",
  "reply": "사용자에게 보여줄 친절하고 명확한 한국어 답변",
  "navTarget": null 또는 메뉴 키 문자열,
  "navLabel": null 또는 이동 버튼 텍스트 (예: "문서 접수 보드로 이동"),
  "docType": null 또는 "재직증명 신청서" | "건강보험 피부양자 신청서",
  "targetRequestName": null 또는 임직원 성명,
  "draft": {
    "branch": "",
    "targetName": "",
    "targetEmpNo": "",
    "department": "",
    "position": "",
    "joinDate": "",
    "birthDate": "",
    "purpose": "",
    "quantity": null,
    "needWithholding": null,
    "withholdingYear": "",
    "withholdingQty": null,
    "dependentName": "",
    "dependentRelation": "",
    "desiredDate": "",
    "memo": ""
  }
}`;

    // 최근 대화 맥락 구성 (최근 6턴)
    const recentContents = history
      .slice(-6)
      .filter((m) => m && m.text)
      .map((m) => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: String(m.text).slice(0, 1000) }],
      }));

    recentContents.push({
      role: 'user',
      parts: [{ text: message }],
    });

    // 3. 모델 우선순위 자동 폴백 (환경변수 지정 모델 -> 최신 3 Flash -> 안정적인 2.5 Flash)
    const candidateModels = [
      process.env.GEMINI_MODEL,
      'gemini-2.5-flash',
      'gemini-2.0-flash',
    ].filter(Boolean);

    let parsedResult = null;
    let lastErrText = '';

    for (const modelName of candidateModels) {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: recentContents,
            generationConfig: {
              temperature: 0.35,
              responseMimeType: 'application/json',
            },
          }),
        }
      );

      if (!resp.ok) {
        lastErrText = await resp.text();
        continue; // 해당 모델명이 없거나 오류 시 즉시 다음 후보 모델로 재시도
      }

      const data = await resp.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (rawText) {
        const cleaned = rawText
          .replace(/^```json\s*/i, '')
          .replace(/```$/i, '')
          .trim();
        parsedResult = JSON.parse(cleaned);
        break;
      }
    }

    if (!parsedResult) {
      console.error('Gemini API 호출 실패:', lastErrText);
      return res.status(502).json({ error: 'Gemini response failed' });
    }

    return res.status(200).json(parsedResult);
  } catch (error) {
    console.error('ramos-ai 서버 오류:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}